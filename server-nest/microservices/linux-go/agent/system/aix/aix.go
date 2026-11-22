package aix

import (
	"fmt"
	"myagent/config"
	"myagent/system/extendables"
	"myagent/system/shared"
	"os"
	"os/exec"
	"runtime"
	"strconv"
	"strings"
)

type Process struct {
	PID     int
	Name    string
	Command string
	User    string
}

type AIXIdentity struct {
	Model    string // e.g. "9105-41B"
	Serial   string // 7-char frame serial, e.g. "7889C11"
	PartName string // partition name (uname -n when no HMC)
	LparID   string // partition number
}

type AIXSystem struct {
	extendables.SystemUUID
	config           config.AgentConfig
	identity         AIXIdentity
	lvmDiskWWNs      []string
	baseconfDiskWWNs []string
	fcWWNs           []string

	// Health collects the health components of the server reported by the collectors,
	// sent as the "health_status" property.
	Health shared.ServerHealth
}

func NewAIXSystem(config config.AgentConfig) *AIXSystem {
	id := aixServerIdentity()
	return &AIXSystem{
		SystemUUID: extendables.SystemUUID{UUID: nohmcUUID(id)},
		config:     config,
		identity:   id,
	}
}

func nohmcUUID(id AIXIdentity) string {
	if id.Serial == "" {
		// no serial available (e.g. very old AIX) -> fall back to the hostname
		if id.PartName != "" {
			return "nohmc_" + id.PartName
		}
		return "undefined"
	}
	serialNum := id.Serial
	if id.Model != "" {
		serialNum = id.Model + "-" + id.Serial
	}
	return "nohmc_" + serialNum + "_" + id.LparID
}

// stripVendorPrefix removes a vendor prefix such as "IBM," or "IPS," from
// lsattr values (e.g. "IBM,9105-41B" or "IPS,8820-K2B" -> "9105-41B"/"8820-K2B").
func stripVendorPrefix(s string) string {
	if idx := strings.LastIndex(s, ","); idx != -1 {
		return s[idx+1:]
	}
	return s
}

func aixServerIdentity() AIXIdentity {
	var id AIXIdentity
	if out, err := exec.Command("lsattr", "-El", "sys0").Output(); err == nil {
		for _, line := range strings.Split(string(out), "\n") {
			fields := strings.Fields(line)
			if len(fields) < 2 {
				continue
			}
			switch fields[0] {
			case "modelname":
				id.Model = stripVendorPrefix(fields[1])
			case "systemid":
				s := stripVendorPrefix(fields[1])
				if len(s) > 7 {
					s = s[len(s)-7:]
				}
				id.Serial = s
			}
		}
	}

	if out, err := exec.Command("lparstat", "-i").Output(); err == nil {
		for _, line := range strings.Split(string(out), "\n") {
			parts := strings.SplitN(line, ":", 2)
			if len(parts) != 2 {
				continue
			}
			key := strings.TrimSpace(parts[0])
			val := strings.TrimSpace(parts[1])
			switch key {
			case "Partition Name":
				id.PartName = val
			case "Partition Number":
				id.LparID = val
			}
		}
	}

	if id.PartName == "" || strings.ReplaceAll(id.PartName, "-", "") == id.Serial {
		if out, err := exec.Command("uname", "-n").Output(); err == nil {
			id.PartName = strings.TrimSpace(string(out))
		}
	}

	return id
}

func (a *AIXSystem) GetIdentity() AIXIdentity {
	return a.identity
}

func (a *AIXSystem) GetMappingInformation() bool {
	return true
}

func (a *AIXSystem) SetLVMDiskWWNs(wwns []string) {
	a.lvmDiskWWNs = wwns
}

func (a *AIXSystem) SetBaseconfDiskWWNs(wwns []string) {
	a.baseconfDiskWWNs = wwns
}

func (a *AIXSystem) SetFCWWNs(wwns []string) {
	a.fcWWNs = wwns
}

func (a *AIXSystem) GetWWNs() []string {
	seen := make(map[string]bool)
	var wwns []string
	add := func(list []string) {
		for _, w := range list {
			if w == "" || seen[w] {
				continue
			}
			seen[w] = true
			wwns = append(wwns, w)
		}
	}
	add(a.lvmDiskWWNs)
	add(a.baseconfDiskWWNs)
	add(a.fcWWNs)
	return wwns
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
	return runString("sh", "-c", command)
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
