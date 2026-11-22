package docker

import (
	"fmt"
	"math"
	"myagent/logger"
	"myagent/model"
	"myagent/system/extendables"
	"os"
	"os/exec"
	"strconv"
	"strings"
	"sync"
)

const (
	EntityDockerContainer = "docker-container"
	EntityDockerVolume    = "docker-volume"
	collectionInterval    = 60 // seconds, matches the manager collection loop
)

type containerLastState struct {
	cpuTotalUsage     int64
	systemCPUUsage    int64
	readBytesCounter  map[string]int64
	writeBytesCounter map[string]int64
	readIOCounter     map[string]int64
	writeIOCounter    map[string]int64
	rxBytes           int64
	txBytes           int64
}

type DockerContainerCollector struct {
	extendables.SystemUUID
	client        *dockerClient
	lastState     map[string]*containerLastState
	physicalDisks map[string]bool
	// cgroupPaths caches the resolved cgroup v2 directory per container ID.
	cgroupPaths map[string]string
	mu          sync.Mutex
	log         *logger.Logger
}

func NewDockerContainerCollector(UUID string) *DockerContainerCollector {
	return &DockerContainerCollector{
		SystemUUID:  extendables.SystemUUID{UUID: UUID},
		lastState:   make(map[string]*containerLastState),
		cgroupPaths: make(map[string]string),
		log:         logger.GetLogger("docker_container"),
	}
}

func (c *DockerContainerCollector) Name() string {
	return "docker_container"
}

func (c *DockerContainerCollector) GetEntityType() model.EntityType {
	return model.EntityType(EntityDockerContainer)
}

// TryInit checks that the Docker socket is accessible and initialises the client.
func (c *DockerContainerCollector) TryInit() error {
	socketPath := "/var/run/docker.sock"
	if _, err := os.Stat(socketPath); err != nil {
		return fmt.Errorf("docker socket not found at %s: %w", socketPath, err)
	}
	c.client = newDockerClient(socketPath)
	if _, err := c.client.listContainers(); err != nil {
		return fmt.Errorf("failed to list containers: %w", err)
	}

	c.log.Info("Docker container collector initialised, socket: %s", socketPath)
	c.loadPhysicalDisks()
	return nil
}

func (c *DockerContainerCollector) loadPhysicalDisks() {
	output, err := exec.Command("lsblk", "-d").Output()
	if err != nil {
		c.log.Error("Failed to enumerate physical disks via lsblk: %v", err)
		return
	}
	disks := make(map[string]bool)
	for _, line := range strings.Split(string(output), "\n") {
		fields := strings.Fields(line)
		if len(fields) < 2 || fields[0] == "NAME" {
			continue
		}
		// fields[1] is the MAJ:MIN column (e.g. "8:0")
		disks[fields[1]] = true
	}
	c.mu.Lock()
	c.physicalDisks = disks
	c.mu.Unlock()
	c.log.Info("Loaded %d physical disk entries", len(disks))
}

func (c *DockerContainerCollector) Collect() (model.ConfigurationMetricsCollection, model.MetricsCollection, []model.Architecture, error) {
	confMetrics := model.NewConfigurationMetricsCollection()
	metrics := model.NewMetricsCollection()
	var architectures []model.Architecture

	c.mu.Lock()
	physicalDisks := c.physicalDisks
	c.mu.Unlock()

	containers, err := c.client.listContainers()
	if err != nil {
		c.log.Error("Failed to list containers: %v", err)
		return confMetrics, metrics, architectures, fmt.Errorf("failed to list containers: %w", err)
	}
	c.log.Info("Found %d containers", len(containers))

	hostArch := c.client.GetHostArch()
	hostArch.AddParent(c.UUID)
	architectures = append(architectures, hostArch)

	for _, container := range containers {
		name := container.Id
		if len(container.Names) > 0 {
			name = strings.TrimPrefix(container.Names[0], "/")
		}

		c.log.Debug("Processing container %s (ID: %s, Image: %s, State: %s)", name, container.Id, container.Image, container.State)
		arch := model.NewBasicArchitecture(container.Id, name, "docker", "container", "linux")
		arch.AddParent(c.UUID)
		arch.AddParent(hostArch.GetItemID())
		// Volume→container relationship is defined by the volume (volume.collector.go AddParent)
		architectures = append(architectures, arch)

		confMetrics.SetValue(container.Id, "name", name)
		confMetrics.SetValue(container.Id, "image", container.Image)
		confMetrics.SetValue(container.Id, "state", container.State)

		ms := model.NewMetricSet()

		if container.State == "running" {
			stats, err := c.client.getContainerStats(container.Id)
			if err != nil {
				c.log.Error("Failed to get stats for container %s: %v", name, err)
				continue
			}
			if stats.MemoryStats.Limit == 0 {
				c.log.Error("Memory limit is 0 for container %s, skipping", name)
				continue
			}

			ms.AddMetricValue("size_rw", strconv.FormatInt(container.SizeRw, 10))
			ms.AddMetricValue("size_root_fs", strconv.FormatInt(container.SizeRootFs, 10))

			// Memory – subtract page cache to get real working-set usage.
			// cgroups v1 stores it as "cache"; cgroups v2 uses "inactive_file".
			cache := stats.MemoryStats.Stats["cache"]
			if cache == 0 {
				cache = stats.MemoryStats.Stats["inactive_file"]
			}
			memUsed := stats.MemoryStats.Usage - cache
			if memUsed < 0 {
				memUsed = stats.MemoryStats.Usage
			}
			memAvailable := stats.MemoryStats.Limit
			memFree := memAvailable - memUsed
			memUsagePct := int64(math.Ceil(float64(memUsed) / float64(memAvailable) * 100))

			ms.AddMetricValue("memory_used", strconv.FormatInt(memUsed, 10))
			ms.AddMetricValue("memory_available", strconv.FormatInt(memAvailable, 10))
			ms.AddMetricValue("memory_free", strconv.FormatInt(memFree, 10))
			ms.AddMetricValue("memory_usage", strconv.FormatInt(memUsagePct, 10))

			// CPU – requires a previous sample to compute a delta.
			prev, hasPrev := c.lastState[container.Id]
			if hasPrev {
				cpuDelta := stats.CPUStats.CPUUsage.TotalUsage - prev.cpuTotalUsage
				sysDelta := stats.CPUStats.SystemCPUUsage - prev.systemCPUUsage
				numCPUs := stats.CPUStats.OnlineCPUs
				if numCPUs == 0 {
					numCPUs = 1
				}
				cpuUsage := int64(0)
				if sysDelta > 0 {
					cpuUsage = int64(math.Floor(float64(cpuDelta) / float64(sysDelta) * float64(numCPUs) * 100))
				}
				ms.AddMetricValue("cpu_number", strconv.Itoa(numCPUs))
				ms.AddMetricValue("cpu_usage", strconv.FormatInt(cpuUsage, 10))
				ms.AddMetricValue("cpu_cores_usage", fmt.Sprintf("%.2f", float64(numCPUs)*float64(cpuUsage)/100.0))
			}

			// Disk I/O – accumulate counters for physical disks only.
			readBytesCounter := make(map[string]int64)
			writeBytesCounter := make(map[string]int64)
			readIOCounter := make(map[string]int64)
			writeIOCounter := make(map[string]int64)

			for _, e := range stats.BlkioStats.IoServiceBytesRecursive {
				key := fmt.Sprintf("%d:%d", e.Major, e.Minor)
				if !physicalDisks[key] {
					continue
				}
				switch strings.ToLower(e.Op) {
				case "read":
					readBytesCounter[key] = e.Value
				case "write":
					writeBytesCounter[key] = e.Value
				}
			}
			for _, e := range stats.BlkioStats.IoServicedRecursive {
				key := fmt.Sprintf("%d:%d", e.Major, e.Minor)
				if !physicalDisks[key] {
					continue
				}
				switch strings.ToLower(e.Op) {
				case "read":
					readIOCounter[key] = e.Value
				case "write":
					writeIOCounter[key] = e.Value
				}
			}

			if len(stats.BlkioStats.IoServicedRecursive) == 0 && cgroupV2() {
				for key, entry := range c.containerIOStat(container.Id) {
					if !physicalDisks[key] {
						continue
					}
					readIOCounter[key] = entry.rios
					writeIOCounter[key] = entry.wios
				}
			}

			if hasPrev {
				readBytes := sumDeltas(readBytesCounter, prev.readBytesCounter)
				writeBytes := sumDeltas(writeBytesCounter, prev.writeBytesCounter)
				readIO := sumDeltas(readIOCounter, prev.readIOCounter)
				writeIO := sumDeltas(writeIOCounter, prev.writeIOCounter)

				ms.AddMetricValue("read_bytes", strconv.FormatInt(int64(math.Ceil(float64(readBytes)/collectionInterval)), 10))
				ms.AddMetricValue("write_bytes", strconv.FormatInt(int64(math.Ceil(float64(writeBytes)/collectionInterval)), 10))
				ms.AddMetricValue("read_io", strconv.FormatInt(int64(math.Ceil(float64(readIO)/collectionInterval)), 10))
				ms.AddMetricValue("write_io", strconv.FormatInt(int64(math.Ceil(float64(writeIO)/collectionInterval)), 10))
			}

			rxBytes := int64(0)
			txBytes := int64(0)
			for _, n := range stats.Networks {
				rxBytes += n.RxBytes
				txBytes += n.TxBytes
			}
			if hasPrev {
				ms.AddMetricValue("rx_bytes", strconv.FormatInt(int64(math.Ceil(float64(rxBytes-prev.rxBytes)/collectionInterval)), 10))
				ms.AddMetricValue("tx_bytes", strconv.FormatInt(int64(math.Ceil(float64(txBytes-prev.txBytes)/collectionInterval)), 10))
			}

			c.lastState[container.Id] = &containerLastState{
				cpuTotalUsage:     stats.CPUStats.CPUUsage.TotalUsage,
				systemCPUUsage:    stats.CPUStats.SystemCPUUsage,
				readBytesCounter:  readBytesCounter,
				writeBytesCounter: writeBytesCounter,
				readIOCounter:     readIOCounter,
				writeIOCounter:    writeIOCounter,
				rxBytes:           rxBytes,
				txBytes:           txBytes,
			}
			c.log.Debug("Container %s: mem_used=%d, mem_available=%d, mem_free=%d, mem_usage=%d%%", name, memUsed, memAvailable, memFree, memUsagePct)

		} else {
			// Stopped container – report zeros so the backend knows it existed.
			ms.AddMetricValue("size_rw", "0")
			ms.AddMetricValue("size_root_fs", strconv.FormatInt(container.SizeRootFs, 10))
			ms.AddMetricValue("memory_used", "0")
			ms.AddMetricValue("memory_available", "0")
			ms.AddMetricValue("memory_free", "0")
			ms.AddMetricValue("memory_usage", "0")
			ms.AddMetricValue("cpu_number", "0")
			ms.AddMetricValue("cpu_usage", "0")
			ms.AddMetricValue("cpu_cores_usage", "0")
			ms.AddMetricValue("read_bytes", "0")
			ms.AddMetricValue("write_bytes", "0")
			ms.AddMetricValue("read_io", "0")
			ms.AddMetricValue("write_io", "0")
			ms.AddMetricValue("rx_bytes", "0")
			ms.AddMetricValue("tx_bytes", "0")

			// Drop stale state so we don't get bogus deltas when it restarts.
			delete(c.lastState, container.Id)
			delete(c.cgroupPaths, container.Id)
		}

		metrics.AddEntity(container.Id, ms)
	}

	return confMetrics, metrics, architectures, nil
}

func sumDeltas(current, prev map[string]int64) int64 {
	total := int64(0)
	for key, prevVal := range prev {
		if cur, ok := current[key]; ok && cur >= prevVal {
			total += cur - prevVal
		}
	}
	return total
}
