package collector

import "myagent/model"

type ConfigurationCollector interface {

	// Name returns the name of this collector
	Name() string

	Collect() (model.ConfigurationMetricsCollection, model.MetricsCollection, []model.Architecture, error)

	// GetEntityType returns the type of entities this collector handles
	GetEntityType() model.EntityType

	// TryInit attempts to initialize the collector
	TryInit() error
}
