package aix

import (
	"myagent/config"
	"myagent/logger"
	"myagent/model"
	"myagent/system/extendables"
	"strconv"
	"strings"
	"sync"
	"time"
)

const EntitySAN = "san"

var sanErrorLabels = []string{
	"LIP Count:",
	"NOS Count:",
	"Error Frames:",
	"Dumped Frames:",
	"Link Failure Count:",
	"Loss of Sync Count:",
	"Loss of Signal:",
	"Primitive Seq Protocol Error Count:",
	"Invalid Tx Word Count:",
	"Invalid CRC Count:",
}

type sanCounters struct {
	inputBytes  float64
	outputBytes float64
	inReq       float64
	outReq      float64
	errTotal    float64
}

type AIXSANCollector struct {
	extendables.SystemUUID
	cfg      config.AIXSANConfig
	logger   *logger.Logger
	prev     map[string]sanCounters
	prevTime time.Time
	system   *AIXSystem

	adaptersMu sync.Mutex
	adapters   []string // connected fcs adapters
	adaptersAt time.Time
	fcstatSrc  *ioscliChooser
	iostat     *intervalStream
}

const iostatIntervalSeconds = 60

func NewAIXSANCollector(UUID string, cfg config.AIXSANConfig, system *AIXSystem) *AIXSANCollector {
	log := logger.GetLogger("aix_san")
	return &AIXSANCollector{
		SystemUUID: extendables.SystemUUID{UUID: UUID},
		cfg:        cfg,
		logger:     log,
		prev:       make(map[string]sanCounters),
		system:     system,
		fcstatSrc:  newIoscliChooser(),
		iostat: newIntervalStream(iostatIntervalSeconds*time.Second, log,
			[]string{"iostat", "-Dsal", strconv.Itoa(iostatIntervalSeconds)}),
	}
}

func (c *AIXSANCollector) TryInit() error {
	return nil
}

func (c *AIXSANCollector) GetEntityType() model.EntityType {
	return model.EntityType(EntitySAN)
}

func (c *AIXSANCollector) Name() string {
	return "aix_san"
}

func (c *AIXSANCollector) Collect() (model.ConfigurationMetricsCollection, model.MetricsCollection, []model.Architecture, error) {
	configuration := model.NewConfigurationMetricsCollection()
	collection := model.NewMetricsCollection()
	var architectures []model.Architecture

	if c.cfg.Disabled {
		c.logger.Debug("SAN collection disabled via config (aix.san.disabled)")
		return configuration, collection, architectures, nil
	}
	fcstat := "fcstat"
	if p := strings.TrimSpace(c.cfg.FcstatPath); p != "" {
		fcstat = p
	}
	keepAL := c.cfg.IncludeArbitratedLoop

	respCh := make(chan map[string]sanRespTime, 1)
	go func() { respCh <- c.collectResponseTimes() }()

	adapters, ok := c.connectedAdapters(keepAL)
	if !ok {
		return configuration, collection, architectures, nil
	}

	now := time.Now()
	interval := now.Sub(c.prevTime).Seconds()
	havePrev := !c.prevTime.IsZero() && interval > 0
	current := make(map[string]sanCounters)

	type pendingItem struct {
		fcs     string
		itemID  string
		metrics model.MetricSet
	}
	var mainItems []pendingItem
	seenWWN := make(map[string]bool)
	var fcWWNs []string

	for _, fcs := range adapters {
		lines := c.runFcstat(fcstat, fcs)
		if len(lines) == 0 {
			c.logger.Debug("no fcstat output for %s", fcs)
			continue
		}

		scsi, nvme := parseFcstatTraffic(lines)
		errTotal := sumFcstatErrors(lines)
		txPower, txOk := fcstatPower(lines, "TX Power:")
		rxPower, rxOk := fcstatPower(lines, "RX Power:")

		// main (SCSI) adapter item
		scsi.errTotal = errTotal
		itemID := c.UUID + "." + fcs
		current[itemID] = scsi

		arch := model.NewBasicArchitecture(itemID, fcs, "linux", "san", "linux")
		arch.AddParent(c.UUID)
		if wwn := fcstatWWPN(lines); wwn != "" {
			arch.SetWWN(wwn)
			if !seenWWN[wwn] {
				seenWWN[wwn] = true
				fcWWNs = append(fcWWNs, wwn)
			}
		}
		architectures = append(architectures, arch)

		metricSet := model.NewMetricSet()
		if txOk {
			metricSet.AddMetricValue("tx_power", strconv.FormatFloat(txPower, 'f', 2, 64))
		}
		if rxOk {
			metricSet.AddMetricValue("rx_power", strconv.FormatFloat(rxPower, 'f', 2, 64))
		}
		if havePrev {
			if prev, ok := c.prev[itemID]; ok && !sanCounterReset(scsi, prev) {
				metricSet.AddMetricValue("recv_bytes", rate(scsi.inputBytes-prev.inputBytes, interval))
				metricSet.AddMetricValue("trans_bytes", rate(scsi.outputBytes-prev.outputBytes, interval))
				metricSet.AddMetricValue("iops_read", rate(scsi.inReq-prev.inReq, interval))
				metricSet.AddMetricValue("iops_write", rate(scsi.outReq-prev.outReq, interval))
				metricSet.AddMetricValue("san_error", rate(scsi.errTotal-prev.errTotal, interval))
			}
		}
		mainItems = append(mainItems, pendingItem{fcs: fcs, itemID: itemID, metrics: metricSet})
		c.logger.Debug("%s in=%.0f out=%.0f inReq=%.0f outReq=%.0f err=%.0f tx=%v rx=%v",
			fcs, scsi.inputBytes, scsi.outputBytes, scsi.inReq, scsi.outReq, errTotal, txPower, rxPower)

		if nvme.inputBytes > 0 || nvme.outputBytes > 0 || nvme.inReq > 0 || nvme.outReq > 0 {
			nvmeID := c.UUID + "_san_" + fcs + "-nvme"
			current[nvmeID] = nvme

			na := model.NewBasicArchitecture(nvmeID, fcs+"-nvme", "linux", "san", "linux")
			na.AddParent(c.UUID)
			architectures = append(architectures, na)

			if havePrev {
				if prev, ok := c.prev[nvmeID]; ok && !sanCounterReset(nvme, prev) {
					ms := model.NewMetricSet()
					ms.AddMetricValue("recv_bytes", rate(nvme.inputBytes-prev.inputBytes, interval))
					ms.AddMetricValue("trans_bytes", rate(nvme.outputBytes-prev.outputBytes, interval))
					ms.AddMetricValue("iops_read", rate(nvme.inReq-prev.inReq, interval))
					ms.AddMetricValue("iops_write", rate(nvme.outReq-prev.outReq, interval))
					collection.AddEntity(nvmeID, ms)
				}
			}
		}
	}

	respTimes := <-respCh
	for _, item := range mainItems {
		if rt, ok := respTimes[item.fcs]; ok {
			item.metrics.AddMetricValue("resp_t_r", strconv.FormatFloat(rt.read, 'f', 1, 64))
			item.metrics.AddMetricValue("resp_t_w", strconv.FormatFloat(rt.write, 'f', 1, 64))
		}
		if len(item.metrics) > 0 {
			collection.AddEntity(item.itemID, item.metrics)
		}
	}

	c.prev = current
	c.prevTime = now

	if c.system != nil {
		c.system.SetFCWWNs(fcWWNs)
	}

	return configuration, collection, architectures, nil
}

func fcstatWWPN(lines []string) string {
	const label = "World Wide Port Name:"
	for _, line := range lines {
		idx := strings.Index(line, label)
		if idx == -1 {
			continue
		}
		wwn := strings.TrimSpace(line[idx+len(label):])
		wwn = strings.ReplaceAll(wwn, "0x", "")
		return strings.TrimSpace(wwn)
	}
	return ""
}

// connectedAdapters returns the connected fcs adapters, re-read from lsdev and
// lsattr every deviceListRefresh. ok is false when they were never read.
func (c *AIXSANCollector) connectedAdapters(keepAL bool) ([]string, bool) {
	c.adaptersMu.Lock()
	defer c.adaptersMu.Unlock()
	if !c.adaptersAt.IsZero() && time.Since(c.adaptersAt) < deviceListRefresh {
		return c.adapters, true
	}

	out, err := runCmd("lsdev", "-C")
	if err != nil {
		c.logger.Debug("lsdev -C failed: %v", err)
		return c.adapters, !c.adaptersAt.IsZero()
	}
	var adapters []string
	for _, line := range strings.Split(string(out), "\n") {
		if !strings.HasPrefix(line, "fcs") {
			continue
		}
		fcs := strings.Fields(line)[0]
		if !c.adapterConnected(fcs, keepAL) {
			c.logger.Debug("skipping %s (not connected)", fcs)
			continue
		}
		adapters = append(adapters, fcs)
	}
	c.adapters = adapters
	c.adaptersAt = time.Now()
	return adapters, true
}

func (c *AIXSANCollector) adapterConnected(fcs string, keepAL bool) bool {
	fscsi := "fscsi" + strings.TrimPrefix(fcs, "fcs")
	out, err := runCmd("lsattr", "-El", fscsi, "-a", "attach", "-F", "value")
	if err != nil {
		c.logger.Debug("lsattr attach %s failed: %v", fscsi, err)
		return false
	}
	attach := strings.TrimSpace(string(out))
	if attach == "" || strings.Contains(attach, "none") || strings.Contains(attach, "0x0") {
		return false
	}
	if attach == "al" && !keepAL {
		c.logger.Debug("%s attached as arbitrary loop, excluding (set FCSTAT_AL=1 to keep)", fcs)
		return false
	}
	return true
}

func (c *AIXSANCollector) runFcstat(fcstat, fcs string) []string {
	text := c.fcstatSrc.run(fcs,
		func() (string, bool) {
			out, _ := runCombined(fcstat, "-e", fcs)
			text := string(out)
			return text, !strings.Contains(text, "Error opening device") && !strings.Contains(text, "errno: 00000001")
		},
		func() (string, bool) {
			o, err := runCombined("/usr/ios/cli/ioscli", fcstat, "-e", fcs)
			text := string(o)
			return text, err == nil && (strings.Contains(text, "FC SCSI Traffic Statistics") || strings.Contains(text, "FC NVME Traffic Statistics"))
		})
	return strings.Split(text, "\n")
}

func parseFcstatTraffic(lines []string) (scsi, nvme sanCounters) {
	section := "" // "scsi", "nvme" or ""
	for _, line := range lines {
		if strings.Contains(line, "FC SCSI Traffic Statistics") {
			section = "scsi"
			continue
		}
		if strings.Contains(line, "FC NVME Traffic Statistics") {
			section = "nvme"
			continue
		}
		trimmed := strings.TrimSpace(line)
		if isFcstatHeader(trimmed) {
			section = ""
			continue
		}

		var target *sanCounters
		switch section {
		case "scsi":
			target = &scsi
		case "nvme":
			target = &nvme
		default:
			continue
		}
		if v, ok := labeledNum(trimmed, "Input Bytes:"); ok {
			target.inputBytes = v
		} else if v, ok := labeledNum(trimmed, "Output Bytes:"); ok {
			target.outputBytes = v
		} else if v, ok := labeledNum(trimmed, "Input Requests:"); ok {
			target.inReq = v
		} else if v, ok := labeledNum(trimmed, "Output Requests:"); ok {
			target.outReq = v
		}
	}
	return scsi, nvme
}

func isFcstatHeader(line string) bool {
	if line == "" || line[0] < 'A' || line[0] > 'Z' {
		return false
	}
	if strings.Contains(line, "Traffic Statistics") {
		return false
	}
	return strings.HasSuffix(line, "Statistics") || strings.HasSuffix(line, "Information")
}

func sumFcstatErrors(lines []string) float64 {
	total := 0.0
	for _, line := range lines {
		trimmed := strings.TrimSpace(line)
		for _, label := range sanErrorLabels {
			if v, ok := labeledNum(trimmed, label); ok {
				if v > 0 {
					total += v
				}
				break
			}
		}
	}
	return total
}

func fcstatPower(lines []string, label string) (float64, bool) {
	for _, line := range lines {
		trimmed := strings.TrimSpace(line)
		if !strings.HasPrefix(trimmed, label) {
			continue
		}
		s := strings.TrimPrefix(trimmed, label)
		// drop any "[...]" status annotation
		for {
			open := strings.Index(s, "[")
			close := strings.Index(s, "]")
			if open == -1 || close == -1 || close < open {
				break
			}
			s = s[:open] + s[close+1:]
		}
		s = strings.ReplaceAll(s, "dBm", "")
		s = strings.TrimSpace(s)
		if s == "" || strings.EqualFold(s, "UNKNOWN") {
			return 0, false
		}
		if v, err := strconv.ParseFloat(s, 64); err == nil {
			return v, true
		}
		return 0, false
	}
	return 0, false
}

func labeledNum(line, label string) (float64, bool) {
	if !strings.HasPrefix(line, label) {
		return 0, false
	}
	rest := strings.TrimSpace(strings.TrimPrefix(line, label))
	if f := strings.Fields(rest); len(f) > 0 {
		if v, err := strconv.ParseFloat(f[0], 64); err == nil {
			return v, true
		}
	}
	return 0, false
}

func sanCounterReset(cur, prev sanCounters) bool {
	return cur.inputBytes < prev.inputBytes || cur.outputBytes < prev.outputBytes ||
		cur.inReq < prev.inReq || cur.outReq < prev.outReq
}

type sanRespTime struct {
	read  float64
	write float64
}

func (c *AIXSANCollector) collectResponseTimes() map[string]sanRespTime {
	// the first call after a (re)start waits for the first interval to pass
	out, err := c.iostat.Output((iostatIntervalSeconds + 15) * time.Second)
	if err != nil {
		c.logger.Debug("iostat -Dsal failed: %v", err)
		return nil
	}
	return parseIostatResponseTimes(out)
}

func parseIostatResponseTimes(output string) map[string]sanRespTime {
	type disk struct{ rps, servR, wps, servW float64 }
	// adapter -> hdisk -> latest stats (later reports overwrite earlier)
	adapters := make(map[string]map[string]disk)

	section := ""
	adapterName := ""
	for _, line := range strings.Split(output, "\n") {
		switch {
		case strings.HasPrefix(line, "Adapter:"), strings.HasPrefix(line, "Vadapter:"):
			section = "adapter"
			continue
		case strings.HasPrefix(line, "Disks:"), strings.HasPrefix(line, "Vtargets/Disks:"):
			section = "disk"
			continue
		}

		// an adapter-name row (e.g. "fcs1 ...") sets the current adapter context
		if section == "adapter" && len(line) > 0 && line[0] >= 'a' && line[0] <= 'z' {
			if f := strings.Fields(line); len(f) > 0 {
				adapterName = f[0]
			}
			continue
		}

		// hdisk rows under an FC adapter contribute to that adapter's latency
		if strings.HasPrefix(line, "hdisk") && strings.HasPrefix(adapterName, "fcs") {
			f := strings.Fields(line)
			// name %tm bps tps bread bwrtn rps servR ... wps servW ...
			if len(f) < 14 {
				continue
			}
			m := adapters[adapterName]
			if m == nil {
				m = make(map[string]disk)
				adapters[adapterName] = m
			}
			m[f[0]] = disk{
				rps:   iostatNum(f[6]),
				servR: iostatServ(f[7]),
				wps:   iostatNum(f[12]),
				servW: iostatServ(f[13]),
			}
		}
	}

	out := make(map[string]sanRespTime, len(adapters))
	for name, disks := range adapters {
		var sumR, sumW, sumRps, sumWps float64
		for _, d := range disks {
			sumR += d.rps * d.servR
			sumW += d.wps * d.servW
			sumRps += d.rps
			sumWps += d.wps
		}
		var rt sanRespTime
		if sumRps > 0 {
			rt.read = sumR / sumRps
		}
		if sumWps > 0 {
			rt.write = sumW / sumWps
		}
		out[name] = rt
	}
	return out
}

func iostatServ(s string) float64 {
	s = strings.TrimSpace(s)
	mult := 1.0
	if strings.HasSuffix(s, "S") {
		s = strings.TrimSuffix(s, "S")
		mult = 1000.0
	}
	v, err := strconv.ParseFloat(s, 64)
	if err != nil {
		return 0
	}
	return v * mult
}

func iostatNum(s string) float64 {
	v, err := strconv.ParseFloat(strings.TrimSpace(s), 64)
	if err != nil {
		return 0
	}
	return v
}
