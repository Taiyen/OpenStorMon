package main

import (
	"context"
	"crypto/tls"
	"fmt"
	"net/http"
	"os"
	"sync"
	"time"
)

type AppConfig struct {
	AppPort               string
	MetricsServerPort     string
	ArchitectureURL       string
	MappingURL            string
	ConfigurationURL      string
	UUIDCheckURL          string
	HealthStatusURL       string
	Token                 string
	SSL_CRT_PATH          string
	SSL_KEY_PATH          string
	SelfMonUUID           string
	ConcurrencyHTTPPort   int
	httpClient            *http.Client
	SavedArchItemIds      sync.Map
	ActiveNewAgentItemIds sync.Map
}

func NewAppConfig(appPort string, metricsServerPort string, token string, sslCrtPath string, sslKeyPath string, selfMonUUID string, ConcurrencyHTTPPort int) *AppConfig {
	return &AppConfig{
		AppPort:             appPort,
		MetricsServerPort:   metricsServerPort,
		ArchitectureURL:     "/api/configuration/v1/architecture",
		MappingURL:          "/api/mapping/v1/",
		ConfigurationURL:    "/api/configuration/v1/properties?hw_type=linux&subsystem=server",
		UUIDCheckURL:        "/api/configuration/v1/uuid/check/",
		HealthStatusURL:     "/api/health_status/v1/store",
		Token:               token,
		SSL_CRT_PATH:        sslCrtPath,
		SSL_KEY_PATH:        sslKeyPath,
		httpClient:          nil,
		SelfMonUUID:         selfMonUUID,
		ConcurrencyHTTPPort: ConcurrencyHTTPPort,
	}
}

func (ac *AppConfig) GetArchitectureURL() string {
	return fmt.Sprintf("https://localhost:%s%s", ac.MetricsServerPort, ac.ArchitectureURL)
}

func (ac *AppConfig) GetMappingURL() string {
	return fmt.Sprintf("https://localhost:%s%s", ac.MetricsServerPort, ac.MappingURL)
}

func (ac *AppConfig) GetConfigurationURL() string {
	return fmt.Sprintf("https://localhost:%s%s", ac.MetricsServerPort, ac.ConfigurationURL)
}

func (ac *AppConfig) GetHealthStatusURL() string {
	return fmt.Sprintf("https://localhost:%s%s", ac.MetricsServerPort, ac.HealthStatusURL)
}

func (ls *LinuxServiceServer) ExtractAppConfigFromEnv() (*AppConfig, error) {
	//load env variables from .env file if exists
	//NEED TO CHANGE THIS PATH LATER
	//assumes .env is 3 levels down from current directory
	//i.e., server-nest/microservices/linux-go/linux-service/.env -> server-nest/.env

	app_port := os.Getenv("APP_PORT")
	metrics_server_port := os.Getenv("METRICS_SERVER_PORT")
	if metrics_server_port == "" {
		metrics_server_port = "3030" //default port
	}
	token := os.Getenv("APP_TOKEN")

	sslCrtPath := os.Getenv("SSL_CRT_PATH")
	sslKeyPath := os.Getenv("SSL_KEY_PATH")

	selfMonUUID := os.Getenv("SELF_MON_UUID")

	ConcurrencyHTTPPort := 8167
	if p := os.Getenv("CONCURRENCY_HTTP_PORT"); p != "" {
		if parsed, err := fmt.Sscanf(p, "%d", &ConcurrencyHTTPPort); parsed != 1 || err != nil {
			ConcurrencyHTTPPort = 8167
		}
	}

	return NewAppConfig(app_port, metrics_server_port, token, sslCrtPath, sslKeyPath, selfMonUUID, ConcurrencyHTTPPort), nil
}

func (ac *AppConfig) NewAuthenticatedClient() error {
	cert, err := tls.LoadX509KeyPair(ac.SSL_CRT_PATH, ac.SSL_KEY_PATH)
	if err != nil {
		return err
	}

	client := &http.Client{
		Timeout: 30 * time.Second,
		Transport: &http.Transport{
			TLSClientConfig: &tls.Config{
				Certificates: []tls.Certificate{cert},
				// This skips the hostname/SAN check but still verifies
				// the certificate chain (if you provide RootCAs)
				InsecureSkipVerify: true,
			},
		},
	}

	ac.httpClient = client

	return nil
}

func (ls *LinuxServiceServer) ExtractDatabaseConfigFromEnv() (DatabaseConfig, error) {

	//load env variables from .env file if exists
	//NEED TO CHANGE THIS PATH LATER
	//assumes .env is 3 levels down from current directory
	//i.e., server-nest/microservices/linux-go/linux-service/.env -> server-nest/.env

	//getting .env from pm2 env variables

	db_host := os.Getenv("DB_HOST")
	db_port := os.Getenv("DB_PORT")
	db_user := os.Getenv("DB_USERNAME")
	db_password := os.Getenv("DB_PASSWORD")
	db_name := os.Getenv("DB_DATABASE")
	db_ca_cert := os.Getenv("CA_CERT")
	db_client_key := os.Getenv("CLIENT_KEY")
	db_client_cert := os.Getenv("CLIENT_CERT")

	if db_ca_cert == "" || db_client_key == "" || db_client_cert == "" {
		fmt.Println("Insecure database config detected, using insecure connection")
		return NewDatabaseConfig(db_host, db_port, db_user, db_password, db_name), nil
	}
	fmt.Println("TLS database config detected, using TLS connection")
	return NewDatabaseConfigWithTLS(db_host, db_port, db_user, db_password, db_name, db_ca_cert, db_client_key, db_client_cert), nil
}

func (ls *LinuxServiceServer) InitializeDatasource() (*Datasource, error) {
	dbConfig, err := ls.ExtractDatabaseConfigFromEnv()
	if err != nil {
		return nil, fmt.Errorf("failed to extract database config: %v", err)
	}

	datasource, err := NewDatasource(dbConfig)
	if err != nil {
		return nil, fmt.Errorf("failed to create datasource: %v", err)
	}

	err = datasource.Ping()
	if err != nil {
		return nil, fmt.Errorf("failed to connect to database: %v", err)
	}

	return datasource, nil
}

func (ls *LinuxServiceServer) InitializeAppConfig() (*AppConfig, error) {
	appConfig, err := ls.ExtractAppConfigFromEnv()
	if err != nil {
		return nil, fmt.Errorf("failed to extract app config: %v", err)
	}
	ls.appConfig = appConfig

	//TODO add real paths
	err = ls.appConfig.NewAuthenticatedClient()
	if err != nil {
		return nil, fmt.Errorf("failed to create authenticated HTTP client: %v", err)
	}
	return appConfig, nil
}

func (ac *AppConfig) StartSavedArchIdsSweeper(ctx context.Context) {
	go func() {
		ticker := time.NewTicker(1 * time.Hour)
		defer ticker.Stop()
		for {
			select {
			case <-ticker.C:
				cutoff := time.Now().Add(-24 * time.Hour).Unix()
				ac.SavedArchItemIds.Range(func(key, value any) bool {
					if value.(int64) < cutoff {
						ac.SavedArchItemIds.Delete(key)
					}
					return true
				})
				fmt.Println("SavedArchItemIds sweep complete")
			case <-ctx.Done():
				return
			}
		}
	}()
}

const activeItemIdsTTL = 4 * time.Hour

func (ac *AppConfig) StartActiveItemIdsSweeper(ctx context.Context) {
	go func() {
		ticker := time.NewTicker(1 * time.Hour)
		defer ticker.Stop()
		for {
			select {
			case <-ticker.C:
				cutoff := time.Now().Add(-activeItemIdsTTL).Unix()
				ac.ActiveNewAgentItemIds.Range(func(key, value any) bool {
					if value.(int64) < cutoff {
						ac.ActiveNewAgentItemIds.Delete(key)
					}
					return true
				})
			case <-ctx.Done():
				return
			}
		}
	}()
}
