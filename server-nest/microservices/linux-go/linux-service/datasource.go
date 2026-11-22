package main

import (
	"context"
	"errors"
	"fmt"
	"net"
	"net/url"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type DatabaseConfig struct {
	Host       string
	Port       string
	User       string
	Password   string
	DBName     string
	CaCert     string
	ClientKey  string
	ClientCert string
}

func NewDatabaseConfig(host string, port string, user, password, dbName string) DatabaseConfig {
	return DatabaseConfig{
		Host:     host,
		Port:     port,
		User:     user,
		Password: password,
		DBName:   dbName,
	}
}

func NewDatabaseConfigWithTLS(host string, port string, user, password, dbName, caCert, clientKey, clientCert string) DatabaseConfig {
	return DatabaseConfig{
		Host:       host,
		Port:       port,
		User:       user,
		Password:   password,
		DBName:     dbName,
		CaCert:     caCert,
		ClientKey:  clientKey,
		ClientCert: clientCert,
	}
}

func (dc *DatabaseConfig) IsTLS() bool {
	return dc.CaCert != "" && dc.ClientKey != "" && dc.ClientCert != ""
}

func (dc *DatabaseConfig) GetTLSConnectionString() string {
	//"postgres://<username>:<password>@localhost:5432/gotodo?sslmode=verify-full&sslrootcert=ca.crt&sslkey=client.key&sslcert=client.crt"
	return fmt.Sprintf("postgres://%s:%s@%s:%s/%s?sslmode=verify-full&sslrootcert=%s&sslkey=%s&sslcert=%s",
		dc.User, dc.Password, dc.Host, dc.Port, dc.DBName, dc.CaCert, dc.ClientKey, dc.ClientCert)
}

func (dc *DatabaseConfig) GetConnectionString() string {

	//"postgres://<username>:<password>@localhost:5432/gotodo"
	u := url.URL{
		Scheme: "postgres",
		User:   url.UserPassword(dc.User, dc.Password),
		Host:   net.JoinHostPort(dc.Host, dc.Port),
		Path:   "/" + dc.DBName,
	}
	return u.String()
}

type Datasource struct {
	DatabaseConfig DatabaseConfig
	DBPool         *pgxpool.Pool
}

func NewDatasource(config DatabaseConfig) (*Datasource, error) {
	connstring := config.GetConnectionString()
	if config.IsTLS() {
		connstring = config.GetTLSConnectionString()
	}
	poolConfig, err := pgxpool.ParseConfig(connstring)
	if err != nil {
		return nil, fmt.Errorf("failed to parse database config: %v", err)
	}

	// 8 metric subsystems + syslog + arch/config HTTP callbacks = up to ~11 concurrent flushers.
	// Give each a connection without queuing, plus a few spare for queries.
	poolConfig.MaxConns = 15

	pool, err := pgxpool.NewWithConfig(context.Background(), poolConfig)
	if err != nil {
		return nil, fmt.Errorf("failed to create database pool: %v", err)
	}

	return &Datasource{
		DatabaseConfig: config,
		DBPool:         pool,
	}, nil
}

func (ds *Datasource) GetConnectionPool() *pgxpool.Pool {
	return ds.DBPool
}

func (ds *Datasource) Ping() error {
	if ds.DBPool == nil {
		return errors.New("database pool is not initialized")
	}
	return ds.DBPool.Ping(context.Background())
}

func (ds *Datasource) Query(ctx context.Context, sql string, args ...interface{}) (pgx.Rows, error) {
	if ds.DBPool == nil {
		return nil, errors.New("database pool is not initialized")
	}
	return ds.DBPool.Query(ctx, sql, args...)
}

func (ds *Datasource) Close() {
	if ds.DBPool != nil {
		ds.DBPool.Close()
	}
}
