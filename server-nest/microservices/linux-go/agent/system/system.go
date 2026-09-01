package system

import (
	pb "linux-go/linux-grpc"
	"myagent/collector"
	"myagent/config"
	"myagent/logger"
	"myagent/model"
	"myagent/system/aix"
	"myagent/system/linux"
	"myagent/system/linux/docker"
	"myagent/system/linux/nvidia"
	"myagent/system/linux/zfs"
	"myagent/system/windows"
	"runtime"
)

// SystemInterface defines the contract for system-specific operations
type SystemInterface interface {

	// Basic system information
	GetOSName() string
	GetVersion() string
	ExecuteCommand(command string) (string, error)
	GetEnvironmentVariable(key string) string

	// Collector methods
	Collect() (model.EntityMetricsCollection, []model.Architecture, model.ConfigurationMetricsCollection, []model.SyslogEntry, error) //TODO: THIS IS UTTERLY DISGUSTING, CHANGE THE FUCKING SYSLOG LATER, STUPID DESIGN!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!
	InitCollectorManager()

	GetParentArchitecture() model.Architecture

	GetConfig() config.AgentConfig
	SetConfig(config.AgentConfig)

	GetHostId() string
	SetHostId(string)
	GetMappingInformation() bool

	// BuildMappingRequest assembles the system-specific MappingRequest used to
	// resolve this agent's item ID on the server. Each OS family populates a
	// different subset of fields (e.g. Linux uses agent_id only, Power needs
	// server_serial + vm_label + lpar_id, etc.).
	BuildMappingRequest() *pb.MappingRequest
}

type SystemCollector struct {
	collectorManager *collector.CollectorManager
	logger           *logger.Logger
}

// Process represents a system process
type Process struct {
	PID     int
	Name    string
	Command string
	User    string
}

// WindowsSystemAdapter adapts the windows.WindowsSystem to implement SystemInterface
type WindowsSystemAdapter struct {
	windowsSys *windows.WindowsSystem
	SystemCollector
}

func (w *WindowsSystemAdapter) GetConfig() config.AgentConfig {
	return w.windowsSys.GetAgentConfig()
}

func (w *WindowsSystemAdapter) SetConfig(cfg config.AgentConfig) {
	w.windowsSys.SetAgentConfig(cfg)
}

func (w *WindowsSystemAdapter) InitCollectorManager() {
	w.collectorManager = collector.NewCollectorManager(w.windowsSys.UUID)
}

func (w *WindowsSystemAdapter) GetOSName() string {
	return w.windowsSys.GetOSName()
}

func (w *WindowsSystemAdapter) GetVersion() string {
	return w.windowsSys.GetVersion()
}

func (w *WindowsSystemAdapter) ExecuteCommand(command string) (string, error) {
	return w.windowsSys.ExecuteCommand(command)
}

func (w *WindowsSystemAdapter) GetEnvironmentVariable(key string) string {
	return w.windowsSys.GetEnvironmentVariable(key)
}

func (l *LinuxSystemAdapter) GetHostId() string {
	return l.linuxSys.UUID
}

func (l *LinuxSystemAdapter) SetHostId(id string) {
	l.linuxSys.UUID = id
}

func (w *WindowsSystemAdapter) GetHostId() string {
	return w.windowsSys.UUID
}

func (w *WindowsSystemAdapter) SetHostId(id string) {
	w.windowsSys.UUID = id
}

func (a *AIXSystemAdapter) GetHostId() string {
	return a.aixSys.UUID
}

func (a *AIXSystemAdapter) SetHostId(id string) {
	a.aixSys.UUID = id
}

// LinuxSystemAdapter adapts the linux.LinuxSystem to implement SystemInterface
type LinuxSystemAdapter struct {
	linuxSys *linux.LinuxSystem
	SystemCollector
}

func (l *LinuxSystemAdapter) GetMappingInformation() bool {
	return l.linuxSys.GetMappingInformation()
}

// BuildMappingRequest builds the Linux-specific mapping lookup. The server
// resolves Linux agents by UUID alone, so only AgentId+HwType are populated.
func (l *LinuxSystemAdapter) BuildMappingRequest() *pb.MappingRequest {
	return &pb.MappingRequest{
		AgentId: l.linuxSys.UUID,
		HwType:  "linux",
	}
}

func (l *LinuxSystemAdapter) GetConfig() config.AgentConfig {
	return l.linuxSys.GetAgentConfig()
}

func (l *LinuxSystemAdapter) SetConfig(cfg config.AgentConfig) {
	l.linuxSys.SetAgentConfig(cfg)
}

func (l *LinuxSystemAdapter) InitCollectorManager() {
	l.collectorManager = collector.NewCollectorManager(l.linuxSys.UUID)
	uuid := l.linuxSys.UUID

	l.collectorManager.RegisterConfigurationCollector(nvidia.NewNvidiaGpuCollector(uuid))
	l.collectorManager.RegisterConfigurationCollector(docker.NewDockerContainerCollector(uuid))
	l.collectorManager.RegisterConfigurationCollector(docker.NewDockerVolumeCollector(uuid))
	l.collectorManager.RegisterConfigurationCollector(linux.NewLinuxProcessCollector(uuid, l.linuxSys.GetAgentConfig().ProcessCollectionConfig))
	l.collectorManager.RegisterConfigurationCollector(linux.NewLinuxNetworkCollector(uuid, *l.linuxSys.GetAgentConfig().NetworkConfig))
	l.collectorManager.RegisterConfigurationCollector(linux.NewLinuxBaseconfCollector(uuid))
	l.collectorManager.RegisterConfigurationCollector(linux.NewLinuxMultipathCollector(uuid))
	l.collectorManager.RegisterConfigurationCollector(linux.NewLinuxMemoryPagingCollector(uuid))
	l.collectorManager.RegisterConfigurationCollector(linux.NewLinuxPgsDeviceCollector(uuid))
	l.collectorManager.RegisterConfigurationCollector(linux.NewLinuxFilesystemCollector(uuid))
	l.collectorManager.RegisterConfigurationCollector(linux.NewLinuxLVMCollector(uuid))
	l.collectorManager.RegisterConfigurationCollector(linux.NewLinuxIOStatCollector(uuid))
	l.collectorManager.RegisterConfigurationCollector(linux.NewLinuxPressureCollector(uuid))
	zfsStep := 0
	if cfg := l.linuxSys.GetAgentConfig().ZFSConfig; cfg != nil {
		zfsStep = cfg.StepSeconds
	}
	l.collectorManager.RegisterConfigurationCollector(zfs.NewLinuxZFSPoolCollector(uuid, zfsStep))
	l.collectorManager.RegisterConfigurationCollector(zfs.NewLinuxZFSVolumeCollector(uuid, zfsStep))
	l.collectorManager.RegisterConfigurationCollector(zfs.NewLinuxZFSDiskCollector(uuid, zfsStep))
	l.collectorManager.RegisterConfigurationCollector(zfs.NewLinuxZFSArcstatCollector(uuid))

	l.collectorManager.RegisterCollector(linux.NewLinuxCPUCollector(uuid))
	l.collectorManager.RegisterCollector(linux.NewLinuxNFSCollector(uuid))

	l.collectorManager.NewSysLogCollector(uuid)
}

func (l *LinuxSystemAdapter) GetOSName() string {
	return l.linuxSys.GetOSName()
}

func (l *LinuxSystemAdapter) GetVersion() string {
	return l.linuxSys.GetVersion()
}

func (l *LinuxSystemAdapter) ExecuteCommand(command string) (string, error) {
	return l.linuxSys.ExecuteCommand(command)
}

func (l *LinuxSystemAdapter) GetEnvironmentVariable(key string) string {
	return l.linuxSys.GetEnvironmentVariable(key)
}

// AIXSystemAdapter adapts the aix.AIXSystem to implement SystemInterface
type AIXSystemAdapter struct {
	aixSys *aix.AIXSystem
	SystemCollector
}

func (a *AIXSystemAdapter) GetConfig() config.AgentConfig {
	return a.aixSys.GetAgentConfig()
}

func (a *AIXSystemAdapter) SetConfig(cfg config.AgentConfig) {
	a.aixSys.SetAgentConfig(cfg)
}

func (a *AIXSystemAdapter) InitCollectorManager() {
	a.collectorManager = collector.NewCollectorManager(a.aixSys.UUID)
}

func (a *AIXSystemAdapter) GetOSName() string {
	return a.aixSys.GetOSName()
}

func (a *AIXSystemAdapter) GetVersion() string {
	return a.aixSys.GetVersion()
}

func (a *AIXSystemAdapter) ExecuteCommand(command string) (string, error) {
	return a.aixSys.ExecuteCommand(command)
}

func (a *AIXSystemAdapter) GetEnvironmentVariable(key string) string {
	return a.aixSys.GetEnvironmentVariable(key)
}

// NewSystem creates the appropriate system implementation
// based on the current operating system
func NewSystem(config config.AgentConfig) SystemInterface {
	switch runtime.GOOS {
	case "linux":
		return &LinuxSystemAdapter{linuxSys: linux.NewLinuxSystem(config)}
	case "darwin":
		return &LinuxSystemAdapter{linuxSys: linux.NewLinuxSystem(config)}
	/*case "windows":
		return &WindowsSystemAdapter{windowsSys: windows.NewWindowsSystem(config)}
	case "aix":
		return &AIXSystemAdapter{aixSys: aix.NewAIXSystem(config)}*/
	default:
		// Default to Linux for Unix-like systems
		return &LinuxSystemAdapter{linuxSys: linux.NewLinuxSystem(config)}
	}
}

func (l *LinuxSystemAdapter) GetParentArchitecture() model.Architecture {

	cmd, err := l.ExecuteCommand("hostname")
	if err != nil {
		cmd = "unknown"
	}

	arch := model.NewBasicArchitecture(
		l.linuxSys.UUID,
		cmd,
		"linux",
		"server",
		"linux",
	)

	return arch
}

// Collect gathers all metrics from this Linux system
func (l *LinuxSystemAdapter) Collect() (model.EntityMetricsCollection, []model.Architecture, model.ConfigurationMetricsCollection, []model.SyslogEntry, error) {

	collection, architectures, confs, sysLogEntries, err := l.collectorManager.CollectAll()
	architectures = append(architectures, l.GetParentArchitecture())
	if err != nil {
		l.logger.Error("Error collecting metrics: %v", err)
		return nil, nil, nil, nil, err
	}

	return collection, architectures, confs, sysLogEntries, nil
}

func (w *WindowsSystemAdapter) GetParentArchitecture() model.Architecture {
	return model.NewBasicArchitecture(
		w.windowsSys.UUID,
		"windows-host",
		"windows",
		"server",
		"windows",
	)
}

// Collect gathers all metrics from this Windows system
func (w *WindowsSystemAdapter) Collect() (model.MetricsCollection, []model.Architecture, error) {
	collection := model.NewMetricsCollection()

	// Collect system-wide metrics

	return collection, nil, nil
}

func (a *AIXSystemAdapter) GetParentArchitecture() model.Architecture {
	return model.NewBasicArchitecture(
		a.aixSys.UUID,
		"aix-host",
		"linux",
		"server",
		"aix",
	)
}

// Collect gathers all metrics from this AIX system
func (a *AIXSystemAdapter) Collect() (model.MetricsCollection, []model.Architecture, error) {
	collection := model.NewMetricsCollection()

	// Collect system-wide metrics

	return collection, nil, nil
}

type systemMetricsResult struct {
	uuid    string
	metrics model.MetricSet
}
