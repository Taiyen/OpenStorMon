//go:build nvml

package nvidia

import (
	"fmt"
	"myagent/model"
	"myagent/system/extendables"
	"strconv"
	"sync"

	"github.com/NVIDIA/go-nvml/pkg/nvml"
)

type NvidiaGpuCollector struct {
	extendables.SystemUUID
}

func NewNvidiaGpuCollector(UUID string) *NvidiaGpuCollector {
	return &NvidiaGpuCollector{
		SystemUUID: extendables.SystemUUID{UUID: UUID},
	}
}

func (c *NvidiaGpuCollector) GetEntityType() model.EntityType {
	return model.EntityType(EntityNvidiaGPU)
}

func (c *NvidiaGpuCollector) Name() string {
	return "nvidia_gpu"
}

func (c *NvidiaGpuCollector) CollectSingleGPUArchAndConf(devicePtr *nvml.Device, metrics *model.ConfigurationMetricsCollection, serverHostname string) (model.Architecture, error) {

	device := *devicePtr
	config := GetDeviceInfo(device)

	if config.UUID == "" || config.Name == "" {
		return model.Architecture{}, fmt.Errorf("failed to get device UUID or Name")
	}

	// The model name alone is not unique (e.g. several identical cards in one host),
	// so disambiguate the label with the PCI bus address (as reported by nvidia-smi).
	label := config.Name
	if config.PciBusIdFull != "" {
		label = fmt.Sprintf("%s - %s (%s)", serverHostname, config.Name, config.PciBusIdFull)
	}

	arch := model.NewBasicArchitecture(config.UUID, label, "gpu", "gpu", "linux")
	arch.AddParent(c.UUID)

	metrics.SetValue(config.UUID, "architecture", config.Architecture)
	metrics.SetValue(config.UUID, "brand", config.Brand)
	metrics.SetValue(config.UUID, "bus_type", config.BusType)
	metrics.SetValue(config.UUID, "cuda_capability_major", config.CudaCapabilityMajor)
	metrics.SetValue(config.UUID, "cuda_capability_minor", config.CudaCapabilityMinor)
	metrics.SetValue(config.UUID, "cuda_driver_version", config.CudaDriverVersion)
	metrics.SetValue(config.UUID, "driver_version", config.DriverVersion)
	metrics.SetValue(config.UUID, "pcie_link_gen", config.MaxPcieLinkGen)
	metrics.SetValue(config.UUID, "pcie_link_width", config.MaxPcieLinkWidth)
	metrics.SetValue(config.UUID, "operation_mode", config.ComputeMode)
	metrics.SetValue(config.UUID, "num_fans", config.NumFans)
	metrics.SetValue(config.UUID, "power_source", config.PowerSource)
	metrics.SetValue(config.UUID, "serial", config.Serial)
	metrics.SetValue(config.UUID, "temperature_threshold", config.TemperatureThreshold)
	metrics.SetValue(config.UUID, "vbios_version", config.VbiosVersion)

	return arch, nil
}

func (c *NvidiaGpuCollector) CollectSingleGPUPerf(devicePtr *nvml.Device, metrics *model.MetricsCollection) error {

	device := *devicePtr
	uuid, ret := device.GetUUID()
	if ret != nvml.SUCCESS {
		return fmt.Errorf("failed to get device UUID: %v", nvml.ErrorString(ret))
	}

	numPerf, err := CollectDevicePerformanceMinuteSample(device)
	if err != nil {
		return fmt.Errorf("failed to collect device performance sample for uuid %s: %v", uuid, err)
	}

	perf := numPerf.GetStringPerformanceState()
	metricSet := model.NewMetricSet()

	metricSet.AddMetricValue("decoder_utilization", perf.DecoderUtilization)
	metricSet.AddMetricValue("encoder_utilization", perf.EncoderUtilization)
	metricSet.AddMetricValue("memory_total", perf.MemoryTotal)
	metricSet.AddMetricValue("memory_free", perf.MemoryFree)
	metricSet.AddMetricValue("memory_used", perf.MemoryUsed)
	metricSet.AddMetricValue("memory_reserved", perf.MemoryReserved)
	metricSet.AddMetricValue("gpu_util", perf.GPUUtilization)
	metricSet.AddMetricValue("memory_activity", perf.MemoryUtilization)
	metricSet.AddMetricValue("memory_util_gpu", strconv.FormatFloat(numPerf.MemoryUtilPercent(), 'f', 2, 64))
	metricSet.AddMetricValue("temperature", perf.TemperatureC)
	metricSet.AddMetricValue("power_usage", perf.PowerUsageWatts)
	metricSet.AddMetricValue("power_usage_cap", perf.PowerLimitWatts)
	metricSet.AddMetricValue("fan_speed", perf.FanSpeedPercent)
	metricSet.AddMetricValue("pcie_linkgen", perf.PcieLinkGenCurrent)
	metricSet.AddMetricValue("pcie_linkwidth", perf.PcieLinkWidthCurrent)
	metricSet.AddMetricValue("sm_clock", perf.SMClockMHz)
	metricSet.AddMetricValue("pcie_rx", perf.PcieRxThroughput)
	metricSet.AddMetricValue("pcie_tx", perf.PcieTxThroughput)

	metrics.AddEntity(uuid, metricSet)
	return nil
}

func (c *NvidiaGpuCollector) Collect() (model.ConfigurationMetricsCollection, model.MetricsCollection, []model.Architecture, error) {

	metrics := model.NewMetricsCollection()
	confMetrics := model.NewConfigurationMetricsCollection()
	var architectures []model.Architecture
	count, ret := nvml.DeviceGetCount()
	if ret != nvml.SUCCESS {
		return nil, metrics, nil, fmt.Errorf("failed to get device count: %v", nvml.ErrorString(ret))
	}

	wgGroup := sync.WaitGroup{}
	wgGroup.Add(count)

	for i := 0; i < count; i++ {
		device, ret := nvml.DeviceGetHandleByIndex(i)
		if ret != nvml.SUCCESS {
			fmt.Printf("failed to get device handle for index %d: %v", i, nvml.ErrorString(ret))
		}

		go func(device nvml.Device) {
			defer wgGroup.Done()
			if err := c.CollectSingleGPUPerf(&device, &metrics); err != nil {
				fmt.Printf("failed to collect metrics for device %d: %v\n", i, err)
			}
		}(device)
	}

	serverHostname := GetServerHostname()

	for i := 0; i < count; i++ {
		device, ret := nvml.DeviceGetHandleByIndex(i)
		if ret != nvml.SUCCESS {
			fmt.Printf("failed to get device handle for index %d: %v", i, nvml.ErrorString(ret))
		}

		arch, err := c.CollectSingleGPUArchAndConf(&device, &confMetrics, serverHostname)
		if err != nil {
			fmt.Printf("failed to collect architecture and configuration for device %d: %v\n", i, err)
		}
		fmt.Printf("Collected architecture for device %d: %+v\n", i, arch)
		architectures = append(architectures, arch)
	}

	wgGroup.Wait()
	return confMetrics, metrics, architectures, nil
}

func (c *NvidiaGpuCollector) TryInit() error {
	ret := nvml.Init()
	if ret != nvml.SUCCESS {
		return fmt.Errorf("failed to initialize NVML: %v", nvml.ErrorString(ret))
	}
	fmt.Printf("NVML initialized.\n")
	return nil
}
