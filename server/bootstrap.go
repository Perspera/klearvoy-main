package main

import (
	"bufio"
	"fmt"
	"os"
	"strconv"
	"strings"

	"github.com/pocketbase/pocketbase/core"
	"github.com/spf13/cobra"
)

func parseEnvFile(path string) (map[string]string, error) {
	out := map[string]string{}
	if strings.TrimSpace(path) == "" {
		return out, nil
	}
	f, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer f.Close()

	sc := bufio.NewScanner(f)
	for sc.Scan() {
		line := strings.TrimSpace(sc.Text())
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		k, v, ok := strings.Cut(line, "=")
		if !ok {
			continue
		}
		k = strings.TrimSpace(k)
		v = strings.TrimSpace(v)
		if len(v) >= 2 && ((v[0] == '"' && v[len(v)-1] == '"') || (v[0] == '\'' && v[len(v)-1] == '\'')) {
			v = v[1 : len(v)-1]
		}
		out[k] = v
	}
	return out, sc.Err()
}

func normalizeOSSEndpoint(raw string) (endpointURL string, region string) {
	clean := strings.TrimSpace(raw)
	clean = strings.TrimPrefix(clean, "https://")
	clean = strings.TrimPrefix(clean, "http://")
	clean = strings.TrimRight(clean, "/")
	if clean == "" {
		return "", ""
	}
	host := strings.Split(clean, "/")[0]
	region = strings.Split(host, ".")[0]
	return "https://" + clean, region
}

func upsertSetting(app core.App, key, value, group, label, desc string) error {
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

func newBootstrapConfigCmd(app core.App) *cobra.Command {
	var envFile string
	var translationEnvFile string
	var mailEnvFile string

	cmd := &cobra.Command{
		Use:   "bootstrap-config",
		Short: "Configure PocketBase S3/OSS storage, daily backups, translation, and SMTP settings from env files",
		RunE: func(cmd *cobra.Command, args []string) error {
			if err := app.Bootstrap(); err != nil {
				return err
			}
			envMap, err := parseEnvFile(envFile)
			if err != nil {
				return fmt.Errorf("read env-file: %w", err)
			}

			endpointURL, region := normalizeOSSEndpoint(envMap["OSS_ENDPOINT"])
			bucket := envMap["OSS_BUCKET_NAME"]
			privBucket := envMap["OSS_PRIVATE_BUCKET_NAME"]
			if privBucket == "" {
				privBucket = bucket
			}
			ak := envMap["OSS_ACCESS_KEY_ID"]
			sk := envMap["OSS_ACCESS_KEY_SECRET"]

			s := app.Settings()
			if endpointURL != "" && bucket != "" && ak != "" && sk != "" {
				s.S3.Enabled = true
				s.S3.Bucket = bucket
				s.S3.Region = region
				s.S3.Endpoint = endpointURL
				s.S3.AccessKey = ak
				s.S3.Secret = sk
				s.S3.ForcePathStyle = false

				s.Backups.Cron = "0 2 * * *"
				s.Backups.CronMaxKeep = 30
				s.Backups.S3.Enabled = true
				s.Backups.S3.Bucket = privBucket
				s.Backups.S3.Region = region
				s.Backups.S3.Endpoint = endpointURL
				s.Backups.S3.AccessKey = ak
				s.Backups.S3.Secret = sk
				s.Backups.S3.ForcePathStyle = false

				if err := app.Save(s); err != nil {
					return fmt.Errorf("save settings: %w", err)
				}
				fmt.Printf("S3 enabled: bucket=%s region=%s endpoint=%s\n", bucket, region, endpointURL)
				fmt.Printf("Backups configured: cron=%q maxKeep=%d s3_bucket=%s\n", s.Backups.Cron, s.Backups.CronMaxKeep, privBucket)
			} else {
				fmt.Println("S3/Backups skipped: OSS variables incomplete in env-file")
			}

			trCount := 0
			if strings.TrimSpace(translationEnvFile) != "" {
				if _, statErr := os.Stat(translationEnvFile); statErr == nil {
					trMap, err := parseEnvFile(translationEnvFile)
					if err != nil {
						return fmt.Errorf("read translation-env-file: %w", err)
					}
					specs := [][3]string{
						{"TRANSLATION_ENABLED", "AI Translation Enabled", "Enable OpenAI-compatible machine translation"},
						{"TRANSLATION_BASE_URL", "Translation Base URL", "Public HTTPS OpenAI-compatible endpoint URL"},
						{"TRANSLATION_MODEL", "Translation Model", "Model name for translation requests"},
						{"TRANSLATION_API_KEY", "Translation API Key", "Secret API key (masked in admin responses)"},
					}
					for _, sp := range specs {
						if val, ok := trMap[sp[0]]; ok && strings.TrimSpace(val) != "" {
							if err := upsertSetting(app, sp[0], val, "TRANSLATION", sp[1], sp[2]); err != nil {
								return fmt.Errorf("upsert %s: %w", sp[0], err)
							}
							trCount++
						}
					}
					fmt.Printf("Translation settings synced: %d keys updated\n", trCount)
				} else {
					fmt.Println("Translation env file not found; skipped")
				}
			}

			if strings.TrimSpace(mailEnvFile) != "" {
				if _, statErr := os.Stat(mailEnvFile); statErr == nil {
					mailMap, err := parseEnvFile(mailEnvFile)
					if err != nil {
						return fmt.Errorf("read mail-env-file: %w", err)
					}
					host := strings.TrimSpace(mailMap["MAIL_HOST"])
					enabledRaw := strings.ToLower(strings.TrimSpace(mailMap["MAIL_ENABLED"]))
					mailEnabled := enabledRaw == "true" || enabledRaw == "1" || enabledRaw == "yes"
					if host != "" {
						port := 587
						if pStr := strings.TrimSpace(mailMap["MAIL_PORT"]); pStr != "" {
							if parsed, pErr := strconv.Atoi(pStr); pErr == nil && parsed >= 1 && parsed <= 65535 {
								port = parsed
							}
						}
						implicitTLS := strings.ToLower(strings.TrimSpace(mailMap["MAIL_IMPLICIT_TLS"]))
						tlsEnabled := port == 465 || implicitTLS == "true" || implicitTLS == "1" || implicitTLS == "yes"
						fromAddr := strings.TrimSpace(mailMap["MAIL_FROM"])
						fromName := strings.TrimSpace(mailMap["MAIL_FROM_NAME"])
						if fromName == "" {
							fromName = "Klearvoy"
						}
						s := app.Settings()
						s.SMTP.Enabled = mailEnabled
						s.SMTP.Host = host
						s.SMTP.Port = port
						s.SMTP.Username = strings.TrimSpace(mailMap["MAIL_USERNAME"])
						if pw, ok := mailMap["MAIL_PASSWORD"]; ok && strings.TrimSpace(pw) != "" {
							s.SMTP.Password = pw
						}
						s.SMTP.TLS = tlsEnabled
						if fromAddr != "" {
							s.Meta.SenderAddress = fromAddr
						}
						s.Meta.SenderName = fromName
						if err := app.Save(s); err != nil {
							return fmt.Errorf("save smtp settings: %w", err)
						}
						fmt.Printf("SMTP configured: enabled=%t host=%s port=%d tls=%t\n", s.SMTP.Enabled, host, port, tlsEnabled)
					} else {
						fmt.Println("SMTP skipped: MAIL_HOST empty in mail-env-file")
					}
					mVal := "false"
					if mailEnabled {
						mVal = "true"
					}
					if err := upsertSetting(app, "MAIL_ENABLED", mVal, "MAIL", "Approval Mail Enabled", "Enable async email_outbox dispatching via PocketBase SMTP"); err != nil {
						return fmt.Errorf("upsert MAIL_ENABLED: %w", err)
					}
					if recips, ok := mailMap["MAIL_ADMIN_RECIPIENTS"]; ok {
						if err := upsertSetting(app, "MAIL_ADMIN_RECIPIENTS", strings.TrimSpace(recips), "MAIL", "Admin Mail Recipients", "Comma-separated recipient emails for new buyer registrations"); err != nil {
							return fmt.Errorf("upsert MAIL_ADMIN_RECIPIENTS: %w", err)
						}
					}
				} else {
					fmt.Println("Mail env file not found; skipped")
				}
			}
			return nil
		},
	}
	cmd.Flags().StringVar(&envFile, "env-file", "", "Path to legacy /etc/klearvoy/env file")
	cmd.Flags().StringVar(&translationEnvFile, "translation-env-file", "", "Path to /opt/klearvoy/config/translation.env file")
	cmd.Flags().StringVar(&mailEnvFile, "mail-env-file", "", "Path to /opt/klearvoy/config/mail.env file")
	return cmd
}
