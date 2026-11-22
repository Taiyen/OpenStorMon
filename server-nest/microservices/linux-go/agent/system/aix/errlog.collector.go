package aix

import (
	"encoding/json"
	"myagent/config"
	"myagent/logger"
	"myagent/model"
	"myagent/system/extendables"
	"strconv"
	"strings"
	"time"
)

const errlogInterval = 15 * time.Minute
const errlogSlack = 1 * time.Minute

type AIXErrLogCollector struct {
	extendables.SystemUUID
	cfg      config.AIXErrLogConfig
	ignore   map[string]bool
	logger   *logger.Logger
	lastRun  time.Time
	lastSeq  uint64
	firstRun bool
}

func NewAIXErrLogCollector(UUID string, cfg config.AIXErrLogConfig) *AIXErrLogCollector {
	ignore := make(map[string]bool, len(cfg.IgnoreIdentifiers))
	for _, id := range cfg.IgnoreIdentifiers {
		if id = strings.ToUpper(strings.TrimSpace(id)); id != "" {
			ignore[id] = true
		}
	}
	return &AIXErrLogCollector{
		SystemUUID: extendables.SystemUUID{UUID: UUID},
		cfg:        cfg,
		ignore:     ignore,
		logger:     logger.GetLogger("aix_errlog"),
		firstRun:   true,
	}
}

func (c *AIXErrLogCollector) Name() string { return "aix_errlog" }

// IsAvailable reports whether errpt collection is usable; errpt failures are
// self-contained (readErrpt just logs and returns no records), so this is always true.
func (c *AIXErrLogCollector) IsAvailable() bool { return true }

type errptRecord struct {
	label        string
	identifier   string
	seq          uint64
	dateTime     string
	nodeID       string
	resourceName string
	resourceType string
	class        string
	typ          string
	description  string
	senseRaw     []string
}

func (c *AIXErrLogCollector) Collect() ([]model.SyslogEntry, error) {
	if c.cfg.Disabled {
		return nil, nil
	}

	now := time.Now()

	// self-throttle to the scan interval; the manager calls us every cycle
	if !c.lastRun.IsZero() && now.Sub(c.lastRun) < errlogInterval {
		return nil, nil
	}

	since := now
	if !c.firstRun {
		since = c.lastRun.Add(-errlogSlack)
	}

	records := c.readErrpt(since)

	// seed the baseline sequence on first run and emit nothing
	if c.firstRun {
		for _, r := range records {
			if r.seq > c.lastSeq {
				c.lastSeq = r.seq
			}
		}
		c.firstRun = false
		c.lastRun = now
		c.logger.Debug("[aix_errlog] first run, baseline sequence=%d", c.lastSeq)
		return nil, nil
	}

	var entries []model.SyslogEntry
	maxSeq := c.lastSeq
	for _, r := range records {
		if r.seq <= c.lastSeq {
			continue // already reported in a previous run
		}
		if r.seq > maxSeq {
			maxSeq = r.seq
		}
		if c.ignore[strings.ToUpper(r.identifier)] {
			c.logger.Debug("[aix_errlog] ignoring identifier %s (seq=%d)", r.identifier, r.seq)
			continue
		}
		entries = append(entries, c.toSyslogEntry(r, now))
	}
	c.lastSeq = maxSeq
	c.lastRun = now

	c.logger.Debug("[aix_errlog] emitting %d new errpt entries (lastSeq=%d)", len(entries), c.lastSeq)
	return entries, nil
}

func (c *AIXErrLogCollector) readErrpt(since time.Time) []errptRecord {
	// errpt -s wants MMDDHHMMYY in local time
	sinceArg := since.Format("01021504") + since.Format("06")
	out, err := runCmd("errpt", "-a", "-s", sinceArg)
	if err != nil {
		c.logger.Debug("[aix_errlog] errpt -a -s %s failed: %v", sinceArg, err)
		return nil
	}
	return parseErrpt(string(out))
}

// parseErrpt parses `errpt -a` detailed output into records.
func parseErrpt(output string) []errptRecord {
	var records []errptRecord
	var rec *errptRecord
	inDescription := false
	inSense := false

	flush := func() {
		if rec != nil {
			records = append(records, *rec)
		}
		rec = nil
	}

	for _, line := range strings.Split(output, "\n") {
		trimmedRight := strings.TrimRight(line, "\r")

		if inDescription {
			if strings.TrimSpace(trimmedRight) != "" {
				if rec != nil {
					rec.description = strings.TrimSpace(trimmedRight)
				}
			} else {
				inDescription = false
			}
			continue
		}
		if inSense {
			if isDashLine(trimmedRight) {
				inSense = false
			} else if rec != nil {
				rec.senseRaw = append(rec.senseRaw, trimmedRight)
			}
			continue
		}

		key, val, ok := splitErrptField(trimmedRight)
		switch {
		case ok && key == "LABEL":
			flush()
			rec = &errptRecord{label: strings.TrimSpace(val)}
		case rec == nil:
			// between records / header noise
			continue
		case ok && key == "Sequence Number":
			if n, err := strconv.ParseUint(strings.TrimSpace(val), 10, 64); err == nil {
				rec.seq = n
			}
		case ok && key == "Date/Time":
			rec.dateTime = strings.TrimSpace(val)
		case ok && key == "IDENTIFIER":
			rec.identifier = strings.TrimSpace(val)
		case ok && key == "Node Id":
			rec.nodeID = strings.TrimSpace(val)
		case ok && key == "Class":
			rec.class = strings.TrimSpace(val)
		case ok && key == "Type":
			rec.typ = strings.TrimSpace(val)
		case ok && key == "Resource Name":
			rec.resourceName = strings.TrimSpace(val)
		case ok && key == "Resource Type":
			rec.resourceType = strings.TrimSpace(val)
		case strings.TrimSpace(trimmedRight) == "Description":
			inDescription = true
		case strings.TrimSpace(trimmedRight) == "SENSE DATA":
			inSense = true
		}
	}
	flush()
	return records
}

func (c *AIXErrLogCollector) toSyslogEntry(r errptRecord, fallback time.Time) model.SyslogEntry {
	ts := fallback.Unix()
	if epoch, ok := errptDateTimeToEpoch(r.dateTime); ok {
		ts = epoch
	}

	message := r.description
	if message == "" {
		message = r.label
	}

	meta := map[string]string{
		"source":          "aix_errpt",
		"identifier":      r.identifier,
		"label":           r.label,
		"sequence_number": strconv.FormatUint(r.seq, 10),
		"class":           r.class,
		"type":            r.typ,
		"resource_name":   r.resourceName,
		"resource_type":   r.resourceType,
		"node_id":         r.nodeID,
	}
	if r.dateTime != "" {
		meta["date_time"] = r.dateTime
	}
	if remoteWWNN, remoteWWPN, localWWPN := parseSenseWWN(r); remoteWWNN != "" || remoteWWPN != "" || localWWPN != "" {
		meta["remote_wwnn"] = remoteWWNN
		meta["remote_wwpn"] = remoteWWPN
		meta["local_wwpn"] = localWWPN
	}
	// drop empties to keep the jsonb compact
	for k, v := range meta {
		if v == "" {
			delete(meta, k)
		}
	}

	metaJSON := ""
	if b, err := json.Marshal(meta); err == nil {
		metaJSON = string(b)
	}

	return model.SyslogEntry{
		Timestamp: ts,
		ItemId:    c.UUID,
		Level:     errptSeverity(r.typ),
		Message:   message,
		Metadata:  metaJSON,
	}
}

func splitErrptField(line string) (key, val string, ok bool) {
	idx := strings.Index(line, ":")
	if idx <= 0 {
		return "", "", false
	}
	if line[0] == ' ' || line[0] == '\t' {
		return "", "", false
	}
	key = strings.TrimSpace(line[:idx])
	val = strings.TrimSpace(line[idx+1:])
	return key, val, true
}

func isDashLine(line string) bool {
	t := strings.TrimSpace(line)
	if len(t) < 10 {
		return false
	}
	for _, r := range t {
		if r != '-' {
			return false
		}
	}
	return true
}

func errptSeverity(typ string) string {
	switch strings.ToUpper(strings.TrimSpace(typ)) {
	case "PERM", "PEND", "UNKN":
		return "err"
	case "PERF", "TEMP":
		return "warn"
	case "INFO":
		return "info"
	default:
		return "err"
	}
}

func errptDateTimeToEpoch(s string) (int64, bool) {
	f := strings.Fields(s)
	if len(f) != 6 {
		return 0, false
	}
	// f = [DOW Mon Day HH:MM:SS TZ Year]
	recombined := f[1] + " " + f[2] + " " + f[5] + " " + f[3]
	t, err := time.ParseInLocation("Jan 2 2006 15:04:05", recombined, time.Local)
	if err != nil {
		return 0, false
	}
	return t.Unix(), true
}

func parseSenseWWN(r errptRecord) (remoteWWNN, remoteWWPN, localWWPN string) {
	joinFields := func(a []string, from, to int) string {
		if from < 0 || to >= len(a) {
			return ""
		}
		return strings.Join(a[from:to+1], "")
	}
	switch {
	case strings.HasPrefix(r.label, "FCP_ERR"):
		for i, line := range r.senseRaw {
			num := i + 1
			a := strings.Split(line, " ")
			switch num {
			case 1:
				localWWPN = joinFields(a, 8, 11)
			case 7:
				remoteWWPN = joinFields(a, 0, 3)
				remoteWWNN = joinFields(a, 4, 7)
			}
		}
	case strings.HasPrefix(r.label, "FCA_ERR"):
		for i, line := range r.senseRaw {
			num := i + 1
			a := strings.Split(line, " ")
			switch num {
			case 4:
				remoteWWPN = joinFields(a, 8, 11)
			case 5:
				localWWPN = joinFields(a, 11, 14)
			case 14:
				remoteWWNN = joinFields(a, 11, 14)
			}
		}
	}
	return remoteWWNN, remoteWWPN, localWWPN
}
