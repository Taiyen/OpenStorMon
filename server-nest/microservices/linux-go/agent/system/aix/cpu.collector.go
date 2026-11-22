package aix

import (
	"fmt"
	"myagent/logger"
	"myagent/model"
	"myagent/system/extendables"
	"myagent/system/shared"
	"strconv"
	"strings"
	"time"
)

const EntityServer = "server"

const vmstatIntervalSeconds = 60

type AIXCPUCollector struct {
	extendables.SystemUUID
	logger *logger.Logger
	vmstat *intervalStream
}

func NewAIXCPUCollector(UUID string) *AIXCPUCollector {
	log := logger.GetLogger("aix_cpu")
	interval := strconv.Itoa(vmstatIntervalSeconds)
	return &AIXCPUCollector{
		SystemUUID: extendables.SystemUUID{UUID: UUID},
		logger:     log,
		vmstat: newIntervalStream(vmstatIntervalSeconds*time.Second, log,
			[]string{"vmstat", "-I", "-W", "-t", interval},
			[]string{"vmstat", "-I", "-t", interval}),
	}
}

func (c *AIXCPUCollector) TryInit() error {
	return nil
}

func (c *AIXCPUCollector) GetEntityType() model.EntityType {
	return model.EntityType(EntityServer)
}

func (c *AIXCPUCollector) Name() string {
	return "aix_cpu"
}

func (c *AIXCPUCollector) Collect() (model.MetricsCollection, []model.Architecture, error) {
	collection := model.NewMetricsCollection()
	var architectures []model.Architecture

	metrics := make(map[string]float64)

	// the first call after a (re)start waits for the first interval to pass
	output, err := c.vmstat.Output((vmstatIntervalSeconds + 15) * time.Second)
	if err != nil {
		c.logger.Error("failed to read vmstat: %v", err)
		return collection, architectures, fmt.Errorf("vmstat failed: %w", err)
	}

	sample, ok := parseAixVmstat(output)
	if !ok {
		c.logger.Error("failed to parse vmstat output: %s", output)
		return collection, architectures, fmt.Errorf("could not parse vmstat output")
	}

	usr := int64(sample.usr)
	sys := int64(sample.sys)
	wait := int64(sample.wait)
	idle := 100 - (usr + sys + wait)
	if idle < 0 {
		idle = 0
	}
	metrics["cpu_usr"] = float64(usr)
	metrics["cpu_sys"] = float64(sys)
	metrics["cpu_wait"] = float64(wait)
	metrics["cpu_idle"] = float64(idle)
	metrics["cpu_util"] = float64(usr + sys)
	shared.SetServerCpuUtil(metrics["cpu_util"])
	if sample.physc > 0 {
		// physical processors consumed (physc), the AIX-native "cpu_core"
		metrics["cpu_core"] = sample.physc
	}
	if sample.lcpu > 0 {
		metrics["logical_processors"] = sample.lcpu
	}

	metrics["blocked_processes"] = sample.blockedB
	metrics["blocked_raw"] = sample.blockedP
	metrics["blocked_direct"] = sample.blockedW

	// lparstat -i: entitled capacity (+ logical CPU fallback if vmstat lacked it)
	if out, err := runCmd("lparstat", "-i"); err == nil {
		lpar := parseLparstatInfo(string(out))
		if v, ok := lpar["Entitled Capacity"]; ok {
			metrics["phys_processors"] = v
		}
		if _, ok := metrics["logical_processors"]; !ok {
			if v, ok := lpar["Online Virtual CPUs"]; ok {
				metrics["logical_processors"] = v
			}
		}
	} else {
		c.logger.Debug("lparstat -i unavailable: %v", err)
	}

	if out, err := runCmd("uptime"); err == nil {
		if load, ok := parseUptimeLoad(string(out)); ok {
			metrics["load_avrg"] = load
			if cores, ok := metrics["logical_processors"]; ok && cores > 0 {
				metrics["load_avrg_perc"] = load / cores * 100.0
			}
		}
	}

	c.logger.Debug("Collected AIX CPU metrics: %v", metrics)

	intColumns := map[string]bool{
		"cpu_usr":  true,
		"cpu_sys":  true,
		"cpu_idle": true,
		"cpu_wait": true,
		"cpu_util": true,
	}
	metricSet := model.NewMetricSet()
	for key, value := range metrics {
		if intColumns[key] {
			metricSet.AddMetricValue(key, strconv.FormatInt(int64(value), 10))
		} else {
			metricSet.AddMetricValue(key, fmt.Sprintf("%.2f", value))
		}
	}
	collection.AddEntity(c.UUID, metricSet)

	return collection, architectures, nil
}

type aixVmstatSample struct {
	usr, sys, idle, wait, physc  float64 // cpu columns
	blockedB, blockedP, blockedW float64 // kthr run-queue columns (b, p, w)
	lcpu                         float64 // logical CPUs, from the "lcpu=" config line
}

func parseAixVmstat(output string) (aixVmstatSample, bool) {
	var s aixVmstatSample
	usIdx, syIdx, idIdx, waIdx, pcIdx := -1, -1, -1, -1, -1
	bIdx, pIdx, wIdx := -1, -1, -1
	var lastData []string

	for _, line := range strings.Split(output, "\n") {
		if strings.Contains(line, "lcpu=") {
			s.lcpu = parseLcpu(line)
		}

		fields := strings.Fields(line)
		if len(fields) == 0 {
			continue
		}

		if containsToken(fields, "us") && containsToken(fields, "sy") && containsToken(fields, "id") {
			usIdx, syIdx, idIdx, waIdx, pcIdx = -1, -1, -1, -1, -1
			bIdx, pIdx, wIdx = -1, -1, -1
			for i, f := range fields {
				switch f {
				case "us":
					usIdx = i
				case "sy":
					syIdx = i
				case "id":
					idIdx = i
				case "wa":
					waIdx = i
				case "pc":
					pcIdx = i
				case "b":
					bIdx = i
				case "p":
					pIdx = i
				case "w":
					wIdx = i
				}
			}
			continue
		}

		if usIdx >= 0 && isNumericField(fields[0]) && len(fields) > syIdx {
			lastData = fields
		}
	}

	if usIdx < 0 || syIdx < 0 || lastData == nil {
		return s, false
	}

	s.usr = atof(fieldAt(lastData, usIdx))
	s.sys = atof(fieldAt(lastData, syIdx))
	s.idle = atof(fieldAt(lastData, idIdx))
	s.wait = atof(fieldAt(lastData, waIdx))
	s.physc = atof(fieldAt(lastData, pcIdx))
	s.blockedB = atof(fieldAt(lastData, bIdx))
	s.blockedP = atof(fieldAt(lastData, pIdx))
	s.blockedW = atof(fieldAt(lastData, wIdx))
	return s, true
}

// parseLcpu extracts N from a "System configuration: lcpu=N mem=... ent=..." line.
func parseLcpu(line string) float64 {
	idx := strings.Index(line, "lcpu=")
	if idx == -1 {
		return 0
	}
	rest := line[idx+len("lcpu="):]
	fields := strings.Fields(rest)
	if len(fields) == 0 {
		return 0
	}
	return atof(fields[0])
}

// parseLparstatInfo parses "lparstat -i" ("Key : Value") lines into numeric values.
func parseLparstatInfo(output string) map[string]float64 {
	result := make(map[string]float64)
	for _, line := range strings.Split(output, "\n") {
		parts := strings.SplitN(line, ":", 2)
		if len(parts) != 2 {
			continue
		}
		key := strings.TrimSpace(parts[0])
		val := strings.TrimSpace(parts[1])
		if f, err := strconv.ParseFloat(val, 64); err == nil {
			result[key] = f
		}
	}
	return result
}

// parseUptimeLoad extracts the 1-minute load average from `uptime` output.
func parseUptimeLoad(output string) (float64, bool) {
	idx := strings.LastIndex(output, "load average:")
	if idx == -1 {
		idx = strings.LastIndex(output, "load averages:")
	}
	if idx == -1 {
		return 0, false
	}
	rest := output[idx:]
	if c := strings.Index(rest, ":"); c != -1 {
		rest = rest[c+1:]
	}
	rest = strings.TrimSpace(rest)
	rest = strings.ReplaceAll(rest, ",", " ")
	fields := strings.Fields(rest)
	if len(fields) == 0 {
		return 0, false
	}
	f, err := strconv.ParseFloat(fields[0], 64)
	if err != nil {
		return 0, false
	}
	return f, true
}

func containsToken(fields []string, token string) bool {
	for _, f := range fields {
		if f == token {
			return true
		}
	}
	return false
}

func isNumericField(s string) bool {
	_, err := strconv.ParseFloat(s, 64)
	return err == nil
}

func fieldAt(fields []string, idx int) string {
	if idx >= 0 && idx < len(fields) {
		return fields[idx]
	}
	return ""
}

func atof(s string) float64 {
	if s == "" || s == "-" {
		return 0
	}
	f, err := strconv.ParseFloat(s, 64)
	if err != nil {
		return 0
	}
	return f
}
