package linux

import (
	"context"
	"fmt"
	"myagent/client"
	"myagent/config"
	"myagent/logger"
	"myagent/model"
	"myagent/system/extendables"
	"os"
	"os/exec"
	"runtime"
	"strings"
)

type EntityType model.EntityType

const (
	EntityProcess   EntityType = "job"
	EntityServer    EntityType = "server"
	EntityLAN       EntityType = "lan"
	EntityGPU       EntityType = "gpu"
	EntityDisk      EntityType = "disk"
	EntitySAN       EntityType = "san"
	EntityFS        EntityType = "filesystem"
	EntityNFS       EntityType = "nfs"
	EntityPgsDevice EntityType = "pgs_device"
)

// Process represents a system process
type Process struct {
	PID     int
	Name    string
	Command string
	User    string
}

// LinuxSystem implements system operations for Linux systems
type LinuxSystem struct {
	extendables.SystemUUID
	config config.AgentConfig
}

// NewLinuxSystem creates a new Linux system instance
func NewLinuxSystem(config config.AgentConfig) *LinuxSystem {
	//machineID for now

	if config.SelfMonitoring {
		grpcClients := make([]*client.AgentClient, 0)
		selfMonUUID := ""
		//assume one server for now
		for _, addr := range config.GetServersWithPorts() {
			grpcClient, err := client.NewAgentClient(fmt.Sprintf("%s", addr), config.TLS, config.TLSSkipVerify)
			if err != nil {
				fmt.Printf("Failed to create gRPC client: %v\n", err)
				return nil
			}
			selfMonUUID, _, err = grpcClient.InitializeAgent(context.Background(), "")
			logger.GetLogger("application").Info("Received self monitoring UUID: %s", selfMonUUID)
			if err != nil {
				fmt.Printf("Failed to initialize agent: %v\n", err)
				break
			}
			grpcClients = append(grpcClients, grpcClient)
			break
		}
		if selfMonUUID != "" {
			return &LinuxSystem{SystemUUID: extendables.SystemUUID{UUID: strings.TrimSpace(selfMonUUID)}, config: config}
		}
	}

	if config.Uuid != "" {
		return &LinuxSystem{SystemUUID: extendables.SystemUUID{UUID: strings.TrimSpace("Linux_" + config.Uuid)}, config: config}
	}
	cmd, err := exec.Command("cat", "/etc/machine-id").Output()

	if err != nil {
		fmt.Printf("Failed to create gRPC client: %v\n", err)
		return nil
	}

	if err == nil {
		return &LinuxSystem{SystemUUID: extendables.SystemUUID{UUID: strings.TrimSpace("Linux_" + string(cmd))}, config: config}
	} else {
		// get hostname as fallback
		cmd, err := exec.Command("hostname").Output()
		//init per server gRPC clients
		grpcClients := make([]*client.AgentClient, 0)
		//assume one server for now
		for _, addr := range config.GetServersWithPorts() {
			grpcClient, err := client.NewAgentClient(fmt.Sprintf("%s", addr), config.TLS, config.TLSSkipVerify)
			if err != nil {
				fmt.Printf("Failed to create gRPC client: %v\n", err)
				return nil
			}
			grpcClient.InitializeAgent(context.Background(), strings.TrimSpace(string(cmd)))
			grpcClients = append(grpcClients, grpcClient)
			break
		}
		if err == nil {
			return &LinuxSystem{SystemUUID: extendables.SystemUUID{UUID: strings.TrimSpace(string(cmd))}, config: config}
		}
	}
	return &LinuxSystem{SystemUUID: extendables.SystemUUID{UUID: "undefined"}, config: config}
}

func (l *LinuxSystem) GetMappingInformation() bool {
	return true
}

func (l *LinuxSystem) GetAgentConfig() config.AgentConfig {
	return l.config
}

func (l *LinuxSystem) SetAgentConfig(cfg config.AgentConfig) {
	l.config = cfg
}

// GetOSName returns the operating system name
func (l *LinuxSystem) GetOSName() string {
	return runtime.GOOS
}

// GetVersion returns the OS version
func (l *LinuxSystem) GetVersion() string {
	cmd := exec.Command("uname", "-r")
	output, err := cmd.Output()
	if err != nil {
		return "unknown"
	}
	return strings.TrimSpace(string(output))
}

// ExecuteCommand executes a system command and returns the output
func (l *LinuxSystem) ExecuteCommand(command string) (string, error) {
	cmd := exec.Command("bash", "-c", command)
	output, err := cmd.Output()
	if err != nil {
		return "", fmt.Errorf("command execution failed: %w", err)
	}
	return strings.TrimSpace(string(output)), nil
}

// GetEnvironmentVariable retrieves an environment variable
func (l *LinuxSystem) GetEnvironmentVariable(key string) string {
	return os.Getenv(key)
}
