package linux

import (
	"myagent/config"
	"myagent/model"
	"myagent/system/shared"
	"strconv"
)

func NewLinuxProcessCollector(UUID string, cfg *config.ProcessCollectionConfig) *shared.JobCollector {
	return shared.NewJobCollector(UUID, shared.JobCollectorOptions{
		Name:       "linux_jobs",
		LoggerName: "linux_process",
		EntityType: model.EntityType(EntityProcess),
		HWType:     "linux",
		AgentType:  "linux",
		PSCommand:  "ps -aeo pid,user,time,etimes,vsize,rssize,args",
		HasElapsed: true,
		ParseElapsed: func(s string) int64 {
			v, _ := strconv.ParseInt(s, 10, 64)
			return v
		},
		Cfg: cfg,
	})
}
