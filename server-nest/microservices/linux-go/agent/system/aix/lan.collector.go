package aix

import (
	"myagent/config"
	"myagent/logger"
	"myagent/model"
	"myagent/system/extendables"
	"strconv"
	"strings"
	"time"
)

const EntityLAN = "lan"

type lanCounters struct {
	transBytes   float64
	recvBytes    float64
	transPackets float64
	recvPackets  float64
	errTotal     float64
}

type AIXLANCollector struct {
	extendables.SystemUUID
	cfg        config.AIXLANConfig
	logger     *logger.Logger
	prev       map[string]lanCounters
	prevTime   time.Time
	entstatSrc *ioscliChooser
}

func NewAIXLANCollector(UUID string, cfg config.AIXLANConfig) *AIXLANCollector {
	return &AIXLANCollector{
		SystemUUID: extendables.SystemUUID{UUID: UUID},
		cfg:        cfg,
		logger:     logger.GetLogger("aix_lan"),
		prev:       make(map[string]lanCounters),
		entstatSrc: newIoscliChooser(),
	}
}

func (c *AIXLANCollector) TryInit() error {
	return nil
}

func (c *AIXLANCollector) GetEntityType() model.EntityType {
	return model.EntityType(EntityLAN)
}

func (c *AIXLANCollector) Name() string {
	return "aix_lan"
}

func (c *AIXLANCollector) Collect() (model.ConfigurationMetricsCollection, model.MetricsCollection, []model.Architecture, error) {
	configuration := model.NewConfigurationMetricsCollection()
	collection := model.NewMetricsCollection()
	var architectures []model.Architecture

	if c.cfg.Disabled {
		c.logger.Debug("LAN collection disabled via config (aix.lan.disabled)")
		return configuration, collection, architectures, nil
	}
	entstat := "/usr/bin/entstat"
	if p := strings.TrimSpace(c.cfg.EntstatPath); p != "" {
		entstat = p
	}

	out, err := runCmd("ifconfig", "-a")
	if err != nil {
		c.logger.Debug("ifconfig -a failed: %v", err)
		return configuration, collection, architectures, nil
	}

	now := time.Now()
	interval := now.Sub(c.prevTime).Seconds()
	havePrev := !c.prevTime.IsZero() && interval > 0
	current := make(map[string]lanCounters)

	for _, adapter := range parseIfconfigAdapters(string(out)) {
		en, ip := adapter.name, adapter.ip

		raw := c.runEntstat(entstat, en)
		if len(raw) == 0 {
			c.logger.Debug("no entstat output for %s", en)
			continue
		}

		transB, recB, transP, recP, ok := parseEntstatLAN(raw)
		if !ok {
			c.logger.Debug("could not parse counters for %s", en)
			continue
		}
		errTotal := lanErrorTotal(raw)
		mac := entstatHardwareAddress(raw)

		itemID := c.UUID + "." + strings.ReplaceAll(en, ":", "-")
		counters := lanCounters{
			transBytes:   transB,
			recvBytes:    recB,
			transPackets: transP,
			recvPackets:  recP,
			errTotal:     errTotal,
		}
		current[itemID] = counters

		arch := model.NewBasicArchitecture(itemID, en, "linux", "lan", "linux")
		arch.AddParent(c.UUID)
		architectures = append(architectures, arch)
		configuration.SetValue(itemID, "ip_address", strings.ReplaceAll(ip, ":", "-"))
		if mac != "" {
			configuration.SetValue(itemID, "mac_address", mac)
		}

		if !havePrev {
			continue
		}
		prev, ok := c.prev[itemID]
		if !ok {
			continue
		}
		if counters.transBytes < prev.transBytes || counters.recvBytes < prev.recvBytes ||
			counters.transPackets < prev.transPackets || counters.recvPackets < prev.recvPackets {
			c.logger.Debug("counter reset for %s, skipping", itemID)
			continue
		}

		metricSet := model.NewMetricSet()
		metricSet.AddMetricValue("trans_bytes", rate(counters.transBytes-prev.transBytes, interval))
		metricSet.AddMetricValue("recv_bytes", rate(counters.recvBytes-prev.recvBytes, interval))
		metricSet.AddMetricValue("trans_packets", rate(counters.transPackets-prev.transPackets, interval))
		metricSet.AddMetricValue("recv_packets", rate(counters.recvPackets-prev.recvPackets, interval))
		metricSet.AddMetricValue("lan_error", rate(counters.errTotal-prev.errTotal, interval))
		collection.AddEntity(itemID, metricSet)

		c.logger.Debug("%s ip=%s trans_bytes=%s recv_bytes=%s err=%.0f",
			en, ip,
			rate(counters.transBytes-prev.transBytes, interval),
			rate(counters.recvBytes-prev.recvBytes, interval),
			errTotal)
	}

	c.prev = current
	c.prevTime = now

	return configuration, collection, architectures, nil
}

func (c *AIXLANCollector) runEntstat(entstat, en string) []string {
	usable := func(s string) bool {
		return strings.Contains(s, "ETHERNET STATISTICS") || strings.Contains(s, "Real Adapter:")
	}
	text := c.entstatSrc.run(en,
		func() (string, bool) {
			out, _ := runCmdEnv(entstatEnv, entstat, "-d", en)
			return string(out), usable(string(out))
		},
		func() (string, bool) {
			out, err := runCmdEnv(entstatEnv, "/usr/ios/cli/ioscli", "entstat", "-all", en)
			return string(out), err == nil && usable(string(out))
		})
	return strings.Split(text, "\n")
}

type lanAdapter struct {
	name string
	ip   string
}

func parseIfconfigAdapters(output string) []lanAdapter {
	var adapters []lanAdapter
	cur, ip := "", ""
	flush := func() {
		if cur != "" && ip != "" {
			adapters = append(adapters, lanAdapter{name: cur, ip: ip})
		}
	}
	for _, line := range strings.Split(output, "\n") {
		if line == "" {
			continue
		}
		if line[0] != ' ' && line[0] != '\t' {
			flush()
			cur, ip = "", ""
			name := line
			if idx := strings.Index(name, ":"); idx != -1 {
				name = name[:idx]
			}
			if strings.HasPrefix(name, "en") {
				cur = name
			}
			continue
		}
		if cur == "" {
			continue
		}
		trimmed := strings.TrimSpace(line)
		// "inet " (trailing space) avoids matching IPv6 "inet6"
		if strings.HasPrefix(trimmed, "inet ") {
			if f := strings.Fields(trimmed); len(f) >= 2 {
				ip = f[1]
			}
		}
	}
	flush()
	return adapters
}

func parseEntstatLAN(lines []string) (transB, recB, transP, recP float64, ok bool) {
	var gotP, gotB bool
	for _, line := range lines {
		t := strings.TrimSpace(line)
		if !gotP && strings.HasPrefix(t, "Packets:") {
			if n := twoNumbers(t, "Packets:"); len(n) >= 2 {
				transP, recP = n[0], n[1]
				gotP = true
			}
		}
		if !gotB && strings.HasPrefix(t, "Bytes:") {
			if n := twoNumbers(t, "Bytes:"); len(n) >= 2 {
				transB, recB = n[0], n[1]
				gotB = true
			}
		}
		if gotP && gotB {
			break
		}
	}
	return transB, recB, transP, recP, gotP && gotB
}

func lanErrorTotal(lines []string) float64 {
	var trans, rec, dropped, bad float64
	for _, line := range lines {
		if v, ok := firstNumberAfter(line, "Transmit Errors:"); ok {
			trans = v
		}
		if v, ok := firstNumberAfter(line, "Receive Errors:"); ok {
			rec = v
		}
		if dropped == 0 {
			if v, ok := firstNumberAfter(line, "Packets Dropped:"); ok {
				dropped = v
			}
		}
		if v, ok := firstNumberAfter(line, "Bad Packets:"); ok {
			bad = v
		}
	}
	return bad + dropped + dropped + rec + trans
}

func entstatHardwareAddress(lines []string) string {
	for _, line := range lines {
		idx := strings.Index(line, "Hardware Address:")
		if idx == -1 {
			continue
		}
		if f := strings.Fields(line[idx+len("Hardware Address:"):]); len(f) > 0 {
			mac := f[0]
			if strings.Count(mac, ":") == 5 {
				return mac
			}
		}
	}
	return ""
}

func firstNumberAfter(line, label string) (float64, bool) {
	idx := strings.Index(line, label)
	if idx == -1 {
		return 0, false
	}
	for _, f := range strings.Fields(line[idx+len(label):]) {
		if v, err := strconv.ParseFloat(f, 64); err == nil {
			return v, true
		}
	}
	return 0, false
}
