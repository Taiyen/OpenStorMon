package linux

import (
	"myagent/config"
	"myagent/system/shared"
	"strconv"
)

func NewLinuxPsCollector(UUID string, cfg *config.PsConfig, selfMonitoring bool) *shared.PsCollector {
	return shared.NewPsCollector(UUID, cfg, selfMonitoring, shared.PsCollectorOptions{
		LoggerName: "linux_ps",
		PSCommand:  "ps -eo pid,ppid,user,pcpu,pmem,vsz,rss,tty,stat,etimes,time,args --no-headers",
		HasHeader:  false,
		ParseElapsed: func(s string) int64 {
			v, _ := strconv.ParseInt(s, 10, 64)
			return v
		},
		CpuUtilFunc: shared.GetServerCpuUtil,
		MemUtilFunc: shared.GetServerMemUtil,
	})
}
