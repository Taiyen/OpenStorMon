package aix

import (
	"myagent/config"
	"myagent/system/shared"
	"strconv"
	"strings"
)

func NewAIXPsCollector(UUID string, cfg *config.PsConfig, selfMonitoring bool) *shared.PsCollector {
	return shared.NewPsCollector(UUID, cfg, selfMonitoring, shared.PsCollectorOptions{
		LoggerName:   "aix_ps",
		PSCommand:    "ps -A -o pid,ppid,user,pcpu,pmem,vsz,rssize,tty,stat,etime,time,args",
		HasHeader:    true,
		ParseElapsed: parseAixEtime,
		CpuUtilFunc:  shared.GetServerCpuUtil,
		MemUtilFunc:  shared.GetServerMemUtil,
		Run:          runArgs,
	})
}

// parseAixEtime converts an AIX `ps -o etime` value ([[dd-]hh:]mm:ss) to seconds.
func parseAixEtime(s string) int64 {
	days := int64(0)
	rest := s
	if idx := strings.Index(s, "-"); idx != -1 {
		days, _ = strconv.ParseInt(s[:idx], 10, 64)
		rest = s[idx+1:]
	}

	parts := strings.Split(rest, ":")
	h, m, sec := int64(0), int64(0), int64(0)
	switch len(parts) {
	case 3:
		h, _ = strconv.ParseInt(parts[0], 10, 64)
		m, _ = strconv.ParseInt(parts[1], 10, 64)
		sec, _ = strconv.ParseInt(parts[2], 10, 64)
	case 2:
		m, _ = strconv.ParseInt(parts[0], 10, 64)
		sec, _ = strconv.ParseInt(parts[1], 10, 64)
	}
	return days*86400 + h*3600 + m*60 + sec
}
