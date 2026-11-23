package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"time"
)

// healthStatusProperty is the configuration property the agent sends the server health
// under (myagent/system/shared/health.go), it is sent to the health_status table
// instead of the item properties.
const healthStatusProperty = "health_status"

var healthStatusValues = map[string]bool{"ok": true, "warning": true, "error": true, "unknown": true}

// HealthStatusRow is one row of /api/health_status/v1/store (HealthStatus entity).
type HealthStatusRow struct {
	ItemId string `json:"item_id"`
	Type   string `json:"type"`
	Status string `json:"status"`
	Data   string `json:"data"`
}

// agentHealthStatus is the value of the health_status property, components are only
// informative for the service.
type agentHealthStatus struct {
	Status string `json:"status"`
	Data   string `json:"data"`
}

// extractHealthStatus removes the health_status property from the items and returns
// a health row for each server that sent a valid one.
func extractHealthStatus(items ItemPropertyObject) []HealthStatusRow {
	var rows []HealthStatusRow
	for itemId, properties := range items {
		value, ok := properties[healthStatusProperty]
		if !ok {
			continue
		}
		delete(properties, healthStatusProperty)

		var hs agentHealthStatus
		if err := json.Unmarshal([]byte(value), &hs); err != nil {
			fmt.Printf("Invalid health_status of %s: %v\n", itemId, err)
			continue
		}
		if !healthStatusValues[hs.Status] {
			fmt.Printf("Invalid health_status of %s: unknown status %q\n", itemId, hs.Status)
			continue
		}
		rows = append(rows, HealthStatusRow{ItemId: itemId, Type: "health", Status: hs.Status, Data: hs.Data})
	}
	return rows
}

type HealthStatusBatcher struct {
	AppConfig    *AppConfig
	items        map[string]HealthStatusRow // latest row per item_id
	pendingSince map[string]int64           // tracks when each item_id first became pending (unix timestamp)
}

func NewHealthStatusBatcher(appConfig *AppConfig, maxBatchSize int, maxBatchIntervalSeconds int, flushOffsetSec int) *Batcher[[]HealthStatusRow] {
	return &Batcher[[]HealthStatusRow]{
		maxBatchSize:            maxBatchSize,
		maxBatchIntervalSeconds: maxBatchIntervalSeconds,
		lastInsertTime:          time.Now().Unix(),
		ctx:                     context.Background(),
		flusher: &HealthStatusBatcher{
			AppConfig:    appConfig,
			items:        make(map[string]HealthStatusRow),
			pendingSince: make(map[string]int64),
		},
		name:                       "HealthStatusBatcher",
		batchIntervalOffsetSeconds: flushOffsetSec,
	}
}

func (hb *HealthStatusBatcher) Append(rows []HealthStatusRow) {
	now := time.Now().Unix()
	for _, row := range rows {
		if _, exists := hb.items[row.ItemId]; !exists {
			hb.pendingSince[row.ItemId] = now
		}
		hb.items[row.ItemId] = row
	}
}

func (hb *HealthStatusBatcher) AppendSecondTable(rows []HealthStatusRow) {
	// No second table for health status
}

// ItemsCount returns the number of ready-to-send items (arch already saved), the
// health_status row references the item, so it cannot be saved before it.
func (hb *HealthStatusBatcher) ItemsCount() int {
	count := 0
	for itemId := range hb.items {
		if _, saved := hb.AppConfig.SavedArchItemIds.Load(itemId); saved {
			count++
		}
	}
	return count
}

// SwapBuffer returns the ready rows (arch saved) — called under lock.
// Pending rows stay in hb.items until the arch is saved or they are older than 1h
// (the agent sends a fresh one every 20 minutes).
func (hb *HealthStatusBatcher) SwapBuffer() any {
	if len(hb.items) == 0 {
		return nil
	}

	var ready []HealthStatusRow
	cutoff := time.Now().Add(-time.Hour).Unix()
	for itemId, row := range hb.items {
		if _, saved := hb.AppConfig.SavedArchItemIds.Load(itemId); saved {
			ready = append(ready, row)
			delete(hb.items, itemId)
			delete(hb.pendingSince, itemId)
		} else if hb.pendingSince[itemId] < cutoff {
			fmt.Printf("Dropping HealthStatus item %s: no arch saved after 1h\n", itemId)
			delete(hb.items, itemId)
			delete(hb.pendingSince, itemId)
		}
	}

	if len(ready) == 0 {
		return nil
	}
	return ready
}

// FlushSnapshot sends ready rows via HTTP — called WITHOUT lock.
func (hb *HealthStatusBatcher) FlushSnapshot(snapshot any) error {
	rows := snapshot.([]HealthStatusRow)

	body, err := json.Marshal(rows)
	if err != nil {
		return err
	}

	request, err := http.NewRequest("POST", hb.AppConfig.GetHealthStatusURL(), bytes.NewBuffer(body))
	if err != nil {
		return err
	}
	request.Header.Set("Content-Type", "application/json")
	request.Header.Set("Authorization", fmt.Sprintf("Bearer %s", hb.AppConfig.Token))
	resp, err := hb.AppConfig.httpClient.Do(request)
	if err != nil {
		return err
	}
	defer resp.Body.Close()

	if resp.StatusCode >= 300 || resp.StatusCode < 200 {
		return fmt.Errorf("failed to send HealthStatus batch: %v", resp.Status)
	}

	fmt.Printf("Successfully sent %d HealthStatus items to %s\n", len(rows), hb.AppConfig.GetHealthStatusURL())

	return nil
}

func (hb *HealthStatusBatcher) OnErrorFileFallback(err error) error {
	fmt.Printf("Error sending HealthStatus batch: %v\n", err)
	return nil
}

func processHealthStatusChannel(ctx context.Context, batchChannel chan []HealthStatusRow, appConfig *AppConfig, rc *RuntimeConfig) {
	snap := rc.Snapshot()
	batchProcessor := NewHealthStatusBatcher(appConfig, snap.ConfigBatchSize, snap.ConfigFlushIntervalSec, snap.ConfigFlushOffsetSec)
	batchProcessor.configProvider = func() (int, int) {
		s := rc.Snapshot()
		return s.ConfigBatchSize, s.ConfigFlushIntervalSec
	}
	batchProcessor.StartFlushInterval()
	for {
		select {
		case rows, ok := <-batchChannel:
			if !ok {
				fmt.Printf("channel closed, stopping HealthStatus processor")
				return
			}
			if err := batchProcessor.AddRow(rows); err != nil {
				fmt.Printf("Error processing HealthStatus rows %v: %v\n", rows, err)
			}
		case <-ctx.Done():
			return
		}
	}
}

func (ls *LinuxServiceServer) InitHealthStatusChannel() {
	fmt.Println("Initializing HealthStatus channel...")

	batchChannel := make(chan []HealthStatusRow, 1000)
	ls.healthStatusChannel = batchChannel

	go processHealthStatusChannel(ls.ctx, batchChannel, ls.appConfig, ls.runtimeConfig)
}
