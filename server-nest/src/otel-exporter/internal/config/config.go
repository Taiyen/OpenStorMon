// Package config reads the exporter's runtime settings from the environment.
//
// The variable names follow what microservices.service.ts already passes to the
// other Go services: APP_TOKEN, DB_* and SSL_CRT_PATH. DB_PASSWORD arrives
// already decrypted, since the value in .env is AES encrypted with the app
// secret and only the Node side can read it.
package config

import (
	"fmt"
	"net/url"
	"os"
	"strconv"
	"time"
)

type Config struct {
	DSN                  string
	ControlPlaneURL      string
	Token                string
	CACertPath           string
	Lag                  time.Duration
	BatchRows            int
	InsecureDestinations bool
	DryRun               bool
}

func Load() (Config, error) {
	c := Config{
		DSN:                  dsn(),
		ControlPlaneURL:      controlPlaneURL(),
		Token:                env("APP_TOKEN", ""),
		CACertPath:           env("SSL_CRT_PATH", ""),
		Lag:                  duration("OTEL_EXPORTER_LAG", 3*time.Minute),
		BatchRows:            integer("OTEL_EXPORTER_BATCH_ROWS", 5000),
		InsecureDestinations: env("OTEL_EXPORTER_INSECURE_DESTINATIONS", "false") == "true",
		DryRun:               env("OTEL_EXPORTER_DRY_RUN", "false") == "true",
	}

	if c.DSN == "" {
		return c, fmt.Errorf("database connection is not configured (DB_HOST/DB_DATABASE, or OTEL_EXPORTER_DSN)")
	}
	if c.Token == "" && !c.DryRun {
		return c, fmt.Errorf("APP_TOKEN is required")
	}
	return c, nil
}

func dsn() string {

	host := env("DB_HOST", "")
	database := env("DB_DATABASE", "")
	if host == "" || database == "" {
		return ""
	}

	return fmt.Sprintf("postgres://%s:%s@%s:%s/%s",
		url.QueryEscape(env("DB_USERNAME", "postgres")),
		url.QueryEscape(env("DB_PASSWORD", "")),
		host,
		env("DB_PORT", "5432"),
		database,
	)
}

func controlPlaneURL() string {
	if explicit := os.Getenv("OTEL_EXPORTER_CONTROL_PLANE"); explicit != "" {
		return explicit
	}
	return "https://127.0.0.1:" + env("APP_PORT", "443")
}

func env(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}

func integer(key string, fallback int) int {
	if v, err := strconv.Atoi(os.Getenv(key)); err == nil && v > 0 {
		return v
	}
	return fallback
}

func duration(key string, fallback time.Duration) time.Duration {
	if v, err := time.ParseDuration(os.Getenv(key)); err == nil && v >= 0 {
		return v
	}
	return fallback
}
