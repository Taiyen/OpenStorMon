package model

import (
	"encoding/json"
	"fmt"
	"strconv"
)

type EntityType string

// Metric represents a single metric value with metadata
type Metric struct {
	Value  string            `json:"value"`
	Labels map[string]string `json:"labels,omitempty"` // Additional metadata
}

// MetricSet represents all metrics for a single entity (identified by UUID)
type MetricSet map[string]*Metric // key: metric name, value: metric

// MetricsCollection represents metrics for multiple entities
type MetricsCollection map[string]MetricSet // key: UUID, value: metrics for that entity

type EntityMetricsCollection map[EntityType]MetricsCollection // key: entity type (eg. process, server and so on), value: metrics collection

type TimestampedMetricsCollection struct {
	Timestamp int64                   `json:"timestamp"`
	Metrics   EntityMetricsCollection `json:"metrics"`
}

// Entity represents an entity that metrics are collected for
type Entity struct {
	UUID        string            `json:"uuid"`
	Type        string            `json:"type"`        // e.g., "process", "server", "lpar", "hmc"
	Name        string            `json:"name"`        // Human readable name
	Labels      map[string]string `json:"labels"`      // Static labels for the entity
	Description string            `json:"description"` // Optional description
}

type Architecture struct {
	item_id       string              `json:"item_id"`
	label         string              `json:"label"`
	object_id     string              `json:"object_id"`
	hw_type       string              `json:"hw_type"`
	subsystem     string              `json:"subsystem"`
	parents       []string            `json:"parents,omitempty"`
	children      []string            `json:"children,omitempty"`
	agent_mapping string              `json:"agent_mapping,omitempty"`
	hostcfg_id    string              `json:"hostcfg_id,omitempty"`
	wwn           string              `json:"wwn,omitempty"`
	wwns          []string            `json:"wwns,omitempty"`
	target_wwn    string              `json:"target_wwn,omitempty"`
	target_wwns   []string            `json:"target_wwns,omitempty"`
	agent_type    string              `json:"agent_type,omitempty"`
	interfaces    []ArchItemInterface `json:"interfaces,omitempty"`
}

type SyslogEntry struct {
	Timestamp int64
	ItemId    string
	Level     string
	Message   string
}

//arch getters

func (a *Architecture) GetItemID() string {
	return a.item_id
}

func (a *Architecture) GetLabel() string {
	return a.label
}

func (a *Architecture) GetObjectID() string {
	return a.object_id
}

func (a *Architecture) GetHWType() string {
	return a.hw_type
}

func (a *Architecture) GetSubsystem() string {
	return a.subsystem
}

func (a *Architecture) GetParents() []string {
	return a.parents
}

func (a *Architecture) GetChildren() []string {
	return a.children
}

func (a *Architecture) GetAgentMapping() string {
	return a.agent_mapping
}

func (a *Architecture) GetHostCfgID() string {
	return a.hostcfg_id
}

func (a *Architecture) GetWWN() string {
	return a.wwn
}

func (a *Architecture) GetWWNs() []string {
	return a.wwns
}

func (a *Architecture) GetTargetWWN() string {
	return a.target_wwn
}

func (a *Architecture) GetTargetWWNs() []string {
	return a.target_wwns
}

func (a *Architecture) GetAgentType() string {
	return a.agent_type
}

func (a *Architecture) GetInterfaces() []ArchItemInterface {
	return a.interfaces
}

func NewBasicArchitecture(itemID, label, hwType, subsystem string, agentType string) Architecture {
	return Architecture{
		item_id:    itemID,
		label:      label,
		object_id:  hwType,
		hw_type:    hwType,
		subsystem:  subsystem,
		parents:    []string{},
		children:   []string{},
		interfaces: []ArchItemInterface{},
		agent_type: agentType,
	}
}

func ReplaceOldArchitectures(architectures []Architecture, newArchs []Architecture) []Architecture {
	archMap := make(map[string]Architecture)
	for _, arch := range architectures {
		archMap[arch.item_id] = arch
	}
	for _, newArch := range newArchs {
		archMap[newArch.item_id] = newArch
	}
	result := []Architecture{}
	for _, arch := range archMap {
		result = append(result, arch)
	}
	return result
}

func FilterDupliciateArchitectures(architectures []Architecture) []Architecture {
	seen := make(map[string]bool)
	result := []Architecture{}

	for _, arch := range architectures {
		if !seen[arch.item_id] {
			seen[arch.item_id] = true
			result = append(result, arch)
		}
	}

	return result
}

func (a *Architecture) AddParent(parentID string) {
	a.parents = append(a.parents, parentID)
}

func (a *Architecture) AddChild(childID string) {
	a.children = append(a.children, childID)
}

func (a *Architecture) AddInterface(archInterface ArchItemInterface) {
	if a.interfaces == nil {
		a.interfaces = []ArchItemInterface{}
	}
	a.interfaces = append(a.interfaces, archInterface)
}

func (a *Architecture) AddInterfaces(archInterfaces []ArchItemInterface) {
	if a.interfaces == nil {
		a.interfaces = make([]ArchItemInterface, 0, len(archInterfaces))
	}
	a.interfaces = append(a.interfaces, archInterfaces...)
}

func (a *Architecture) SetAgentMapping(mapping string) {
	a.agent_mapping = mapping
}

func (a *Architecture) SetHostCfgID(hostcfgID string) {
	a.hostcfg_id = hostcfgID
}

func (a *Architecture) SetWWN(wwn string) {
	a.wwn = wwn
}

func (a *Architecture) SetWWNs(wwns []string) {
	a.wwns = wwns
}

func (a *Architecture) SetTargetWWN(targetWWN string) {
	a.target_wwn = targetWWN
}

func (a *Architecture) SetTargetWWNs(targetWWNs []string) {
	a.target_wwns = targetWWNs
}

func (a *Architecture) CleanInterfaces() {
	a.interfaces = []ArchItemInterface{}
}

type ArchItemInterface struct {
	ItemId           string   `json:"item_id"`
	InterfaceName    string   `json:"interface_name"`
	InterfaceItemId  string   `json:"interface_item_id"`
	Mac              string   `json:"mac"`
	IPs              []string `json:"ips"`
}

// NewMetric creates a new metric with current timestamp
func NewMetric(name string, value string) *Metric {
	return &Metric{
		Value:  value,
		Labels: make(map[string]string),
	}
}

func (m *Metric) GetFloatValue() float32 {
	val, err := strconv.ParseFloat(m.Value, 32)
	if err != nil {
		return 0.0
	}
	return float32(val)
}

func (m *Metric) GetIntValue() int32 {
	val, err := strconv.ParseInt(m.Value, 10, 32)
	if err != nil {
		return 0
	}
	return int32(val)
}

// NewMetricSet creates a new empty metric set
func NewMetricSet() MetricSet {
	return make(MetricSet)
}

// NewMetricsCollection creates a new empty metrics collection
func NewMetricsCollection() MetricsCollection {
	return make(MetricsCollection)
}

func NewEntityMetricsCollection() EntityMetricsCollection {
	return make(EntityMetricsCollection)
}

// AddMetric adds a metric to the metric set
func (ms MetricSet) AddMetric(name string, metric *Metric) {
	ms[name] = metric
}

// AddMetricValue creates and adds a metric with the given values
func (ms MetricSet) AddMetricValue(name string, value string) {
	metric := NewMetric(name, value)
	ms.AddMetric(name, metric)
}

// GetMetric retrieves a metric by name
func (ms MetricSet) GetMetric(name string) (*Metric, bool) {
	metric, exists := ms[name]
	return metric, exists
}

// AddEntity adds a new entity with its metrics to the collection
func (mc MetricsCollection) AddEntity(uuid string, metricSet MetricSet) {
	if mc[uuid] == nil {
		mc[uuid] = make(MetricSet)
	}
	for name, metric := range metricSet {
		mc[uuid][name] = metric
	}
}

// GetEntity retrieves metrics for a specific entity
func (mc MetricsCollection) GetEntity(uuid string) (MetricSet, bool) {
	metricSet, exists := mc[uuid]
	return metricSet, exists
}

// GetEntityMetric retrieves a specific metric for a specific entity
func (mc MetricsCollection) GetEntityMetric(uuid, metricName string) (*Metric, bool) {
	if metricSet, exists := mc[uuid]; exists {
		return metricSet.GetMetric(metricName)
	}
	return nil, false
}

// GetAllEntities returns all entity UUIDs in the collection
func (mc MetricsCollection) GetAllEntities() []string {
	entities := make([]string, 0, len(mc))
	for uuid := range mc {
		entities = append(entities, uuid)
	}
	return entities
}

// Size returns the total number of entities and metrics
func (mc MetricsCollection) Size() (entities int, totalMetrics int) {
	entities = len(mc)
	for _, metricSet := range mc {
		totalMetrics += len(metricSet)
	}
	return
}

// ToJSON converts the metrics collection to JSON
func (mc MetricsCollection) ToJSON() ([]byte, error) {
	return json.MarshalIndent(mc, "", "  ")
}

// String provides a human-readable representation
func (mc MetricsCollection) String() string {
	entities, totalMetrics := mc.Size()
	return fmt.Sprintf("MetricsCollection{entities: %d, totalMetrics: %d}", entities, totalMetrics)
}

// String provides a human-readable representation of a MetricSet
func (ms MetricSet) String() string {
	parts := make([]string, 0, len(ms))
	for k, v := range ms {
		parts = append(parts, fmt.Sprintf("%s=%s", k, v.Value))
	}
	return fmt.Sprintf("MetricSet{%s}", fmt.Sprintf("%v", parts))
}

func (ec EntityMetricsCollection) AddEntityMetrics(entityType EntityType, uuid string, metricSet MetricSet) {
	if ec[entityType] == nil {
		ec[entityType] = make(MetricsCollection)
	}
	ec[entityType].AddEntity(uuid, metricSet)
}
