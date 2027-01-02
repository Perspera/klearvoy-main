package adminapi

import (
	"fmt"
	"net/mail"
	"strings"
	"time"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tools/mailer"
	"klearvoy-server/internal/audit"
	"klearvoy-server/internal/response"
	"klearvoy-server/internal/settings"
)

func upsertSystemSetting(app core.App, key, value, group, label, desc string) error {
	col, err := app.FindCollectionByNameOrId("system_settings")
	if err != nil {
		return err
	}
	rec, err := app.FindFirstRecordByData(col, "key", key)
	if err != nil || rec == nil {
		rec = core.NewRecord(col)
		rec.Set("key", key)
		rec.Set("group", group)
		rec.Set("label", label)
		rec.Set("description", desc)
	}
	rec.Set("value", value)
	return app.Save(rec)
}

func validateEmailList(raw string) (string, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return "", nil
	}
	parts := strings.Split(trimmed, ",")
	cleaned := make([]string, 0, len(parts))
	for _, p := range parts {
		addr := strings.TrimSpace(p)
		if addr == "" {
			continue
		}
		parsed, err := mail.ParseAddress(addr)
		if err != nil || parsed.Address == "" || !strings.Contains(parsed.Address, "@") {
			return "", fmt.Errorf("无效邮箱地址: %s", addr)
		}
		cleaned = append(cleaned, parsed.Address)
	}
	return strings.Join(cleaned, ", "), nil
}

func countOutboxByStatus(app core.App) map[string]int {
	counts := map[string]int{"pending": 0, "sent": 0, "failed": 0}
	recs, err := app.FindRecordsByFilter("email_outbox", "1 = 1", "", 0, 0)
	if err != nil {
		return counts
	}
	for _, r := range recs {
		switch r.GetString("status") {
		case "PENDING":
			counts["pending"]++
		case "SENT":
			counts["sent"]++
		case "FAILED":
			counts["failed"]++
		}
	}
	return counts
}

func registerMailRoutes(app core.App, se *core.ServeEvent, requireAdmin func(*core.RequestEvent) error) {
	se.Router.GET("/api/klearvoy/admin/mail", func(e *core.RequestEvent) error {
		s := app.Settings()
		pw := ""
		hasPW := strings.TrimSpace(s.SMTP.Password) != ""
		if hasPW {
			pw = "***"
		}
		return response.OK(e, map[string]any{
			"smtp": map[string]any{
				"enabled":        s.SMTP.Enabled,
				"host":           s.SMTP.Host,
				"port":           s.SMTP.Port,
				"username":       s.SMTP.Username,
				"has_password":   hasPW,
				"password":       pw,
				"tls":            s.SMTP.TLS,
				"auth_method":    s.SMTP.AuthMethod,
				"sender_name":    s.Meta.SenderName,
				"sender_address": s.Meta.SenderAddress,
			},
			"mail_enabled":     settings.GetBool(app, "MAIL_ENABLED", false),
			"admin_recipients": settings.Get(app, "MAIL_ADMIN_RECIPIENTS", ""),
			"outbox":           countOutboxByStatus(app),
		})
	}).BindFunc(requireAdmin)

	se.Router.PUT("/api/klearvoy/admin/mail", func(e *core.RequestEvent) error {
		var body struct {
			SMTPEnabled     bool   `json:"smtp_enabled"`
			Host            string `json:"host"`
			Port            int    `json:"port"`
			Username        string `json:"username"`
			Password        string `json:"password"`
			ClearPassword   bool   `json:"clear_password"`
			TLS             bool   `json:"tls"`
			SenderName      string `json:"sender_name"`
			SenderAddress   string `json:"sender_address"`
			MailEnabled     bool   `json:"mail_enabled"`
			AdminRecipients string `json:"admin_recipients"`
		}
		if err := e.BindBody(&body); err != nil {
			return response.Fail(e, 400, "VALIDATION_ERROR", "请求体格式无效")
		}

		host := strings.TrimSpace(body.Host)
		if host != "" {
			if len(host) > 253 || strings.ContainsAny(host, "\r\n/") || strings.Contains(host, "://") {
				return response.Fail(e, 400, "VALIDATION_ERROR", "SMTP 主机只能是主机名或 IP，不要带协议或路径")
			}
		}
		port := body.Port
		if port == 0 {
			port = 587
		}
		if port < 1 || port > 65535 {
			return response.Fail(e, 400, "VALIDATION_ERROR", "SMTP 端口必须在 1 到 65535 之间")
		}

		senderAddr := strings.TrimSpace(body.SenderAddress)
		if body.SMTPEnabled {
			if host == "" {
				return response.Fail(e, 400, "VALIDATION_ERROR", "启用 SMTP 时必须填写主机地址")
			}
			parsed, err := mail.ParseAddress(senderAddr)
			if err != nil || parsed.Address == "" || !strings.Contains(parsed.Address, "@") {
				return response.Fail(e, 400, "VALIDATION_ERROR", "启用 SMTP 时必须填写有效的发件人邮箱")
			}
			senderAddr = parsed.Address
		} else if senderAddr != "" {
			parsed, err := mail.ParseAddress(senderAddr)
			if err != nil || parsed.Address == "" || !strings.Contains(parsed.Address, "@") {
				return response.Fail(e, 400, "VALIDATION_ERROR", "发件人邮箱格式无效")
			}
			senderAddr = parsed.Address
		}

		recipients, err := validateEmailList(body.AdminRecipients)
		if err != nil {
			return response.Fail(e, 400, "VALIDATION_ERROR", err.Error())
		}

		senderName := strings.TrimSpace(body.SenderName)
		if senderName == "" {
			senderName = "Klearvoy"
		}

		s, err := app.Settings().Clone()
		if err != nil {
			return response.Fail(e, 500, "INTERNAL_ERROR", err.Error())
		}
		s.SMTP.Enabled = body.SMTPEnabled
		s.SMTP.Host = host
		s.SMTP.Port = port
		s.SMTP.Username = strings.TrimSpace(body.Username)
		s.SMTP.TLS = body.TLS
		if body.ClearPassword {
			s.SMTP.Password = ""
		} else if body.Password != "" && body.Password != "***" {
			s.SMTP.Password = body.Password
		}
		if senderAddr != "" {
			s.Meta.SenderAddress = senderAddr
		}
		s.Meta.SenderName = senderName

		if err := app.Save(s); err != nil {
			return mapAdminSaveErr(e, err)
		}

		mailEnabledVal := "false"
		if body.MailEnabled {
			mailEnabledVal = "true"
		}
		if err := upsertSystemSetting(app, "MAIL_ENABLED", mailEnabledVal, "MAIL", "Approval Mail Enabled", "Enable async email_outbox dispatching via PocketBase SMTP"); err != nil {
			return mapAdminSaveErr(e, err)
		}
		if err := upsertSystemSetting(app, "MAIL_ADMIN_RECIPIENTS", recipients, "MAIL", "Admin Mail Recipients", "Comma-separated recipient emails for new buyer registrations"); err != nil {
			return mapAdminSaveErr(e, err)
		}

		pwStatus := "unchanged"
		if body.ClearPassword {
			pwStatus = "cleared"
		} else if body.Password != "" && body.Password != "***" {
			pwStatus = "updated"
		}
		detail := fmt.Sprintf("smtp_enabled=%t host=%s port=%d tls=%t mail_enabled=%t password=%s",
			s.SMTP.Enabled, s.SMTP.Host, s.SMTP.Port, s.SMTP.TLS, body.MailEnabled, pwStatus)
		opID, opName := actorInfo(e)
		audit.LogAction(app, opID, opName, "UPDATE", "mail_settings", "", s.SMTP.Host, detail, e.RealIP())

		return response.OK(e, map[string]any{
			"saved":        true,
			"has_password": strings.TrimSpace(s.SMTP.Password) != "",
		})
	}).BindFunc(requireAdmin)

	se.Router.POST("/api/klearvoy/admin/mail/test", func(e *core.RequestEvent) error {
		var body struct {
			To string `json:"to"`
		}
		if err := e.BindBody(&body); err != nil {
			return response.Fail(e, 400, "VALIDATION_ERROR", "请求体格式无效")
		}
		parsed, err := mail.ParseAddress(strings.TrimSpace(body.To))
		if err != nil || parsed.Address == "" || !strings.Contains(parsed.Address, "@") {
			return response.Fail(e, 400, "VALIDATION_ERROR", "请输入有效的测试收件邮箱")
		}
		s := app.Settings()
		if !s.SMTP.Enabled || strings.TrimSpace(s.SMTP.Host) == "" {
			return response.Fail(e, 400, "SMTP_NOT_CONFIGURED", "请先启用并保存 SMTP 主机配置后再发送测试邮件")
		}
		if strings.TrimSpace(s.Meta.SenderAddress) == "" {
			return response.Fail(e, 400, "SMTP_NOT_CONFIGURED", "请先填写并保存发件人邮箱")
		}
		senderName := strings.TrimSpace(s.Meta.SenderName)
		if senderName == "" {
			senderName = "Klearvoy"
		}
		msg := &mailer.Message{
			From: mail.Address{
				Address: s.Meta.SenderAddress,
				Name:    senderName,
			},
			To:      []mail.Address{{Address: parsed.Address}},
			Subject: "[Klearvoy] SMTP 测试邮件",
			Text:    fmt.Sprintf("这是一封来自青砚 · Klearvoy 工作台的 SMTP 连通性测试邮件。\n时间(UTC): %s\n", time.Now().UTC().Format(time.RFC3339)),
		}
		if err := app.NewMailClient().Send(msg); err != nil {
			return response.Fail(e, 502, "SMTP_SEND_FAILED", "发送失败: "+err.Error())
		}
		opID, opName := actorInfo(e)
		audit.LogAction(app, opID, opName, "UPDATE", "mail_settings", "", parsed.Address, "test email sent", e.RealIP())
		return response.OK(e, map[string]any{"sent": true, "to": parsed.Address})
	}).BindFunc(requireAdmin)

	se.Router.GET("/api/klearvoy/admin/mail/outbox", func(e *core.RequestEvent) error {
		status := strings.ToUpper(strings.TrimSpace(e.Request.URL.Query().Get("status")))
		if status != "" && status != "FAILED" && status != "PENDING" && status != "SENT" {
			return response.Fail(e, 400, "VALIDATION_ERROR", "无效的队列状态筛选值")
		}
		page, size := parseAdminPage(e)
		filter := "1 = 1"
		params := dbx.Params{}
		if status != "" {
			filter = "status = {:status}"
			params["status"] = status
		}
		records, err := app.FindRecordsByFilter("email_outbox", filter, "-created", 0, 0, params)
		if err != nil {
			return response.Fail(e, 500, "INTERNAL_ERROR", err.Error())
		}
		items := make([]map[string]any, 0, len(records))
		for _, r := range records {
			items = append(items, map[string]any{
				"id":              r.Id,
				"kind":            r.GetString("kind"),
				"recipient":       r.GetString("recipient"),
				"subject":         r.GetString("subject"),
				"status":          r.GetString("status"),
				"attempts":        r.GetInt("attempts"),
				"last_error":      r.GetString("last_error"),
				"next_attempt_at": r.GetString("next_attempt_at"),
				"created":         r.GetString("created"),
				"updated":         r.GetString("updated"),
			})
		}
		res := paginateSlice(items, page, size)
		res["counts"] = countOutboxByStatus(app)
		return response.OK(e, res)
	}).BindFunc(requireAdmin)

	se.Router.POST("/api/klearvoy/admin/mail/outbox/{id}/retry", func(e *core.RequestEvent) error {
		id := e.Request.PathValue("id")
		rec, err := app.FindRecordById("email_outbox", id)
		if err != nil || rec == nil {
			return response.Fail(e, 404, "NOT_FOUND", "邮件队列记录不存在")
		}
		if rec.GetString("status") == "SENT" {
			return response.Fail(e, 400, "VALIDATION_ERROR", "已发送邮件不支持重投")
		}
		rec.Set("status", "PENDING")
		rec.Set("attempts", 0)
		rec.Set("last_error", "")
		rec.Set("next_attempt_at", time.Now().UTC())
		if err := app.Save(rec); err != nil {
			return mapAdminSaveErr(e, err)
		}
		opID, opName := actorInfo(e)
		audit.LogAction(app, opID, opName, "UPDATE", "email_outbox", id, rec.GetString("recipient"), "manual retry", e.RealIP())
		return response.OK(e, map[string]any{"id": id, "status": "PENDING"})
	}).BindFunc(requireAdmin)

	se.Router.POST("/api/klearvoy/admin/mail/outbox/retry-failed", func(e *core.RequestEvent) error {
		recs, err := app.FindRecordsByFilter("email_outbox", "status = 'FAILED'", "", 0, 0)
		if err != nil {
			return response.Fail(e, 500, "INTERNAL_ERROR", err.Error())
		}
		now := time.Now().UTC()
		retried := 0
		failed := 0
		for _, rec := range recs {
			rec.Set("status", "PENDING")
			rec.Set("attempts", 0)
			rec.Set("last_error", "")
			rec.Set("next_attempt_at", now)
			if err := app.Save(rec); err != nil {
				failed++
				continue
			}
			retried++
		}
		opID, opName := actorInfo(e)
		audit.LogAction(app, opID, opName, "UPDATE", "email_outbox", "", fmt.Sprintf("%d failed", retried), "retry all failed", e.RealIP())
		return response.OK(e, map[string]any{"retried": retried, "failed": failed})
	}).BindFunc(requireAdmin)
}
