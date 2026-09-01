package docker

import (
	"fmt"
	"myagent/logger"
	"myagent/model"
	"myagent/system/extendables"
	"os"
	"strconv"
)

// DockerVolumeCollector collects size metrics and architecture for Docker volumes.
type DockerVolumeCollector struct {
	extendables.SystemUUID
	client *dockerClient
	log    *logger.Logger
}

func NewDockerVolumeCollector(UUID string) *DockerVolumeCollector {
	return &DockerVolumeCollector{
		SystemUUID: extendables.SystemUUID{UUID: UUID},
		log:        logger.GetLogger("docker_volume"),
	}
}

func (c *DockerVolumeCollector) Name() string {
	return "docker_volume"
}

func (c *DockerVolumeCollector) GetEntityType() model.EntityType {
	return model.EntityType(EntityDockerVolume)
}

// TryInit checks that the Docker socket is accessible and initialises the client.
func (c *DockerVolumeCollector) TryInit() error {
	socketPath := "/var/run/docker.sock"
	if _, err := os.Stat(socketPath); err != nil {
		return fmt.Errorf("docker socket not found at %s: %w", socketPath, err)
	}
	c.client = newDockerClient(socketPath)
	if _, err := c.client.listVolumes(); err != nil {
		return fmt.Errorf("failed to list volumes: %w", err)
	}
	c.log.Info("Docker volume collector initialised, socket: %s", socketPath)
	return nil
}

// Collect implements ConfigurationCollector.
func (c *DockerVolumeCollector) Collect() (model.ConfigurationMetricsCollection, model.MetricsCollection, []model.Architecture, error) {
	confMetrics := model.NewConfigurationMetricsCollection()
	metrics := model.NewMetricsCollection()
	var architectures []model.Architecture

	volumeList, err := c.client.listVolumes()
	if err != nil {
		return confMetrics, metrics, architectures, fmt.Errorf("failed to list volumes: %w", err)
	}
	c.log.Info("Found %d volumes", len(volumeList.Volumes))

	// GET /volumes does not compute UsageData; sizes come from GET /system/df.
	// Treat a df failure as non-fatal so the rest of the metadata still reports.
	sizes, err := c.client.getVolumeSizes()
	if err != nil {
		c.log.Error("Failed to get volume sizes from /system/df: %v", err)
		sizes = map[string]int64{}
	}

	hostArch := c.client.GetHostArch()

	for _, vol := range volumeList.Volumes {
		uuid := volumeID(c.UUID, vol.Name)

		arch := model.NewBasicArchitecture(uuid, vol.Name, "docker", "volume", "docker")
		arch.AddParent(c.UUID)
		arch.AddParent(hostArch.GetItemID())
		architectures = append(architectures, arch)

		confMetrics.SetValue(uuid, "driver", vol.Driver)
		confMetrics.SetValue(uuid, "mountpoint", vol.Mountpoint)

		size := sizes[vol.Name]
		ms := model.NewMetricSet()
		ms.AddMetricValue("size", strconv.FormatInt(size, 10))
		metrics.AddEntity(uuid, ms)
	}

	return confMetrics, metrics, architectures, nil
}
