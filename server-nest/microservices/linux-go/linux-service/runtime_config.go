package main

import (
	"encoding/json"
	"fmt"
	"net"
	"sync"
)

// RuntimeConfig holds tunable parameters that can be updated at runtime
// via a TCP control plane from the NestJS backend.
type RuntimeConfig struct {
	mu sync.RWMutex
	RuntimeValues
}

type RuntimeValues struct {
	// Metrics batcher
	MetricsBatchSize        int `json:"metrics_batch_size"`
	MetricsFlushIntervalSec int `json:"metrics_flush_interval_sec"`

	// Architecture batcher
	ArchBatchSize        int `json:"arch_batch_size"`
	ArchFlushIntervalSec int `json:"arch_flush_interval_sec"`
	ArchHTTPChunkSize    int `json:"arch_http_chunk_size"`

	// Configuration batcher
	ConfigBatchSize        int `json:"config_batch_size"`
	ConfigFlushIntervalSec int `json:"config_flush_interval_sec"`
	ConfigFlushOffsetSec   int `json:"config_flush_offset_sec"`

	// SysLog batcher
	SysLogBatchSize        int `json:"syslog_batch_size"`
	SysLogFlushIntervalSec int `json:"syslog_flush_interval_sec"`
}

func DefaultRuntimeConfig() *RuntimeConfig {
	return &RuntimeConfig{
		RuntimeValues: RuntimeValues{
			MetricsBatchSize:        50000,
			MetricsFlushIntervalSec: 600,

			ArchBatchSize:        10000,
			ArchFlushIntervalSec: 600,
			ArchHTTPChunkSize:    500,

			ConfigBatchSize:        500,
			ConfigFlushIntervalSec: 600,
			ConfigFlushOffsetSec:   10,

			SysLogBatchSize:        10000,
			SysLogFlushIntervalSec: 600,
		},
	}
}

// Update applies a partial JSON update — only non-zero fields from the incoming
// config overwrite current values.
func (rc *RuntimeConfig) Update(incoming *RuntimeValues) {
	rc.mu.Lock()
	defer rc.mu.Unlock()

	if incoming.MetricsBatchSize > 0 {
		rc.MetricsBatchSize = incoming.MetricsBatchSize
	}
	if incoming.MetricsFlushIntervalSec > 0 {
		rc.MetricsFlushIntervalSec = incoming.MetricsFlushIntervalSec
	}
	if incoming.ArchBatchSize > 0 {
		rc.ArchBatchSize = incoming.ArchBatchSize
	}
	if incoming.ArchFlushIntervalSec > 0 {
		rc.ArchFlushIntervalSec = incoming.ArchFlushIntervalSec
	}
	if incoming.ArchHTTPChunkSize > 0 {
		rc.ArchHTTPChunkSize = incoming.ArchHTTPChunkSize
	}
	if incoming.ConfigBatchSize > 0 {
		rc.ConfigBatchSize = incoming.ConfigBatchSize
	}
	if incoming.ConfigFlushIntervalSec > 0 {
		rc.ConfigFlushIntervalSec = incoming.ConfigFlushIntervalSec
	}
	if incoming.ConfigFlushOffsetSec > 0 {
		rc.ConfigFlushOffsetSec = incoming.ConfigFlushOffsetSec
	}
	if incoming.SysLogBatchSize > 0 {
		rc.SysLogBatchSize = incoming.SysLogBatchSize
	}
	if incoming.SysLogFlushIntervalSec > 0 {
		rc.SysLogFlushIntervalSec = incoming.SysLogFlushIntervalSec
	}
}

// Snapshot returns a copy of the current config safe to read without holding the lock.
func (rc *RuntimeConfig) Snapshot() RuntimeValues {
	rc.mu.RLock()
	defer rc.mu.RUnlock()
	return rc.RuntimeValues
}

// --- TCP control plane ---

const defaultControlPort = 9091

func (ls *LinuxServiceServer) StartControlPlane(port int) {
	ln, err := net.Listen("tcp", fmt.Sprintf("127.0.0.1:%d", port))
	if err != nil {
		fmt.Printf("Failed to start config control plane on port %d: %v\n", port, err)
		return
	}
	fmt.Printf("Config control plane listening on 127.0.0.1:%d\n", port)

	go func() {
		for {
			conn, err := ln.Accept()
			if err != nil {
				select {
				case <-ls.ctx.Done():
					ln.Close()
					return
				default:
					continue
				}
			}
			go ls.handleConfigUpdate(conn)
		}
	}()

	// Close listener when context is cancelled
	go func() {
		<-ls.ctx.Done()
		ln.Close()
	}()
}

func (ls *LinuxServiceServer) handleConfigUpdate(conn net.Conn) {
	defer conn.Close()

	var incoming RuntimeValues
	if err := json.NewDecoder(conn).Decode(&incoming); err != nil {
		fmt.Println("Invalid runtime config:", err)
		return
	}

	ls.runtimeConfig.Update(&incoming)
	snap := ls.runtimeConfig.Snapshot()
	fmt.Printf("Runtime config updated: %+v\n", snap)
}
