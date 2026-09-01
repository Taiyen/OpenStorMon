package windows

import (
	"fmt"
	"myagent/config"
	"myagent/system/extendables"
	"os"
	"os/exec"
	"runtime"
	"strconv"
	"strings"
)

// Process represents a system process
type Process struct {
	PID     int
	Name    string
	Command string
	User    string
}

// WindowsSystem implements system operations for Windows systems
type WindowsSystem struct {
	config config.AgentConfig
	extendables.SystemUUID
}

// NewWindowsSystem creates a new Windows system instance
func NewWindowsSystem(config config.AgentConfig) *WindowsSystem {
	return &WindowsSystem{
		config: config,
	}
}

func (w *WindowsSystem) SetAgentConfig(cfg config.AgentConfig) {
	w.config = cfg
}

func (w *WindowsSystem) GetAgentConfig() config.AgentConfig {
	return w.config
}

// GetOSName returns the operating system name
func (w *WindowsSystem) GetOSName() string {
	return runtime.GOOS
}

// GetVersion returns the OS version
func (w *WindowsSystem) GetVersion() string {
	cmd := exec.Command("cmd", "/c", "ver")
	output, err := cmd.Output()
	if err != nil {
		return "unknown"
	}
	return strings.TrimSpace(string(output))
}

// ExecuteCommand executes a system command and returns the output
func (w *WindowsSystem) ExecuteCommand(command string) (string, error) {
	cmd := exec.Command("cmd", "/c", command)
	output, err := cmd.Output()
	if err != nil {
		return "", fmt.Errorf("command execution failed: %w", err)
	}
	return strings.TrimSpace(string(output)), nil
}

// GetEnvironmentVariable retrieves an environment variable
func (w *WindowsSystem) GetEnvironmentVariable(key string) string {
	return os.Getenv(key)
}

// ListProcesses returns a list of running processes
func (w *WindowsSystem) ListProcesses() ([]Process, error) {
	cmd := exec.Command("tasklist", "/fo", "csv", "/nh")
	output, err := cmd.Output()
	if err != nil {
		return nil, fmt.Errorf("failed to list processes: %w", err)
	}

	lines := strings.Split(string(output), "\n")
	var processes []Process

	for _, line := range lines {
		line = strings.TrimSpace(line)
		if line == "" {
			continue
		}

		// Parse CSV format: "name","pid","session","memory"
		fields := strings.Split(line, "\",\"")
		if len(fields) < 2 {
			continue
		}

		// Clean quotes
		name := strings.Trim(fields[0], "\"")
		pidStr := strings.Trim(fields[1], "\"")

		pid, err := strconv.Atoi(pidStr)
		if err != nil {
			continue
		}

		process := Process{
			PID:     pid,
			Name:    name,
			Command: name,      // Windows tasklist doesn't provide full command line easily
			User:    "unknown", // Would need additional commands to get user
		}

		processes = append(processes, process)
	}

	return processes, nil
}
