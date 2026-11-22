package aix

import (
	"bufio"
	"bytes"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"myagent/logger"
	"os/exec"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"syscall"
	"time"
)

// Every fork duplicates the forking process' address space, and for the Go
// agent (heap, runtime threads and their stacks) that is the bulk of its kernel
// time. Commands are therefore started by a few long-lived ksh processes, which
// are small to fork, instead of by the agent itself.

const shellPoolSize = 3 // collectors run concurrently; slow ones (lscfg per disk) shouldn't block the rest

var (
	shellPath      = "/usr/bin/ksh"
	commandTimeout = 2 * time.Minute
)

var shells = newShellPool(shellPoolSize)

var entstatEnv = []string{"ENTSTAT_MODE=1"}

// runCmd runs a command like exec.Command(name, args...).Output(): it returns
// stdout, stderr is discarded, and a non-zero exit status is an error.
func runCmd(name string, args ...string) ([]byte, error) {
	return shells.run(nil, false, name, args)
}

// runString is runCmd returning the trimmed output, "" on error (like utils.ExecuteArgs).
func runString(name string, args ...string) (string, error) {
	out, err := runCmd(name, args...)
	if err != nil {
		return "", fmt.Errorf("command execution failed: %w", err)
	}
	return strings.TrimSpace(string(out)), nil
}

// runArgs is runString for a whitespace-separated command line (no quoting).
func runArgs(command string) (string, error) {
	f := strings.Fields(command)
	if len(f) == 0 {
		return "", errors.New("empty command")
	}
	return runString(f[0], f[1:]...)
}

// runCombined is like exec.Command(name, args...).CombinedOutput().
func runCombined(name string, args ...string) ([]byte, error) {
	return shells.run(nil, true, name, args)
}

// runCmdEnv is runCmd with extra environment variables ("KEY=value").
func runCmdEnv(env []string, name string, args ...string) ([]byte, error) {
	return shells.run(env, false, name, args)
}

type shellPool struct {
	idle     chan *shell // nil entries are started on first use
	failed   atomic.Bool // ksh could not be started; commands are executed directly
	warnOnce sync.Once
}

func newShellPool(size int) *shellPool {
	p := &shellPool{idle: make(chan *shell, size)}
	for i := 0; i < size; i++ {
		p.idle <- nil
	}
	return p
}

func (p *shellPool) run(env []string, combined bool, name string, args []string) ([]byte, error) {
	if p.failed.Load() {
		return runDirect(env, combined, name, args)
	}

	sh := <-p.idle
	if sh == nil {
		var err error
		if sh, err = startShell(); err != nil {
			p.idle <- nil
			p.failed.Store(true)
			p.warnOnce.Do(func() {
				logger.GetLogger("application").Warn("cannot start %s (%v), running commands directly", shellPath, err)
			})
			return runDirect(env, combined, name, args)
		}
	}

	out, err := sh.run(env, combined, name, args)
	if sh.broken {
		sh.kill()
		sh = nil
	}
	p.idle <- sh
	return out, err
}

func runDirect(env []string, combined bool, name string, args []string) ([]byte, error) {
	cmd := exec.Command(name, args...)
	if len(env) > 0 {
		cmd.Env = append(cmd.Environ(), env...)
	}
	if combined {
		return cmd.CombinedOutput()
	}
	return cmd.Output()
}

type shell struct {
	cmd    *exec.Cmd
	stdin  io.WriteCloser
	stdout *bufio.Reader
	marker string
	broken bool // protocol out of sync or timed out; the shell must be replaced
	killed bool
}

func startShell() (*shell, error) {
	token := make([]byte, 8)
	if _, err := rand.Read(token); err != nil {
		return nil, err
	}
	cmd := exec.Command(shellPath)
	// own process group, so a timed out command is killed together with the shell
	cmd.SysProcAttr = &syscall.SysProcAttr{Setpgid: true}
	// ksh sources $ENV on startup; keep the shell's environment otherwise the agent's
	for _, e := range cmd.Environ() {
		if !strings.HasPrefix(e, "ENV=") {
			cmd.Env = append(cmd.Env, e)
		}
	}
	stdin, err := cmd.StdinPipe()
	if err != nil {
		return nil, err
	}
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		return nil, err
	}
	if err := cmd.Start(); err != nil {
		return nil, err
	}
	return &shell{
		cmd:    cmd,
		stdin:  stdin,
		stdout: bufio.NewReaderSize(stdout, 64*1024),
		marker: "__XORMON_END_" + hex.EncodeToString(token) + "__",
	}, nil
}

// run executes one command and reads its output up to the end marker the shell
// prints after it. The leading newline of the marker line is not part of the
// command's output.
func (s *shell) run(env []string, combined bool, name string, args []string) ([]byte, error) {
	var line strings.Builder
	for _, e := range env {
		line.WriteString(e) // KEY=value, values used here need no quoting
		line.WriteByte(' ')
	}
	line.WriteString(shellQuote(name))
	for _, a := range args {
		line.WriteByte(' ')
		line.WriteString(shellQuote(a))
	}
	if combined {
		line.WriteString(" </dev/null 2>&1")
	} else {
		line.WriteString(" </dev/null 2>/dev/null")
	}
	// echo is a shell builtin (AIX printf is not), so the marker costs no extra process
	fmt.Fprintf(&line, "\n__xm_rc=$?; echo ''; echo '%s '$__xm_rc\n", s.marker)

	if _, err := io.WriteString(s.stdin, line.String()); err != nil {
		s.broken = true
		return nil, fmt.Errorf("shell write failed: %w", err)
	}

	type result struct {
		out []byte
		rc  int
		err error
	}
	done := make(chan result, 1)
	go func() {
		out, rc, err := s.readUntilMarker()
		done <- result{out, rc, err}
	}()

	select {
	case r := <-done:
		if r.err != nil {
			s.broken = true
			return r.out, r.err
		}
		if r.rc != 0 {
			return r.out, fmt.Errorf("%s: exit status %d", name, r.rc)
		}
		return r.out, nil
	case <-time.After(commandTimeout):
		s.broken = true
		s.kill() // unblocks the reader
		return nil, fmt.Errorf("%s: timed out after %s", name, commandTimeout)
	}
}

func (s *shell) readUntilMarker() ([]byte, int, error) {
	var out bytes.Buffer
	prefix := []byte(s.marker + " ")
	for {
		chunk, err := s.stdout.ReadBytes('\n')
		if bytes.HasPrefix(chunk, prefix) {
			rc, convErr := strconv.Atoi(strings.TrimSpace(string(chunk[len(prefix):])))
			if convErr != nil {
				return nil, 0, fmt.Errorf("bad end marker %q", chunk)
			}
			b := out.Bytes()
			if len(b) > 0 && b[len(b)-1] == '\n' {
				b = b[:len(b)-1]
			}
			return b, rc, nil
		}
		out.Write(chunk)
		if err != nil {
			if errors.Is(err, io.EOF) {
				return out.Bytes(), 0, errors.New("shell exited")
			}
			return out.Bytes(), 0, err
		}
	}
}

func (s *shell) kill() {
	if s.killed {
		return
	}
	s.killed = true
	if s.cmd.Process != nil {
		_ = syscall.Kill(-s.cmd.Process.Pid, syscall.SIGKILL)
		_ = s.cmd.Process.Kill()
	}
	_ = s.stdin.Close()
	go s.cmd.Wait()
}

// shellQuote quotes s for ksh: everything inside single quotes is literal.
func shellQuote(s string) string {
	return "'" + strings.ReplaceAll(s, "'", `'\''`) + "'"
}
