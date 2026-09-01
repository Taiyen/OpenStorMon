package linux

import (
	"fmt"
	"myagent/config"
	"myagent/logger"
	"myagent/model"
	"myagent/system/extendables"
	"myagent/utils"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"
)

type ProcessSample struct {
	PID         int
	User        string
	Command     string
	CPUTime     int64 // seconds
	RSS         int64
	VSZ         int64
	ElapsedSecs int64 // process uptime in seconds
}

type ProcessSampleWithTimestamp struct {
	Sample    ProcessSample
	Timestamp time.Time
}

type LinuxProcessCollector struct {
	extendables.SystemUUID
	lastSamples       map[string]ProcessSample
	oldMetrics        map[string]ProcessSampleWithTimestamp
	firstRun          bool
	lastRun           time.Time
	maxJobs           int
	timeDiffLimit     int64         // CPU time difference limit in seconds (like Perl LOAD_LIMIT)
	timeDiffLimitMin  int64         // Minimum CPU time difference (like Perl LOAD_LIMIT_MIN)
	collectionInterval time.Duration // How often to collect (minimum 60s)
	minUptimeSecs     int64 // Minimum process uptime in seconds before it can be collected
	blacklist         []string
	blacklistRegex    []*regexp.Regexp
	logger            *logger.Logger
}

func (c *LinuxProcessCollector) TryInit() error {
	return nil
}

func (c *LinuxProcessCollector) Name() string {
	return "linux_jobs"
}

func (c *LinuxProcessCollector) GetEntityType() model.EntityType {
	return model.EntityType(EntityProcess)
}

func NewLinuxProcessCollector(UUID string, cfg *config.ProcessCollectionConfig) *LinuxProcessCollector {
	log := logger.GetLogger("linux_process")

	maxJobs := 50
	intervalSeconds := 300
	minUptimeMinutes := 30
	var blacklist []string
	var rawRegexes []string

	if cfg != nil {
		if cfg.MaximumProcesses > 0 {
			maxJobs = cfg.MaximumProcesses
		}
		if cfg.IntervalSeconds >= 60 {
			intervalSeconds = cfg.IntervalSeconds
		} else if cfg.IntervalSeconds > 0 {
			log.Warn("process_collection.interval_seconds=%d is below minimum (60), using %d",
				cfg.IntervalSeconds, intervalSeconds)
		}
		if cfg.MinUptimeMinutes > 0 {
			minUptimeMinutes = cfg.MinUptimeMinutes
		} else if cfg.MinUptimeMinutes < 0 {
			log.Warn("process_collection.min_uptime_minutes=%d is negative, using default %d",
				cfg.MinUptimeMinutes, minUptimeMinutes)
		}
		blacklist = cfg.Blacklist
		rawRegexes = cfg.BlacklistRegex
	}

	compiledRegexes := make([]*regexp.Regexp, 0, len(rawRegexes))
	for _, pattern := range rawRegexes {
		re, err := regexp.Compile(pattern)
		if err != nil {
			log.Error("failed to compile process blacklist regex %q: %v (skipping)", pattern, err)
			continue
		}
		compiledRegexes = append(compiledRegexes, re)
	}

	return &LinuxProcessCollector{
		SystemUUID:         extendables.SystemUUID{UUID: UUID},
		lastSamples:        make(map[string]ProcessSample),
		oldMetrics:         make(map[string]ProcessSampleWithTimestamp),
		firstRun:           true,
		maxJobs:            maxJobs,
		minUptimeSecs:      int64(minUptimeMinutes) * 60,
		collectionInterval: time.Duration(intervalSeconds) * time.Second,
		blacklist:          blacklist,
		blacklistRegex:     compiledRegexes,
		timeDiffLimit:      2, // 2 seconds (10s/5 for 5-min interval, adjusted from 30-min)
		timeDiffLimitMin:   1, // 1 second minimum (can't go lower due to ps precision)
		logger:             log,
	}
}

// isBlacklisted returns true if the given command matches any blacklist
// substring or any compiled blacklist regex.
func (c *LinuxProcessCollector) isBlacklisted(command string) bool {
	for _, sub := range c.blacklist {
		if sub != "" && strings.Contains(command, sub) {
			return true
		}
	}
	for _, re := range c.blacklistRegex {
		if re.MatchString(command) {
			return true
		}
	}
	return false
}

func parseCPUTimestamp(s string) int64 {
	parts := strings.Split(s, ":")
	h, m, sec := int64(0), int64(0), int64(0)

	if len(parts) == 3 {
		h, _ = strconv.ParseInt(parts[0], 10, 64)
		m, _ = strconv.ParseInt(parts[1], 10, 64)
		sec, _ = strconv.ParseInt(parts[2], 10, 64)
	} else if len(parts) == 2 {
		m, _ = strconv.ParseInt(parts[0], 10, 64)
		sec, _ = strconv.ParseInt(parts[1], 10, 64)
	}
	return h*3600 + m*60 + sec
}

func (c *LinuxProcessCollector) ListProcesses() map[string]ProcessSample {
	output, err := utils.ExecuteCmdCommand("ps -aeo pid,user,time,etimes,vsize,rssize,args")
	if err != nil {
		fmt.Printf("Failed to list processes: %v\n", err)
		return nil
	}
	lines := strings.Split(string(output), "\n")
	processes := make(map[string]ProcessSample)
	for _, line := range lines[1:] {
		fields := strings.Fields(line)
		if len(fields) < 7 {
			continue
		}

		pid, _ := strconv.Atoi(fields[0])
		user := fields[1]
		cpuTime := parseCPUTimestamp(fields[2])
		elapsedSecs, _ := strconv.ParseInt(fields[3], 10, 64)
		vsz, _ := strconv.ParseInt(fields[4], 10, 64)
		rss, _ := strconv.ParseInt(fields[5], 10, 64)
		command := strings.Join(fields[6:], " ")

		if c.isBlacklisted(command) {
			continue
		}

		if elapsedSecs < c.minUptimeSecs {
			c.logger.Debug("Skipping PID=%d (%s): uptime %ds < minimum %ds",
				pid, command[:min(30, len(command))], elapsedSecs, c.minUptimeSecs)
			continue
		}

		if c.isBlacklisted(command) {
			continue
		}

		processes[fmt.Sprintf("%d-%s-%s", pid, user, command)] = ProcessSample{
			PID:         pid,
			User:        user,
			Command:     command,
			CPUTime:     cpuTime,
			VSZ:         vsz,
			RSS:         rss,
			ElapsedSecs: elapsedSecs,
		}
	}
	return processes
}

func (c *LinuxProcessCollector) getTopNProcesses(processes map[string]ProcessSample, n int) []ProcessSample {

	type processDiff struct {
		Key         string
		CPUTimeDiff int64
		Process     ProcessSample
	}

	var diffs []processDiff
	for key, proc := range processes {
		if oldMetric, exists := c.oldMetrics[key]; exists {
			oldProc := oldMetric.Sample
			cpuTimeDiff := proc.CPUTime - oldProc.CPUTime

			if cpuTimeDiff < 0 {
				c.logger.Warn("Negative CPU diff for PID %d (%s): %d -> %d, resetting to 0",
					proc.PID, proc.Command[:min(30, len(proc.Command))], oldProc.CPUTime, proc.CPUTime)
				cpuTimeDiff = 0
			}

			c.logger.Debug("Process PID=%d User=%s Command=%s CPUTime=%d->%d Diff=%d seconds",
				proc.PID, proc.User, proc.Command[:min(50, len(proc.Command))],
				oldProc.CPUTime, proc.CPUTime, cpuTimeDiff)

			diffs = append(diffs, processDiff{
				Key:         key,
				CPUTimeDiff: cpuTimeDiff,
				Process:     proc,
			})
		} else {
			c.logger.Warn("No old metric for PID=%d (%s), skipping",
				proc.PID, proc.Command[:min(30, len(proc.Command))])
		}
	}

	c.logger.Info("Total processes with diffs calculated: %d", len(diffs))

	// Sort descending by CPU time difference
	sort.Slice(diffs, func(i, j int) bool {
		return diffs[i].CPUTimeDiff > diffs[j].CPUTimeDiff
	})

	// Filter by timeDiffLimit first (like Perl's LOAD_LIMIT)
	var filteredDiffs []processDiff
	for _, diff := range diffs {
		if diff.CPUTimeDiff >= c.timeDiffLimit {
			filteredDiffs = append(filteredDiffs, diff)
			c.logger.Debug("✓ Process PID=%d passes timeDiffLimit (%d >= %d)",
				diff.Process.PID, diff.CPUTimeDiff, c.timeDiffLimit)
		}
	}

	c.logger.Info("Processes passing timeDiffLimit (%ds): %d", c.timeDiffLimit, len(filteredDiffs))

	// If no processes pass timeDiffLimit, use timeDiffLimitMin and take top 2
	if len(filteredDiffs) == 0 {
		c.logger.Info("No processes above timeDiffLimit, using timeDiffLimitMin (%ds) for top 2", c.timeDiffLimitMin)
		maxJobs := min(2, n)
		for _, diff := range diffs {
			if diff.CPUTimeDiff >= c.timeDiffLimitMin && len(filteredDiffs) < maxJobs {
				filteredDiffs = append(filteredDiffs, diff)
				c.logger.Debug("✓ Process PID=%d passes timeDiffLimitMin (%d >= %d) [%d/%d]",
					diff.Process.PID, diff.CPUTimeDiff, c.timeDiffLimitMin, len(filteredDiffs), maxJobs)
			}
		}
	}

	// Take top N from filtered results
	var topProcesses []ProcessSample
	limit := min(n, len(filteredDiffs))
	for i := 0; i < limit; i++ {
		topProcesses = append(topProcesses, filteredDiffs[i].Process)
		c.logger.Debug("→ Selected top process #%d: PID=%d User=%s CPUDiff=%ds Command=%s",
			i+1, filteredDiffs[i].Process.PID, filteredDiffs[i].Process.User,
			filteredDiffs[i].CPUTimeDiff, filteredDiffs[i].Process.Command[:min(50, len(filteredDiffs[i].Process.Command))])
	}

	c.logger.Info("Final top processes selected: %d", len(topProcesses))
	return topProcesses
}

func (c *LinuxProcessCollector) Collect() (model.ConfigurationMetricsCollection, model.MetricsCollection, []model.Architecture, error) {
	c.logger.Debug("========== Starting Collection Cycle ==========")
	configurations := model.NewConfigurationMetricsCollection()
	collection := model.NewMetricsCollection()
	architectures := make([]model.Architecture, 0)

	currentTime := time.Now()

	// Throttle collection to the configured interval (minimum 60s).
	// Use a small slack so we don't miss a tick due to scheduling jitter.
	shouldCollect := c.firstRun ||
		currentTime.Sub(c.lastRun) >= (c.collectionInterval-time.Second)

	c.logger.Debug("Current time: %s, lastRun=%s, interval=%s, shouldCollect=%v",
		currentTime.Format("15:04:05"), c.lastRun.Format("15:04:05"),
		c.collectionInterval, shouldCollect)

	if !shouldCollect {
		c.logger.Info("Not at collection interval, returning empty results")
		return configurations, collection, architectures, nil
	}

	currentProcesses := c.ListProcesses()

	c.logger.Debug("Current processes found: %d", len(currentProcesses))
	c.logger.Debug("Old metrics tracked: %d", len(c.oldMetrics))
	c.logger.Debug("Config: maxJobs=%d, timeDiffLimit=%ds, timeDiffLimitMin=%ds, minUptimeSecs=%ds, collectionInterval=%s",
		c.maxJobs, c.timeDiffLimit, c.timeDiffLimitMin, c.minUptimeSecs, c.collectionInterval)

	// On first run, just initialize oldMetrics and return empty results
	if c.firstRun {
		c.logger.Info("First run - initializing baseline metrics")
		for key, proc := range currentProcesses {
			c.oldMetrics[key] = ProcessSampleWithTimestamp{
				Sample:    proc,
				Timestamp: currentTime,
			}
			c.logger.Debug("Initialized baseline for PID=%d User=%s Command=%s CPUTime=%d",
				proc.PID, proc.User, proc.Command[:min(40, len(proc.Command))], proc.CPUTime)
		}
		c.firstRun = false
		c.lastRun = currentTime
		c.logger.Info("First run complete, returning empty metrics")
		return configurations, collection, architectures, nil
	}

	// Track processes that exist in both current and old metrics (these are eligible)
	eligibleProcesses := make(map[string]ProcessSample)
	newProcesses := 0

	for key, proc := range currentProcesses {
		if _, exists := c.oldMetrics[key]; exists {
			eligibleProcesses[key] = proc
		} else {
			// New process - add to oldMetrics for next cycle
			c.oldMetrics[key] = ProcessSampleWithTimestamp{
				Sample:    proc,
				Timestamp: currentTime,
			}
			newProcesses++
			c.logger.Debug("New process detected PID=%d User=%s Command=%s",
				proc.PID, proc.User, proc.Command[:min(40, len(proc.Command))])
		}
	}

	c.logger.Debug("Eligible processes (exist in previous sample): %d", len(eligibleProcesses))
	c.logger.Debug("New processes (added to tracking): %d", newProcesses)

	// Get top N processes based on CPU time difference
	topProcesses := c.getTopNProcesses(eligibleProcesses, c.maxJobs)

	c.logger.Info("Building metrics for %d top processes", len(topProcesses))

	// Build metrics for top processes
	for i, proc := range topProcesses {
		key := fmt.Sprintf("%d-%s-%s", proc.PID, proc.User, proc.Command)

		if oldMetric, exists := c.oldMetrics[key]; exists {
			cpuDiff := proc.CPUTime - oldMetric.Sample.CPUTime

			if cpuDiff < 0 {
				c.logger.Warn("WARNING: Negative CPU diff for PID=%d, skipping", proc.PID)
				continue
			}

			timeDiffSeconds := currentTime.Sub(oldMetric.Timestamp).Seconds()
			cpuUsageCore := float64(cpuDiff) / timeDiffSeconds

			uuid := c.UUID + fmt.Sprintf("_job.%d", proc.PID)

			c.logger.Debug("Metrics #%d: PID=%d UUID=%s CPUDiff=%ds TimeElapsed=%.1fsec CPUCore=%.2f RSS=%dKB VSZ=%dKB",
				i+1, proc.PID, uuid, cpuDiff, timeDiffSeconds, cpuUsageCore, proc.RSS, proc.VSZ)

			metricSet := model.NewMetricSet()
			metricSet.AddMetricValue("time_1_Sec", fmt.Sprintf("%d", proc.CPUTime))
			metricSet.AddMetricValue("time_difference", fmt.Sprintf("%.2f", cpuUsageCore))
			metricSet.AddMetricValue("rss", fmt.Sprintf("%d", proc.RSS*1024)) //in bytes
			metricSet.AddMetricValue("vzs", fmt.Sprintf("%d", proc.VSZ))
			collection.AddEntity(uuid, metricSet)

			configurations.SetValue(uuid, "pid", fmt.Sprintf("%d", proc.PID))
			configurations.SetValue(uuid, "user", proc.User)
			configurations.SetValue(uuid, "command", proc.Command)

			arch := model.NewBasicArchitecture(
				uuid,
				fmt.Sprintf("%d", proc.PID),
				"linux",
				"job",
				"linux",
			)
			arch.AddParent(c.UUID)
			architectures = append(architectures, arch)
		}
	}

	// Update oldMetrics with current samples for next cycle (only at collection intervals)
	timeSinceLastRun := currentTime.Sub(c.lastRun).Minutes()
	c.logger.Debug("Time since last collection: %.1f minutes", timeSinceLastRun)
	c.logger.Debug("Updating oldMetrics with current samples for next %s cycle", c.collectionInterval)

	for key, proc := range currentProcesses {
		c.oldMetrics[key] = ProcessSampleWithTimestamp{
			Sample:    proc,
			Timestamp: currentTime,
		}
	}

	// Clean up: delete old metrics for processes that no longer exist
	deletedCount := 0
	for key := range c.oldMetrics {
		if _, exists := currentProcesses[key]; !exists {
			delete(c.oldMetrics, key)
			deletedCount++
		}
	}

	if deletedCount > 0 {
		c.logger.Debug("Cleaned up %d terminated processes from oldMetrics", deletedCount)
	}

	c.lastRun = currentTime

	c.logger.Info("Collection complete: %d entities, %d configs, %d architectures",
		len(collection), len(configurations), len(architectures))
	c.logger.Info("========== Collection Cycle Complete ==========\n")

	return configurations, collection, architectures, nil
}
