//go:build !nvml

package nvidia

import (
	"fmt"
	"myagent/model"
	"myagent/system/extendables"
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
	return model.EntityType("CantCollectNvidiaGPU")
}

func (c *NvidiaGpuCollector) Name() string {
	return "nvidia_gpu"
}

func (c *NvidiaGpuCollector) Collect() (model.ConfigurationMetricsCollection, model.MetricsCollection, []model.Architecture, error) {
	return nil, nil, nil, nil
}

func (c *NvidiaGpuCollector) TryInit() error {
	return fmt.Errorf("NVML support not compiled in")
}
