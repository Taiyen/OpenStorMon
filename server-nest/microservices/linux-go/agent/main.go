package main

import (
	"flag"
	"fmt"
	"myagent/config"
	"myagent/logger"
	"myagent/manager"
	"os"
)

func main() {
	// -d / --debug mirrors the old lpar2rrd agent's -d option: test the
	// connection, collect one minute of samples, send them immediately, exit.
	debugFlag := flag.Bool("d", false, "debug mode: test connection, collect one minute of samples, send immediately and exit")
	flag.BoolVar(debugFlag, "debug", false, "alias for -d")
	flag.Parse()

	cfg, err := config.LoadConfig()
	if err != nil {
		fmt.Fprintf(os.Stderr, "Error loading configuration: %v\n", err)
		os.Exit(1)
	}
	if *debugFlag {
		cfg.Debug = true
	}

	// Initialize logger from config (must happen before anything else uses it).
	// In debug mode force debug-level logging to stdout so the connection test
	// and send results are visible to the user.
	if cfg.IsDebugMode() {
		logger.Init("debug", nil, "", true)
	} else if cfg.LoggingConfig != nil {
		logger.Init(cfg.LoggingConfig.Level, cfg.LoggingConfig.DebugComponents, cfg.LoggingConfig.File, cfg.LoggingConfig.Timestamp)
		// stdout/stderr files from the systemd unit / SRC subsystem
		logger.StartTrimming(cfg.LoggingConfig.MaxLines, cfg.LoggingConfig.File, "/var/log/xormon-agent.log", "/var/log/xormon-agent.err")
	} else {
		logger.Init("info", nil, "", true)
	}

	if cfg.IsDebugMode() {
		fmt.Println("[DEBUG] Debug mode enabled - will test connection and send data immediately")
	}

	if len(cfg.Servers) > 0 {
		fmt.Println("Target Servers:")
		for _, server := range cfg.GetServersWithPorts() {
			fmt.Printf("  - %s\n", server)
		}
	} else {
		fmt.Println("No target servers configured.")
		os.Exit(0)
	}

	if cfg.TLS {
		fmt.Println("TLS: Secure connections enabled")
	}

	mgr := manager.NewManager(*cfg)

	if cfg.IsDebugMode() {
		if err := mgr.RunDebugMode(); err != nil {
			fmt.Fprintf(os.Stderr, "Debug run failed: %v\n", err)
			os.Exit(1)
		}
		return
	}

	mgr.Init()
	mgr.StartManager()
	fmt.Println("Exiting agent.")
}
