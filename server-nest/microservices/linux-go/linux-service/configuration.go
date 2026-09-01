package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"maps"
	"net/http"
	"sync"
	"time"
)

type ItemPropertyObject map[string]map[string]string

type ConfigurationBatcher struct {
	AppConfig               *AppConfig
	items                   ItemPropertyObject
	pendingSince            map[string]int64 // tracks when each item_id first became pending (unix timestamp)
	maxBatchSize            int
	maxBatchIntervalSeconds int
	BatchChannel            chan ItemPropertyObject
	lock                    sync.Mutex
}

func NewConfigurationBatcher(appConfig *AppConfig, maxBatchSize int, maxBatchIntervalSeconds int, batchChannel chan ItemPropertyObject, flushOffsetSec int) *Batcher[ItemPropertyObject] {
	return &Batcher[ItemPropertyObject]{
		maxBatchSize:            maxBatchSize,
		maxBatchIntervalSeconds: maxBatchIntervalSeconds,
		lastInsertTime:          time.Now().Unix(),
		ctx:                     context.Background(),
		flusher: &ConfigurationBatcher{
			AppConfig:    appConfig,
			items:        make(ItemPropertyObject),
			pendingSince: make(map[string]int64),
			BatchChannel: batchChannel,
		},
		name:                       "ConfigurationBatcher",
		batchIntervalOffsetSeconds: flushOffsetSec,
	}
}

func (cb *ConfigurationBatcher) Append(row ItemPropertyObject) {
	now := time.Now().Unix()
	for itemId, properties := range row {
		if _, exists := cb.items[itemId]; !exists {
			cb.items[itemId] = make(map[string]string)
			cb.pendingSince[itemId] = now
		}
		maps.Copy(cb.items[itemId], properties)
	}
}

func (cb *ConfigurationBatcher) AppendSecondTable(row ItemPropertyObject) {
	// No second table for configuration
}

// ItemsCount returns the number of ready-to-send items (arch already saved).
// Deferred items (arch not yet saved) are excluded so the batch-size threshold
// reflects what SwapBuffer can actually flush, otherwise the deferred backlog
// keeps the batcher permanently "full" and it flushes on every AddRow.
func (cb *ConfigurationBatcher) ItemsCount() int {
	count := 0
	for itemId := range cb.items {
		if _, saved := cb.AppConfig.SavedArchItemIds.Load(itemId); saved {
			count++
		}
	}
	return count
}

// configSnapshot holds the ready-to-send items separated from pending ones.
type configSnapshot struct {
	readyItems   ItemPropertyObject
	pendingCount int
}

// SwapBuffer separates ready items (arch saved) from pending ones — called under lock.
// Pending items stay in cb.items; only ready items are returned for flushing.
func (cb *ConfigurationBatcher) SwapBuffer() any {
	if len(cb.items) == 0 {
		return nil
	}

	readyItems := make(ItemPropertyObject)
	cutoff := time.Now().Add(-24 * time.Hour).Unix()

	for itemId, properties := range cb.items {
		if _, saved := cb.AppConfig.SavedArchItemIds.Load(itemId); saved {
			readyItems[itemId] = properties
			delete(cb.items, itemId)
			delete(cb.pendingSince, itemId)
		} else if cb.pendingSince[itemId] < cutoff {
			fmt.Printf("Dropping Configuration item %s: no arch saved after 24h\n", itemId)
			delete(cb.items, itemId)
			delete(cb.pendingSince, itemId)
		}
	}

	if len(readyItems) == 0 {
		return nil
	}

	if len(cb.items) > 0 {
		fmt.Printf("Configuration: sending %d ready items, deferring %d (arch not yet saved)\n", len(readyItems), len(cb.items))
	}

	return &configSnapshot{readyItems: readyItems, pendingCount: len(cb.items)}
}

// FlushSnapshot sends ready items via HTTP — called WITHOUT lock.
func (cb *ConfigurationBatcher) FlushSnapshot(snapshot any) error {
	s := snapshot.(*configSnapshot)

	body, err := json.MarshalIndent(s.readyItems, "", "  ")
	if err != nil {
		return err
	}

	request, err := http.NewRequest("POST", cb.AppConfig.GetConfigurationURL(), bytes.NewBuffer(body))
	if err != nil {
		return err
	}
	request.Header.Set("Content-Type", "application/json")
	request.Header.Set("Authorization", fmt.Sprintf("Bearer %s", cb.AppConfig.Token))
	resp, err := cb.AppConfig.httpClient.Do(request)
	if err != nil {
		return err
	}
	defer resp.Body.Close()

	if resp.StatusCode >= 300 || resp.StatusCode < 200 {
		return fmt.Errorf("failed to send Configuration batch: %v", resp.Status)
	}

	fmt.Printf("Successfully sent %d Configuration items to %s\n", len(s.readyItems), cb.AppConfig.GetConfigurationURL())

	return nil
}

func (cb *ConfigurationBatcher) OnErrorFileFallback(err error) error {
	return nil
}

func processConfigurationChannel(ctx context.Context, batchChannel chan ItemPropertyObject, appConfig *AppConfig, rc *RuntimeConfig) {
	snap := rc.Snapshot()
	batchProcessor := NewConfigurationBatcher(appConfig, snap.ConfigBatchSize, snap.ConfigFlushIntervalSec, batchChannel, snap.ConfigFlushOffsetSec)
	batchProcessor.configProvider = func() (int, int) {
		s := rc.Snapshot()
		return s.ConfigBatchSize, s.ConfigFlushIntervalSec
	}
	batchProcessor.StartFlushInterval()
	for {
		select {
		case items, ok := <-batchChannel:
			if !ok {
				fmt.Printf("channel closed, stopping Configuration processor")
				return
			}
			//fmt.Printf("Processing Configuration item: %v\n", items)
			err := batchProcessor.AddRow(items)
			if err != nil {
				fmt.Printf("Error processing Configuration item %v: %v\n", items, err)
			}
		case <-ctx.Done():
			return
		}
	}
}

func (ls *LinuxServiceServer) InitConfigurationChannel() {
	fmt.Println("Initializing Configuration channel...")

	batchChannel := make(chan ItemPropertyObject, 1000)
	ls.configurationChannel = batchChannel

	go processConfigurationChannel(ls.ctx, batchChannel, ls.appConfig, ls.runtimeConfig)
}

func (ls *LinuxServiceServer) SimulateInsertingConfItems() {
	// add in loops
	fmt.Println("Simulating inserting Configuration items...")
	var confItems ItemPropertyObject = make(ItemPropertyObject)
	for i := 1; i <= 5; i++ {
		confItems[fmt.Sprintf("arch_00%d", i)] = map[string]string{
			"label":     fmt.Sprintf("Test Configuration Item %d", i),
			"objectId":  fmt.Sprintf("linux"),
			"hwType":    "linux",
			"subsystem": "server",
		}
	}
	// Simulate inserting the Configuration item
	ls.configurationChannel <- confItems

}
