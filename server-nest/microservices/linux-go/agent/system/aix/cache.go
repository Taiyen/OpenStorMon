package aix

import (
	"sync"
	"time"
)

const (
	// deviceListRefresh is how often the FC adapter / SEA lists are re-read
	// (lsdev + lsattr); adapters are rarely added or removed.
	deviceListRefresh = 15 * time.Minute
	// diskLookupTTL is how long per-disk lookups (volume id, size, device
	// minor) are reused; they only change when a disk is reconfigured.
	diskLookupTTL = time.Hour
	// ioscliRecheck is how often a remembered direct-vs-ioscli decision is
	// re-evaluated.
	ioscliRecheck = time.Hour
)

// ttlCache memoizes a lookup per key for ttl. Concurrent callers of the same
// key wait for a single load instead of running the command again.
type ttlCache[T any] struct {
	ttl     time.Duration
	mu      sync.Mutex
	entries map[string]*ttlEntry[T]
}

type ttlEntry[T any] struct {
	mu  sync.Mutex
	at  time.Time
	val T
}

func newTTLCache[T any](ttl time.Duration) *ttlCache[T] {
	return &ttlCache[T]{ttl: ttl, entries: make(map[string]*ttlEntry[T])}
}

func (c *ttlCache[T]) get(key string, load func() T) T {
	c.mu.Lock()
	e := c.entries[key]
	if e == nil {
		e = &ttlEntry[T]{}
		c.entries[key] = e
	}
	c.mu.Unlock()

	e.mu.Lock()
	defer e.mu.Unlock()
	if !e.at.IsZero() && time.Since(e.at) < c.ttl {
		return e.val
	}
	e.val = load()
	e.at = time.Now()
	return e.val
}

// ioscliChooser remembers per device whether the plain command (fcstat,
// entstat) works or the VIOS ioscli wrapper is needed. Every ioscli call goes
// through vioservice and the VIOS database, so it is tried only when the plain
// command fails and the outcome is reused until ioscliRecheck.
type ioscliChooser struct {
	mu      sync.Mutex
	entries map[string]ioscliChoice
}

type ioscliChoice struct {
	useIoscli bool
	at        time.Time
}

func newIoscliChooser() *ioscliChooser {
	return &ioscliChooser{entries: make(map[string]ioscliChoice)}
}

// run returns the output of the plain command, or of ioscli when the plain one
// is not usable and ioscli is. Each func returns the output and whether it is
// usable.
func (s *ioscliChooser) run(key string, direct, ioscli func() (string, bool)) string {
	s.mu.Lock()
	choice, known := s.entries[key]
	s.mu.Unlock()
	known = known && time.Since(choice.at) < ioscliRecheck

	if known {
		if !choice.useIoscli {
			out, _ := direct()
			return out
		}
		if out, ok := ioscli(); ok {
			return out
		}
	}

	out, ok := direct()
	useIoscli := false
	if !ok {
		if o, ok := ioscli(); ok {
			out = o
			useIoscli = true
		}
	}
	s.mu.Lock()
	s.entries[key] = ioscliChoice{useIoscli: useIoscli, at: time.Now()}
	s.mu.Unlock()
	return out
}
