package aix

import (
	"bufio"
	"fmt"
	"myagent/logger"
	"os/exec"
	"strings"
	"sync"
	"time"
)

const (
	// reportGap separates two reports of a streamed command: a report is
	// written at once, the next one comes a whole interval later.
	reportGap = 5 * time.Second
	// reportSettle is how long a report has to be quiet to count as complete.
	reportSettle = 2 * time.Second
)

func (s *intervalStream) gap() time.Duration    { return min(reportGap, s.interval/4) }
func (s *intervalStream) settle() time.Duration { return min(reportSettle, s.interval/10) }

// intervalStream keeps an interval command (`vmstat 60`, `iostat 60`) running
// instead of starting `<cmd> 60 2` every minute. The first report (headers and
// the since-boot sample) together with the latest report reads exactly like
// the old two-sample output, so the existing parsers are reused.
type intervalStream struct {
	variants [][]string // command lines to try, the first one that produces reports is kept
	interval time.Duration
	logger   *logger.Logger

	mu       sync.Mutex
	variant  int
	running  bool
	reports  int // completed reports of the current process
	first    []string
	cur      []string
	curAt    time.Time
	latest   []string
	latestAt time.Time
}

func newIntervalStream(interval time.Duration, log *logger.Logger, variants ...[]string) *intervalStream {
	return &intervalStream{variants: variants, interval: interval, logger: log}
}

// Output returns the first and the latest report of the running command,
// starting it when needed. Right after a start it waits up to `wait` for the
// first interval to pass.
func (s *intervalStream) Output(wait time.Duration) (string, error) {
	deadline := time.Now().Add(wait)
	for {
		s.mu.Lock()
		if !s.running && s.variant < len(s.variants) {
			if err := s.startLocked(); err != nil {
				s.mu.Unlock()
				return "", err
			}
		}
		s.settleLocked()
		if s.latest != nil && time.Since(s.latestAt) < 2*s.interval {
			out := strings.Join(s.first, "\n") + "\n" + strings.Join(s.latest, "\n") + "\n"
			s.mu.Unlock()
			return out, nil
		}
		exhausted := !s.running && s.variant >= len(s.variants)
		if exhausted {
			s.variant = 0 // start over on the next call
		}
		name := s.variants[s.variant][0]
		s.mu.Unlock()

		if exhausted {
			return "", fmt.Errorf("%s produced no reports", name)
		}
		if time.Now().After(deadline) {
			return "", fmt.Errorf("no %s report yet", name)
		}
		time.Sleep(time.Second)
	}
}

func (s *intervalStream) startLocked() error {
	args := s.variants[s.variant]
	cmd := exec.Command(args[0], args[1:]...)
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		return err
	}
	if err := cmd.Start(); err != nil {
		s.variant++
		return fmt.Errorf("%s: %w", strings.Join(args, " "), err)
	}
	s.logger.Debug("started %s (pid %d)", strings.Join(args, " "), cmd.Process.Pid)
	s.running = true
	s.reports, s.first, s.cur, s.latest = 0, nil, nil, nil

	go func() {
		scanner := bufio.NewScanner(stdout)
		scanner.Buffer(make([]byte, 64*1024), 1024*1024)
		for scanner.Scan() {
			s.mu.Lock()
			now := time.Now()
			if len(s.cur) > 0 && now.Sub(s.curAt) > s.gap() {
				s.finishReportLocked()
			}
			s.cur = append(s.cur, scanner.Text())
			s.curAt = now
			s.mu.Unlock()
		}
		err := cmd.Wait()

		s.mu.Lock()
		if len(s.cur) > 0 {
			s.finishReportLocked()
		}
		if s.reports < 2 {
			// never got past the first report: try the next command line
			s.variant++
		}
		s.running = false
		s.mu.Unlock()
		s.logger.Debug("%s exited: %v", strings.Join(args, " "), err)
	}()
	return nil
}

// settleLocked completes the current report once it has been quiet for settle().
func (s *intervalStream) settleLocked() {
	if len(s.cur) > 0 && time.Since(s.curAt) > s.settle() {
		s.finishReportLocked()
	}
}

func (s *intervalStream) finishReportLocked() {
	if s.reports == 0 {
		s.first = s.cur
	} else {
		s.latest = s.cur
		s.latestAt = s.curAt
	}
	s.reports++
	s.cur = nil
}
