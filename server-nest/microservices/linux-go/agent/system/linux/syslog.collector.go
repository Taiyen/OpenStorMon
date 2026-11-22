package linux

import (
	"myagent/logger"
	"myagent/model"
	"myagent/system/extendables"
	"strings"
	"time"
)

type LinuxSyslogCollector struct {
	extendables.SystemUUID
	lastRun   time.Time
	logger    *logger.Logger
	available bool
}

func NewLinuxSyslogCollector(UUID string) *LinuxSyslogCollector {
	c := &LinuxSyslogCollector{
		SystemUUID: extendables.SystemUUID{UUID: UUID},
		lastRun:    time.Now(),
		logger:     logger.GetLogger("linux_syslog"),
	}
	c.checkAvailability()
	return c
}

func (c *LinuxSyslogCollector) TryInit() error {
	return nil
}

func (c *LinuxSyslogCollector) checkAvailability() {
	_, err := runCombinedOutput("dmesg --time-format=iso --level=err")
	c.available = err == nil
	if err != nil {
		c.logger.Warn("dmesg probe failed, syslog collection unavailable: %v", err)
	}
}

func (c *LinuxSyslogCollector) IsAvailable() bool {
	return c.available
}

// this will sadly have to be a different type of collector since syslog not conf or
func (c *LinuxSyslogCollector) Collect() ([]model.SyslogEntry, error) {

	//only run every 60 minutes
	if time.Since(c.lastRun) < 60*time.Minute {
		return []model.SyslogEntry{}, nil
	}
	c.lastRun = time.Now()

	unixHourBefore := time.Now().Add(-1 * time.Hour).Unix()
	levels := []string{"alert", "crit", "err", "warn", "emerg"}
	entries := []model.SyslogEntry{}

	for _, level := range levels {
		//2025-02-22T07:20:11,838444+01:00 hrtimer: interrupt took 8730685 ns
		cmd, err := runCombinedOutput("dmesg --time-format=iso --level=" + level)
		if err != nil {
			c.available = false
			c.logger.Error("Failed to execute dmesg command: %s (%s)", err, cmd)
			return entries, err
		}

		lines := strings.Split(cmd, "\n")
		//iterate from end to start since dmesg is in chronological order and we want to stop once we reach an entry older than 1 hour
		for i := len(lines) - 1; i >= 0; i-- {
			line := lines[i]
			//split at first space
			parts := strings.SplitN(line, " ", 2)
			if len(parts) < 2 {
				continue
			}
			timestampStr := parts[0]
			message := parts[1]

			//dmesg uses comma as fractional separator, Go requires a dot
			timestampStr = strings.Replace(timestampStr, ",", ".", 1)

			//parse timestamp to time.Time
			timestamp, err := time.Parse("2006-01-02T15:04:05.000000-07:00", timestampStr)
			if err != nil {
				c.logger.Error("Failed to parse timestamp %s: %v", timestampStr, err)
				continue
			}

			if timestamp.Unix() < unixHourBefore {
				break
			}
			entries = append(entries, model.SyslogEntry{
				Timestamp: timestamp.Unix(),
				ItemId:    c.SystemUUID.UUID,
				Level:     level,
				Message:   message,
			})
		}
	}

	c.available = true
	return entries, nil
}
