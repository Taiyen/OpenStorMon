package collector

import (
	"maps"
	"myagent/logger"
	"myagent/model"
	"myagent/system/linux"
	"myagent/system/shared"
	"strconv"
	"sync"
)

type Collector interface {
	Name() string
	Collect() (model.MetricsCollection, []model.Architecture, error)
	GetEntityType() model.EntityType
	TryInit() error
}

type SyslogCollector interface {
	Collect() ([]model.SyslogEntry, error)
	IsAvailable() bool
}

type CollectorManager struct {
	collectors              map[string]Collector
	configurationCollectors map[string]ConfigurationCollector
	entities                map[string]*model.Entity
	sysLogCollector         SyslogCollector
	psCollector             *shared.PsCollector
	UUID                    string
	logger                  *logger.Logger
}

func NewCollectorManager(uuid string) *CollectorManager {
	return &CollectorManager{
		collectors:              make(map[string]Collector),
		configurationCollectors: make(map[string]ConfigurationCollector),
		entities:                make(map[string]*model.Entity),
		UUID:                    uuid,
		logger:                  logger.GetLogger("application"),
	}
}

func (cm *CollectorManager) NewSysLogCollector(uuid string) {
	cm.sysLogCollector = linux.NewLinuxSyslogCollector(uuid)
}

func (cm *CollectorManager) SetSyslogCollector(c SyslogCollector) {
	cm.sysLogCollector = c
}

func (cm *CollectorManager) SetPsCollector(c *shared.PsCollector) {
	cm.psCollector = c
}

func (cm *CollectorManager) RegisterCollector(collector Collector) {
	if err := collector.TryInit(); err != nil {
		cm.logger.Warn("Failed to initialize collector '%s': %v", collector.Name(), err)
		return
	}
	cm.collectors[collector.Name()] = collector
}

func (cm *CollectorManager) RegisterConfigurationCollector(collector ConfigurationCollector) {
	if err := collector.TryInit(); err == nil {
		cm.configurationCollectors[collector.Name()] = collector
	} else {
		cm.logger.Warn("Failed to initialize configuration collector '%s': %v", collector.Name(), err)
	}
}

func (cm *CollectorManager) UnregisterCollector(name string) {
	delete(cm.collectors, name)
}

func (cm *CollectorManager) UnregisterConfigurationCollector(name string) {
	delete(cm.configurationCollectors, name)
}

func (cm *CollectorManager) GetCollector(name string) (Collector, bool) {
	collector, exists := cm.collectors[name]
	return collector, exists
}

func (cm *CollectorManager) GetConfigurationCollector(name string) (ConfigurationCollector, bool) {
	collector, exists := cm.configurationCollectors[name]
	return collector, exists
}

func (cm *CollectorManager) GetAllCollectors() map[string]Collector {
	collectors := make(map[string]Collector)
	for name, collector := range cm.collectors {
		collectors[name] = collector
	}
	return collectors
}

func (cm *CollectorManager) GetAllConfigurationCollectors() map[string]ConfigurationCollector {
	collectors := make(map[string]ConfigurationCollector)
	for name, collector := range cm.configurationCollectors {
		collectors[name] = collector
	}
	return collectors
}

func (cm *CollectorManager) CollectAll() (model.EntityMetricsCollection, []model.Architecture, model.ConfigurationMetricsCollection, []model.SyslogEntry, []model.ProcessSnapshot, error) {
	allMetrics := model.NewEntityMetricsCollection()
	allConfs := model.NewConfigurationMetricsCollection()
	allArchitectures := []model.Architecture{}
	allSyslogEntries := []model.SyslogEntry{}
	allProcessSnapshots := []model.ProcessSnapshot{}

	var mu sync.Mutex
	wg := sync.WaitGroup{}
	wgLen := len(cm.collectors) + len(cm.configurationCollectors)
	if cm.sysLogCollector != nil {
		wgLen++
	}
	if cm.psCollector != nil {
		wgLen++
	}
	wg.Add(wgLen)

	for _, collector := range cm.configurationCollectors {
		go func(collector ConfigurationCollector) {
			defer wg.Done()
			confs, metrics, archs, err := collector.Collect() //utils.BenchmarkTimeConf(collector.Collect, true)
			if err != nil {
				cm.logger.Error("failed to collect metrics for configuration collector '%s': %v", collector.Name(), err)
				return
			}
			cm.logger.Info("Configuration Collector '%s' collected %d configurations", collector.Name(), len(confs))
			mu.Lock()
			defer mu.Unlock()
			// Merge configuration metrics into the main collection
			for uuid, configMetrics := range metrics {
				entityType := collector.GetEntityType()
				if (entityType == model.EntityType(linux.EntityLAN) || entityType == model.EntityType(linux.EntitySAN)) && uuid == cm.UUID {
					//TODO: the LAN collector collects totals for the server from the ifs, so we need to remap it to server entity type, but this is a bit of a hack, need to find a better way to handle this in the future
					// we can either have a special case for the LAN collector, or we can have a more general way to handle collectors that collect metrics for multiple entity types
					allMetrics.AddEntityMetrics(model.EntityType(linux.EntityServer), uuid, configMetrics)
				} else {
					allMetrics.AddEntityMetrics(collector.GetEntityType(), uuid, configMetrics)
				}
			}
			for uuid, configMetrics := range confs {
				if _, exists := allConfs[uuid]; !exists {
					allConfs[uuid] = make(model.ConfigurationMetrics)
				}
				maps.Copy(allConfs[uuid], configMetrics)
			}
			// Append architectures
			if archs != nil {
				allArchitectures = append(allArchitectures, archs...)
			}
		}(collector)
	}

	for _, collector := range cm.collectors {
		go func(collector Collector) {
			defer wg.Done()
			metrics, archs, err := collector.Collect() //utils.BenchmarkTime(collector.Collect, true)
			if err != nil {
				cm.logger.Error("failed to collect metrics for collector '%s': %v", collector.Name(), err)
				return
			}
			cm.logger.Info("Collector '%s' collected %d entities", collector.Name(), len(metrics))
			mu.Lock()
			defer mu.Unlock()
			// Merge metrics into the main collection
			for uuid, metricSet := range metrics {
				allMetrics.AddEntityMetrics(collector.GetEntityType(), uuid, metricSet)
			}
			// Append architectures
			if archs != nil {
				allArchitectures = append(allArchitectures, archs...)
			}
		}(collector)
	}

	if cm.sysLogCollector != nil {
		go func() {
			defer wg.Done()
			entries, err := cm.sysLogCollector.Collect()
			if err != nil {
				cm.logger.Error("failed to collect syslog entries: %v", err)
			} else {
				cm.logger.Info("SysLog Collector collected %d entries", len(entries))
				allSyslogEntries = entries
			}
			mu.Lock()
			defer mu.Unlock()
			allConfs.SetValue(cm.UUID, "syslog", strconv.FormatBool(cm.sysLogCollector.IsAvailable()))
		}()
	}

	if cm.psCollector != nil {
		go func() {
			defer wg.Done()
			snapshots, err := cm.psCollector.Collect()
			if err != nil {
				cm.logger.Error("failed to collect process snapshots: %v", err)
				return
			}
			if len(snapshots) > 0 {
				cm.logger.Info("Ps Collector collected %d process snapshots", len(snapshots))
				allProcessSnapshots = snapshots
			}
		}()
	}

	wg.Wait()

	return allMetrics, allArchitectures, allConfs, allSyslogEntries, allProcessSnapshots, nil
}

// will probably never use it... cos some conf collectors also collect metrics
func (cm *CollectorManager) CollectAllConfigurations() (model.ConfigurationMetricsCollection, model.MetricsCollection, []model.Architecture, error) {
	allConfigurations := make(model.ConfigurationMetricsCollection)
	allMetrics := model.NewMetricsCollection()
	allArchitectures := []model.Architecture{}
	for _, collector := range cm.configurationCollectors {
		configs, collections, architectures, err := collector.Collect()
		if err != nil {
			return nil, nil, nil, err
		}
		for uuid, configMetrics := range configs {
			if _, exists := allConfigurations[uuid]; !exists {
				allConfigurations[uuid] = make(model.ConfigurationMetrics)
			}
			for key, value := range configMetrics {
				allConfigurations[uuid][key] = value
			}
		}

		// Optionally merge collected metrics as well
		for uuid, metricSet := range collections {
			if _, exists := allMetrics[uuid]; !exists {
				allMetrics[uuid] = model.NewMetricSet()
			}
			for name, metric := range metricSet {
				allMetrics[uuid][name] = metric
			}
		}
		// Append architectures
		if architectures != nil {
			allArchitectures = append(allArchitectures, architectures...)
		}

	}
	return allConfigurations, allMetrics, allArchitectures, nil
}

// CollectByType runs collectors that handle specific entity types
func (cm *CollectorManager) CollectByType(entityType model.EntityType) (model.MetricsCollection, []model.Architecture, error) {
	allMetrics := model.NewMetricsCollection()
	allArchitectures := []model.Architecture{}

	for _, collector := range cm.collectors {
		if collector.GetEntityType() == entityType {
			metrics, architectures, err := collector.Collect()
			if err != nil {
				return nil, nil, err
			}

			// Merge metrics into the main collection
			for uuid, metricSet := range metrics {
				allMetrics.AddEntity(uuid, metricSet)
			}
			// Append architectures
			if architectures != nil {
				allArchitectures = append(allArchitectures, architectures...)
			}
		}
	}

	return allMetrics, allArchitectures, nil
}

// RegisterEntity registers an entity for tracking
func (cm *CollectorManager) RegisterEntity(entity *model.Entity) {
	cm.entities[entity.UUID] = entity
}

// GetEntity retrieves an entity by UUID
func (cm *CollectorManager) GetEntity(uuid string) (*model.Entity, bool) {
	entity, exists := cm.entities[uuid]
	return entity, exists
}

// GetRegisteredCollectors returns the names of all registered collectors
func (cm *CollectorManager) GetRegisteredCollectors() []string {
	names := make([]string, 0, len(cm.collectors))
	for name := range cm.collectors {
		names = append(names, name)
	}
	return names
}
