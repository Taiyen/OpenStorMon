package aix

import (
	"myagent/logger"
	"myagent/model"
	"myagent/system/extendables"
	"strings"
	"time"
)

type AIXVolumeGroup struct {
	LunID       []string          `json:"lun_id"`
	Disks       []string          `json:"disks"`
	Filesystems []string          `json:"filesystems"`
	DiskLunID   map[string]string `json:"disk-lun_id"`
}

type AIXLVMCollector struct {
	extendables.SystemUUID
	firstRun bool
	logger   *logger.Logger
	system   *AIXSystem
}

func NewAIXLVMCollector(UUID string, system *AIXSystem) *AIXLVMCollector {
	return &AIXLVMCollector{
		SystemUUID: extendables.SystemUUID{UUID: UUID},
		firstRun:   true,
		logger:     logger.GetLogger("aix_lvm"),
		system:     system,
	}
}

func (c *AIXLVMCollector) TryInit() error {
	return nil
}

func (c *AIXLVMCollector) GetEntityType() model.EntityType {
	return model.EntityType(EntityServer)
}

func (c *AIXLVMCollector) Name() string {
	return "aix_lvm"
}

func (c *AIXLVMCollector) Collect() (model.ConfigurationMetricsCollection, model.MetricsCollection, []model.Architecture, error) {
	configurations := model.NewConfigurationMetricsCollection()

	if !c.firstRun && time.Now().Minute()%60 != 0 {
		return configurations, nil, nil, nil
	}
	c.firstRun = false

	mounted := c.mountedFilesystems()

	// lspv: "<hdisk> <pvid> <vg> <status>"
	out, err := runCmd("lspv")
	if err != nil {
		c.logger.Debug("[aix_lvm] lspv failed: %v", err)
		return configurations, nil, nil, nil
	}

	vgs := make(map[string]*AIXVolumeGroup)
	seenWWN := make(map[string]bool)
	var diskWWNs []string
	for _, line := range strings.Split(string(out), "\n") {
		fields := strings.Fields(line)
		if len(fields) < 3 {
			continue
		}
		disk, vg := fields[0], fields[2]
		status := ""
		if len(fields) >= 4 {
			status = fields[3]
		}
		// only disks assigned to an online volume group
		if status != "active" && status != "concurrent" {
			continue
		}

		vgInfo, ok := vgs[vg]
		if !ok {
			vgInfo = &AIXVolumeGroup{
				DiskLunID:   make(map[string]string),
				Filesystems: c.vgFilesystems(vg, mounted),
			}
			vgs[vg] = vgInfo
		}

		lun := c.diskLunID(disk)
		vgInfo.Disks = append(vgInfo.Disks, disk)
		vgInfo.DiskLunID[disk] = lun
		if lun != "" && !containsString(vgInfo.LunID, lun) {
			vgInfo.LunID = append(vgInfo.LunID, lun)
		}
		if lun != "" && !seenWWN[lun] {
			seenWWN[lun] = true
			diskWWNs = append(diskWWNs, lun)
		}
		c.logger.Debug("[aix_lvm] vg=%s disk=%s lun=%q", vg, disk, lun)
	}

	if len(vgs) > 0 {
		configurations.SetJsonValue(c.UUID, "volgroup_list", vgs)
		c.logger.Debug("[aix_lvm] collected %d volume groups", len(vgs))
	} else {
		c.logger.Debug("[aix_lvm] no active volume groups found")
	}

	if c.system != nil {
		c.system.SetLVMDiskWWNs(diskWWNs)
	}

	return configurations, nil, nil, nil
}

func (c *AIXLVMCollector) mountedFilesystems() map[string]bool {
	mounted := make(map[string]bool)
	out, err := runCmd("mount")
	if err != nil {
		c.logger.Debug("[aix_lvm] mount failed: %v", err)
		return mounted
	}
	for _, line := range strings.Split(string(out), "\n") {
		trimmed := strings.TrimSpace(line)
		if trimmed == "" || strings.HasPrefix(trimmed, "node") || strings.HasPrefix(trimmed, "---") {
			continue
		}
		for _, f := range strings.Fields(line) {
			if strings.HasPrefix(f, "/") && !strings.HasPrefix(f, "/dev/") {
				mounted[f] = true
			}
		}
	}
	return mounted
}

func (c *AIXLVMCollector) vgFilesystems(vg string, mounted map[string]bool) []string {
	out, err := runCmd("lsvgfs", vg)
	if err != nil {
		c.logger.Debug("[aix_lvm] lsvgfs %s failed: %v", vg, err)
		return nil
	}
	var fs []string
	for _, line := range strings.Split(string(out), "\n") {
		mp := strings.TrimSpace(line)
		if mp != "" && mounted[mp] {
			fs = append(fs, mp)
		}
	}
	return fs
}

func (c *AIXLVMCollector) diskLunID(disk string) string {
	uuid, _ := cachedDiskUUID(disk)
	return uuid
}

func containsString(s []string, v string) bool {
	for _, x := range s {
		if x == v {
			return true
		}
	}
	return false
}
