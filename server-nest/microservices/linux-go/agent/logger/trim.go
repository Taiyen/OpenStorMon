package logger

import (
	"fmt"
	"io"
	"os"
	"time"
)

// AIX has no logrotate, so the agent keeps its own log files at the last
// maxLines lines. The files are usually opened by the service manager (SRC
// -o/-e) and may not be writable by the agent user, so they are read by path
// and truncated/rewritten through the agent's own stdout/stderr descriptor.

const trimInterval = 24 * time.Hour

// StartTrimming trims the given log files now and then once a day. A path is
// trimmed only when it is the file behind the agent's stdout, stderr or log
// file, so files belonging to anything else are never touched.
func StartTrimming(maxLines int, paths ...string) {
	if maxLines <= 0 || len(paths) == 0 {
		return
	}
	m := getManager()
	go func() {
		m.trimAll(paths, maxLines)
		for range time.Tick(trimInterval) {
			m.trimAll(paths, maxLines)
		}
	}()
}

func (m *LogManager) trimAll(paths []string, maxLines int) {
	m.mu.Lock()
	defer m.mu.Unlock()
	for _, p := range paths {
		if err := m.trimFile(p, maxLines); err != nil {
			fmt.Fprintf(m.stderrWriter, "logger: failed to trim %s: %v\n", p, err)
		}
	}
}

func (m *LogManager) trimFile(path string, maxLines int) error {
	if path == "" {
		return nil
	}
	info, err := os.Stat(path)
	if err != nil {
		if os.IsNotExist(err) {
			return nil
		}
		return err
	}
	w := m.writerFor(info)
	if w == nil {
		return nil
	}
	tail, err := readTail(path, info.Size(), maxLines)
	if err != nil || tail == nil {
		return err
	}
	if err := w.Truncate(0); err != nil {
		return err
	}
	// the descriptor may not be O_APPEND, without the seek the next write
	// would land at the old offset and leave a hole in the file
	if _, err := w.Seek(0, io.SeekStart); err != nil {
		return err
	}
	_, err = w.Write(tail)
	return err
}

func (m *LogManager) writerFor(info os.FileInfo) *os.File {
	for _, w := range []io.Writer{m.stdoutWriter, m.stderrWriter, os.Stdout, os.Stderr} {
		f, ok := w.(*os.File)
		if !ok {
			continue
		}
		if fi, err := f.Stat(); err == nil && os.SameFile(fi, info) {
			return f
		}
	}
	return nil
}

// readTail returns the last maxLines lines of the file, or nil when the file
// isn't longer than that.
func readTail(path string, size int64, maxLines int) ([]byte, error) {
	f, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer f.Close()

	buf := make([]byte, 64*1024)
	end := size - 1 // skip the newline terminating the last line
	newlines := 0
	for end > 0 {
		n := min(int64(len(buf)), end)
		chunk := buf[:n]
		if _, err := f.ReadAt(chunk, end-n); err != nil {
			return nil, err
		}
		for i := n - 1; i >= 0; i-- {
			if chunk[i] != '\n' {
				continue
			}
			newlines++
			if newlines == maxLines {
				start := end - n + i + 1
				tail := make([]byte, size-start)
				if _, err := f.ReadAt(tail, start); err != nil {
					return nil, err
				}
				return tail, nil
			}
		}
		end -= n
	}
	return nil, nil
}
