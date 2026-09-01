//go:build nvml

package nvidia

import (
	"fmt"
	"myagent/model"
	"myagent/utils"
	"strconv"
	"strings"
	"time"

	"github.com/NVIDIA/go-nvml/pkg/nvml"
)

type EntityType model.EntityType

const (
	EntityNvidiaGPU EntityType = "gpu"
)

var brandTypeToString = map[nvml.BrandType]string{
	0:  "Unknown",
	1:  "Quadro",
	2:  "Tesla",
	3:  "NVS",
	4:  "GRID",
	5:  "GeForce",
	6:  "TITAN",
	7:  "NVIDIA vApps",
	8:  "NVIDIA vPC",
	9:  "NVIDIA vCS",
	10: "NVIDIA vWS",
	11: "NVIDIA Cloud Gaming",
	12: "NVIDIA vGaming",
	13: "Quadro RTX",
	14: "NVIDIA RTX",
	15: "NVIDIA",
	16: "GeForce RTX",
	17: "TITAN RTX",
	18: "Count",
}

type BrandType nvml.BrandType

func (b BrandType) String() string {
	if s, ok := brandTypeToString[nvml.BrandType(b)]; ok {
		return s
	}
	return "Unknown"
}

var archTypeToString = map[nvml.DeviceArchitecture]string{
	nvml.DEVICE_ARCH_KEPLER:    "Kepler",
	nvml.DEVICE_ARCH_MAXWELL:   "Maxwell",
	nvml.DEVICE_ARCH_PASCAL:    "Pascal",
	nvml.DEVICE_ARCH_VOLTA:     "Volta",
	nvml.DEVICE_ARCH_TURING:    "Turing",
	nvml.DEVICE_ARCH_AMPERE:    "Ampere",
	nvml.DEVICE_ARCH_ADA:       "Ada",
	nvml.DEVICE_ARCH_HOPPER:    "Hopper",
	nvml.DEVICE_ARCH_BLACKWELL: "Blackwell",
	nvml.DEVICE_ARCH_UNKNOWN:   "Unknown",
}

var busTypeToString = map[nvml.BusType]string{
	nvml.BUS_TYPE_PCI:     "PCI",
	nvml.BUS_TYPE_PCIE:    "PCIe",
	nvml.BUS_TYPE_FPCI:    "FPCI",
	nvml.BUS_TYPE_AGP:     "AGP",
	nvml.BUS_TYPE_UNKNOWN: "Unknown",
}

var powerSourceToString = map[nvml.PowerSource]string{
	nvml.POWER_SOURCE_AC:         "AC",
	nvml.POWER_SOURCE_BATTERY:    "Battery",
	nvml.POWER_SOURCE_UNDERSIZED: "Undersized",
}

func nvmlGet[T any](getter func() (T, nvml.Return), zero T) T {
	if val, ret := getter(); ret == nvml.SUCCESS {
		return val
	}
	return zero
}

func nvmlGetEnumParam[T any, U any](getter func(param U) (T, nvml.Return), param U, zero T) T {
	if val, ret := getter(param); ret == nvml.SUCCESS {
		return val
	}
	return zero
}

func nvmlGetVersion(getter func() (int, int, nvml.Return)) string {
	if val, val2, ret := getter(); ret == nvml.SUCCESS {
		return fmt.Sprintf("%d.%d", val, val2)
	}
	return "Unknown"
}

func nvmlGetFirst[T any](getter func() (T, T, nvml.Return), zero T) T {
	if val, _, ret := getter(); ret == nvml.SUCCESS {
		return val
	}
	return zero
}

// int8ArrayToString converts a null-terminated C char array (as returned by NVML,
// e.g. PciInfo.BusId) into a Go string.
func int8ArrayToString(arr []int8) string {
	b := make([]byte, 0, len(arr))
	for _, c := range arr {
		if c == 0 {
			break
		}
		b = append(b, byte(c))
	}
	return string(b)
}

func GetServerHostname() string {
	out, err := utils.ExecuteCmdCommand("hostname")
	if err != nil {
		return "unknown"
	}
	return strings.TrimSpace(string(out))
}

type GPUProcess struct {
	PID           uint32 // Process ID
	UsedGpuMemory uint64 // Memory used by the process
}

type GPUComputeProcess struct {
	GPUProcess
}

type GPUGraphicsProcess struct {
	GPUProcess
}

type GPUConfig struct {
	Name                 string // Human-readable model name
	UUID                 string // Persistent unique GPU ID
	Serial               string // Hardware serial number
	Brand                string // Brand type (Quadro, Tesla, etc.)
	Architecture         string // GPU architecture (Ampere, Ada, Hopper, ...)
	BusType              string // Bus type (PCI, PCIe, ...)
	CudaCapabilityMajor  string // CUDA compute capability major (e.g. "8")
	CudaCapabilityMinor  string // CUDA compute capability minor (e.g. "9")
	CudaDriverVersion    string // Installed CUDA driver version (e.g. "12.4")
	DriverVersion        string // NVIDIA driver version
	VbiosVersion         string // VBIOS version
	PowerSource          string // Power source (AC, Battery, ...)
	NumFans              string // Number of fans on the device
	MaxPcieLinkGen       string // Max supported PCIe link generation
	MaxPcieLinkWidth     string // Max supported PCIe link width
	TemperatureThreshold string // Slowdown temperature threshold (°C)
	ComputeCapability    string // e.g. "8.9" for Ada Lovelace
	PciBusID             string // PCI Bus ID (domain:bus:device)
	PciBusIdFull         string // Full PCI bus address (domain:bus:device.function), unique per card
	PciDeviceID          string // PCI Device ID
	PciDomainID          string // PCI Domain ID
	PciSubSystemID       string // PCI Subsystem ID
	//NumaNode             int      // NUMA node affinity
	//had to remove numa node due to build issues on older systems
	PowerLimitWatts      float64  // Max power draw allowed (W)
	PowerManagementMode  int32    // Adaptive or fixed mode
	DefaultGraphicsClock uint32   // MHz
	DefaultSMClock       uint32   // MHz
	DefaultMemClock      uint32   // MHz
	ECCEnabled           bool     // Whether ECC mode is enabled
	ComputeMode          string   // Exclusive, default, prohibited, etc.
	PersistenceMode      bool     // Whether persistence mode is on
	TemperatureLimitC    int      // Max temperature before throttling
	ThrottleReasons      []string // Reasons for clock throttling
}

type GPUPerformance struct {
	GPUUtilization        int     // Percent of GPU core utilization
	MemoryUtilization     int     // Percent of memory controller utilization
	EncoderUtilization    int     // Percent of encoder utilization
	DecoderUtilization    int     // Percent of decoder utilization
	MemoryTotal           uint64  // Total memory
	MemoryUsed            uint64  // Used memory
	MemoryReserved        uint64  // Reserved memory (driver/system, reported separately by v2 API)
	MemoryFree            uint64  // Free memory
	PowerUsageWatts       float64 // Current power draw (W)
	PowerLimitWatts       float64 // Current power management limit / cap (W)
	GraphicsClockMHz      int     // Current graphics clock
	SMClockMHz            int     // Current SM clock
	MemoryClockMHz        int     // Current memory clock
	PState                int     // Current performance state (P0–P12)
	TemperatureC          int     // Current temperature (°C)
	FanSpeedPercent       int     // Fan speed as a percentage
	PcieLinkGenCurrent    int     // Current PCIe link generation
	PcieLinkWidthCurrent  int     // Current PCIe link width
	PcieTxThroughput      uint32  // PCIe transmit throughput
	PcieRxThroughput      uint32  // PCIe receive throughput
	RunningProcessesCount int     // Number of compute processes
	ComputeProcesses      []GPUComputeProcess
	GraphicsProcesses     []GPUGraphicsProcess
}

type GPUPerformanceString struct {
	GPUUtilization        string
	MemoryUtilization     string
	EncoderUtilization    string
	DecoderUtilization    string
	MemoryTotal           string
	MemoryUsed            string
	MemoryReserved        string
	MemoryFree            string
	PowerUsageWatts       string
	PowerLimitWatts       string
	GraphicsClockMHz      string
	SMClockMHz            string
	MemoryClockMHz        string
	PState                string
	TemperatureC          string
	FanSpeedPercent       string
	PcieLinkGenCurrent    string
	PcieLinkWidthCurrent  string
	PcieTxThroughput      string
	PcieRxThroughput      string
	RunningProcessesCount string
}

func GetDeviceInfo(device nvml.Device) GPUConfig {
	var config GPUConfig

	config.Name = nvmlGet(device.GetName, "")
	config.Brand = BrandType(nvmlGet(device.GetBrand, nvml.BrandType(0))).String()
	config.UUID = nvmlGet(device.GetUUID, "")
	config.Serial = nvmlGet(device.GetSerial, "")
	config.ComputeCapability = nvmlGetVersion(device.GetCudaComputeCapability)
	config.VbiosVersion = nvmlGet(device.GetVbiosVersion, "")
	config.NumFans = strconv.Itoa(nvmlGet(device.GetNumFans, 0))
	config.MaxPcieLinkGen = strconv.Itoa(nvmlGet(device.GetMaxPcieLinkGeneration, 0))
	config.MaxPcieLinkWidth = strconv.Itoa(nvmlGet(device.GetMaxPcieLinkWidth, 0))

	if arch, ret := device.GetArchitecture(); ret == nvml.SUCCESS {
		if s, ok := archTypeToString[arch]; ok {
			config.Architecture = s
		} else {
			config.Architecture = "Unknown"
		}
	}

	if bus, ret := device.GetBusType(); ret == nvml.SUCCESS {
		if s, ok := busTypeToString[bus]; ok {
			config.BusType = s
		} else {
			config.BusType = "Unknown"
		}
	}

	if src, ret := device.GetPowerSource(); ret == nvml.SUCCESS {
		if s, ok := powerSourceToString[src]; ok {
			config.PowerSource = s
		} else {
			config.PowerSource = "Unknown"
		}
	}

	if major, minor, ret := device.GetCudaComputeCapability(); ret == nvml.SUCCESS {
		config.CudaCapabilityMajor = strconv.Itoa(major)
		config.CudaCapabilityMinor = strconv.Itoa(minor)
	}

	if v, ret := nvml.SystemGetCudaDriverVersion_v2(); ret == nvml.SUCCESS {
		config.CudaDriverVersion = fmt.Sprintf("%d.%d", v/1000, (v%1000)/10)
	}

	config.DriverVersion = nvmlGet(nvml.SystemGetDriverVersion, "")

	if t, ret := device.GetTemperatureThreshold(nvml.TEMPERATURE_THRESHOLD_SLOWDOWN); ret == nvml.SUCCESS {
		config.TemperatureThreshold = strconv.FormatUint(uint64(t), 10)
	}
	config.PowerManagementMode = int32(nvmlGet(device.GetPowerManagementMode, 0))
	config.PowerLimitWatts = float64(nvmlGet(device.GetPowerManagementLimit, 0)) / 1000.0 // Convert mW to W
	config.DefaultGraphicsClock = nvmlGetEnumParam(device.GetDefaultApplicationsClock, nvml.CLOCK_GRAPHICS, 0)
	config.DefaultSMClock = nvmlGetEnumParam(device.GetDefaultApplicationsClock, nvml.CLOCK_SM, 0)
	config.DefaultMemClock = nvmlGetEnumParam(device.GetDefaultApplicationsClock, nvml.CLOCK_MEM, 0)

	if eccMode, _, ret := device.GetEccMode(); ret == nvml.SUCCESS {
		config.ECCEnabled = eccMode == nvml.FEATURE_ENABLED
	}

	if computeMode, ret := device.GetComputeMode(); ret == nvml.SUCCESS {
		switch computeMode {
		case nvml.COMPUTEMODE_DEFAULT:
			config.ComputeMode = "Default"
		case nvml.COMPUTEMODE_EXCLUSIVE_THREAD:
			config.ComputeMode = "Exclusive Thread"
		case nvml.COMPUTEMODE_PROHIBITED:
			config.ComputeMode = "Prohibited"
		case nvml.COMPUTEMODE_EXCLUSIVE_PROCESS:
			config.ComputeMode = "Exclusive Process"
		default:
			config.ComputeMode = "Unknown"
		}
	}

	if persistenceMode, ret := device.GetPersistenceMode(); ret == nvml.SUCCESS {
		config.PersistenceMode = persistenceMode == nvml.FEATURE_ENABLED
	}

	if pciInfo, ret := device.GetPciInfo(); ret == nvml.SUCCESS {
		config.PciBusID = fmt.Sprintf("%04x", pciInfo.Bus)
		config.PciDeviceID = fmt.Sprintf("%04x", pciInfo.Device)
		config.PciDomainID = fmt.Sprintf("%04x", pciInfo.Domain)
		config.PciSubSystemID = fmt.Sprintf("%04x", pciInfo.PciSubSystemId)
		config.PciBusIdFull = int8ArrayToString(pciInfo.BusId[:])
	}

	//config.NumaNode = nvmlGet(device.GetNumaNodeId, 0)
	config.PowerLimitWatts = float64(nvmlGet(device.GetPowerManagementLimit, 0)) / 1000.0 // Convert mW to W

	return config
}

func DevicePerformanceSum(a, b GPUPerformance) GPUPerformance {
	return GPUPerformance{
		GPUUtilization:        a.GPUUtilization + b.GPUUtilization,
		MemoryUtilization:     a.MemoryUtilization + b.MemoryUtilization,
		EncoderUtilization:    a.EncoderUtilization + b.EncoderUtilization,
		DecoderUtilization:    a.DecoderUtilization + b.DecoderUtilization,
		MemoryTotal:           a.MemoryTotal + b.MemoryTotal,
		MemoryUsed:            a.MemoryUsed + b.MemoryUsed,
		MemoryReserved:        a.MemoryReserved + b.MemoryReserved,
		MemoryFree:            a.MemoryFree + b.MemoryFree,
		PowerUsageWatts:       a.PowerUsageWatts + b.PowerUsageWatts,
		PowerLimitWatts:       a.PowerLimitWatts + b.PowerLimitWatts,
		GraphicsClockMHz:      a.GraphicsClockMHz + b.GraphicsClockMHz,
		SMClockMHz:            a.SMClockMHz + b.SMClockMHz,
		MemoryClockMHz:        a.MemoryClockMHz + b.MemoryClockMHz,
		PState:                a.PState + b.PState,
		TemperatureC:          a.TemperatureC + b.TemperatureC,
		FanSpeedPercent:       a.FanSpeedPercent + b.FanSpeedPercent,
		PcieLinkGenCurrent:    a.PcieLinkGenCurrent + b.PcieLinkGenCurrent,
		PcieLinkWidthCurrent:  a.PcieLinkWidthCurrent + b.PcieLinkWidthCurrent,
		PcieTxThroughput:      a.PcieTxThroughput + b.PcieTxThroughput,
		PcieRxThroughput:      a.PcieRxThroughput + b.PcieRxThroughput,
		RunningProcessesCount: a.RunningProcessesCount + b.RunningProcessesCount,
		ComputeProcesses:      b.ComputeProcesses,  // Not summed just take from b, calculated elsewhere
		GraphicsProcesses:     b.GraphicsProcesses, // Not summed just take from b, calculated elsewhere
	}
}

func DevicePerformanceAverage(total GPUPerformance, count int) GPUPerformance {
	if count == 0 {
		return total
	}
	return GPUPerformance{
		GPUUtilization:        total.GPUUtilization / count,
		MemoryUtilization:     total.MemoryUtilization / count,
		EncoderUtilization:    total.EncoderUtilization / count,
		DecoderUtilization:    total.DecoderUtilization / count,
		MemoryTotal:           total.MemoryTotal / uint64(count),
		MemoryUsed:            total.MemoryUsed / uint64(count),
		MemoryReserved:        total.MemoryReserved / uint64(count),
		MemoryFree:            total.MemoryFree / uint64(count),
		PowerUsageWatts:       total.PowerUsageWatts / float64(count),
		PowerLimitWatts:       total.PowerLimitWatts / float64(count),
		GraphicsClockMHz:      total.GraphicsClockMHz / count,
		SMClockMHz:            total.SMClockMHz / count,
		MemoryClockMHz:        total.MemoryClockMHz / count,
		PState:                total.PState / count,
		TemperatureC:          total.TemperatureC / count,
		FanSpeedPercent:       total.FanSpeedPercent / count,
		PcieLinkGenCurrent:    total.PcieLinkGenCurrent / count,
		PcieLinkWidthCurrent:  total.PcieLinkWidthCurrent / count,
		PcieTxThroughput:      total.PcieTxThroughput / uint32(count),
		PcieRxThroughput:      total.PcieRxThroughput / uint32(count),
		RunningProcessesCount: total.RunningProcessesCount / count,
		ComputeProcesses:      total.ComputeProcesses,  // Not averaged
		GraphicsProcesses:     total.GraphicsProcesses, // Not averaged
	}
}

func (d *GPUPerformance) MemoryUtilPercent() float64 {
	if d.MemoryTotal == 0 {
		return 0
	}
	return float64(d.MemoryUsed+d.MemoryReserved) / float64(d.MemoryTotal) * 100.0
}

func (d *GPUPerformance) GetStringPerformanceState() GPUPerformanceString {

	return GPUPerformanceString{
		GPUUtilization:        strconv.Itoa(d.GPUUtilization),
		MemoryUtilization:     strconv.Itoa(d.MemoryUtilization),
		EncoderUtilization:    strconv.Itoa(d.EncoderUtilization),
		DecoderUtilization:    strconv.Itoa(d.DecoderUtilization),
		MemoryTotal:           strconv.FormatUint(d.MemoryTotal, 10),
		MemoryUsed:            strconv.FormatUint(d.MemoryUsed, 10),
		MemoryReserved:        strconv.FormatUint(d.MemoryReserved, 10),
		MemoryFree:            strconv.FormatUint(d.MemoryFree, 10),
		PowerUsageWatts:       strconv.FormatFloat(d.PowerUsageWatts, 'f', 2, 64),
		PowerLimitWatts:       strconv.FormatFloat(d.PowerLimitWatts, 'f', 2, 64),
		GraphicsClockMHz:      strconv.Itoa(d.GraphicsClockMHz * 1_000_000), // Convert MHz to Hz
		SMClockMHz:            strconv.Itoa(d.SMClockMHz * 1_000_000),       // Convert MHz to Hz
		MemoryClockMHz:        strconv.Itoa(d.MemoryClockMHz * 1_000_000),   // Convert MHz to Hz
		PState:                strconv.Itoa(d.PState),
		TemperatureC:          strconv.Itoa(d.TemperatureC),
		FanSpeedPercent:       strconv.Itoa(d.FanSpeedPercent),
		PcieLinkGenCurrent:    strconv.Itoa(d.PcieLinkGenCurrent),
		PcieLinkWidthCurrent:  strconv.Itoa(d.PcieLinkWidthCurrent),
		PcieTxThroughput:      strconv.Itoa(int(d.PcieTxThroughput)),
		PcieRxThroughput:      strconv.Itoa(int(d.PcieRxThroughput)),
		RunningProcessesCount: strconv.Itoa(d.RunningProcessesCount),
	}
}

func GetDevicePerformanceState(device nvml.Device) GPUPerformance {
	var performance GPUPerformance

	if utilization, ret := device.GetUtilizationRates(); ret == nvml.SUCCESS {
		performance.GPUUtilization = int(utilization.Gpu)
		performance.MemoryUtilization = int(utilization.Memory)
	}

	performance.TemperatureC = int(nvmlGetEnumParam(device.GetTemperature, nvml.TEMPERATURE_GPU, 0))

	performance.EncoderUtilization = int(nvmlGetFirst(device.GetEncoderUtilization, 0))
	performance.DecoderUtilization = int(nvmlGetFirst(device.GetDecoderUtilization, 0))

	if memInfo, ret := device.GetMemoryInfo_v2(); ret == nvml.SUCCESS {
		performance.MemoryTotal = memInfo.Total
		performance.MemoryUsed = memInfo.Used
		performance.MemoryReserved = memInfo.Reserved
		performance.MemoryFree = memInfo.Free
	}

	performance.PowerUsageWatts = float64(nvmlGet(device.GetPowerUsage, 0)) / 1000.0            // Convert mW to W
	performance.PowerLimitWatts = float64(nvmlGet(device.GetPowerManagementLimit, 0)) / 1000.0 // Convert mW to W (current power cap)

	if graphicsClock, ret := device.GetClockInfo(nvml.CLOCK_GRAPHICS); ret == nvml.SUCCESS {
		performance.GraphicsClockMHz = int(graphicsClock)
	}

	if smClock, ret := device.GetClockInfo(nvml.CLOCK_SM); ret == nvml.SUCCESS {
		performance.SMClockMHz = int(smClock)
	}

	if memClock, ret := device.GetClockInfo(nvml.CLOCK_MEM); ret == nvml.SUCCESS {
		performance.MemoryClockMHz = int(memClock)
	}

	performance.PState = int(nvmlGet(device.GetPerformanceState, nvml.PSTATE_UNKNOWN))

	if temp, ret := device.GetTemperature(nvml.TEMPERATURE_COUNT); ret == nvml.SUCCESS {
		performance.TemperatureC = int(temp)
	}

	performance.FanSpeedPercent = int(nvmlGet(device.GetFanSpeed, 0))

	performance.PcieLinkGenCurrent = nvmlGet(device.GetCurrPcieLinkGeneration, 0)
	performance.PcieLinkWidthCurrent = nvmlGet(device.GetCurrPcieLinkWidth, 0)
	performance.PcieRxThroughput = nvmlGetEnumParam(device.GetPcieThroughput, nvml.PCIE_UTIL_RX_BYTES, 0) / (1024 * 1024)
	performance.PcieTxThroughput = nvmlGetEnumParam(device.GetPcieThroughput, nvml.PCIE_UTIL_TX_BYTES, 0) / (1024 * 1024)

	return performance
}

func addMemoryForProcesses(totalMem map[uint32]uint64, getter func() ([]nvml.ProcessInfo, nvml.Return)) uint32 {
	length := uint32(0)
	if procs, ret := getter(); ret == nvml.SUCCESS {
		for _, p := range procs {
			totalMem[p.Pid] += p.UsedGpuMemory
		}
		length = uint32(len(procs))
	}
	return length
}

func CollectDevicePerformanceMinuteSample(device nvml.Device) (GPUPerformance, error) {
	duration := 600 // 100 ms intervals for 60 seconds

	totalPerformance := GPUPerformance{}
	sampleCount := 0

	ticker := time.NewTicker(100 * time.Millisecond)
	defer ticker.Stop()

	fmt.Println("Starting 60-second GPU performance sampling...")

	for range ticker.C {
		performance := GetDevicePerformanceState(device)
		if sampleCount != 0 {
			totalPerformance = DevicePerformanceSum(totalPerformance, performance)
		} else {
			// First sample, initialize totalPerformance
			totalPerformance = performance
		}
		sampleCount++

		if sampleCount >= duration {
			break
		}
	}

	averagePerformance := DevicePerformanceAverage(totalPerformance, sampleCount)

	return averagePerformance, nil
}

func CollectDeviceProcessInfo(device nvml.Device) ([]GPUComputeProcess, []GPUGraphicsProcess) {

	duration := 60 // seconds

	computeLength := uint32(0)
	graphicsLength := uint32(0)

	totalMemCompute := map[uint32]uint64{}
	totalMemGraphics := map[uint32]uint64{}
	sampleCount := 0

	ticker := time.NewTicker(1 * time.Second)
	defer ticker.Stop()

	fmt.Println("Starting 60-second GPU process memory sampling...")

	start := time.Now()
	for range ticker.C {
		computeLength += addMemoryForProcesses(totalMemCompute, device.GetComputeRunningProcesses)
		graphicsLength += addMemoryForProcesses(totalMemGraphics, device.GetGraphicsRunningProcesses)
		sampleCount++

		if sampleCount >= duration {
			break
		}
	}

	elapsed := time.Since(start).Round(time.Millisecond)

	fmt.Printf("Collected %d samples over %v\n\n", sampleCount, elapsed)
	fmt.Println("Average GPU memory usage per process (MB):")

	computeProcesses := createProcessSlice[GPUComputeProcess](totalMemCompute, sampleCount)
	graphicsProcesses := createProcessSlice[GPUGraphicsProcess](totalMemGraphics, sampleCount)

	return computeProcesses, graphicsProcesses
}

func createProcessSlice[T interface{ ~struct{ GPUProcess } }](totalMem map[uint32]uint64, sampleCount int) []T {
	processes := make([]T, 0, len(totalMem))
	for pid, mem := range totalMem {
		var process = T{
			GPUProcess: GPUProcess{
				PID:           pid,
				UsedGpuMemory: mem / uint64(sampleCount),
			},
		}
		processes = append(processes, process)
	}
	return processes
}
