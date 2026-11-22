package main

import (
	"context"
	"encoding/json"
	"fmt"
	"strconv"
	"strings"
	"sync"
	"time"

	pb "linux-go/linux-grpc"

	"github.com/jackc/pgx/v5"
)

const aixErrptSource = "aix_errpt"

var AixLogColumns = []string{
	"sequence_number",
	"item_id",
	"time",
	"label",
	"resource_name",
	"resource_type",
	"description",
	"sense_data",
}

type aixSenseWWN struct {
	RemoteWWNN string `json:"Remote WWNN,omitempty"`
	RemoteWWPN string `json:"Remote WWPN,omitempty"`
	LocalWWPN  string `json:"Local WWPN,omitempty"`
}

func AixLogEntryToInterfaceSlice(entry *pb.SysLogEntry) []interface{} {
	meta := map[string]string{}
	if entry.Metadata != "" {
		_ = json.Unmarshal([]byte(entry.Metadata), &meta)
	}

	seq, _ := strconv.Atoi(meta["sequence_number"])
	label := meta["label"]

	var senseData interface{}
	if meta["remote_wwnn"] != "" || meta["remote_wwpn"] != "" || meta["local_wwpn"] != "" {
		family := "FCP_ERR"
		if strings.HasPrefix(label, "FCA_ERR") {
			family = "FCA_ERR"
		}
		blob := map[string]aixSenseWWN{
			family: {
				RemoteWWNN: meta["remote_wwnn"],
				RemoteWWPN: meta["remote_wwpn"],
				LocalWWPN:  meta["local_wwpn"],
			},
		}
		if b, err := json.Marshal(blob); err == nil {
			senseData = string(b)
		}
	}

	return []interface{}{
		seq,
		entry.ItemId,
		time.Unix(entry.Timestamp, 0),
		label,
		meta["resource_name"],
		meta["resource_type"],
		entry.Message,
		senseData,
	}
}

func isAixErrlogEntry(entry *pb.SysLogEntry) bool {
	if entry.Metadata == "" {
		return false
	}
	var meta struct {
		Source string `json:"source"`
	}
	if err := json.Unmarshal([]byte(entry.Metadata), &meta); err != nil {
		return false
	}
	return meta.Source == aixErrptSource
}

type AixLogBatcher struct {
	AppConfig  *AppConfig
	items      [][]interface{}
	lock       sync.Mutex
	datasource *Datasource
}

func NewAixLogBatcher(appConfig *AppConfig, maxBatchSize int, maxBatchIntervalSeconds int, datasource *Datasource) *Batcher[[][]interface{}] {
	return &Batcher[[][]interface{}]{
		maxBatchSize:            maxBatchSize,
		maxBatchIntervalSeconds: maxBatchIntervalSeconds,
		lastInsertTime:          time.Now().Unix(),
		ctx:                     context.Background(),
		flusher: &AixLogBatcher{
			AppConfig:  appConfig,
			items:      make([][]interface{}, 0),
			datasource: datasource,
		},
		name:                       "AixLogBatcher",
		batchIntervalOffsetSeconds: 0,
	}
}

func (alb *AixLogBatcher) Append(row [][]interface{}) {
	alb.items = append(alb.items, row...)
}

func (alb *AixLogBatcher) AppendSecondTable(row [][]interface{}) {
	// No second table for aix logs
}

func (alb *AixLogBatcher) ItemsCount() int {
	return len(alb.items)
}

func (alb *AixLogBatcher) SwapBuffer() any {
	if len(alb.items) == 0 {
		return nil
	}
	snapshot := alb.items
	alb.items = make([][]interface{}, 0)
	return snapshot
}

func (alb *AixLogBatcher) FlushSnapshot(snapshot any) error {
	items := snapshot.([][]interface{})

	fmt.Println("Flushing", len(items), "aix log entries to database")

	conn, err := alb.datasource.DBPool.Acquire(context.Background())
	if err != nil {
		return fmt.Errorf("failed to acquire database connection: %v", err)
	}
	defer conn.Release()

	sql := fmt.Sprintf(
		"INSERT INTO public.log_aix (%s) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (sequence_number, item_id) DO NOTHING",
		strings.Join(AixLogColumns, ","),
	)

	batch := &pgx.Batch{}
	for _, row := range items {
		batch.Queue(sql, row...)
	}
	br := conn.Conn().SendBatch(context.Background(), batch)
	defer br.Close()
	for range items {
		if _, err := br.Exec(); err != nil {
			return fmt.Errorf("failed to insert aix log row: %v", err)
		}
	}
	return nil
}

func (alb *AixLogBatcher) OnErrorFileFallback(err error) error {
	return nil
}

func processAixLogChannel(ctx context.Context, batchChannel chan [][]interface{}, appConfig *AppConfig, datasource *Datasource, rc *RuntimeConfig) {
	snap := rc.Snapshot()
	batchProcessor := NewAixLogBatcher(appConfig, snap.SysLogBatchSize, snap.SysLogFlushIntervalSec, datasource)
	batchProcessor.configProvider = func() (int, int) {
		s := rc.Snapshot()
		return s.SysLogBatchSize, s.SysLogFlushIntervalSec
	}
	batchProcessor.StartFlushInterval()
	for {
		select {
		case items, ok := <-batchChannel:
			if !ok {
				fmt.Printf("channel closed, stopping AixLog processor")
				return
			}
			if err := batchProcessor.AddRow(items); err != nil {
				fmt.Printf("Error processing AixLog item %v: %v\n", items, err)
			}
		case <-ctx.Done():
			return
		}
	}
}

func (ls *LinuxServiceServer) InitAixLogChannel(datasource *Datasource) {
	fmt.Println("Initializing AixLog channel...")

	batchChannel := make(chan [][]interface{}, 10000)
	ls.aixLogChannel = batchChannel

	go processAixLogChannel(ls.ctx, batchChannel, ls.appConfig, datasource, ls.runtimeConfig)
}
