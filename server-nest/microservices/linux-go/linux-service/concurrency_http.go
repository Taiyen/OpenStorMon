package main

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"time"
)

func (ls *LinuxServiceServer) PreloadActiveItemIdsFromDB(ds *Datasource) {
	rows, err := ds.Query(context.Background(),
		"SELECT item_id FROM item_properties WHERE property_name = 'isBetterAndFunctional'")
	if err != nil {
		fmt.Printf("PreloadActiveItemIdsFromDB: query failed: %v\n", err)
		return
	}
	defer rows.Close()

	now := time.Now().Unix()
	count := 0
	for rows.Next() {
		var itemId string
		if err := rows.Scan(&itemId); err != nil {
			fmt.Printf("PreloadActiveItemIdsFromDB: scan error: %v\n", err)
			continue
		}
		ls.appConfig.ActiveNewAgentItemIds.Store(itemId, now)
		count++
	}
	if rows.Err() != nil {
		fmt.Printf("PreloadActiveItemIdsFromDB: rows error: %v\n", rows.Err())
	}
	fmt.Printf("PreloadActiveItemIdsFromDB: loaded %d item IDs from item_properties\n", count)
}

func (ls *LinuxServiceServer) StartConcurrencyHTTPServer(port int) {
	mux := http.NewServeMux()
	mux.HandleFunc("/concurrency/active-item-ids", ls.handleActiveItemIds)

	addr := fmt.Sprintf("127.0.0.1:%d", port)
	server := &http.Server{Addr: addr, Handler: mux, ReadTimeout: 5 * time.Second, WriteTimeout: 5 * time.Second}

	go func() {
		fmt.Printf("Agent concurrency HTTP server listening on %s\n", addr)
		if err := server.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			fmt.Printf("Agent concurrency HTTP server error: %v\n", err)
		}
	}()

	go func() {
		<-ls.ctx.Done()
		ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
		defer cancel()
		server.Shutdown(ctx)
	}()
}

func (ls *LinuxServiceServer) handleActiveItemIds(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}

	cutoff := time.Now().Add(-activeItemIdsTTL).Unix()
	var ids []string
	ls.appConfig.ActiveNewAgentItemIds.Range(func(key, value any) bool {
		if value.(int64) >= cutoff {
			ids = append(ids, key.(string))
		}
		return true
	})

	if ids == nil {
		ids = []string{}
	}

	fmt.Printf("Active new-agent item IDs requested by old service: %d active IDs\n", len(ids))

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(ids)
}
