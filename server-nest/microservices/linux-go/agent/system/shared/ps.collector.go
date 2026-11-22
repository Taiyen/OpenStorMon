// Package shared holds collectors whose logic is identical across operating
// systems, differing only in the exact command invoked. The Ps snapshot
// collector lives here because Linux and AIX capture it with the same `ps`
// pipeline, differing only in column layout, header presence, and the
// elapsed-time format.
package shared

import (
	"fmt"
	"myagent/config"
	"myagent/logger"
	"myagent/model"
	"myagent/system/extendables"
	"myagent/utils"
	"strconv"
	"strings"
	"time"
)

const (
	psWindowSize        = 5 // recent samples averaged for the threshold
	psCooldownCycles    = 4 // cycles to wait after a capture before checking again
	defaultCpuThreshold = 80.0
)

type sampleWindow struct {
	vals  [psWindowSize]float64
	count int
	pos   int
}

func (w *sampleWindow) push(v float64) {
	w.vals[w.pos] = v
	w.pos = (w.pos + 1) % psWindowSize
	if w.count < psWindowSize {
		w.count++
	}
}

func (w *sampleWindow) full() bool { return w.count == psWindowSize }

func (w *sampleWindow) average() float64 {
	if w.count == 0 {
		return 0
	}
	var sum float64
	for i := 0; i < w.count; i++ {
		sum += w.vals[i]
	}
	return sum / float64(w.count)
}

// PsCollectorOptions parameterises the OS-specific pieces of the Ps snapshot
// collector. Everything else (trigger evaluation, cooldown/hourly scheduling,
// snapshot assembly) is shared.
type PsCollectorOptions struct {
	// LoggerName is the logger component name (e.g. "linux_ps").
	LoggerName string
	// PSCommand is the full `ps` command to run, without a shell (no quoting
	// or pipes). Column order must be pid,ppid,user,pcpu,pmem,vsz,rss,tty,stat,<elapsed>,time,args.
	PSCommand string
	// HasHeader indicates the ps output starts with a header line that must
	// be skipped (AIX ps has no way to suppress it; Linux uses --no-headers).
	HasHeader bool
	// ParseElapsed converts the elapsed-time column to seconds. Column format
	// differs by OS (e.g. Linux `etimes` is raw seconds, AIX `etime` is
	// [[dd-]hh:]mm:ss).
	ParseElapsed func(string) int64
	// CpuUtilFunc / MemUtilFunc report the server's current CPU/memory
	// utilisation, feeding the sample windows used to trigger captures.
	CpuUtilFunc func() (float64, bool)
	MemUtilFunc func() (float64, bool)
	// Run executes PSCommand; defaults to utils.ExecuteArgs.
	Run func(command string) (string, error)
}

// PsCollector is the OS-agnostic process-snapshot collector: it watches
// server CPU/memory utilisation and, when a threshold is crossed, captures a
// full `ps` snapshot of running processes.
type PsCollector struct {
	extendables.SystemUUID
	opts           PsCollectorOptions
	cfg            *config.PsConfig
	selfMonitoring bool
	cpuWindow      sampleWindow
	memWindow      sampleWindow
	cooldown       int
	lastHourSent   time.Time
	pending        *model.ProcessSnapshot
	logger         *logger.Logger
}

func NewPsCollector(UUID string, cfg *config.PsConfig, selfMonitoring bool, opts PsCollectorOptions) *PsCollector {
	if cfg == nil {
		cpu := defaultCpuThreshold
		cfg = &config.PsConfig{Cpu: &cpu}
	}
	return &PsCollector{
		SystemUUID:     extendables.SystemUUID{UUID: UUID},
		opts:           opts,
		cfg:            cfg,
		selfMonitoring: selfMonitoring,
		logger:         logger.GetLogger(opts.LoggerName),
	}
}

func (c *PsCollector) TryInit() error {
	return nil
}

func (c *PsCollector) Collect() ([]model.ProcessSnapshot, error) {

	c.sample()

	if c.selfMonitoring {
		return c.collectWithCooldown()
	}
	return c.collectHourly()
}

func (c *PsCollector) collectWithCooldown() ([]model.ProcessSnapshot, error) {
	if c.cooldown > 0 {
		c.cooldown--
		return nil, nil
	}

	reason, capture := c.evaluateTrigger()
	if !capture {
		return nil, nil
	}

	processes, err := c.readProcesses()
	if err != nil {
		c.logger.Error("Failed to read processes: %s", err)
		return nil, err
	}

	c.cooldown = psCooldownCycles
	c.logger.Info("Capturing process snapshot (%d processes), reason: %q", len(processes), reason)
	return []model.ProcessSnapshot{{
		ItemId:    c.SystemUUID.UUID,
		Timestamp: time.Now().Unix(),
		Reason:    reason,
		Processes: processes,
	}}, nil
}

func (c *PsCollector) collectHourly() ([]model.ProcessSnapshot, error) {
	if reason, triggered := c.evaluateTrigger(); triggered {
		processes, err := c.readProcesses()
		if err != nil {
			c.logger.Error("Failed to read processes: %s", err)
			return nil, err
		}
		c.pending = &model.ProcessSnapshot{
			ItemId:    c.SystemUUID.UUID,
			Timestamp: time.Now().Unix(),
			Reason:    reason,
			Processes: processes,
		}
		c.logger.Info("Captured process snapshot for this hour (%d processes), reason: %q", len(processes), reason)
	}

	now := time.Now()
	currentHour := now.Truncate(time.Hour)
	if now.Minute() != 0 || currentHour.Equal(c.lastHourSent) {
		return nil, nil
	}
	c.lastHourSent = currentHour

	if c.pending == nil {
		processes, err := c.readProcesses()
		if err != nil {
			c.logger.Error("Failed to read processes: %s", err)
			return nil, err
		}
		c.pending = &model.ProcessSnapshot{
			ItemId:    c.SystemUUID.UUID,
			Timestamp: time.Now().Unix(),
			Reason:    "hourly",
			Processes: processes,
		}
	}

	snapshot := *c.pending
	c.pending = nil
	c.logger.Info("Sending hourly process snapshot (%d processes), reason: %q", len(snapshot.Processes), snapshot.Reason)
	return []model.ProcessSnapshot{snapshot}, nil
}

func (c *PsCollector) sample() {
	if c.opts.CpuUtilFunc != nil {
		if v, ok := c.opts.CpuUtilFunc(); ok {
			c.cpuWindow.push(v)
		}
	}
	if c.opts.MemUtilFunc != nil {
		if v, ok := c.opts.MemUtilFunc(); ok {
			c.memWindow.push(v)
		}
	}
}

func (c *PsCollector) evaluateTrigger() (string, bool) {
	if c.cfg.Cpu != nil && c.cpuWindow.full() {
		if avg := c.cpuWindow.average(); avg >= *c.cfg.Cpu {
			return fmt.Sprintf("CPU %.0f%%", avg), true
		}
	}
	return "", false
}

func (c *PsCollector) readProcesses() ([]model.ProcessInfo, error) {
	run := c.opts.Run
	if run == nil {
		run = utils.ExecuteArgs
	}
	out, err := run(c.opts.PSCommand)
	if err != nil {
		return nil, err
	}

	lines := strings.Split(out, "\n")
	if c.opts.HasHeader && len(lines) > 0 {
		lines = lines[1:]
	}

	processes := make([]model.ProcessInfo, 0)
	for _, line := range lines {
		fields := strings.Fields(line)
		if len(fields) < 12 {
			continue
		}

		pid, _ := strconv.Atoi(fields[0])
		if pid == 1 {
			continue // Skip the init process.
		}
		ppid, _ := strconv.Atoi(fields[1])
		if ppid == 1 {
			ppid = 0 // Treat processes with PPID 1 as root processes for our purposes.
		}
		cpu, _ := strconv.ParseFloat(fields[3], 64)
		mem, _ := strconv.ParseFloat(fields[4], 64)
		vsz, _ := strconv.ParseInt(fields[5], 10, 64)
		rss, _ := strconv.ParseInt(fields[6], 10, 64)

		etimeSecs := c.opts.ParseElapsed(fields[9])
		startTime := time.Now().Add(-time.Duration(etimeSecs) * time.Second)
		var startStr string
		switch {
		case time.Since(startTime) < 24*time.Hour:
			startStr = startTime.Format("15:04:05")
		case startTime.Year() == time.Now().Year():
			startStr = startTime.Format("Jan 02")
		default:
			startStr = startTime.Format("2006")
		}

		processes = append(processes, model.ProcessInfo{
			Pid:     pid,
			Ppid:    ppid,
			User:    fields[2],
			Cpu:     cpu,
			Mem:     mem,
			Vsz:     vsz,
			Rss:     rss,
			Tty:     fields[7],
			Stat:    fields[8],
			Start:   startStr,
			Time:    fields[10],
			Command: strings.Join(fields[11:], " "),
		})
	}

	return processes, nil
}
