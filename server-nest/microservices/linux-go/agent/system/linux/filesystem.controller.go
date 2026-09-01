package linux

import (
	"fmt"
	"myagent/logger"
	"myagent/model"
	"myagent/system/extendables"
	"myagent/utils"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
)

type FsTable struct {
	MountedOn string `json:"mounted_on"`
	Label     string `json:"label"`
	Total     string `json:"total"`
	Used      string `json:"used"`
	Available string `json:"available"`
	Usage     string `json:"usage"`
}
type LinuxFilesystemCollector struct {
	extendables.SystemUUID
	reSrDevice   *regexp.Regexp
	reLoopDevice *regexp.Regexp
	logger       *logger.Logger
}

func NewLinuxFilesystemCollector(UUID string) *LinuxFilesystemCollector {
	return &LinuxFilesystemCollector{
		SystemUUID:   extendables.SystemUUID{UUID: UUID},
		reSrDevice:   regexp.MustCompile(`^/dev/sr[0-9]$`),
		reLoopDevice: regexp.MustCompile(`^/dev/loop[0-9]`),
		logger:       logger.GetLogger("linux_filesystem"),
	}
}

func (c *LinuxFilesystemCollector) TryInit() error {
	return nil
}

func (c *LinuxFilesystemCollector) GetEntityType() model.EntityType {
	return model.EntityType(EntityFS)
}

func (c *LinuxFilesystemCollector) Name() string {
	return "linux_fs"
}

func getDFCommand() (string, error) {
	dfPath, err := exec.LookPath("df")
	if err != nil {
		return "", err
	}

	target, err := filepath.EvalSymlinks(dfPath)
	if err != nil {
		// If it's not a link, we just use the original path
		target = dfPath
	}

	if strings.Contains(target, "busybox") {
		return "df -kP", nil
	}
	return "df -klP", nil
}

func (c *LinuxFilesystemCollector) shouldSkip(columns []string, row string) bool {

	col0 := columns[0]
	if c.reSrDevice.MatchString(col0) ||
		strings.HasPrefix(col0, "/dev/cdrom") ||
		c.reLoopDevice.MatchString(col0) ||
		strings.HasPrefix(col0, "/snap/") ||
		strings.HasPrefix(col0, "/run/") {
		c.logger.Debug("Skipping filesystem: %s", col0)
		c.logger.Debug("Row: %s", row)
		c.logger.Debug("Didn't pass shouldSkip first check")
		return true
	}

	col5 := columns[5]
	if strings.HasPrefix(col5, "/sys/") ||
		strings.HasPrefix(col5, "/swap") ||
		strings.HasPrefix(col5, "/run/") ||
		strings.HasPrefix(col5, "/dev/") {
		c.logger.Debug("Skipping filesystem: %s", col5)
		c.logger.Debug("Row: %s", row)
		c.logger.Debug("Didn't pass shouldSkip second check")
		return true
	}

	if strings.HasPrefix(row, "efivarfs") ||
		strings.Contains(row, "/media/CDROM") ||
		strings.HasPrefix(row, "overlay ") ||
		strings.HasPrefix(row, "shm ") ||
		strings.HasPrefix(row, "cgmfs ") {
		c.logger.Debug("Skipping filesystem: %s", row)
		c.logger.Debug("Row: %s", row)
		c.logger.Debug("Didn't pass shouldSkip third check")
		return true
	}

	return false
}

func (c *LinuxFilesystemCollector) Collect() (model.ConfigurationMetricsCollection, model.MetricsCollection, []model.Architecture, error) {
	configuration := model.NewConfigurationMetricsCollection()
	collection := model.NewMetricsCollection()
	var architectures []model.Architecture

	dfCmd, err := getDFCommand()
	if err != nil {
		c.logger.Error("Error getting df command: %w", err)
		return configuration, collection, architectures, err
	}

	output, err := utils.ExecuteCmdCommand(dfCmd)
	if err != nil {
		c.logger.Error("Failed to execute df command: %w", err)
		return configuration, collection, architectures, err
	}

	fsMapping := make(map[int]FsTable)

	lines := strings.Split(string(output), "\n")
	for i, line := range lines[1:] {
		if !strings.Contains(line, "/") {
			continue //skip lines without mount points
		}
		fields := strings.Fields(line)

		if c.shouldSkip(fields, line) {
			continue
		}

		if fields[1] == "-" || fields[2] == "-" || fields[3] == "-" || fields[4] == "-" {
			c.logger.Debug("Skipping filesystem: %s", fields[5])
			c.logger.Debug("Row: %s", line)
			c.logger.Debug("Didn't pass check for missing values")
			continue
		}

		if fields[1] == "0" {
			c.logger.Debug("Skipping filesystem: %s", fields[5])
			c.logger.Debug("Row: %s", line)
			c.logger.Debug("Didn't pass check for zero values")
			continue
		}

		if strings.HasPrefix(fields[5], "/dev/") {
			c.logger.Debug("Skipping filesystem: %s", fields[5])
			c.logger.Debug("Row: %s", line)
			c.logger.Debug("Didn't pass check for dev mount points")
			continue
		}

		uuid := fmt.Sprintf("%s_%s_%s", c.UUID, strings.ToLower(utils.CreateHashKey("Linux"+fields[5])), strings.ToLower(utils.CreateHashKey("Linux"+fields[0])))

		fsMapping[i] = FsTable{
			MountedOn: fields[5],
			Label:     fields[0],
			Total:     utils.ConvertKbToGb(fields[1]),
			Used:      utils.ConvertKbToGb(fields[2]),
			Available: utils.ConvertKbToGb(fields[3]),
			Usage:     strings.TrimSuffix(fields[4], "%"),
		}

		fsMetricSet := model.NewMetricSet()
		fsMetricSet.AddMetricValue("filesystem", fsMapping[i].Label)
		fsMetricSet.AddMetricValue("fs_total", utils.ConvertKbToBytes(fields[1]))
		fsMetricSet.AddMetricValue("fs_used", utils.ConvertKbToBytes(fields[2]))
		fsMetricSet.AddMetricValue("fs_available", utils.ConvertKbToBytes(fields[3]))
		fsMetricSet.AddMetricValue("fs_usage", fsMapping[i].Usage)
		fsMetricSet.AddMetricValue("mount_point", fsMapping[i].MountedOn)
		collection.AddEntity(uuid, fsMetricSet)

		configuration.SetValue(uuid, "filesystem", fsMapping[i].Label)
		configuration.SetValue(uuid, "mount_point", fsMapping[i].MountedOn)

		arch := model.NewBasicArchitecture(
			uuid,
			fields[5],
			"linux",
			"fs",
			"linux",
		)
		arch.AddParent(c.UUID)
		architectures = append(architectures, arch)
	}

	configuration.SetJsonValue(c.UUID, "FS", fsMapping)

	return configuration, collection, architectures, nil

}
