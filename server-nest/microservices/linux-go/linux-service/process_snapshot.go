package main

import (
	"context"
	"encoding/json"
	"fmt"
	pb "linux-go/linux-grpc"
	"sync"
	"time"

	"github.com/jackc/pgx/v5"
)

var (
	ProcessSnapshotHeaders = []string{
		"item_id",
		"timestamp",
		"reason",
		"processes",
	}
)

const (
	processSnapshotBatchSize        = 500
	processSnapshotFlushIntervalSec = 300
)

type processInfoJSON struct {
	Pid     int32   `json:"pid"`
	Ppid    int32   `json:"ppid"`
	User    string  `json:"user"`
	Cpu     float64 `json:"cpu"`
	Mem     float64 `json:"mem"`
	Vsz     int64   `json:"vsz"`
	Rss     int64   `json:"rss"`
	Tty     string  `json:"tty"`
	Stat    string  `json:"stat"`
	Start   string  `json:"start"`
	Time    string  `json:"time"`
	Command string  `json:"command"`
}

func LinuxProcessSnapshotToInterfaceSlice(s *pb.ProcessSnapshot) []interface{} {
	procs := make([]processInfoJSON, len(s.Processes))
	for i, p := range s.Processes {
		procs[i] = processInfoJSON{
			Pid:     p.Pid,
			Ppid:    p.Ppid,
			User:    p.User,
			Cpu:     p.Cpu,
			Mem:     p.Mem,
			Vsz:     p.Vsz,
			Rss:     p.Rss,
			Tty:     p.Tty,
			Stat:    p.Stat,
			Start:   p.Start,
			Time:    p.Time,
			Command: p.Command,
		}
	}
	processes, err := json.Marshal(procs)
	if err != nil {
		processes = []byte("[]")
	}

	var reason interface{}
	if s.Reason != "" {
		reason = s.Reason
	}

	return []interface{}{s.ItemId, time.Unix(s.Timestamp, 0), reason, string(processes)}
}

type ProcessSnapshotBatcher struct {
	AppConfig    *AppConfig
	items        [][]interface{}
	BatchChannel chan [][]interface{}
	lock         sync.Mutex
	datasource   *Datasource
}

func NewProcessSnapshotBatcher(appConfig *AppConfig, batchChannel chan [][]interface{}, datasource *Datasource) *Batcher[[][]interface{}] {
	return &Batcher[[][]interface{}]{
		maxBatchSize:            processSnapshotBatchSize,
		maxBatchIntervalSeconds: processSnapshotFlushIntervalSec,
		lastInsertTime:          time.Now().Unix(),
		ctx:                     context.Background(),
		flusher: &ProcessSnapshotBatcher{
			AppConfig:    appConfig,
			items:        make([][]interface{}, 0),
			BatchChannel: batchChannel,
			datasource:   datasource,
		},
		name:                       "ProcessSnapshotBatcher",
		batchIntervalOffsetSeconds: 0,
	}
}

func (b *ProcessSnapshotBatcher) Append(row [][]interface{}) {
	b.items = append(b.items, row...)
}

func (b *ProcessSnapshotBatcher) AppendSecondTable(row [][]interface{}) {
}

func (b *ProcessSnapshotBatcher) ItemsCount() int {
	return len(b.items)
}

func (b *ProcessSnapshotBatcher) SwapBuffer() any {
	if len(b.items) == 0 {
		return nil
	}
	snapshot := b.items
	b.items = make([][]interface{}, 0)
	return snapshot
}

func (b *ProcessSnapshotBatcher) FlushSnapshot(snapshot any) error {
	items := snapshot.([][]interface{})

	fmt.Println("Flushing", len(items), "process snapshots to database")

	conn, err := b.datasource.DBPool.Acquire(context.Background())
	if err != nil {
		return fmt.Errorf("failed to acquire database connection: %v", err)
	}
	defer conn.Release()

	copyCount, err := conn.Conn().CopyFrom(
		context.Background(),
		pgx.Identifier{"public", "process_snapshots"},
		ProcessSnapshotHeaders,
		pgx.CopyFromRows(items),
	)
	fmt.Println("CopyFrom completed with count:", copyCount, "error:", err)
	if err != nil {
		return fmt.Errorf("failed to copy data to database: %v", err)
	}

	return nil
}

func (b *ProcessSnapshotBatcher) OnErrorFileFallback(err error) error {
	return nil
}

func processProcessSnapshotChannel(ctx context.Context, batchChannel chan [][]interface{}, appConfig *AppConfig, datasource *Datasource) {
	batchProcessor := NewProcessSnapshotBatcher(appConfig, batchChannel, datasource)
	batchProcessor.StartFlushInterval()
	for {
		select {
		case items, ok := <-batchChannel:
			if !ok {
				fmt.Printf("channel closed, stopping ProcessSnapshot processor")
				return
			}
			err := batchProcessor.AddRow(items)
			if err != nil {
				fmt.Printf("Error processing ProcessSnapshot item %v: %v\n", items, err)
			}
		case <-ctx.Done():
			return
		}
	}
}

func (ls *LinuxServiceServer) InitProcessSnapshotChannel(datasource *Datasource) {
	fmt.Println("Initializing ProcessSnapshot channel...")
	batchChannel := make(chan [][]interface{}, 1000)
	ls.processSnapshotChannel = batchChannel
	go processProcessSnapshotChannel(ls.ctx, batchChannel, ls.appConfig, datasource)
}
