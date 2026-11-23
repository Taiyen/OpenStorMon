package otlp

import (
	"encoding/json"
	"fmt"

	"google.golang.org/protobuf/proto"

	collectorpb "otel-exporter/internal/otlppb/collector/metrics/v1"
	metricspb "otel-exporter/internal/otlppb/metrics/v1"
)

// values match the `encoding` quirk the control plane sends
const (
	EncodingJSON     = "json"
	EncodingProtobuf = "protobuf"
)

const jsonEnvelope = len(`{"resourceMetrics":[]}`)

func (p Payload) EncodeAs(encoding string) ([]byte, error) {
	if encoding == EncodingProtobuf {
		return p.EncodeProto()
	}
	return p.Encode()
}

// Split cuts a payload into requests within maxBytes, measured before gzip so the
// limit holds whether the destination caps the decoded or the compressed body.
// maxBytes <= 0 means unlimited.
func Split(p Payload, maxBytes int, encoding string) ([]Payload, error) {
	if maxBytes <= 0 || len(p.ResourceMetrics) == 0 {
		return []Payload{p}, nil
	}

	measure := sizer{encoding: encoding}

	whole, err := measure.payload(p)
	if err != nil {
		return nil, err
	}
	if whole <= maxBytes {
		return []Payload{p}, nil
	}

	budget := maxBytes - measure.overhead()
	if budget <= 0 {
		return nil, fmt.Errorf("maxPayloadBytes %d leaves no room for an OTLP envelope", maxBytes)
	}

	var out []Payload
	var current []ResourceMetrics
	size := 0

	flush := func() {
		if len(current) > 0 {
			out = append(out, Payload{ResourceMetrics: current})
			current = nil
			size = 0
		}
	}

	pack := func(rm ResourceMetrics, n int) {
		if len(current) > 0 && size+measure.separator()+n > budget {
			flush()
		}
		if len(current) > 0 {
			size += measure.separator()
		}
		current = append(current, rm)
		size += n
	}

	for _, rm := range p.ResourceMetrics {
		n, err := measure.resource(rm)
		if err != nil {
			return nil, err
		}
		if n <= budget {
			pack(rm, n)
			continue
		}

		parts, err := splitResource(rm, budget, measure)
		if err != nil {
			return nil, err
		}
		for _, part := range parts {
			partSize, err := measure.resource(part)
			if err != nil {
				return nil, err
			}
			pack(part, partSize)
		}
	}

	flush()
	return out, nil
}

// Halves until each part fits; the resource shell is repeated into every part, so
// its cost is only knowable by measuring a candidate.
func splitResource(rm ResourceMetrics, budget int, measure sizer) ([]ResourceMetrics, error) {
	size, err := measure.resource(rm)
	if err != nil {
		return nil, err
	}
	if size <= budget {
		return []ResourceMetrics{rm}, nil
	}

	if len(rm.ScopeMetrics) > 1 {
		mid := len(rm.ScopeMetrics) / 2
		left, right := rm, rm
		left.ScopeMetrics = rm.ScopeMetrics[:mid]
		right.ScopeMetrics = rm.ScopeMetrics[mid:]
		return splitBoth(left, right, budget, measure)
	}

	if len(rm.ScopeMetrics) == 1 {
		scope := rm.ScopeMetrics[0]

		if len(scope.Metrics) > 1 {
			mid := len(scope.Metrics) / 2
			left, right := rm, rm
			leftScope, rightScope := scope, scope
			leftScope.Metrics = scope.Metrics[:mid]
			rightScope.Metrics = scope.Metrics[mid:]
			left.ScopeMetrics = []ScopeMetrics{leftScope}
			right.ScopeMetrics = []ScopeMetrics{rightScope}
			return splitBoth(left, right, budget, measure)
		}

		if len(scope.Metrics) == 1 && scope.Metrics[0].Gauge != nil {
			points := scope.Metrics[0].Gauge.DataPoints
			if len(points) > 1 {
				mid := len(points) / 2
				left, right := rm, rm
				left.ScopeMetrics = []ScopeMetrics{withPoints(scope, points[:mid])}
				right.ScopeMetrics = []ScopeMetrics{withPoints(scope, points[mid:])}
				return splitBoth(left, right, budget, measure)
			}
		}
	}

	return nil, fmt.Errorf(
		"one data point is %d bytes, over the %d byte request budget - check maxPayloadBytes", size, budget)
}

func splitBoth(left, right ResourceMetrics, budget int, measure sizer) ([]ResourceMetrics, error) {
	leftParts, err := splitResource(left, budget, measure)
	if err != nil {
		return nil, err
	}
	rightParts, err := splitResource(right, budget, measure)
	if err != nil {
		return nil, err
	}
	return append(leftParts, rightParts...), nil
}

func withPoints(scope ScopeMetrics, points []NumberDataPoint) ScopeMetrics {
	metric := scope.Metrics[0]
	metric.Gauge = &Gauge{DataPoints: points}
	scope.Metrics = []Metric{metric}
	return scope
}

// JSON pays an envelope plus a comma per entry; protobuf is a plain concatenation
// with per-entry framing, so the two need separate accounting.
type sizer struct {
	encoding string
}

func (s sizer) overhead() int {
	if s.encoding == EncodingProtobuf {
		return 0
	}
	return jsonEnvelope
}

func (s sizer) separator() int {
	if s.encoding == EncodingProtobuf {
		return 0
	}
	return 1 // the comma
}

func (s sizer) payload(p Payload) (int, error) {
	if s.encoding == EncodingProtobuf {
		request, err := p.toProto()
		if err != nil {
			return 0, err
		}
		return proto.Size(request), nil
	}
	return jsonSize(p)
}

// framing included, so the sum over entries is the exact request size
func (s sizer) resource(rm ResourceMetrics) (int, error) {
	if s.encoding == EncodingProtobuf {
		converted, err := resourceMetricsToProto(rm)
		if err != nil {
			return 0, err
		}
		return proto.Size(&collectorpb.ExportMetricsServiceRequest{
			ResourceMetrics: []*metricspb.ResourceMetrics{converted},
		}), nil
	}
	return jsonSize(rm)
}

func jsonSize(v any) (int, error) {
	encoded, err := json.Marshal(v)
	if err != nil {
		return 0, fmt.Errorf("measure: %w", err)
	}
	return len(encoded), nil
}
