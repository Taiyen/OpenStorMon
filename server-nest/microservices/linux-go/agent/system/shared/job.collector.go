// Package shared holds collectors whose logic is identical across operating
// systems, differing only in the exact command invoked. The Job TOP collector
// lives here because Linux and AIX collect it with the same `ps -aeo` pipeline
// (see the classic lpar2rrd agent's ps_job/read_ps_aeo).
package shared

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

// ProcessSample is one process observed in a `ps` sample.
type ProcessSample struct {
	PID         int
	User        string
	Command     string
	CPUTime     int64 // cumulative CPU seconds
	RSS         int64
	VSZ         int64
	ElapsedSecs int64 // process uptime in seconds (-1 when the OS ps has no elapsed column)
}

// ProcessSampleWithTimestamp pins a sample to the wall-clock time it was taken,
// so CPU-time deltas can be turned into per-core usage.
type ProcessSampleWithTimestamp struct {
	Sample    ProcessSample
	Timestamp time.Time
}

// JobCollectorOptions parameterises the OS-specific pieces of the Job TOP
// collector. Everything else (delta computation, top-N selection, metric
// building) is shared.
type JobCollectorOptions struct {
	// Name is the collector name used for logging and registration (e.g. "linux_jobs").
	Name string
	// LoggerName is the logger component name (e.g. "linux_process").
	LoggerName string
	// EntityType routes the produced metrics server-side (both OSes use "job").
	EntityType model.EntityType
	// HWType / AgentType are stored on each produced arch item.
	HWType    string
	AgentType string
	// PSCommand is the full `ps` command to run, without a shell (no quoting
	// or pipes). Column order must be pid,user,time[,<elapsed>],vsize,rssize,args.
	PSCommand string
	// HasElapsed indicates the ps output carries an elapsed-time column at
	// index 3 (right after CPU time). When false the minimum-uptime filter is
	// disabled, matching the classic agent's AIX behaviour.
	HasElapsed bool
	// ParseElapsed converts the elapsed-time column to seconds. Required when
	// HasElapsed is true.
	ParseElapsed func(string) int64
	// Cfg carries the shared process_collection tuning (may be nil).
	Cfg *config.ProcessCollectionConfig
	// Run executes PSCommand; defaults to utils.ExecuteArgs.
	Run func(command string) (string, error)
}

// JobCollector is the OS-agnostic "Job TOP" collector: it samples processes via
// `ps`, computes per-process CPU-time deltas between samples, and reports the
// top N CPU consumers as "job" arch items. Mirrors the classic lpar2rrd agent's
// ps_job.
type JobCollector struct {
	extendables.SystemUUID
	opts               JobCollectorOptions
	oldMetrics         map[string]ProcessSampleWithTimestamp
	firstRun           bool
	lastRun            time.Time
	maxJobs            int
	timeDiffLimit      int64
	timeDiffLimitMin   int64
	collectionInterval time.Duration
	minUptimeSecs      int64
	blacklist          []string
	blacklistRegex     []*regexp.Regexp
	logger             *logger.Logger
}

func NewJobCollector(UUID string, opts JobCollectorOptions) *JobCollector {
	log := logger.GetLogger(opts.LoggerName)

	maxJobs := 50
	intervalSeconds := 300
	minUptimeMinutes := 30
	var blacklist []string
	var rawRegexes []string

	if opts.Cfg != nil {
		if opts.Cfg.MaximumProcesses > 0 {
			maxJobs = opts.Cfg.MaximumProcesses
		}
		if opts.Cfg.IntervalSeconds >= 60 {
			intervalSeconds = opts.Cfg.IntervalSeconds
		} else if opts.Cfg.IntervalSeconds > 0 {
			log.Warn("process_collection.interval_seconds=%d is below minimum (60), using %d",
				opts.Cfg.IntervalSeconds, intervalSeconds)
		}
		if opts.Cfg.MinUptimeMinutes > 0 {
			minUptimeMinutes = opts.Cfg.MinUptimeMinutes
		} else if opts.Cfg.MinUptimeMinutes < 0 {
			log.Warn("process_collection.min_uptime_minutes=%d is negative, using default %d",
				opts.Cfg.MinUptimeMinutes, minUptimeMinutes)
		}
		blacklist = opts.Cfg.Blacklist
		rawRegexes = opts.Cfg.BlacklistRegex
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

	return &JobCollector{
		SystemUUID:         extendables.SystemUUID{UUID: UUID},
		opts:               opts,
		oldMetrics:         make(map[string]ProcessSampleWithTimestamp),
		firstRun:           true,
		maxJobs:            maxJobs,
		minUptimeSecs:      int64(minUptimeMinutes) * 60,
		collectionInterval: time.Duration(intervalSeconds) * time.Second,
		blacklist:          blacklist,
		blacklistRegex:     compiledRegexes,
		timeDiffLimit:      2, // 2 seconds
		timeDiffLimitMin:   1, // 1 second minimum (ps precision floor)
		logger:             log,
	}
}

func (c *JobCollector) TryInit() error { return nil }

func (c *JobCollector) Name() string { return c.opts.Name }

func (c *JobCollector) GetEntityType() model.EntityType { return c.opts.EntityType }

// isBlacklisted reports whether the command matches any blacklist substring or
// compiled regex.
func (c *JobCollector) isBlacklisted(command string) bool {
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

// ParseCPUTimestamp converts a `ps time` value ([hh:]mm:ss) to seconds.
func ParseCPUTimestamp(s string) int64 {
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

func (c *JobCollector) listProcesses() map[string]ProcessSample {
	run := c.opts.Run
	if run == nil {
		run = utils.ExecuteArgs
	}
	output, err := run(c.opts.PSCommand)
	if err != nil {
		c.logger.Error("Failed to list processes: %v", err)
		return nil
	}

	minFields := 6
	if c.opts.HasElapsed {
		minFields = 7
	}

	lines := strings.Split(string(output), "\n")
	processes := make(map[string]ProcessSample)
	for _, line := range lines[1:] {
		fields := strings.Fields(line)
		if len(fields) < minFields {
			continue
		}

		i := 0
		pid, _ := strconv.Atoi(fields[i])
		i++
		user := fields[i]
		i++
		cpuTime := ParseCPUTimestamp(fields[i])
		i++
		elapsedSecs := int64(-1)
		if c.opts.HasElapsed {
			elapsedSecs = c.opts.ParseElapsed(fields[i])
			i++
		}
		vsz, _ := strconv.ParseInt(fields[i], 10, 64)
		i++
		rss, _ := strconv.ParseInt(fields[i], 10, 64)
		i++
		command := strings.Join(fields[i:], " ")

		if c.isBlacklisted(command) {
			continue
		}

		if c.opts.HasElapsed && elapsedSecs < c.minUptimeSecs {
			c.logger.Debug("Skipping PID=%d (%s): uptime %ds < minimum %ds",
				pid, command[:min(30, len(command))], elapsedSecs, c.minUptimeSecs)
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

func (c *JobCollector) getTopNProcesses(processes map[string]ProcessSample, n int) []ProcessSample {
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

	sort.Slice(diffs, func(i, j int) bool {
		return diffs[i].CPUTimeDiff > diffs[j].CPUTimeDiff
	})

	// Filter by timeDiffLimit first
	var filteredDiffs []processDiff
	for _, diff := range diffs {
		if diff.CPUTimeDiff >= c.timeDiffLimit {
			filteredDiffs = append(filteredDiffs, diff)
			c.logger.Debug("✓ Process PID=%d passes timeDiffLimit (%d >= %d)",
				diff.Process.PID, diff.CPUTimeDiff, c.timeDiffLimit)
		}
	}

	c.logger.Info("Processes passing timeDiffLimit (%ds): %d", c.timeDiffLimit, len(filteredDiffs))

	// If none pass timeDiffLimit, fall back to timeDiffLimitMin and take top 2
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

func (c *JobCollector) Collect() (model.ConfigurationMetricsCollection, model.MetricsCollection, []model.Architecture, error) {
	c.logger.Debug("========== Starting Collection Cycle ==========")
	configurations := model.NewConfigurationMetricsCollection()
	collection := model.NewMetricsCollection()
	architectures := make([]model.Architecture, 0)

	currentTime := time.Now()

	// Throttle to the configured interval (minimum 60s), with a small slack so
	// we don't miss a tick due to scheduling jitter.
	shouldCollect := c.firstRun ||
		currentTime.Sub(c.lastRun) >= (c.collectionInterval-time.Second)

	c.logger.Debug("Current time: %s, lastRun=%s, interval=%s, shouldCollect=%v",
		currentTime.Format("15:04:05"), c.lastRun.Format("15:04:05"),
		c.collectionInterval, shouldCollect)

	if !shouldCollect {
		c.logger.Info("Not at collection interval, returning empty results")
		return configurations, collection, architectures, nil
	}

	currentProcesses := c.listProcesses()

	c.logger.Debug("Current processes found: %d", len(currentProcesses))
	c.logger.Debug("Old metrics tracked: %d", len(c.oldMetrics))
	c.logger.Debug("Config: maxJobs=%d, timeDiffLimit=%ds, timeDiffLimitMin=%ds, minUptimeSecs=%ds, collectionInterval=%s",
		c.maxJobs, c.timeDiffLimit, c.timeDiffLimitMin, c.minUptimeSecs, c.collectionInterval)

	// On first run, just initialize baselines and return empty results.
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

	// Processes present in both current and previous samples are eligible.
	eligibleProcesses := make(map[string]ProcessSample)
	newProcesses := 0
	for key, proc := range currentProcesses {
		if _, exists := c.oldMetrics[key]; exists {
			eligibleProcesses[key] = proc
		} else {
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

	topProcesses := c.getTopNProcesses(eligibleProcesses, c.maxJobs)

	c.logger.Info("Building metrics for %d top processes", len(topProcesses))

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
			metricSet.AddMetricValue("rss", fmt.Sprintf("%d", proc.RSS*1024)) // bytes
			metricSet.AddMetricValue("vzs", fmt.Sprintf("%d", proc.VSZ))
			collection.AddEntity(uuid, metricSet)

			configurations.SetValue(uuid, "pid", fmt.Sprintf("%d", proc.PID))
			configurations.SetValue(uuid, "user", proc.User)
			configurations.SetValue(uuid, "command", proc.Command)

			arch := model.NewBasicArchitecture(
				uuid,
				fmt.Sprintf("%d", proc.PID),
				c.opts.HWType,
				"job",
				c.opts.AgentType,
			)
			arch.AddParent(c.UUID)
			architectures = append(architectures, arch)
		}
	}

	// Refresh baselines for the next cycle.
	for key, proc := range currentProcesses {
		c.oldMetrics[key] = ProcessSampleWithTimestamp{
			Sample:    proc,
			Timestamp: currentTime,
		}
	}

	// Drop tracking for processes that have exited.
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
