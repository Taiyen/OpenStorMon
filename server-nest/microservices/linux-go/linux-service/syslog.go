package main

import (
	"context"
	"fmt"
	"sync"
	"time"

	"github.com/jackc/pgx/v5"
)

var (
	SysLogHeaders = []string{
		"item_id",
		"time",
		"message",
		"severity",
	}
)

type SysLogEntry struct {
	Timestamp int64  `json:"timestamp"`
	ItemID    string `json:"item_id"`
	Level     string `json:"level"`
	Message   string `json:"message"`
}

type SysLogBatcher struct {
	AppConfig               *AppConfig
	items                   [][]interface{}
	maxBatchSize            int
	maxBatchIntervalSeconds int
	BatchChannel            chan [][]interface{}
	lock                    sync.Mutex
	datasource              *Datasource
}

func NewSysLogBatcher(appConfig *AppConfig, maxBatchSize int, maxBatchIntervalSeconds int, batchChannel chan [][]interface{}, datasource *Datasource) *Batcher[[][]interface{}] {
	return &Batcher[[][]interface{}]{
		maxBatchSize:            maxBatchSize,
		maxBatchIntervalSeconds: maxBatchIntervalSeconds,
		lastInsertTime:          time.Now().Unix(),
		ctx:                     context.Background(),
		flusher: &SysLogBatcher{
			AppConfig:    appConfig,
			items:        make([][]interface{}, 0),
			BatchChannel: batchChannel,
			datasource:   datasource,
		},
		name:                       "SysLogBatcher",
		batchIntervalOffsetSeconds: 0,
	}
}

func (slb *SysLogBatcher) Append(row [][]interface{}) {
	slb.items = append(slb.items, row...)
}

func (slb *SysLogBatcher) AppendSecondTable(row [][]interface{}) {
	// No second table for syslog
}

func (slb *SysLogBatcher) ItemsCount() int {
	return len(slb.items)
}

// SwapBuffer detaches the current items and resets the buffer — called under lock.
func (slb *SysLogBatcher) SwapBuffer() any {
	if len(slb.items) == 0 {
		return nil
	}
	snapshot := slb.items
	slb.items = make([][]interface{}, 0)
	return snapshot
}

// FlushSnapshot writes a detached snapshot to the database — called WITHOUT lock.
func (slb *SysLogBatcher) FlushSnapshot(snapshot any) error {
	items := snapshot.([][]interface{})

	fmt.Println("Flushing", len(items), "syslog entries to database")

	conn, err := slb.datasource.DBPool.Acquire(context.Background())
	if err != nil {
		return fmt.Errorf("failed to acquire database connection: %v", err)
	}
	defer conn.Release()

	copyCount, err := conn.Conn().CopyFrom(
		context.Background(),
		pgx.Identifier{"public", "logs"},
		SysLogHeaders,
		pgx.CopyFromRows(items),
	)
	fmt.Println("CopyFrom completed with count:", copyCount, "error:", err)
	if err != nil {
		return fmt.Errorf("failed to copy data to database: %v", err)
	}

	return nil
}

func (slb *SysLogBatcher) OnErrorFileFallback(err error) error {
	return nil
}

func processSysLogChannel(ctx context.Context, batchChannel chan [][]interface{}, appConfig *AppConfig, datasource *Datasource, rc *RuntimeConfig) {
	snap := rc.Snapshot()
	batchProcessor := NewSysLogBatcher(appConfig, snap.SysLogBatchSize, snap.SysLogFlushIntervalSec, batchChannel, datasource)
	batchProcessor.configProvider = func() (int, int) {
		s := rc.Snapshot()
		return s.SysLogBatchSize, s.SysLogFlushIntervalSec
	}
	batchProcessor.StartFlushInterval()
	for {
		select {
		case items, ok := <-batchChannel:
			if !ok {
				fmt.Printf("channel closed, stopping SysLog processor")
				return
			}
			//fmt.Printf("Processing SysLog item: %v\n", items)
			err := batchProcessor.AddRow(items)
			if err != nil {
				fmt.Printf("Error processing SysLog item %v: %v\n", items, err)
			}
		case <-ctx.Done():
			return
		}
	}
}

func (ls *LinuxServiceServer) InitSysLogChannel(datasource *Datasource) {
	fmt.Println("Initializing SysLog channel...")

	batchChannel := make(chan [][]interface{}, 10000)
	ls.syslogChannel = batchChannel

	go processSysLogChannel(ls.ctx, batchChannel, ls.appConfig, datasource, ls.runtimeConfig)
}
