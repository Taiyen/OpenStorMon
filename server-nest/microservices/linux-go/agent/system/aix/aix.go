package aix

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

// AIXSystem implements system operations for AIX systems
type AIXSystem struct {
	extendables.SystemUUID
	config config.AgentConfig
}

// NewAIXSystem creates a new AIX system instance
func NewAIXSystem(config config.AgentConfig) *AIXSystem {
	return &AIXSystem{
		config: config,
	}
}

func (a *AIXSystem) GetAgentConfig() config.AgentConfig {
	return a.config
}

func (a *AIXSystem) SetAgentConfig(cfg config.AgentConfig) {
	a.config = cfg
}

// GetOSName returns the operating system name
func (a *AIXSystem) GetOSName() string {
	return runtime.GOOS
}

// GetVersion returns the OS version
func (a *AIXSystem) GetVersion() string {
	// Use oslevel command to get AIX version
	cmd := exec.Command("oslevel", "-s")
	output, err := cmd.Output()
	if err != nil {
		// Fallback to uname if oslevel fails
		cmd = exec.Command("uname", "-v")
		output, err = cmd.Output()
		if err != nil {
			return "unknown"
		}
	}
	return strings.TrimSpace(string(output))
}

// ExecuteCommand executes a system command and returns the output
func (a *AIXSystem) ExecuteCommand(command string) (string, error) {
	cmd := exec.Command("sh", "-c", command)
	output, err := cmd.Output()
	if err != nil {
		return "", fmt.Errorf("command execution failed: %w", err)
	}
	return strings.TrimSpace(string(output)), nil
}

// GetEnvironmentVariable retrieves an environment variable
func (a *AIXSystem) GetEnvironmentVariable(key string) string {
	return os.Getenv(key)
}

// ListProcesses returns a list of running processes
func (a *AIXSystem) ListProcesses() ([]Process, error) {
	// Use ps command with AIX-specific options
	cmd := exec.Command("ps", "-eo", "pid,user,comm,args")
	output, err := cmd.Output()
	if err != nil {
		return nil, fmt.Errorf("failed to list processes: %w", err)
	}

	lines := strings.Split(string(output), "\n")
	var processes []Process

	// Skip header line
	for i, line := range lines {
		if i == 0 || strings.TrimSpace(line) == "" {
			continue
		}

		fields := strings.Fields(line)
		if len(fields) < 4 {
			continue
		}

		pid, err := strconv.Atoi(fields[0])
		if err != nil {
			continue
		}

		user := fields[1]
		name := fields[2]
		command := strings.Join(fields[3:], " ")

		process := Process{
			PID:     pid,
			Name:    name,
			Command: command,
			User:    user,
		}

		processes = append(processes, process)
	}

	return processes, nil
}

// GetSystemInfo returns additional AIX-specific system information
func (a *AIXSystem) GetSystemInfo() (map[string]string, error) {
	info := make(map[string]string)

	// Get system information using prtconf
	cmd := exec.Command("prtconf")
	output, err := cmd.Output()
	if err == nil {
		lines := strings.Split(string(output), "\n")
		for _, line := range lines {
			if strings.Contains(line, "System Model:") {
				info["model"] = strings.TrimSpace(strings.Split(line, ":")[1])
			} else if strings.Contains(line, "Machine Serial Number:") {
				info["serial"] = strings.TrimSpace(strings.Split(line, ":")[1])
			} else if strings.Contains(line, "Processor Type:") {
				info["processor"] = strings.TrimSpace(strings.Split(line, ":")[1])
			} else if strings.Contains(line, "Memory Size:") {
				info["memory"] = strings.TrimSpace(strings.Split(line, ":")[1])
			}
		}
	}

	// Get AIX level information
	cmd = exec.Command("oslevel", "-r")
	output, err = cmd.Output()
	if err == nil {
		info["aix_level"] = strings.TrimSpace(string(output))
	}

	return info, nil
}

// GetFileSystemInfo returns filesystem information for AIX
func (a *AIXSystem) GetFileSystemInfo() ([]map[string]string, error) {
	cmd := exec.Command("df", "-k")
	output, err := cmd.Output()
	if err != nil {
		return nil, fmt.Errorf("failed to get filesystem info: %w", err)
	}

	lines := strings.Split(string(output), "\n")
	var filesystems []map[string]string

	// Skip header line
	for i, line := range lines {
		if i == 0 || strings.TrimSpace(line) == "" {
			continue
		}

		fields := strings.Fields(line)
		if len(fields) < 6 {
			continue
		}

		fs := map[string]string{
			"filesystem":  fields[0],
			"size":        fields[1],
			"used":        fields[2],
			"available":   fields[3],
			"use_percent": fields[4],
			"mounted_on":  fields[5],
		}

		filesystems = append(filesystems, fs)
	}

	return filesystems, nil
}
