package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"hash/fnv"
	pb "linux-go/linux-grpc"
	"net/http"
	"sync"
	"time"
)

// archResendInterval — unchanged items are resent after this period to keep updatedAt fresh
const archResendInterval = 12 * time.Hour

type Architecture struct {
	item_id       string              `json:"item_id"`
	label         string              `json:"label"`
	object_id     string              `json:"object_id"`
	hw_type       string              `json:"hw_type"`
	subsystem     string              `json:"subsystem"`
	parents       []string            `json:"parents"`
	children      []string            `json:"children"`
	agent_mapping string              `json:"agent_mapping"`
	hostcfg_id    string              `json:"hostcfg_id"`
	wwn           string              `json:"wwn"`
	wwns          []string            `json:"wwns"`
	target_wwn    string              `json:"target_wwn"`
	target_wwns   []string            `json:"target_wwns"`
	agent_type    string              `json:"agent_type"`
	interfaces    []ArchItemInterface `json:"interfaces"`
}

type ArchItemInterface struct {
	item_id           string   `json:"item_id"`
	interface_name    string   `json:"interface_name"`
	interface_item_id string   `json:"interface_item_id"`
	mac               string   `json:"mac"`
	ips               []string `json:"ips"`
}

// archSentEntry tracks when an item was last sent and its content hash
type archSentEntry struct {
	hash   uint64
	sentAt time.Time
}

type ArchitectureBatcher struct {
	AppConfig               *AppConfig
	items                   []*pb.Architecture
	maxBatchSize            int
	maxBatchIntervalSeconds int
	BatchChannel            chan []*pb.Architecture
	lock                    sync.Mutex
	sentCache               map[string]archSentEntry // item_id → last sent hash+time
}

func NewArchitectureBatcher(appConfig *AppConfig, maxBatchSize int, maxBatchIntervalSeconds int, batchChannel chan []*pb.Architecture) *Batcher[*pb.Architecture] {
	return &Batcher[*pb.Architecture]{
		maxBatchSize:            maxBatchSize,
		maxBatchIntervalSeconds: maxBatchIntervalSeconds,
		lastInsertTime:          time.Now().Unix(),
		ctx:                     context.Background(),
		flusher: &ArchitectureBatcher{
			AppConfig:    appConfig,
			items:        make([]*pb.Architecture, 0, maxBatchSize),
			BatchChannel: batchChannel,
			sentCache:    make(map[string]archSentEntry),
		},
		name:                       "ArchitectureBatcher",
		batchIntervalOffsetSeconds: 0,
	}
}

func (ab *ArchitectureBatcher) Append(row *pb.Architecture) {
	ab.items = append(ab.items, row)
}

func (ab *ArchitectureBatcher) AppendSecondTable(row *pb.Architecture) {
	// No second table for architecture
}

func (ab *ArchitectureBatcher) ItemsCount() int {
	return len(ab.items)
}

// SwapBuffer detaches the current items and resets the buffer — called under lock.
func (ab *ArchitectureBatcher) SwapBuffer() any {
	if len(ab.items) == 0 {
		return nil
	}
	snapshot := ab.items
	ab.items = make([]*pb.Architecture, 0, cap(ab.items))
	return snapshot
}

const archHTTPChunkSize = 500

// hashArchItem computes a fast content hash for change detection (8 bytes per item in cache)
func hashArchItem(item *pb.Architecture) uint64 {
	raw, _ := json.Marshal(item)
	h := fnv.New64a()
	h.Write(raw)
	return h.Sum64()
}

// FlushSnapshot writes a detached snapshot via HTTP in chunks — called WITHOUT lock.
func (ab *ArchitectureBatcher) FlushSnapshot(snapshot any) error {
	items := snapshot.([]*pb.Architecture)

	// Deduplicate within batch
	uniqueItems := make(map[string]*pb.Architecture)
	for _, item := range items {
		uniqueItems[item.ItemId] = item
	}

	// Filter: only send items that are new, changed, or due for a resend
	now := time.Now()
	var toSend []*pb.Architecture
	skipped := 0
	for id, item := range uniqueItems {
		hash := hashArchItem(item)
		if prev, exists := ab.sentCache[id]; exists && prev.hash == hash && now.Sub(prev.sentAt) < archResendInterval {
			skipped++
			continue
		}
		toSend = append(toSend, item)
	}

	if len(toSend) == 0 {
		return nil
	}

	// Send in chunks of archHTTPChunkSize
	var firstErr error
	totalSent := 0
	for i := 0; i < len(toSend); i += archHTTPChunkSize {
		end := i + archHTTPChunkSize
		if end > len(toSend) {
			end = len(toSend)
		}
		chunk := toSend[i:end]

		if err := ab.sendArchChunk(chunk); err != nil {
			fmt.Printf("Error sending architecture chunk (%d items, offset %d): %v\n", len(chunk), i, err)
			if firstErr == nil {
				firstErr = err
			}
			continue
		}
		totalSent += len(chunk)

		// Mark successfully sent items
		unixNow := now.Unix()
		for _, item := range chunk {
			ab.AppConfig.SavedArchItemIds.Store(item.ItemId, unixNow)
			ab.sentCache[item.ItemId] = archSentEntry{hash: hashArchItem(item), sentAt: now}
		}
	}

	if totalSent > 0 {
		fmt.Printf("Successfully sent %d architecture items (%d unchanged skipped) to %s\n",
			totalSent, skipped, ab.AppConfig.GetArchitectureURL())
	}
	return firstErr
}

// sendArchChunk sends a single chunk of architecture items via HTTP.
func (ab *ArchitectureBatcher) sendArchChunk(items []*pb.Architecture) error {
	body, err := json.Marshal(items)
	if err != nil {
		return err
	}

	request, err := http.NewRequest("POST", ab.AppConfig.GetArchitectureURL(), bytes.NewBuffer(body))
	if err != nil {
		return err
	}
	request.Header.Set("Content-Type", "application/json")
	request.Header.Set("Authorization", fmt.Sprintf("Bearer %s", ab.AppConfig.Token))

	resp, err := ab.AppConfig.httpClient.Do(request)
	if err != nil {
		return err
	}
	defer resp.Body.Close()

	if resp.StatusCode >= 300 || resp.StatusCode < 200 {
		return fmt.Errorf("failed to send architecture chunk: %v", resp.Status)
	}
	return nil
}

func (ab *ArchitectureBatcher) OnErrorFileFallback(err error) error {
	return nil
}

func processArchitectureChannel(ctx context.Context, batchChannel chan []*pb.Architecture, appConfig *AppConfig, rc *RuntimeConfig) {
	snap := rc.Snapshot()
	batchProcessor := NewArchitectureBatcher(appConfig, snap.ArchBatchSize, snap.ArchFlushIntervalSec, batchChannel)
	batchProcessor.configProvider = func() (int, int) {
		s := rc.Snapshot()
		return s.ArchBatchSize, s.ArchFlushIntervalSec
	}
	batchProcessor.StartFlushInterval()
	for {
		select {
		case items, ok := <-batchChannel:
			if !ok {
				fmt.Printf("channel closed, stopping architecture processor")
				return
			}

			//fmt.Printf("Processing architecture items: %v\n", items)
			err := batchProcessor.AddArrayOfRows(items)
			if err != nil {
				fmt.Printf("Error processing architecture batch (%d items): %v\n", len(items), err)
			}
		case <-ctx.Done():
			return
		}
	}
}

func (ls *LinuxServiceServer) InitArchitectureChannel() {
	fmt.Println("Initializing architecture channel...")

	batchChannel := make(chan []*pb.Architecture, 1000)
	ls.architectureChannel = batchChannel

	go processArchitectureChannel(ls.ctx, batchChannel, ls.appConfig, ls.runtimeConfig)
}

func (ls *LinuxServiceServer) SimulateInsertingArchItems() {
	// add in loops
	fmt.Println("Simulating inserting architecture items...")
	var archs []*pb.Architecture
	for i := 1; i <= 5; i++ {
		arch := &pb.Architecture{
			ItemId:     fmt.Sprintf("arch_00%d", i),
			Label:      fmt.Sprintf("Test Architecture Item %d", i),
			ObjectId:   fmt.Sprintf("linux"),
			HwType:     "linux",
			Subsystem:  "server",
			Parents:    []string{},
			Children:   []string{},
			Interfaces: []*pb.ArchItemInterface{},
		}
		archs = append(archs, arch)
	}

	// Simulate inserting the architecture item
	ls.architectureChannel <- archs

}
