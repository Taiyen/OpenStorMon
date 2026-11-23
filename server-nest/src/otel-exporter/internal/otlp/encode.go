package otlp

import (
	"encoding/json"
	"strconv"
)

type KeyValue struct {
	Key   string `json:"key"`
	Value struct {
		StringValue string `json:"stringValue"`
	} `json:"value"`
}

type NumberDataPoint struct {
	// protobuf JSON encodes 64 bit ints as strings
	StartTimeUnixNano string     `json:"startTimeUnixNano,omitempty"`
	TimeUnixNano      string     `json:"timeUnixNano"`
	AsDouble          float64    `json:"asDouble"`
	Attributes        []KeyValue `json:"attributes,omitempty"`
}

type Gauge struct {
	DataPoints []NumberDataPoint `json:"dataPoints"`
}

type Metric struct {
	Name  string `json:"name"`
	Unit  string `json:"unit,omitempty"`
	Desc  string `json:"description,omitempty"`
	Gauge *Gauge `json:"gauge"`
}

type ScopeMetrics struct {
	Scope struct {
		Name    string `json:"name"`
		Version string `json:"version,omitempty"`
	} `json:"scope"`
	Metrics []Metric `json:"metrics"`
}

type ResourceMetrics struct {
	Resource struct {
		Attributes []KeyValue `json:"attributes"`
	} `json:"resource"`
	ScopeMetrics []ScopeMetrics `json:"scopeMetrics"`
}

type Payload struct {
	ResourceMetrics []ResourceMetrics `json:"resourceMetrics"`
}

func attr(key, value string) KeyValue {
	kv := KeyValue{Key: key}
	kv.Value.StringValue = value
	return kv
}

func Attributes(m map[string]string, keys []string) []KeyValue {
	out := make([]KeyValue, 0, len(keys))
	for _, k := range keys {
		if v, ok := m[k]; ok && v != "" {
			out = append(out, attr(k, v))
		}
	}
	return out
}

// nanos is the bucket start, matching how Xormon's charts label the window.
func Point(nanos int64, value float64) NumberDataPoint {
	stamp := strconv.FormatInt(nanos, 10)
	return NumberDataPoint{
		StartTimeUnixNano: stamp,
		TimeUnixNano:      stamp,
		AsDouble:          value,
	}
}

func NewScope(name, version string) ScopeMetrics {
	s := ScopeMetrics{}
	s.Scope.Name = name
	s.Scope.Version = version
	return s
}

func (p Payload) Encode() ([]byte, error) {
	return json.Marshal(p)
}

func (p Payload) Points() int {
	n := 0
	for _, rm := range p.ResourceMetrics {
		for _, sm := range rm.ScopeMetrics {
			for _, m := range sm.Metrics {
				if m.Gauge != nil {
					n += len(m.Gauge.DataPoints)
				}
			}
		}
	}
	return n
}
