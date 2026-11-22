package config

import (
	"fmt"
	"os"
	"path/filepath"
	"runtime"

	"gopkg.in/yaml.v3"
)

// YAMLConfig represents the configuration loaded from YAML
type YAMLConfig struct {
	Agent             AgentSettings            `yaml:"agent"`
	Servers           []ServerConfig           `yaml:"servers"`
	Security          SecurityConfig           `yaml:"security"`
	Logging           LoggingConfig            `yaml:"logging"`
	Network           *NetworkConfig           `yaml:"network,omitempty"`
	ProcessCollection *ProcessCollectionConfig `yaml:"process_collection,omitempty"`
	ZFS               *ZFSConfig               `yaml:"zfs,omitempty"`
	AIX               *AIXConfig               `yaml:"aix,omitempty"`
	Ps                *PsConfig                `yaml:"ps,omitempty"`
}

type PsConfig struct {
	Cpu    *float64 `yaml:"cpu,omitempty"`
	Mem    *float64 `yaml:"mem,omitempty"`
	Always bool     `yaml:"always,omitempty"`
}

type AgentSettings struct {
	Debug          bool   `yaml:"debug"`
	Verbose        bool   `yaml:"verbose"`
	Uuid           string `yaml:"uuid"`
	SelfMonitoring bool   `yaml:"self_monitoring"`
	Version        string `yaml:"version"`
}

type ServerConfig struct {
	Host string `yaml:"host"`
	Port int    `yaml:"port"`
	TLS  bool   `yaml:"tls"`
}

type SecurityConfig struct {
	TLS        bool   `yaml:"tls"`
	CertFile   string `yaml:"cert_file,omitempty"`
	KeyFile    string `yaml:"key_file,omitempty"`
	CAFile     string `yaml:"ca_file,omitempty"`
	SkipVerify bool   `yaml:"skip_verify"`
}

type LoggingConfig struct {
	Level           string   `yaml:"level"`                      // debug, info, warn, error
	File            string   `yaml:"file,omitempty"`             // log file path (empty = stdout)
	Format          string   `yaml:"format"`                     // json, text
	Timestamp       bool     `yaml:"timestamp"`                  // include timestamps in logs
	DebugComponents []string `yaml:"debug_components,omitempty"` // component names to enable DEBUG for
	MaxLines        int      `yaml:"max_lines"`                  // trim log files to the last N lines once a day (0 = off, default 10000 on AIX)
}

type NetworkConfig struct {
	IncludeInterfaces []string `yaml:"include_interfaces,omitempty"`
	UseIfconfig       bool     `yaml:"use_ifconfig,omitempty"` // internal flag to use ifconfig instead of ip command
}

type ProcessCollectionConfig struct {
	IntervalSeconds  int      `yaml:"interval_seconds"`          // Process collection interval in seconds (minimum 60)
	MaximumProcesses int      `yaml:"maximum_processes"`         // Maximum number of processes to collect
	MinUptimeMinutes int      `yaml:"min_uptime_minutes"`        // Minimum process uptime in minutes before it can be collected (default 30)
	Blacklist        []string `yaml:"blacklist,omitempty"`       // Substrings to exclude (matched against the process command)
	BlacklistRegex   []string `yaml:"blacklist_regex,omitempty"` // Regex patterns to exclude (matched against the process command)
}

type ZFSConfig struct {
	StepSeconds int `yaml:"step_seconds"` // Iostat sampling interval in seconds (default 60)
}

// AIXConfig groups AIX/VIOS-specific collector options that used to be driven by
// environment variables in the classic Perl agent (FCSTAT, ENTSTAT, ...).
type AIXConfig struct {
	SAN    *AIXSANConfig    `yaml:"san,omitempty"`
	LAN    *AIXLANConfig    `yaml:"lan,omitempty"`
	ErrLog *AIXErrLogConfig `yaml:"errlog,omitempty"`
}

// AIXErrLogConfig controls the AIX error log (errpt) collector. Replaces the
// classic aixerrpt.conf file (JOB_TOP-style toggle + identifier ignore-list).
type AIXErrLogConfig struct {
	Disabled bool `yaml:"disabled,omitempty"` // skip errpt collection entirely
	// IgnoreIdentifiers is a list of errpt IDENTIFIER values to drop (e.g.
	// noisy, benign errors). Matched case-insensitively against each record's
	// IDENTIFIER.
	IgnoreIdentifiers []string `yaml:"ignore_identifiers,omitempty"`
}

// AIXSANConfig controls the Fibre Channel (SAN) collector. Replaces the classic
// FCSTAT / FCSTAT_AL environment escape hatches.
type AIXSANConfig struct {
	Disabled              bool   `yaml:"disabled,omitempty"`                // skip SAN collection entirely
	FcstatPath            string `yaml:"fcstat_path,omitempty"`             // override the fcstat binary (default "fcstat")
	IncludeArbitratedLoop bool   `yaml:"include_arbitrated_loop,omitempty"` // keep arbitrary-loop ("al") adapters (classic FCSTAT_AL=1)
}

// AIXLANConfig controls the network (LAN) collector. Replaces the classic
// ENTSTAT environment escape hatch.
type AIXLANConfig struct {
	Disabled    bool   `yaml:"disabled,omitempty"`     // skip LAN collection entirely
	EntstatPath string `yaml:"entstat_path,omitempty"` // override the entstat binary (default "/usr/bin/entstat")
}

// NewDefaultYAMLConfig creates a configuration with sensible defaults
func NewDefaultYAMLConfig() *YAMLConfig {
	// Linux installs rotate the logs with logrotate, AIX has nothing like it
	maxLines := 0
	if runtime.GOOS == "aix" {
		maxLines = 10000
	}
	return &YAMLConfig{
		Agent: AgentSettings{
			Debug:          false,
			Verbose:        false,
			SelfMonitoring: false,
			Version:        "0.9.0-go",
		},
		Servers: []ServerConfig{},
		Security: SecurityConfig{
			TLS:        false,
			SkipVerify: false,
		},
		Logging: LoggingConfig{
			Level:    "info",
			Format:   "text",
			MaxLines: maxLines,
		},
		Network: &NetworkConfig{
			IncludeInterfaces: []string{},
			UseIfconfig:       false,
		},
		ProcessCollection: &ProcessCollectionConfig{
			IntervalSeconds:  300,
			MaximumProcesses: 50,
		},
		AIX: &AIXConfig{
			SAN:    &AIXSANConfig{},
			LAN:    &AIXLANConfig{},
			ErrLog: &AIXErrLogConfig{},
		},
	}
}

// LoadConfig finds and loads the YAML configuration file, returning an AgentConfig.
func LoadConfig() (*AgentConfig, error) {
	candidates := []string{
		"agent.yaml",
		"agent.yml",
		"lpar2rrd-agent.yaml",
		"lpar2rrd-agent.yml",
		"config.yaml",
		"config.yml",
		"/etc/lpar2rrd/agent.yaml",
		"/etc/lpar2rrd/agent.yml",
		filepath.Join(os.Getenv("HOME"), ".lpar2rrd", "agent.yaml"),
	}

	var configFile string
	for _, c := range candidates {
		if _, err := os.Stat(c); err == nil {
			configFile = c
			break
		}
	}

	if configFile == "" {
		return nil, fmt.Errorf("no agent configuration file found (looked for %v)", candidates)
	}

	fmt.Printf("Found configuration file: %s\n", configFile)

	yamlConfig := NewDefaultYAMLConfig()
	data, err := os.ReadFile(configFile)
	if err != nil {
		return nil, fmt.Errorf("failed to read config file %s: %w", configFile, err)
	}
	if err := yaml.Unmarshal(data, yamlConfig); err != nil {
		return nil, fmt.Errorf("failed to parse config file %s: %w", configFile, err)
	}

	if err := validateYAMLConfig(yamlConfig); err != nil {
		return nil, fmt.Errorf("configuration validation failed: %w", err)
	}

	return yamlConfig.ToAgentConfig(), nil
}

// validateYAMLConfig validates the YAML configuration
func validateYAMLConfig(config *YAMLConfig) error {
	if len(config.Servers) == 0 && !config.Agent.Debug {
		return fmt.Errorf("at least one server must be specified")
	}
	return nil
}

// ToAgentConfig converts YAMLConfig to AgentConfig
func (yc *YAMLConfig) ToAgentConfig() *AgentConfig {
	config := &AgentConfig{
		Debug:                   yc.Agent.Debug,
		Verbose:                 yc.Agent.Verbose,
		SelfMonitoring:          yc.Agent.SelfMonitoring,
		Uuid:                    yc.Agent.Uuid,
		TLS:                     yc.Security.TLS,
		TLSSkipVerify:           yc.Security.SkipVerify,
		Servers:                 make([]string, len(yc.Servers)),
		NetworkConfig:           yc.Network,
		LoggingConfig:           &yc.Logging,
		ProcessCollectionConfig: yc.ProcessCollection,
		ZFSConfig:               yc.ZFS,
		AIXConfig:               yc.AIX,
		PsConfig:                yc.Ps,
		Version:                 yc.Agent.Version,
	}

	for i, server := range yc.Servers {
		config.Servers[i] = fmt.Sprintf("%s:%d", server.Host, server.Port)
	}

	return config
}
