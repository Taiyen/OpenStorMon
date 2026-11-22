package linux

import (
	"myagent/logger"
	"myagent/model"
	"myagent/system/extendables"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"time"
)

const fcHostPath = "/sys/class/fc_host"

// caps from the classic linux-service.pl, avoid peaks after a counter reset
const (
	fcMaxBytesPerSec  = 12800000000 // 128 Gbit/s
	fcMaxFramesPerSec = 1000000
)

type fcCounters struct {
	rxBytes  uint64
	txBytes  uint64
	rxFrames uint64
	txFrames uint64
}

// LinuxSANCollector reads the FC HBA counters from /sys/class/fc_host
// (same source as the classic Perl agent).
type LinuxSANCollector struct {
	extendables.SystemUUID
	logger   *logger.Logger
	system   *LinuxSystem
	prev     map[string]fcCounters
	prevTime time.Time
}

func NewLinuxSANCollector(UUID string, system *LinuxSystem) *LinuxSANCollector {
	return &LinuxSANCollector{
		SystemUUID: extendables.SystemUUID{UUID: UUID},
		logger:     logger.GetLogger("linux_san"),
		system:     system,
		prev:       make(map[string]fcCounters),
	}
}

func (c *LinuxSANCollector) TryInit() error {
	return nil
}

func (c *LinuxSANCollector) GetEntityType() model.EntityType {
	return model.EntityType(EntitySAN)
}

func (c *LinuxSANCollector) Name() string {
	return "linux_san"
}

func (c *LinuxSANCollector) Collect() (model.ConfigurationMetricsCollection, model.MetricsCollection, []model.Architecture, error) {
	configuration := model.NewConfigurationMetricsCollection()
	collection := model.NewMetricsCollection()
	var architectures []model.Architecture

	entries, err := os.ReadDir(fcHostPath)
	if err != nil {
		if !os.IsNotExist(err) {
			c.logger.Debug("cannot read %s: %v", fcHostPath, err)
		}
		return configuration, collection, architectures, nil
	}

	now := time.Now()
	interval := now.Sub(c.prevTime).Seconds()
	havePrev := !c.prevTime.IsZero() && interval > 0
	current := make(map[string]fcCounters)
	var fcWWNs []string
	var totalRx, totalTx float64
	haveTotal := false

	hosts := make([]string, 0, len(entries))
	for _, e := range entries {
		hosts = append(hosts, e.Name())
	}
	sort.Strings(hosts)

	for _, host := range hosts {
		dir := filepath.Join(fcHostPath, host)
		itemID := c.UUID + "." + host

		arch := model.NewBasicArchitecture(itemID, host, "linux", "san", "linux")
		arch.AddParent(c.UUID)
		if wwn := readFCWWN(filepath.Join(dir, "port_name")); wwn != "" {
			arch.SetWWN(wwn)
			fcWWNs = append(fcWWNs, wwn)
		}
		architectures = append(architectures, arch)

		cur, ok := readFCCounters(filepath.Join(dir, "statistics"))
		if !ok {
			c.logger.Debug("%s: FC statistics not available", host)
			continue
		}
		current[itemID] = cur
		c.logger.Debug("%s rx=%d tx=%d rxFrames=%d txFrames=%d", host, cur.rxBytes, cur.txBytes, cur.rxFrames, cur.txFrames)

		if !havePrev {
			continue
		}
		prev, ok := c.prev[itemID]
		if !ok || cur.rxBytes < prev.rxBytes || cur.txBytes < prev.txBytes ||
			cur.rxFrames < prev.rxFrames || cur.txFrames < prev.txFrames {
			continue
		}
		rx := fcRate(cur.rxBytes-prev.rxBytes, interval, fcMaxBytesPerSec)
		tx := fcRate(cur.txBytes-prev.txBytes, interval, fcMaxBytesPerSec)
		ms := model.NewMetricSet()
		ms.AddMetricValue("recv_bytes", fcFormat(rx))
		ms.AddMetricValue("trans_bytes", fcFormat(tx))
		ms.AddMetricValue("iops_read", fcFormat(fcRate(cur.rxFrames-prev.rxFrames, interval, fcMaxFramesPerSec)))
		ms.AddMetricValue("iops_write", fcFormat(fcRate(cur.txFrames-prev.txFrames, interval, fcMaxFramesPerSec)))
		collection.AddEntity(itemID, ms)
		totalRx += rx
		totalTx += tx
		haveTotal = true
	}

	// host totals, remapped to the server entity by the collector manager
	if haveTotal {
		ms := model.NewMetricSet()
		ms.AddMetricValue("san_received_bytes", fcFormat(totalRx))
		ms.AddMetricValue("san_send_bytes", fcFormat(totalTx))
		collection.AddEntity(c.UUID, ms)
	}

	c.prev = current
	c.prevTime = now

	if c.system != nil {
		c.system.SetFCWWNs(fcWWNs)
	}

	return configuration, collection, architectures, nil
}

// readFCCounters returns false when the driver doesn't provide usable counters
// (missing, zero or all-ones as on RHEL 5).
func readFCCounters(dir string) (fcCounters, bool) {
	var cnt fcCounters
	var ok bool

	if cnt.rxFrames, ok = readFCHex(filepath.Join(dir, "rx_frames")); !ok {
		return cnt, false
	}
	if cnt.txFrames, ok = readFCHex(filepath.Join(dir, "tx_frames")); !ok {
		return cnt, false
	}
	if cnt.rxBytes, ok = readFCBytes(dir, "fcp_input_megabytes", "rx_words"); !ok {
		return cnt, false
	}
	if cnt.txBytes, ok = readFCBytes(dir, "fcp_output_megabytes", "tx_words"); !ok {
		return cnt, false
	}
	if cnt.rxFrames == 0 || cnt.txFrames == 0 || cnt.rxBytes == 0 || cnt.txBytes == 0 {
		return cnt, false
	}
	return cnt, true
}

// readFCBytes prefers the megabyte counter and falls back to 4-byte words when
// the driver leaves it at 0.
func readFCBytes(dir, mbFile, wordsFile string) (uint64, bool) {
	if mb, ok := readFCHex(filepath.Join(dir, mbFile)); ok && mb > 0 {
		return mb * 1048576, true
	}
	if words, ok := readFCHex(filepath.Join(dir, wordsFile)); ok {
		return words * 4, true
	}
	return 0, false
}

func readFCHex(path string) (uint64, bool) {
	data, err := os.ReadFile(path)
	if err != nil {
		return 0, false
	}
	s := strings.TrimSpace(string(data))
	if s == "0xffffffffffffffff" {
		return 0, false
	}
	v, err := strconv.ParseUint(strings.TrimPrefix(s, "0x"), 16, 64)
	if err != nil {
		return 0, false
	}
	return v, true
}

func readFCWWN(path string) string {
	data, err := os.ReadFile(path)
	if err != nil {
		return ""
	}
	return strings.TrimPrefix(strings.TrimSpace(string(data)), "0x")
}

func fcRate(delta uint64, intervalSeconds, max float64) float64 {
	if intervalSeconds <= 0 {
		return 0
	}
	return min(float64(delta)/intervalSeconds, max)
}

func fcFormat(v float64) string {
	return strconv.FormatFloat(v, 'f', 2, 64)
}
