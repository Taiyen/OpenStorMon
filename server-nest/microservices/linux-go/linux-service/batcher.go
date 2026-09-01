package main

import (
	"context"
	"fmt"
	"sync"
	"time"
)

type Flusher[BatchType any] interface {
	SwapBuffer() any                  // grab current items and reset buffer; returns nil if empty
	FlushSnapshot(snapshot any) error // write a snapshot (from SwapBuffer) to storage — called WITHOUT lock
	OnErrorFileFallback(err error) error
	Append(row BatchType)
	AppendSecondTable(row BatchType)
	ItemsCount() int
}

type Batcher[BatchType any] struct {
	maxBatchSize               int
	maxBatchIntervalSeconds    int
	lastInsertTime             int64
	lock                       sync.Mutex
	ctx                        context.Context
	flusher                    Flusher[BatchType]
	name                       string
	batchIntervalOffsetSeconds int
	// Optional: if set, dynamically provides (batchSize, intervalSec) from RuntimeConfig.
	// Overrides maxBatchSize on every AddRow; interval changes are picked up on next tick.
	configProvider func() (batchSize int, intervalSec int)
}

func (b *Batcher[BatchType]) getBatchSize() int {
	if b.configProvider != nil {
		size, _ := b.configProvider()
		return size
	}
	return b.maxBatchSize
}

func (b *Batcher[BatchType]) getFlushInterval() int {
	if b.configProvider != nil {
		_, interval := b.configProvider()
		return interval
	}
	return b.maxBatchIntervalSeconds
}

func (b *Batcher[BatchType]) AddRow(row BatchType) error {
	b.lock.Lock()
	b.flusher.Append(row)
	var snapshot any
	if b.flusher.ItemsCount() >= b.getBatchSize() {
		snapshot = b.flusher.SwapBuffer()
	}
	b.lock.Unlock()

	if snapshot != nil {
		if err := b.flusher.FlushSnapshot(snapshot); err != nil {
			b.flusher.OnErrorFileFallback(err)
			return err
		}
	}
	return nil
}

func (b *Batcher[BatchType]) AddArrayOfRows(rows []BatchType) error {
	b.lock.Lock()
	for _, row := range rows {
		b.flusher.Append(row)
	}
	var snapshot any
	if b.flusher.ItemsCount() >= b.getBatchSize() {
		snapshot = b.flusher.SwapBuffer()
	}
	b.lock.Unlock()

	if snapshot != nil {
		if err := b.flusher.FlushSnapshot(snapshot); err != nil {
			b.flusher.OnErrorFileFallback(err)
			return err
		}
	}
	return nil
}

func (b *Batcher[BatchType]) AddSecondTableRow(row BatchType) error {
	b.lock.Lock()
	b.flusher.AppendSecondTable(row)
	var snapshot any
	if b.flusher.ItemsCount() >= b.getBatchSize() {
		snapshot = b.flusher.SwapBuffer()
	}
	b.lock.Unlock()

	if snapshot != nil {
		if err := b.flusher.FlushSnapshot(snapshot); err != nil {
			b.flusher.OnErrorFileFallback(err)
			return err
		}
	}
	return nil
}

// flushUnlocked swaps the buffer under the lock and flushes outside it.
func (b *Batcher[BatchType]) flushUnlocked() error {
	b.lock.Lock()
	snapshot := b.flusher.SwapBuffer()
	b.lock.Unlock()

	if snapshot == nil {
		return nil
	}
	return b.flusher.FlushSnapshot(snapshot)
}

func (b *Batcher[BatchType]) StartFlushInterval() error {
	go func() {
		intervalSec := b.getFlushInterval()
		interval := time.Duration(intervalSec) * time.Second
		offset := time.Duration(b.batchIntervalOffsetSeconds) * time.Second

		now := time.Now()
		next := now.Truncate(interval).Add(interval).Add(offset)
		sleep := time.Until(next)

		timer := time.NewTimer(sleep)
		defer timer.Stop()
		select {
		case <-timer.C:
			if err := b.flushUnlocked(); err != nil {
				fmt.Println("Error flushing batcher on interval start:", err)
				b.flusher.OnErrorFileFallback(err)
			}
		case <-b.ctx.Done():
			return
		}

		ticker := time.NewTicker(interval)
		defer ticker.Stop()

		for {
			select {
			case <-ticker.C:
				fmt.Println("Interval reached, flushing batcher: ", b.name)
				if err := b.flushUnlocked(); err != nil {
					b.flusher.OnErrorFileFallback(err)
				}
				// Check if interval changed via runtime config
				newIntervalSec := b.getFlushInterval()
				if newIntervalSec != intervalSec {
					fmt.Printf("Batcher %s: flush interval changed %ds -> %ds\n", b.name, intervalSec, newIntervalSec)
					intervalSec = newIntervalSec
					ticker.Reset(time.Duration(intervalSec) * time.Second)
				}
			case <-b.ctx.Done():
				ticker.Stop()
				return
			}
		}
	}()

	return nil
}
