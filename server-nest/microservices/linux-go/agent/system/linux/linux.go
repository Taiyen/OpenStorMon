package linux

import (
	"context"
	"fmt"
	"myagent/client"
	"myagent/config"
	"myagent/logger"
	"myagent/model"
	"myagent/system/extendables"
	"myagent/system/shared"
	"os"
	"os/exec"
	"path/filepath"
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
	EntitySEA       EntityType = "sea"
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
	config   config.AgentConfig
	diskWWNs []string
	lvmWWNs  []string
	fcWWNs   []string

	// cloudInstanceId is read once at startup from
	// /var/lib/cloud/data/instance-id (empty when the host isn't
	// cloud-provisioned or the file doesn't exist) and sent with every
	// mapping request as a fallback lookup key.
	cloudInstanceId string

	// powerIdentity is set once at startup when this host is Linux running
	// on IBM Power hardware (/proc/ppc64/lparcfg exists), nil otherwise.
	powerIdentity *LinuxPowerIdentity

	// Health collects the health components of the server reported by the collectors,
	// sent as the "health_status" property.
	Health shared.ServerHealth
}

// cloudInstanceIdFile is where cloud-init publishes the instance id on
// AWS/IBM Cloud/most other Linux cloud providers.
const cloudInstanceIdFile = "/var/lib/cloud/data/instance-id"

// readCloudInstanceId reads the cloud instance id once at agent startup.
func readCloudInstanceId() string {
	data, err := os.ReadFile(cloudInstanceIdFile)
	if err != nil {
		return ""
	}
	return strings.TrimSpace(string(data))
}

// NewLinuxSystem creates a new Linux system instance
func NewLinuxSystem(config config.AgentConfig) *LinuxSystem {
	cloudInstanceId := readCloudInstanceId()
	powerIdentity := detectLinuxPowerIdentity()
	idPrefix := "Linux_"
	if powerIdentity != nil {
		idPrefix = "power_"
	}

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
			return &LinuxSystem{SystemUUID: extendables.SystemUUID{UUID: strings.TrimSpace(selfMonUUID)}, config: config, cloudInstanceId: cloudInstanceId, powerIdentity: powerIdentity}
		}
	}

	if config.Uuid != "" {
		return &LinuxSystem{SystemUUID: extendables.SystemUUID{UUID: strings.TrimSpace(idPrefix + config.Uuid)}, config: config, cloudInstanceId: cloudInstanceId, powerIdentity: powerIdentity}
	}
	cmd, err := exec.Command("cat", "/etc/machine-id").Output()

	if err != nil {
		fmt.Printf("Failed to create gRPC client: %v\n", err)
		return nil
	}

	if err == nil {
		return &LinuxSystem{SystemUUID: extendables.SystemUUID{UUID: strings.TrimSpace(idPrefix + string(cmd))}, config: config, cloudInstanceId: cloudInstanceId, powerIdentity: powerIdentity}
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
			return &LinuxSystem{SystemUUID: extendables.SystemUUID{UUID: strings.TrimSpace(string(cmd))}, config: config, cloudInstanceId: cloudInstanceId, powerIdentity: powerIdentity}
		}
	}
	return &LinuxSystem{SystemUUID: extendables.SystemUUID{UUID: "undefined"}, config: config, cloudInstanceId: cloudInstanceId, powerIdentity: powerIdentity}
}

func (l *LinuxSystem) GetMappingInformation() bool {
	return true
}

// GetCloudInstanceId returns the cloud instance id read at startup (see
// readCloudInstanceId), or "" if this host isn't cloud-provisioned.
func (l *LinuxSystem) GetCloudInstanceId() string {
	return l.cloudInstanceId
}

// GetPowerIdentity returns the Power identity detected at startup and true,
// or (zero value, false) when this host isn't Linux on Power.
func (l *LinuxSystem) GetPowerIdentity() (LinuxPowerIdentity, bool) {
	if l.powerIdentity == nil {
		return LinuxPowerIdentity{}, false
	}
	return *l.powerIdentity, true
}

func (l *LinuxSystem) GetAgentConfig() config.AgentConfig {
	return l.config
}

func (l *LinuxSystem) SetAgentConfig(cfg config.AgentConfig) {
	l.config = cfg
}

func (l *LinuxSystem) SetDiskWWNs(wwns []string) {
	l.diskWWNs = wwns
}

func (l *LinuxSystem) GetDiskWWNs() []string {
	return l.diskWWNs
}

func (l *LinuxSystem) SetLVMWWNs(wwns []string) {
	l.lvmWWNs = wwns
}

func (l *LinuxSystem) SetFCWWNs(wwns []string) {
	l.fcWWNs = wwns
}

func (l *LinuxSystem) GetWWNs() []string {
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
	add(l.diskWWNs)
	add(l.lvmWWNs)
	add(l.fcWWNs)
	return wwns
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

type LinuxPowerIdentity struct {
	Model    string // e.g. "9117-MMC"
	Serial   string // 7-char frame serial, e.g. "0244K81"
	PartName string // partition name (uname -n when no HMC)
	LparID   string // partition number
}

func lparcfgPath() string {
	if _, err := os.Stat("/proc/ppc64/lparcfg"); err == nil {
		return "/proc/ppc64/lparcfg"
	}
	if matches, _ := filepath.Glob("/proc/*/lparcfg"); len(matches) > 0 {
		return matches[0]
	}
	return ""
}

func detectLinuxPowerIdentity() *LinuxPowerIdentity {
	path := lparcfgPath()
	if path == "" {
		return nil
	}

	data, err := os.ReadFile(path)
	if err != nil {
		return nil
	}

	var id LinuxPowerIdentity
	for _, line := range strings.Split(string(data), "\n") {
		line = strings.TrimSpace(line)
		switch {
		case strings.HasPrefix(line, "system_type="):
			model := strings.TrimPrefix(line, "system_type=")
			if strings.Contains(model, "IBM pSeries") {
				// KVM on IBM Power reports e.g. "IBM pSeries (emulated by qemu)"
				model = "Linux"
			}
			model = strings.ReplaceAll(model, "IBM,", "")
			id.Model = strings.ReplaceAll(model, " ", "")
		case strings.HasPrefix(line, "serial_number="):
			serial := strings.TrimPrefix(line, "serial_number=")
			serial = strings.ReplaceAll(serial, "IBM,", "")
			serial = strings.ReplaceAll(serial, " ", "")
			if !strings.Contains(serial, "-") && len(serial) > 7 {
				// exclude the UUID-style serial reported by KVM guests
				serial = serial[len(serial)-7:]
			}
			id.Serial = serial
		case strings.HasPrefix(line, "partition_id="):
			id.LparID = strings.TrimSpace(strings.TrimPrefix(line, "partition_id="))
		}
	}

	if id.Model == "" && id.Serial == "" && id.LparID == "" {
		return nil
	}

	if out, err := exec.Command("lparstat", "-i").Output(); err == nil {
		for _, line := range strings.Split(string(out), "\n") {
			parts := strings.SplitN(line, ":", 2)
			if len(parts) != 2 {
				continue
			}
			if strings.TrimSpace(parts[0]) == "Partition Name" {
				id.PartName = strings.TrimSpace(parts[1])
				break
			}
		}
	}

	if id.PartName == "" || strings.ReplaceAll(id.PartName, "-", "") == id.Serial {
		if out, err := exec.Command("uname", "-n").Output(); err == nil {
			id.PartName = strings.TrimSpace(string(out))
		}
	}

	return &id
}
