package shared

import (
	"sort"
	"strings"
	"sync"
)

// HealthStatusKey is the configuration property the rollup is sent under, the linux
// service turns it into a health_status row of the server.
const HealthStatusKey = "health_status"

// Health status values, same as Status in healthStatus.entity.ts.
const (
	HealthOK      = "ok"
	HealthWarning = "warning"
	HealthError   = "error"
	HealthUnknown = "unknown"
)

// HealthComponent is the health of one check (e.g. multipath) on the server.
type HealthComponent struct {
	Status string `json:"status"`
	Reason string `json:"reason"`
}

// HealthStatusProperty is sent as the "health_status" property of the server. The linux
// service turns it into a health_status row: the worst component decides the status and
// data is "<Component>: <reason>; <Component>: <reason>".
type HealthStatusProperty struct {
	Status     string                     `json:"status"`
	Data       string                     `json:"data"`
	Components map[string]HealthComponent `json:"components"`
}

var healthPriority = map[string]int{HealthOK: 0, HealthUnknown: 1, HealthWarning: 2, HealthError: 3}

// ServerHealth collects the health components reported by the collectors of one server
// (Linux, AIX, ...). Embed it in the system struct and let the collectors call Set.
type ServerHealth struct {
	lock       sync.Mutex
	components map[string]HealthComponent
	sent       bool // a rollup was returned since the last clear
}

// Set stores the health of one check (nil removes it, the check has nothing to report)
// and returns the rollup of all checks. When the last check is removed after a rollup was
// sent, it returns ok with "<name>: nothing to check" once, so an old warning/error does
// not stay in the health status. Otherwise nil when no check reported anything (never
// send a fake ok).
func (h *ServerHealth) Set(name string, component *HealthComponent) *HealthStatusProperty {
	h.lock.Lock()
	defer h.lock.Unlock()

	if component == nil {
		delete(h.components, name)
	} else {
		if h.components == nil {
			h.components = make(map[string]HealthComponent)
		}
		h.components[name] = *component
	}

	if len(h.components) == 0 {
		if !h.sent {
			return nil
		}
		h.sent = false
		return &HealthStatusProperty{
			Status:     HealthOK,
			Data:       name + ": nothing to check",
			Components: map[string]HealthComponent{},
		}
	}
	h.sent = true
	return h.build()
}

// build returns the rollup of all components — called under lock.
func (h *ServerHealth) build() *HealthStatusProperty {
	names := make([]string, 0, len(h.components))
	for name := range h.components {
		names = append(names, name)
	}
	sort.Strings(names)

	status := HealthOK
	parts := make([]string, 0, len(names))
	components := make(map[string]HealthComponent, len(names))
	for _, name := range names {
		c := h.components[name]
		components[name] = c
		if healthPriority[c.Status] > healthPriority[status] {
			status = c.Status
		}
		parts = append(parts, name+": "+c.Reason)
	}

	return &HealthStatusProperty{
		Status:     status,
		Data:       strings.Join(parts, "; "),
		Components: components,
	}
}
