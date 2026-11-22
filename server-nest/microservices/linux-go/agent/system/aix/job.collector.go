package aix

import (
	"myagent/config"
	"myagent/model"
	"myagent/system/shared"
)

const EntityJob = "job"

func NewAIXJobCollector(UUID string, cfg *config.ProcessCollectionConfig) *shared.JobCollector {
	return shared.NewJobCollector(UUID, shared.JobCollectorOptions{
		Name:       "aix_jobs",
		LoggerName: "aix_process",
		EntityType: model.EntityType(EntityJob),
		HWType:     "linux",
		AgentType:  "linux",
		PSCommand:  "ps -aeo pid,user,time,vsize,rssize,args",
		HasElapsed: false,
		Cfg:        cfg,
		Run:        runArgs,
	})
}
