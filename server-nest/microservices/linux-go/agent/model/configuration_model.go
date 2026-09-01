package model

import "encoding/json"

type ConfigurationValue struct {
	value string
}

type ConfigurationMetrics map[string]string // key: metric key, value: metric

type ConfigurationMetricsCollection map[string]ConfigurationMetrics // uuid: metrics

func NewConfigurationValue(value string) ConfigurationValue {
	return ConfigurationValue{value: value}
}

func NewConfigurationMetrics() ConfigurationMetrics {
	return make(ConfigurationMetrics)
}

func NewConfigurationMetricsCollection() ConfigurationMetricsCollection {
	return make(ConfigurationMetricsCollection)
}

// GetValue retrieves a configuration value for a given UUID and key
func (cmc ConfigurationMetricsCollection) GetValue(uuid string, key string) (string, bool) {
	if metrics, exists := cmc[uuid]; exists {
		if val, exists := metrics[key]; exists {
			return val, true
		}
	}
	return "", false
}

// SetValue sets a configuration value for a given UUID and key
func (cmc ConfigurationMetricsCollection) SetValue(uuid string, key string, value string) {
	if _, exists := cmc[uuid]; !exists {
		cmc[uuid] = make(ConfigurationMetrics)
	}
	cmc[uuid][key] = value
}

func (cmc ConfigurationMetricsCollection) SetJsonValue(uuid string, key string, val any) {
	if jsonData, err := json.Marshal(val); err == nil {
		cmc.SetValue(uuid, key, string(jsonData))
	}
}

// GetConfsByUUID retrieves all configuration metrics for a given UUID
func (cmc ConfigurationMetricsCollection) GetConfsByUUID(uuid string) (ConfigurationMetrics, bool) {
	metrics, exists := cmc[uuid]
	return metrics, exists
}
