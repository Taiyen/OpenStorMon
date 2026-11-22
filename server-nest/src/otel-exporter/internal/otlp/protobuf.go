package otlp

import (
	"fmt"
	"strconv"

	"google.golang.org/protobuf/proto"

	collectorpb "otel-exporter/internal/otlppb/collector/metrics/v1"
	commonpb "otel-exporter/internal/otlppb/common/v1"
	metricspb "otel-exporter/internal/otlppb/metrics/v1"
	resourcepb "otel-exporter/internal/otlppb/resource/v1"
)

func (p Payload) EncodeProto() ([]byte, error) {
	request, err := p.toProto()
	if err != nil {
		return nil, err
	}
	return proto.Marshal(request)
}

func (p Payload) toProto() (*collectorpb.ExportMetricsServiceRequest, error) {
	request := &collectorpb.ExportMetricsServiceRequest{
		ResourceMetrics: make([]*metricspb.ResourceMetrics, 0, len(p.ResourceMetrics)),
	}

	for _, rm := range p.ResourceMetrics {
		converted, err := resourceMetricsToProto(rm)
		if err != nil {
			return nil, err
		}
		request.ResourceMetrics = append(request.ResourceMetrics, converted)
	}

	return request, nil
}

func resourceMetricsToProto(rm ResourceMetrics) (*metricspb.ResourceMetrics, error) {
	out := &metricspb.ResourceMetrics{
		Resource:     &resourcepb.Resource{Attributes: attributesToProto(rm.Resource.Attributes)},
		ScopeMetrics: make([]*metricspb.ScopeMetrics, 0, len(rm.ScopeMetrics)),
	}

	for _, scope := range rm.ScopeMetrics {
		converted, err := scopeMetricsToProto(scope)
		if err != nil {
			return nil, err
		}
		out.ScopeMetrics = append(out.ScopeMetrics, converted)
	}

	return out, nil
}

func scopeMetricsToProto(scope ScopeMetrics) (*metricspb.ScopeMetrics, error) {
	out := &metricspb.ScopeMetrics{
		Scope: &commonpb.InstrumentationScope{
			Name:    scope.Scope.Name,
			Version: scope.Scope.Version,
		},
		Metrics: make([]*metricspb.Metric, 0, len(scope.Metrics)),
	}

	for _, metric := range scope.Metrics {
		// drop rather than error: failing here would stall the source's cursor forever
		if metric.Gauge == nil {
			continue
		}

		points := make([]*metricspb.NumberDataPoint, 0, len(metric.Gauge.DataPoints))
		for _, point := range metric.Gauge.DataPoints {
			converted, err := pointToProto(point)
			if err != nil {
				return nil, fmt.Errorf("metric %q: %w", metric.Name, err)
			}
			points = append(points, converted)
		}

		out.Metrics = append(out.Metrics, &metricspb.Metric{
			Name:        metric.Name,
			Unit:        metric.Unit,
			Description: metric.Desc,
			Data:        &metricspb.Metric_Gauge{Gauge: &metricspb.Gauge{DataPoints: points}},
		})
	}

	return out, nil
}

func pointToProto(point NumberDataPoint) (*metricspb.NumberDataPoint, error) {
	// hard error, unlike a missing gauge: a point at a guessed time is worse than no point
	timeUnixNano, err := parseNanos(point.TimeUnixNano)
	if err != nil {
		return nil, fmt.Errorf("timeUnixNano: %w", err)
	}
	startTimeUnixNano, err := parseNanos(point.StartTimeUnixNano)
	if err != nil {
		return nil, fmt.Errorf("startTimeUnixNano: %w", err)
	}

	return &metricspb.NumberDataPoint{
		Attributes:        attributesToProto(point.Attributes),
		StartTimeUnixNano: startTimeUnixNano,
		TimeUnixNano:      timeUnixNano,
		Value:             &metricspb.NumberDataPoint_AsDouble{AsDouble: point.AsDouble},
	}, nil
}

func attributesToProto(attributes []KeyValue) []*commonpb.KeyValue {
	if len(attributes) == 0 {
		return nil
	}

	out := make([]*commonpb.KeyValue, 0, len(attributes))
	for _, attribute := range attributes {
		out = append(out, &commonpb.KeyValue{
			Key: attribute.Key,
			Value: &commonpb.AnyValue{
				Value: &commonpb.AnyValue_StringValue{StringValue: attribute.Value.StringValue},
			},
		})
	}
	return out
}

func parseNanos(value string) (uint64, error) {
	if value == "" {
		return 0, nil
	}
	parsed, err := strconv.ParseUint(value, 10, 64)
	if err != nil {
		return 0, fmt.Errorf("%q is not a nanosecond timestamp", value)
	}
	return parsed, nil
}
