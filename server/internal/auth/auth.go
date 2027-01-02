package auth

import (
	"errors"
	"fmt"
	"net/http"
	"net/mail"
	"net/url"
	"os"
	"strings"
	"unicode/utf8"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/core"
	"golang.org/x/crypto/bcrypt"
	"klearvoy-server/internal/audit"
	"klearvoy-server/internal/response"
	"klearvoy-server/internal/settings"
	"klearvoy-server/internal/workflow"
)

var dummyBcryptHash []byte

func init() {
	h, err := bcrypt.GenerateFromPassword([]byte("klearvoy-dummy-timing-guard"), bcrypt.DefaultCost)
	if err == nil {
		dummyBcryptHash = h
	}
}

func isValidEmail(raw string) bool {
	if raw == "" || len(raw) > 255 {
		return false
	}
	addr, err := mail.ParseAddress(raw)
	if err != nil || addr.Address != raw {
		return false
	}
	at := strings.LastIndex(raw, "@")
	return at > 0 && strings.Contains(raw[at+1:], ".")
}

const AuthCookieName = "kv_auth"

func shouldUseSecureCookie(e *core.RequestEvent) bool {
	if strings.EqualFold(os.Getenv("KLEARVOY_COOKIE_SECURE"), "true") {
		return true
	}
	if strings.EqualFold(os.Getenv("KLEARVOY_COOKIE_SECURE"), "false") {
		return false
	}
	if e.Request.TLS != nil {
		return true
	}
	return strings.EqualFold(e.Request.Header.Get("X-Forwarded-Proto"), "https")
}

func setAuthCookie(e *core.RequestEvent, token string) {
	e.SetCookie(&http.Cookie{
		Name:     AuthCookieName,
		Value:    token,
		Path:     "/",
		HttpOnly: true,
		Secure:   shouldUseSecureCookie(e),
		SameSite: http.SameSiteLaxMode,
		MaxAge:   60 * 60 * 24 * 7,
	})
}

func clearAuthCookie(e *core.RequestEvent) {
	e.SetCookie(&http.Cookie{
		Name:     AuthCookieName,
		Value:    "",
		Path:     "/",
		HttpOnly: true,
		Secure:   shouldUseSecureCookie(e),
		SameSite: http.SameSiteLaxMode,
		MaxAge:   -1,
	})
}

func safeUserDTO(u *core.Record) map[string]any {
	return map[string]any{
		"id":             u.Id,
		"email":          u.GetString("email"),
		"name":           u.GetString("name"),
		"phone":          u.GetString("phone"),
		"company":        u.GetString("company"),
		"country":        u.GetString("country"),
		"position":       u.GetString("position"),
		"source_channel": u.GetString("source_channel"),
		"role":           u.GetString("role"),
		"enabled":        u.GetBool("enabled"),
	}
}

func superuserDTO(su *core.Record) map[string]any {
	email := su.GetString("email")
	return map[string]any{
		"id":      su.Id,
		"email":   email,
		"name":    email,
		"role":    "ADMIN",
		"enabled": true,
	}
}

func countEnabledAdmins(app core.App) (int, error) {
	records, err := app.FindRecordsByFilter(
		"users",
		"role = 'ADMIN' && enabled = true",
		"",
		0,
		0,
		dbx.Params{},
	)
	if err != nil {
		return 0, err
	}
	return len(records), nil
}

// RegisterHooks enforces the last-enabled-admin protection invariant inside the DB transaction.
func RegisterHooks(app core.App) {
	checkLastAdmin := func(e *core.RecordEvent, isDelete bool) error {
		// Always read the persisted DB row before execution rather than trusting
		// Record.Original(), which can hold stale pre-save values when a caller
		// reuses the same *core.Record pointer across multiple app.Save calls.
		orig, err := e.App.FindRecordById("users", e.Record.Id)
		if err != nil || orig == nil {
			return e.Next()
		}
		wasEnabledAdmin := orig.GetString("role") == "ADMIN" && orig.GetBool("enabled")
		if !wasEnabledAdmin {
			return e.Next()
		}
		willRemainEnabledAdmin := !isDelete && e.Record.GetString("role") == "ADMIN" && e.Record.GetBool("enabled")
		if willRemainEnabledAdmin {
			return e.Next()
		}
		count, err := countEnabledAdmins(e.App)
		if err != nil {
			return err
		}
		if count <= 1 {
			return fmt.Errorf("LAST_ADMIN_PROTECTED: cannot disable, demote, or delete the last enabled admin")
		}
		return e.Next()
	}

	app.OnRecordUpdateExecute("users").BindFunc(func(e *core.RecordEvent) error {
		return checkLastAdmin(e, false)
	})
	app.OnRecordDeleteExecute("users").BindFunc(func(e *core.RecordEvent) error {
		return checkLastAdmin(e, true)
	})

	// Protect sensitive media_files downloads via short-lived PocketBase file tokens.
	app.OnFileDownloadRequest("media_files").BindFunc(func(e *core.FileDownloadRequestEvent) error {
		if e.Record == nil || !e.Record.GetBool("sensitive") {
			return e.Next()
		}
		token := strings.TrimSpace(e.Request.URL.Query().Get("token"))
		if token == "" {
			return e.ForbiddenError("Authentication required to download this file", nil)
		}
		authRec, err := e.App.FindAuthRecordByToken(token, core.TokenTypeFile)
		if err != nil || authRec == nil {
			return e.ForbiddenError("Invalid or expired download token", nil)
		}
		if authRec.Collection().Name == "users" && !authRec.GetBool("enabled") {
			return e.ForbiddenError("Account disabled", nil)
		}
		return e.Next()
	})

	// Disable unauthenticated built-in password reset requests (resets are admin-managed).
	app.OnRecordRequestPasswordResetRequest("users").BindFunc(func(e *core.RecordRequestPasswordResetRequestEvent) error {
		return e.ForbiddenError("Password reset is managed by administrators", nil)
	})
}

func extractToken(e *core.RequestEvent) (token string, source string) {
	// Prefer explicit Authorization: Bearer over browser cookies so a dummy Bearer
	// header can never bypass cookie CSRF checks while still authenticating via cookie.
	authz := strings.TrimSpace(e.Request.Header.Get("Authorization"))
	if strings.HasPrefix(strings.ToLower(authz), "bearer ") {
		if tok := strings.TrimSpace(authz[7:]); tok != "" {
			return tok, "bearer"
		}
	}
	if c, err := e.Request.Cookie(AuthCookieName); err == nil && strings.TrimSpace(c.Value) != "" {
		return strings.TrimSpace(c.Value), "cookie"
	}
	return "", ""
}

// ResolveAuthRecord returns the authenticated user or superuser from Bearer header, HttpOnly cookie, or PocketBase event.Auth.
func ResolveAuthRecord(app core.App, e *core.RequestEvent) *core.Record {
	if e.Auth != nil {
		return e.Auth
	}
	token, _ := extractToken(e)
	if token == "" {
		return nil
	}
	rec, err := app.FindAuthRecordByToken(token, core.TokenTypeAuth)
	if err != nil || rec == nil {
		return nil
	}
	return rec
}

func IsAdminRecord(rec *core.Record) bool {
	if rec == nil {
		return false
	}
	if rec.Collection().Name == core.CollectionNameSuperusers {
		return true
	}
	return rec.Collection().Name == "users" && rec.GetString("role") == "ADMIN" && rec.GetBool("enabled")
}

// ValidateCookieCSRF enforces fail-closed CSRF protection on unsafe requests
// authenticated via browser cookies (explicit Authorization: Bearer calls bypass it).
// Returns a non-nil error describing the rejection; callers must write the 403 response and stop.
func ValidateCookieCSRF(e *core.RequestEvent) error {
	method := strings.ToUpper(e.Request.Method)
	if method == http.MethodGet || method == http.MethodHead || method == http.MethodOptions {
		return nil
	}
	_, tokenSource := extractToken(e)
	if tokenSource == "bearer" {
		return nil
	}

	sfs := strings.ToLower(strings.TrimSpace(e.Request.Header.Get("Sec-Fetch-Site")))
	if sfs != "" && sfs != "same-origin" && sfs != "none" {
		return errors.New("cross-site request blocked")
	}

	allowedHosts := map[string]bool{}
	if reqHost := strings.ToLower(strings.TrimSpace(e.Request.Host)); reqHost != "" {
		allowedHosts[reqHost] = true
	}
	addAllowed := func(raw string) {
		raw = strings.TrimSpace(raw)
		if raw == "" {
			return
		}
		if u, err := url.Parse(raw); err == nil && u.Host != "" {
			allowedHosts[strings.ToLower(u.Host)] = true
			return
		}
		if !strings.Contains(raw, "/") {
			allowedHosts[strings.ToLower(raw)] = true
		}
	}
	addAllowed(os.Getenv("PUBLIC_SITE_URL"))
	for _, entry := range strings.Split(os.Getenv("KLEARVOY_ALLOWED_ORIGINS"), ",") {
		addAllowed(entry)
	}

	isHTTPS := e.Request.TLS != nil || strings.EqualFold(strings.TrimSpace(e.Request.Header.Get("X-Forwarded-Proto")), "https")
	if origin := strings.TrimSpace(e.Request.Header.Get("Origin")); origin != "" {
		if strings.EqualFold(origin, "null") {
			return errors.New("invalid request origin")
		}
		u, err := url.Parse(origin)
		if err != nil || (u.Scheme != "http" && u.Scheme != "https") || !allowedHosts[strings.ToLower(u.Host)] {
			return errors.New("request origin not allowed")
		}
		if isHTTPS && u.Scheme != "https" {
			return errors.New("insecure request origin")
		}
		return nil
	}

	if referer := strings.TrimSpace(e.Request.Header.Get("Referer")); referer != "" {
		u, err := url.Parse(referer)
		if err != nil || (u.Scheme != "http" && u.Scheme != "https") || !allowedHosts[strings.ToLower(u.Host)] {
			return errors.New("request referer not allowed")
		}
		if isHTTPS && u.Scheme != "https" {
			return errors.New("insecure request referer")
		}
		return nil
	}

	// Fail closed: cookie-authenticated unsafe requests must carry same-origin browser metadata.
	if tokenSource == "cookie" && sfs != "same-origin" {
		return errors.New("missing origin header for cookie request")
	}
	return nil
}

func RequireAdmin(app core.App) func(*core.RequestEvent) error {
	return func(e *core.RequestEvent) error {
		e.Response.Header().Set("Cache-Control", "no-store, private")
		if err := ValidateCookieCSRF(e); err != nil {
			return response.Fail(e, http.StatusForbidden, "CSRF_BLOCKED", err.Error())
		}
		rec := ResolveAuthRecord(app, e)
		if rec == nil {
			return response.Fail(e, http.StatusUnauthorized, "UNAUTHORIZED", "Authentication required")
		}
		if !IsAdminRecord(rec) {
			return response.Fail(e, http.StatusForbidden, "ACCESS_DENIED", "Admin privileges required")
		}
		e.Auth = rec
		return e.Next()
	}
}

type registerPayload struct {
	Email         string `json:"email"`
	Password      string `json:"password"`
	Name          string `json:"name"`
	Phone         string `json:"phone"`
	Company       string `json:"company"`
	Country       string `json:"country"`
	Position      string `json:"position"`
	SourceChannel string `json:"source_channel"`
}

type loginPayload struct {
	Email    string `json:"email"`
	Password string `json:"password"`
}

func RegisterRoutes(app core.App, se *core.ServeEvent) {
	se.Router.POST("/api/klearvoy/auth/register", func(e *core.RequestEvent) error {
		var body registerPayload
		if err := e.BindBody(&body); err != nil {
			return response.Fail(e, http.StatusBadRequest, "VALIDATION_ERROR", "Invalid request body")
		}
		email := strings.ToLower(strings.TrimSpace(body.Email))
		name := strings.TrimSpace(body.Name)
		if !isValidEmail(email) {
			return response.Fail(e, http.StatusBadRequest, "EMAIL_INVALID", "Valid email is required")
		}
		if name == "" || utf8.RuneCountInString(name) > 100 {
			return response.Fail(e, http.StatusBadRequest, "NAME_REQUIRED", "Name is required (max 100 chars)")
		}
		if len(body.Password) < 12 {
			return response.Fail(e, http.StatusBadRequest, "PASSWORD_TOO_SHORT", "Password must be at least 12 characters")
		}
		if len(body.Password) > 72 {
			return response.Fail(e, http.StatusBadRequest, "PASSWORD_TOO_LONG", "Password must be at most 72 UTF-8 bytes")
		}

		usersCol, err := app.FindCollectionByNameOrId("users")
		if err != nil {
			return response.Fail(e, http.StatusInternalServerError, "INTERNAL_ERROR", "Users collection missing")
		}
		if existing, err := app.FindAuthRecordByEmail(usersCol, email); err == nil && existing != nil {
			return response.Fail(e, http.StatusConflict, "EMAIL_ALREADY_EXISTS", "This email is already registered")
		}

		approvalRequired := settings.GetBool(app, "registration_approval", true)
		rec := core.NewRecord(usersCol)
		rec.Set("email", email)
		rec.Set("name", name)
		rec.Set("phone", strings.TrimSpace(body.Phone))
		rec.Set("company", strings.TrimSpace(body.Company))
		rec.Set("country", strings.TrimSpace(body.Country))
		rec.Set("position", strings.TrimSpace(body.Position))
		rec.Set("source_channel", strings.TrimSpace(body.SourceChannel))
		rec.Set("role", "USER")
		rec.Set("enabled", !approvalRequired)
		rec.SetPassword(body.Password)

		if err := app.Save(rec); err != nil {
			if strings.Contains(strings.ToLower(err.Error()), "unique") {
				return response.Fail(e, http.StatusConflict, "EMAIL_ALREADY_EXISTS", "This email is already registered")
			}
			return response.Fail(e, http.StatusBadRequest, "VALIDATION_ERROR", "Unable to create account with provided details")
		}

		// Post-commit non-fatal notification
		if approvalRequired {
			workflow.EnqueueNewUserNotification(app, rec)
		}

		return response.Created(e, map[string]any{
			"user":             safeUserDTO(rec),
			"approvalRequired": approvalRequired,
		})
	})

	se.Router.POST("/api/klearvoy/auth/login", func(e *core.RequestEvent) error {
		e.Response.Header().Set("Cache-Control", "no-store, private")
		if err := ValidateCookieCSRF(e); err != nil {
			return response.Fail(e, http.StatusForbidden, "CSRF_BLOCKED", err.Error())
		}
		var body loginPayload
		if err := e.BindBody(&body); err != nil {
			return response.Fail(e, http.StatusBadRequest, "VALIDATION_ERROR", "Invalid request body")
		}
		email := strings.ToLower(strings.TrimSpace(body.Email))
		if email == "" || body.Password == "" {
			return response.Fail(e, http.StatusBadRequest, "VALIDATION_ERROR", "Email and password are required")
		}

		usersCol, err := app.FindCollectionByNameOrId("users")
		if err != nil {
			return response.Fail(e, http.StatusInternalServerError, "INTERNAL_ERROR", "Users collection missing")
		}
		passwordChecked := false
		if rec, uErr := app.FindAuthRecordByEmail(usersCol, email); uErr == nil && rec != nil {
			passwordChecked = true
			if rec.ValidatePassword(body.Password) {
				if !rec.GetBool("enabled") {
					return response.Fail(e, http.StatusForbidden, "ACCOUNT_DISABLED", "Account pending review, please wait for admin approval")
				}
				token, err := rec.NewAuthToken()
				if err != nil {
					return response.Fail(e, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to issue session token")
				}
				setAuthCookie(e, token)
				audit.LogAction(app, rec.Id, rec.GetString("name"), "LOGIN", "users", rec.Id, rec.GetString("email"), "login", e.RealIP())

				// Invariant: NEVER include accessToken in JSON response body
				return response.OK(e, map[string]any{
					"user": safeUserDTO(rec),
				})
			}
		}

		if !passwordChecked {
			if superCol, sErr := app.FindCollectionByNameOrId(core.CollectionNameSuperusers); sErr == nil {
				if su, sErr := app.FindAuthRecordByEmail(superCol, email); sErr == nil && su != nil {
					passwordChecked = true
					if su.ValidatePassword(body.Password) {
						token, err := su.NewAuthToken()
						if err != nil {
							return response.Fail(e, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to issue session token")
						}
						setAuthCookie(e, token)
						audit.LogAction(app, su.Id, su.GetString("email"), "LOGIN", core.CollectionNameSuperusers, su.Id, su.GetString("email"), "superuser login", e.RealIP())

						// Invariant: NEVER include accessToken in JSON response body
						return response.OK(e, map[string]any{
							"user": superuserDTO(su),
						})
					}
				}
			}
		}

		if !passwordChecked && len(dummyBcryptHash) > 0 {
			_ = bcrypt.CompareHashAndPassword(dummyBcryptHash, []byte(body.Password))
		}
		return response.Fail(e, http.StatusUnauthorized, "INVALID_CREDENTIALS", "Invalid email or password")
	})

	se.Router.POST("/api/klearvoy/auth/logout", func(e *core.RequestEvent) error {
		e.Response.Header().Set("Cache-Control", "no-store, private")
		if err := ValidateCookieCSRF(e); err != nil {
			return response.Fail(e, http.StatusForbidden, "CSRF_BLOCKED", err.Error())
		}
		// Idempotent: always clear cookie and return 200 even if unauthenticated/expired
		if rec := ResolveAuthRecord(app, e); rec != nil && (rec.Collection().Name == "users" || rec.Collection().Name == core.CollectionNameSuperusers) {
			rec.RefreshTokenKey()
			_ = app.Save(rec)
		}
		clearAuthCookie(e)
		return response.OK(e, map[string]any{"loggedOut": true})
	})

	se.Router.GET("/api/klearvoy/auth/me", func(e *core.RequestEvent) error {
		e.Response.Header().Set("Cache-Control", "no-store, private")
		optional := e.Request.URL.Query().Get("optional") == "1"
		rec := ResolveAuthRecord(app, e)
		if rec == nil {
			if optional {
				return response.OK(e, map[string]any{"authenticated": false, "user": nil})
			}
			return response.Fail(e, http.StatusUnauthorized, "UNAUTHORIZED", "Authentication required")
		}
		if rec.Collection().Name == "users" && !rec.GetBool("enabled") {
			if optional {
				return response.OK(e, map[string]any{"authenticated": false, "user": nil})
			}
			return response.Fail(e, http.StatusForbidden, "ACCOUNT_DISABLED", "Account disabled")
		}
		if rec.Collection().Name == core.CollectionNameSuperusers {
			return response.OK(e, map[string]any{
				"authenticated": true,
				"user":          superuserDTO(rec),
			})
		}
		return response.OK(e, map[string]any{
			"authenticated": true,
			"user":          safeUserDTO(rec),
		})
	})

	se.Router.GET("/api/klearvoy/files/{id}/download-url", func(e *core.RequestEvent) error {
		e.Response.Header().Set("Cache-Control", "no-store, private")
		id := e.Request.PathValue("id")
		rec, err := app.FindRecordById("media_files", id)
		if err != nil || rec == nil {
			return response.Fail(e, http.StatusNotFound, "NOT_FOUND", "File not found")
		}
		sensitive := rec.GetBool("sensitive")
		var user *core.Record
		if sensitive {
			user = ResolveAuthRecord(app, e)
			if user == nil {
				return response.Fail(e, http.StatusUnauthorized, "UNAUTHORIZED", "Please sign in to download this file")
			}
			if user.Collection().Name == "users" && !user.GetBool("enabled") {
				return response.Fail(e, http.StatusForbidden, "ACCOUNT_DISABLED", "Account disabled")
			}
		}

		downloadURL := strings.TrimSpace(rec.GetString("legacy_url"))
		if downloadURL == "" {
			filename := rec.GetString("file")
			if filename == "" {
				return response.Fail(e, http.StatusNotFound, "NOT_FOUND", "File payload unavailable")
			}
			downloadURL = fmt.Sprintf("/api/files/%s/%s/%s", rec.Collection().Id, rec.Id, filename)
			if sensitive {
				ft, ftErr := user.NewFileToken()
				if ftErr != nil || ft == "" {
					return response.Fail(e, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to issue download token")
				}
				downloadURL = downloadURL + "?token=" + ft
			}
		}

		return response.OK(e, map[string]any{
			"url":       downloadURL,
			"filename":  rec.GetString("original_name"),
			"sensitive": sensitive,
		})
	})
}
