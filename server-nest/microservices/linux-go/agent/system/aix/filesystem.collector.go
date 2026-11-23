package aix

import (
	"fmt"
	"myagent/logger"
	"myagent/model"
	"myagent/system/extendables"
	"myagent/utils"
	"strings"
)

const EntityFS = "filesystem"

type FsTable struct {
	MountedOn string `json:"mounted_on"`
	Label     string `json:"label"`
	Total     string `json:"total"`
	Used      string `json:"used"`
	Available string `json:"available"`
	Usage     string `json:"usage"`
}

type AIXFilesystemCollector struct {
	extendables.SystemUUID
	logger    *logger.Logger
	noLocalDf bool // df does not support "-T local"
}

func NewAIXFilesystemCollector(UUID string) *AIXFilesystemCollector {
	return &AIXFilesystemCollector{
		SystemUUID: extendables.SystemUUID{UUID: UUID},
		logger:     logger.GetLogger("aix_filesystem"),
	}
}

func (c *AIXFilesystemCollector) TryInit() error {
	return nil
}

func (c *AIXFilesystemCollector) GetEntityType() model.EntityType {
	return model.EntityType(EntityFS)
}

func (c *AIXFilesystemCollector) Name() string {
	return "aix_filesystem"
}

func (c *AIXFilesystemCollector) Collect() (model.ConfigurationMetricsCollection, model.MetricsCollection, []model.Architecture, error) {
	configuration := model.NewConfigurationMetricsCollection()
	collection := model.NewMetricsCollection()
	var architectures []model.Architecture

	// AIX 7 supports listing local filesystems only (excludes NFS); older AIX
	// falls back to plain "df -kI", remembered so it isn't retried every cycle.
	var output string
	var err error
	if !c.noLocalDf {
		output, err = runString("df", "-kIT", "local")
	}
	if c.noLocalDf || err != nil || strings.TrimSpace(output) == "" {
		if !c.noLocalDf {
			c.logger.Debug("[aix_filesystem] 'df -kIT local' unavailable (%v), falling back to 'df -kI'", err)
		}
		output, err = runString("df", "-kI")
		if err != nil {
			c.logger.Error("[aix_filesystem] df failed: %v", err)
			return configuration, collection, architectures, err
		}
		c.noLocalDf = true
	}

	fsMapping := make(map[int]FsTable)
	lines := strings.Split(output, "\n")
	for i, line := range lines {
		if strings.HasPrefix(strings.TrimSpace(line), "Filesystem") {
			continue
		}
		if !strings.Contains(line, "/") {
			continue
		}

		fields := strings.Fields(line)
		// Filesystem 1024-blocks Used Free %Used Mounted-on
		if len(fields) < 6 {
			continue
		}

		device := fields[0]
		mount := fields[5]

		if c.shouldSkip(fields) {
			c.logger.Debug("[aix_filesystem] skipping %s on %s", device, mount)
			continue
		}

		usage := strings.TrimSuffix(fields[4], "%")

		uuid := fmt.Sprintf("%s_%s_%s", c.UUID,
			strings.ToLower(utils.CreateHashKey("power"+mount)),
			strings.ToLower(utils.CreateHashKey("power"+device)))

		fsMapping[i] = FsTable{
			MountedOn: mount,
			Label:     device,
			Total:     utils.ConvertKbToGb(fields[1]),
			Used:      utils.ConvertKbToGb(fields[2]),
			Available: utils.ConvertKbToGb(fields[3]),
			Usage:     usage,
		}

		fsMetricSet := model.NewMetricSet()
		fsMetricSet.AddMetricValue("filesystem", device)
		fsMetricSet.AddMetricValue("fs_total", utils.ConvertKbToBytes(fields[1]))
		fsMetricSet.AddMetricValue("fs_used", utils.ConvertKbToBytes(fields[2]))
		fsMetricSet.AddMetricValue("fs_available", utils.ConvertKbToBytes(fields[3]))
		fsMetricSet.AddMetricValue("fs_usage", usage)
		fsMetricSet.AddMetricValue("mount_point", mount)
		collection.AddEntity(uuid, fsMetricSet)

		configuration.SetValue(uuid, "filesystem", device)
		configuration.SetValue(uuid, "mount_point", mount)

		arch := model.NewBasicArchitecture(uuid, mount, "linux", "fs", "linux")
		arch.AddParent(c.UUID)
		architectures = append(architectures, arch)

		c.logger.Debug("[aix_filesystem] %s on %s: total=%s used=%s free=%s usage=%s%%",
			device, mount, fields[1], fields[2], fields[3], usage)
	}

	configuration.SetJsonValue(c.UUID, "FS", fsMapping)
	c.logger.Debug("[aix_filesystem] collected %d filesystems", len(fsMapping))

	return configuration, collection, architectures, nil
}

func (c *AIXFilesystemCollector) shouldSkip(fields []string) bool {
	device := fields[0]
	mount := fields[5]

	if strings.Contains(mount, "/wpars/") || strings.HasPrefix(device, "/proc") || strings.Contains(device, ":/") {
		return true
	}
	for _, v := range fields[1:5] {
		if v == "-" {
			return true
		}
	}
	if fields[1] == "0" {
		return true
	}
	if mount == "/dev" || strings.HasPrefix(mount, "/dev/") {
		return true
	}
	return false
}
