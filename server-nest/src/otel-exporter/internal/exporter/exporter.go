package exporter

import (
	"context"
	"errors"
	"fmt"
	"log"
	"math"
	"sort"
	"time"

	"otel-exporter/internal/config"
	"otel-exporter/internal/controlplane"
	"otel-exporter/internal/otlp"
	"otel-exporter/internal/reader"
	"otel-exporter/internal/sender"
)

const (
	scopeName = "xormon"
	liveMode  = "live"
	// empty means the same, for a control plane older than the protocol quirk
	protocolHTTP = "http"
	unitPercent  = "%"
	styleRatio   = "ratio"
)

// Repeated onto every data point: resource attributes do not become labels in
// Prometheus backed backends, so without this every technology collapses onto one
// series with no way to split by hw_type.
var promotedAttributes = []string{
	"host.name",
	"xormon.class",
	"xormon.hw_type",
	"xormon.subsystem",
}

// every granularity is an aggregate view, including 1m; the raw table is never read
var suffix = map[string]string{
	"1m": "_1m", "5m": "_5m", "20m": "_20m", "1h": "_1h", "6h": "_6h", "1d": "_1d",
}

var bucketWidth = map[string]time.Duration{
	"1m":  time.Minute,
	"5m":  5 * time.Minute,
	"20m": 20 * time.Minute,
	"1h":  time.Hour,
	"6h":  6 * time.Hour,
	"1d":  24 * time.Hour,
}

// How long a source's newest bucket may stay newest before we accept it as final.
// Without this a stopped collector's last bucket would be withheld forever.
const staleFrontier = time.Hour

type Exporter struct {
	cfg  config.Config
	cp   *controlplane.Client
	rd   *reader.Reader
	snd  *sender.Sender
	plan controlplane.Plan
	// item_id -> attributes, filled lazily from the batches we actually read
	resources map[string]controlplane.Resource
	// destination id -> aligned slot it last ran in
	lastSlot  map[string]time.Time
	immediate bool
}

func New(cfg config.Config, cp *controlplane.Client, rd *reader.Reader, snd *sender.Sender, immediate bool) *Exporter {
	return &Exporter{
		cfg: cfg, cp: cp, rd: rd, snd: snd,
		resources: map[string]controlplane.Resource{},
		lastSlot:  map[string]time.Time{},
		immediate: immediate,
	}
}

// Aligned to the wall clock, so restarting at 15:47 does not pin exports to :47.
func (e *Exporter) due(destination controlplane.Destination, now time.Time) bool {
	interval := time.Duration(clampInterval(destination.IntervalMin)) * time.Minute
	slot := now.UTC().Truncate(interval)

	last, seen := e.lastSlot[destination.ID]
	if !seen && !e.immediate {
		e.lastSlot[destination.ID] = slot
		log.Printf("[%s] first pass at %s, every %s",
			destination.Label, slot.Add(interval).Format("15:04"), interval)
		return false
	}
	if seen && slot.Equal(last) {
		return false
	}

	e.lastSlot[destination.ID] = slot
	return true
}

func clampInterval(minutes int) int {
	switch {
	case minutes < 5:
		return 5
	case minutes > 60:
		return 60
	default:
		return minutes
	}
}

func (e *Exporter) LoadPlan() error {
	plan, err := e.cp.Plan()
	if err != nil {
		return err
	}
	e.plan = plan
	log.Printf("plan %s (%s): %d tables, timeColumn=%q, instrument=%s",
		plan.Version, shortHash(plan.PlanHash), len(plan.Tables), plan.TimeColumn, plan.Instrument)
	return nil
}

func (e *Exporter) RunOnce(ctx context.Context) (int, error) {
	destinations, err := e.cp.Destinations()
	if err != nil {
		return 0, fmt.Errorf("destinations: %w", err)
	}

	delivered := 0
	active := 0
	dueNow := 0
	for _, destination := range destinations {
		if !e.due(destination, time.Now()) {
			continue
		}
		dueNow++

		// a gRPC endpoint is a bare host:port, so POSTing would look like a network fault
		if protocol := destination.Quirks.Protocol; protocol != "" && protocol != protocolHTTP {
			log.Printf("[%s] transport %q is not implemented, skipping this destination",
				destination.Label, protocol)
			continue
		}
		for _, selection := range destination.Selections {
			if !selection.Enabled {
				continue
			}
			active++
			n, err := e.exportSelection(ctx, destination, selection)
			if err != nil {
				log.Printf("[%s] %s/%s: %v", destination.Label, selection.HwType, selection.Subsystem, err)
				continue
			}
			delivered += n
		}
	}

	switch {
	case len(destinations) == 0:
		log.Print("nothing to export: no enabled destinations")
	case dueNow > 0 && active == 0:
		log.Printf("nothing to export: %d destinations due, none with enabled selections", dueNow)
	}
	return delivered, nil
}

// bounds the backlog one pass chews through, so an outage catches up gradually
const maxBatchesPerPass = 20

// Per source, each with its own cursor and frontier: one cursor per table would
// let a fast collector's newer buckets make a slow one's older buckets look final.
func (e *Exporter) exportSelection(
	ctx context.Context,
	destination controlplane.Destination,
	selection controlplane.Selection,
) (int, error) {
	sc, err := e.resolveScope(ctx, destination, selection)
	if err != nil {
		return 0, err
	}

	if len(selection.Sources) == 0 {
		return 0, fmt.Errorf("no sources resolved for %s", sc.view)
	}

	total := 0
	for _, source := range selection.Sources {
		points, err := e.exportSource(ctx, destination, sc, source)
		total += points
		if err != nil {
			log.Printf("[%s] %s hostcfg=%s: %v", destination.Label, sc.view, short(source.HostcfgID), err)
		}
	}
	return total, nil
}

func (e *Exporter) exportSource(
	ctx context.Context,
	destination controlplane.Destination,
	sc scope,
	source controlplane.Source,
) (int, error) {
	if len(source.ItemIDs) == 0 {
		return 0, nil
	}

	cursor, err := e.rd.LoadCursor(ctx, destination.ID, sc.view, source.HostcfgID, liveMode)
	if err != nil {
		return 0, err
	}

	frontier, ok, err := e.rd.Frontier(ctx, sc.view, source.ItemIDs)
	if err != nil {
		return 0, err
	}
	if !ok {
		return 0, nil
	}

	total := 0
	for batch := 0; batch < maxBatchesPerPass; batch++ {
		points, rows, next, err := e.exportBatch(ctx, destination, sc, source, cursor, frontier)
		total += points
		if err != nil {
			return total, err
		}
		cursor = next
		if rows < e.cfg.BatchRows {
			return total, nil
		}
	}
	log.Printf("[%s] %s hostcfg=%s: batch cap reached, backlog continues next pass",
		destination.Label, sc.view, short(source.HostcfgID))
	return total, nil
}

type scope struct {
	view     string
	bucket   time.Duration
	columns  []string
	byColumn map[string]controlplane.PlanColumn
}

func (e *Exporter) resolveScope(
	ctx context.Context,
	destination controlplane.Destination,
	selection controlplane.Selection,
) (scope, error) {
	table := e.planTable(selection)
	if table == nil {
		return scope{}, fmt.Errorf("no plan entry")
	}

	view := table.Table + suffix[selection.Granularity]
	exists, err := e.rd.Exists(ctx, view)
	if err != nil {
		return scope{}, err
	}
	if !exists {
		// on the cursor so the reason is visible outside the log too
		reason := fmt.Sprintf("view %s does not exist", view)
		_ = e.rd.SaveError(ctx, destination.ID, view, "", liveMode, reason)
		return scope{}, errors.New(reason)
	}

	// intersect what the user picked, the plan describes, and the view actually has
	physical, err := e.rd.Columns(ctx, view)
	if err != nil {
		return scope{}, err
	}
	byColumn := map[string]controlplane.PlanColumn{}
	var columns []string
	for _, planned := range table.Columns {
		if !contains(selection.Metrics, planned.Column) || !physical[planned.Column] {
			continue
		}
		if !contains(planned.Granularities, selection.Granularity) {
			continue
		}
		byColumn[planned.Column] = planned
		columns = append(columns, planned.Column)
	}
	if len(columns) == 0 {
		return scope{}, fmt.Errorf("no exportable columns for %s", view)
	}
	sort.Strings(columns)

	return scope{
		view:     view,
		bucket:   bucketWidth[selection.Granularity],
		columns:  columns,
		byColumn: byColumn,
	}, nil
}

func (e *Exporter) frontierSettled(sc scope, frontier time.Time) bool {
	if sc.bucket == 0 {
		return false
	}
	return time.Since(frontier.Add(sc.bucket)) > staleFrontier
}

func (e *Exporter) exportBatch(
	ctx context.Context,
	destination controlplane.Destination,
	sc scope,
	source controlplane.Source,
	cursor reader.Cursor,
	frontier time.Time,
) (int, int, reader.Cursor, error) {
	// whichever is older: never read the filling bucket, and honour the lag floor
	ceiling := frontier
	if e.frontierSettled(sc, frontier) {
		ceiling = frontier.Add(sc.bucket)
	}
	if lagged := time.Now().Add(-e.cfg.Lag); lagged.Before(ceiling) {
		ceiling = lagged
	}
	rows, next, err := e.rd.Read(
		ctx, sc.view, e.plan.TimeColumn, sc.columns, source.ItemIDs, cursor, ceiling, e.cfg.BatchRows)
	if err != nil {
		return 0, 0, cursor, err
	}
	if len(rows) == 0 {
		return 0, 0, cursor, nil
	}

	if err := e.ensureResources(rows); err != nil {
		return 0, 0, cursor, err
	}

	// skipped, not held for: holding the cursor would stall the source indefinitely
	unresolved := 0
	for _, row := range rows {
		if _, ok := e.resources[row.ItemID]; !ok {
			unresolved++
		}
	}
	if unresolved > 0 {
		log.Printf("[%s] %s hostcfg=%s: skipping %d of %d rows with no resource yet",
			destination.Label, sc.view, short(source.HostcfgID), unresolved, len(rows))
	}

	payload := e.encode(rows, sc.byColumn, destination)
	points := payload.Points()
	if points == 0 {
		return 0, len(rows), next,
			e.rd.SaveCursor(ctx, destination.ID, sc.view, source.HostcfgID, liveMode, next)
	}

	// measured in the destination's own wire format; protobuf is smaller than JSON
	encoding := destination.Quirks.Encoding
	chunks, err := otlp.Split(payload, destination.Quirks.MaxPayloadBytes, encoding)
	if err != nil {
		return 0, 0, cursor, err
	}

	bodies := make([][]byte, 0, len(chunks))
	total := 0
	for _, chunk := range chunks {
		body, err := chunk.EncodeAs(encoding)
		if err != nil {
			return 0, 0, cursor, err
		}
		bodies = append(bodies, body)
		total += len(body)
	}

	if e.cfg.DryRun {
		log.Printf("[dry-run] %s %s hostcfg=%s: %d rows -> %d points, %d bytes in %d request(s)",
			destination.Label, sc.view, short(source.HostcfgID), len(rows), points, total, len(bodies))
		return points, len(rows), next,
			e.rd.SaveCursor(ctx, destination.ID, sc.view, source.HostcfgID, liveMode, next)
	}

	if len(bodies) > 1 {
		log.Printf("[%s] %s hostcfg=%s: %d points split into %d requests to stay under %d bytes",
			destination.Label, sc.view, short(source.HostcfgID), points, len(bodies),
			destination.Quirks.MaxPayloadBytes)
	}

	target := sender.Target{
		Endpoint:             destination.Endpoint,
		Headers:              destination.Headers,
		Encoding:             encoding,
		MaxRequestsPerSecond: destination.Quirks.MaxRequestsPerSecond,
	}

	for i, body := range bodies {
		retryable, err := e.snd.Send(target, body)
		if err == nil {
			continue
		}

		_ = e.rd.SaveError(ctx, destination.ID, sc.view, source.HostcfgID, liveMode, err.Error())

		// a re-sent chunk is a no-op: gauges keyed on (series, timestamp) overwrite
		if retryable {
			return 0, 0, cursor, fmt.Errorf("push failed on request %d/%d, will retry: %w", i+1, len(bodies), err)
		}
		return 0, 0, cursor, fmt.Errorf("push rejected on request %d/%d: %w", i+1, len(bodies), err)
	}

	return points, len(rows), next,
		e.rd.SaveCursor(ctx, destination.ID, sc.view, source.HostcfgID, liveMode, next)
}

func (e *Exporter) ensureResources(rows []reader.Row) error {
	var missing []string
	seen := map[string]bool{}
	for _, row := range rows {
		if _, ok := e.resources[row.ItemID]; ok || seen[row.ItemID] {
			continue
		}
		seen[row.ItemID] = true
		missing = append(missing, row.ItemID)
	}
	if len(missing) == 0 {
		return nil
	}

	const chunk = 1000 // backend caps a batch at 1000
	for start := 0; start < len(missing); start += chunk {
		end := min(start+chunk, len(missing))
		out, err := e.cp.Resources(missing[start:end])
		if err != nil {
			return fmt.Errorf("resources: %w", err)
		}
		for _, resource := range out.Resources {
			e.resources[resource.ItemID] = resource
		}
	}
	return nil
}

func (e *Exporter) encode(
	rows []reader.Row,
	byColumn map[string]controlplane.PlanColumn,
	destination controlplane.Destination,
) otlp.Payload {
	destinationID := destination.ID
	ratio := destination.Quirks.PercentStyle == styleRatio
	// grouped by item so each becomes one ResourceMetrics
	order := []string{}
	perItem := map[string][]reader.Row{}
	for _, row := range rows {
		if _, ok := perItem[row.ItemID]; !ok {
			order = append(order, row.ItemID)
		}
		perItem[row.ItemID] = append(perItem[row.ItemID], row)
	}

	payload := otlp.Payload{}
	for _, itemID := range order {
		resource, ok := e.resources[itemID]
		if !ok || !routedTo(resource, destinationID) {
			continue
		}

		labels := otlp.Attributes(resource.Attributes, promotedAttributes)

		points := map[string][]otlp.NumberDataPoint{}
		for _, row := range perItem[itemID] {
			nanos := row.Time.UnixNano()
			for column, value := range row.Values {
				planned := byColumn[column]
				if planned.Scale != nil {
					value *= *planned.Scale
				}
				if ratio && planned.Unit == unitPercent {
					value /= 100
				}
				// SQL NULLs never reach Values; NaN/Inf are the float column's other "no value"
				if math.IsNaN(value) || math.IsInf(value, 0) {
					continue
				}
				point := otlp.Point(nanos, value)
				point.Attributes = labels
				points[column] = append(points[column], point)
			}
		}
		if len(points) == 0 {
			continue
		}

		scope := otlp.NewScope(scopeName, e.plan.Version)
		for _, column := range sortedKeys(points) {
			planned := byColumn[column]
			unit := planned.Unit
			if ratio && unit == unitPercent {
				unit = "1"
			}
			scope.Metrics = append(scope.Metrics, otlp.Metric{
				Name:  planned.Name,
				Unit:  unit,
				Desc:  planned.Label,
				Gauge: &otlp.Gauge{DataPoints: points[column]},
			})
		}

		rm := otlp.ResourceMetrics{ScopeMetrics: []otlp.ScopeMetrics{scope}}
		rm.Resource.Attributes = otlp.Attributes(resource.Attributes, sortedKeys(resource.Attributes))
		payload.ResourceMetrics = append(payload.ResourceMetrics, rm)
	}

	return payload
}

func (e *Exporter) planTable(selection controlplane.Selection) *controlplane.PlanTable {
	for i := range e.plan.Tables {
		table := &e.plan.Tables[i]
		if table.Subsystem != selection.Subsystem {
			continue
		}
		if selection.HwType != "" && table.HwType != selection.HwType {
			continue
		}
		if selection.HwType == "" && table.Class != selection.Class {
			continue
		}
		return table
	}
	return nil
}

func routedTo(resource controlplane.Resource, destinationID string) bool {
	for _, route := range resource.Routes {
		if route.DestinationID == destinationID {
			return true
		}
	}
	return false
}

func contains(haystack []string, needle string) bool {
	for _, v := range haystack {
		if v == needle {
			return true
		}
	}
	return false
}

func sortedKeys[T any](m map[string]T) []string {
	keys := make([]string, 0, len(m))
	for k := range m {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	return keys
}

func short(id string) string {
	if len(id) > 8 {
		return id[:8]
	}
	return id
}

func shortHash(h string) string {
	if len(h) > 18 {
		return h[:18] + "..."
	}
	return h
}
