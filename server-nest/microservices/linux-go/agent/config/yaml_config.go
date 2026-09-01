package config

import (
	"fmt"
	"os"
	"path/filepath"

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
	ZFS               *ZFSConfig              `yaml:"zfs,omitempty"`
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
}

type NetworkConfig struct {
	IncludeInterfaces []string `yaml:"include_interfaces,omitempty"`
	UseIfconfig       bool     `yaml:"use_ifconfig,omitempty"` // internal flag to use ifconfig instead of ip command
}

type ProcessCollectionConfig struct {
	IntervalSeconds  int      `yaml:"interval_seconds"`        // Process collection interval in seconds (minimum 60)
	MaximumProcesses int      `yaml:"maximum_processes"`       // Maximum number of processes to collect
	MinUptimeMinutes int      `yaml:"min_uptime_minutes"`      // Minimum process uptime in minutes before it can be collected (default 30)
	Blacklist        []string `yaml:"blacklist,omitempty"`     // Substrings to exclude (matched against the process command)
	BlacklistRegex   []string `yaml:"blacklist_regex,omitempty"` // Regex patterns to exclude (matched against the process command)
}

type ZFSConfig struct {
	StepSeconds int `yaml:"step_seconds"` // Iostat sampling interval in seconds (default 60)
}

// NewDefaultYAMLConfig creates a configuration with sensible defaults
func NewDefaultYAMLConfig() *YAMLConfig {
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
			Level:  "info",
			Format: "text",
		},
		Network: &NetworkConfig{
			IncludeInterfaces: []string{},
			UseIfconfig:       false,
		},
		ProcessCollection: &ProcessCollectionConfig{
			IntervalSeconds:  300,
			MaximumProcesses: 50,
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
		Version:                 yc.Agent.Version,
	}

	for i, server := range yc.Servers {
		config.Servers[i] = fmt.Sprintf("%s:%d", server.Host, server.Port)
	}

	return config
}
