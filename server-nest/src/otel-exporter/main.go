package main

import (
	"context"
	"flag"
	"log"
	"os/signal"
	"syscall"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"otel-exporter/internal/config"
	"otel-exporter/internal/controlplane"
	"otel-exporter/internal/exporter"
	"otel-exporter/internal/reader"
	"otel-exporter/internal/sender"
)

func main() {
	once := flag.Bool("once", false, "run a single pass and exit")
	flag.Parse()

	log.SetFlags(log.LstdFlags | log.Lmsgprefix)
	log.SetPrefix("[otel-exporter] ")

	cfg, err := config.Load()
	if err != nil {
		log.Fatalf("config: %v", err)
	}

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	pool, err := pgxpool.New(ctx, cfg.DSN)
	if err != nil {
		log.Fatalf("postgres: %v", err)
	}
	defer pool.Close()

	if err := pool.Ping(ctx); err != nil {
		log.Fatalf("postgres ping: %v", err)
	}

	cp := controlplane.New(cfg.ControlPlaneURL, cfg.Token, cfg.CACertPath)
	ex := exporter.New(cfg, cp, reader.New(pool), sender.New(cfg.InsecureDestinations), *once)

	if err := ex.LoadPlan(); err != nil {
		log.Fatalf("plan: %v", err)
	}

	run := func() {
		started := time.Now()
		points, err := ex.RunOnce(ctx)
		if err != nil {
			log.Printf("pass failed: %v", err)
			return
		}
		if points > 0 {
			log.Printf("delivered %d data points in %s", points, time.Since(started).Round(time.Millisecond))
		}
	}

	run()
	if *once {
		return
	}

	for {
		select {
		case <-ctx.Done():
			log.Print("shutting down")
			return
		case <-time.After(untilNextSlot(time.Now())):
			run()
		}
	}
}

const slotInterval = 5 * time.Minute

func untilNextSlot(now time.Time) time.Duration {
	next := now.UTC().Truncate(slotInterval).Add(slotInterval)
	return next.Sub(now) + time.Second
}
