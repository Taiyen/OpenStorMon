// Package shared holds collectors whose logic is identical across operating
// systems. ServerStats tracks the current server CPU/memory utilisation,
// fed by each OS's CPU/memory collector, so other collectors (e.g. Ps) can
// read it without depending on OS-specific packages.
package shared

import "sync"

var (
	serverStatsMu sync.RWMutex
	cpuUtil       float64
	memUtil       float64
	cpuUtilSet    bool
	memUtilSet    bool
)

func SetServerCpuUtil(v float64) {
	serverStatsMu.Lock()
	cpuUtil = v
	cpuUtilSet = true
	serverStatsMu.Unlock()
}

func SetServerMemUtil(v float64) {
	serverStatsMu.Lock()
	memUtil = v
	memUtilSet = true
	serverStatsMu.Unlock()
}

func GetServerCpuUtil() (float64, bool) {
	serverStatsMu.RLock()
	defer serverStatsMu.RUnlock()
	return cpuUtil, cpuUtilSet
}

func GetServerMemUtil() (float64, bool) {
	serverStatsMu.RLock()
	defer serverStatsMu.RUnlock()
	return memUtil, memUtilSet
}
