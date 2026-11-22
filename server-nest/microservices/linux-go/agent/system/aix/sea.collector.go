package aix

import (
	"myagent/logger"
	"myagent/model"
	"myagent/system/extendables"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
)

const EntitySEA = "sea"

var ethStatsRe = regexp.MustCompile(`ETHERNET STATISTICS \(([^)]+)\)`)

type seaCounters struct {
	transBytes   float64
	recvBytes    float64
	transPackets float64
	recvPackets  float64
}

type AIXSEACollector struct {
	extendables.SystemUUID
	logger   *logger.Logger
	prev     map[string]seaCounters
	prevTime time.Time

	seasMu     sync.Mutex
	seas       []string // available SEAs
	seasAt     time.Time
	entstatSrc *ioscliChooser
}

func NewAIXSEACollector(UUID string) *AIXSEACollector {
	return &AIXSEACollector{
		SystemUUID: extendables.SystemUUID{UUID: UUID},
		logger:     logger.GetLogger("aix_sea"),
		prev:       make(map[string]seaCounters),
		entstatSrc: newIoscliChooser(),
	}
}

// availableSEAs returns the Shared Ethernet Adapters, re-read from lsdev every
// deviceListRefresh. ok is false when they were never read.
func (c *AIXSEACollector) availableSEAs() ([]string, bool) {
	c.seasMu.Lock()
	defer c.seasMu.Unlock()
	if !c.seasAt.IsZero() && time.Since(c.seasAt) < deviceListRefresh {
		return c.seas, true
	}

	out, err := runCmd("lsdev", "-C")
	if err != nil {
		c.logger.Debug("lsdev -C failed: %v", err)
		return c.seas, !c.seasAt.IsZero()
	}
	var seas []string
	for _, line := range strings.Split(string(out), "\n") {
		if !strings.HasPrefix(line, "ent") || !strings.Contains(line, "Available") || !strings.Contains(line, "Shared Ethernet Adapter") {
			continue
		}
		seas = append(seas, strings.Fields(line)[0])
	}
	c.seas = seas
	c.seasAt = time.Now()
	return seas, true
}

func (c *AIXSEACollector) TryInit() error {
	return nil
}

func (c *AIXSEACollector) GetEntityType() model.EntityType {
	return model.EntityType(EntitySEA)
}

func (c *AIXSEACollector) Name() string {
	return "aix_sea"
}

func (c *AIXSEACollector) Collect() (model.ConfigurationMetricsCollection, model.MetricsCollection, []model.Architecture, error) {
	configuration := model.NewConfigurationMetricsCollection()
	collection := model.NewMetricsCollection()
	var architectures []model.Architecture

	seas, ok := c.availableSEAs()
	if !ok {
		return configuration, collection, architectures, nil
	}

	now := time.Now()
	interval := now.Sub(c.prevTime).Seconds()
	havePrev := !c.prevTime.IsZero() && interval > 0
	current := make(map[string]seaCounters)

	for _, sea := range seas {
		realEn, counters, ok := c.readEntstat(sea)
		if !ok {
			c.logger.Debug("could not read entstat for %s", sea)
			continue
		}

		itemID := c.UUID + "." + realEn
		current[itemID] = counters

		arch := model.NewBasicArchitecture(itemID, realEn+"("+sea+")", "linux", "sea", "linux")
		arch.AddParent(c.UUID)
		architectures = append(architectures, arch)
		configuration.SetValue(itemID, "ip", sea)

		if !havePrev {
			continue
		}
		prev, ok := c.prev[itemID]
		if !ok {
			continue
		}
		// skip on counter reset (adapter reset / SEA failover)
		if counters.transBytes < prev.transBytes || counters.recvBytes < prev.recvBytes ||
			counters.transPackets < prev.transPackets || counters.recvPackets < prev.recvPackets {
			c.logger.Debug("counter reset for %s, skipping", itemID)
			continue
		}

		metricSet := model.NewMetricSet()
		metricSet.AddMetricValue("recv_bytes", rate(counters.transBytes-prev.transBytes, interval))
		metricSet.AddMetricValue("trans_bytes", rate(counters.recvBytes-prev.recvBytes, interval))
		metricSet.AddMetricValue("recv_packets", rate(counters.transPackets-prev.transPackets, interval))
		metricSet.AddMetricValue("trans_packets", rate(counters.recvPackets-prev.recvPackets, interval))
		collection.AddEntity(itemID, metricSet)

		c.logger.Debug("%s (real=%s) recv_bytes=%s trans_bytes=%s",
			sea, realEn,
			rate(counters.transBytes-prev.transBytes, interval),
			rate(counters.recvBytes-prev.recvBytes, interval))
	}

	c.prev = current
	c.prevTime = now

	return configuration, collection, architectures, nil
}

// readEntstat runs entstat for a SEA and returns its backing (real) adapter and
// cumulative counters. Falls back to the VIOS ioscli entstat when the plain
// entstat output lacks the real-adapter section.
func (c *AIXSEACollector) readEntstat(sea string) (string, seaCounters, bool) {
	out := c.entstatSrc.run(sea,
		func() (string, bool) {
			out, _ := runCmdEnv(entstatEnv, "entstat", "-d", sea)
			return string(out), strings.Contains(string(out), "Real Adapter:") || ethStatsRe.MatchString(string(out))
		},
		func() (string, bool) {
			// VIOS: retry via ioscli
			out, err := runCmdEnv(entstatEnv, "/usr/ios/cli/ioscli", "entstat", "-all", sea)
			return string(out), err == nil
		})

	return parseEntstatSEA(out)
}

// parseEntstatSEA parses entstat output: the backing adapter (Real Adapter / the
// ETHERNET STATISTICS section) and the first Transmit/Receive Bytes & Packets
// counters that follow it. entstat prints Transmit (left) and Receive (right)
// on the same line, so removing the label leaves the two values.
func parseEntstatSEA(output string) (string, seaCounters, bool) {
	var counters seaCounters
	realEn := ""
	found := false
	gotPackets := false

	for _, line := range strings.Split(output, "\n") {
		if idx := strings.Index(line, "Real Adapter:"); idx != -1 {
			if fields := strings.Fields(line[idx+len("Real Adapter:"):]); len(fields) > 0 {
				realEn = fields[0]
			}
			found = true
			continue
		}
		if m := ethStatsRe.FindStringSubmatch(line); m != nil {
			realEn = m[1]
			found = true
			continue
		}
		if !found {
			continue
		}
		trimmed := strings.TrimSpace(line)
		if strings.HasPrefix(trimmed, "Packets:") {
			if nums := twoNumbers(trimmed, "Packets:"); len(nums) >= 2 {
				counters.transPackets, counters.recvPackets = nums[0], nums[1]
				gotPackets = true
			}
		}
		if strings.HasPrefix(trimmed, "Bytes:") {
			if nums := twoNumbers(trimmed, "Bytes:"); len(nums) >= 2 {
				counters.transBytes, counters.recvBytes = nums[0], nums[1]
				return realEn, counters, realEn != "" && gotPackets
			}
		}
	}
	return realEn, counters, false
}

// twoNumbers strips the label from a "Label: <transmit> <receive>" line and
// returns the numeric fields.
func twoNumbers(line, label string) []float64 {
	s := strings.ReplaceAll(line, label, " ")
	var nums []float64
	for _, f := range strings.Fields(s) {
		if v, err := strconv.ParseFloat(f, 64); err == nil {
			nums = append(nums, v)
		}
	}
	return nums
}

// rate turns a counter delta over an interval into a per-second value string,
// clamped at 0 (never negative).
func rate(delta, intervalSeconds float64) string {
	if delta < 0 || intervalSeconds <= 0 {
		return "0.00"
	}
	return strconv.FormatFloat(delta/intervalSeconds, 'f', 2, 64)
}
