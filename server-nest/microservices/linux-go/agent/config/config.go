package config

import (
	"strings"
	"time"
)

type AgentClientConfig struct {
	send_interval_seconds  int32
	send_offset_seconds    int32
	data_samples           int32
	client_timeout_seconds int32
	mapped_id              string
}

func NewAgentClientConfig(sendInterval int32, sendOffset int32, clientTimeout int32) *AgentClientConfig {
	isSendIntervalValid := sendInterval%60 == 0 && sendInterval >= 60
	if !isSendIntervalValid {
		sendInterval = sendInterval - (sendInterval % 60) + 60
	}
	return &AgentClientConfig{
		send_interval_seconds:  sendInterval,
		send_offset_seconds:    sendOffset,
		data_samples:           (sendInterval / 60),
		client_timeout_seconds: clientTimeout,
		mapped_id:              "",
	}
}

func (acc *AgentClientConfig) GetMappedID() string {
	return acc.mapped_id
}

func (acc *AgentClientConfig) SetMappedID(mappedID string) {
	acc.mapped_id = mappedID
}

func (acc *AgentClientConfig) GetSendInterval() int32 {
	return acc.send_interval_seconds
}

func (acc *AgentClientConfig) GetSendOffset() int32 {
	return acc.send_offset_seconds
}

func (acc *AgentClientConfig) GetDataSamples() int32 {
	return acc.data_samples
}

func (acc *AgentClientConfig) GetTimeoutDuration() time.Duration {
	return time.Duration(acc.client_timeout_seconds) * time.Second
}

// AgentConfig holds all configuration options for the agent
type AgentConfig struct {
	Verbose        bool
	Debug          bool
	TLS            bool
	TLSSkipVerify  bool
	SelfMonitoring bool
	Uuid           string
	Version        string

	Servers []string

	NetworkConfig           *NetworkConfig
	LoggingConfig           *LoggingConfig
	ProcessCollectionConfig *ProcessCollectionConfig
	ZFSConfig               *ZFSConfig
	AIXConfig               *AIXConfig
	PsConfig                *PsConfig
}

// IsDebugMode returns true if debug mode is enabled
func (c *AgentConfig) IsDebugMode() bool {
	return c.Debug
}

// IsVerboseMode returns true if verbose mode is enabled
func (c *AgentConfig) IsVerboseMode() bool {
	return c.Verbose
}

// GetServersWithPorts returns servers with default port if no port specified
func (c *AgentConfig) GetServersWithPorts() []string {
	servers := make([]string, len(c.Servers))
	for i, server := range c.Servers {
		if !strings.Contains(server, ":") {
			servers[i] = server + ":8164"
		} else {
			servers[i] = server
		}
	}
	return servers
}
