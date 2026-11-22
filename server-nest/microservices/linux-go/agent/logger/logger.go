package logger

import (
	"fmt"
	"io"
	"os"
	"strings"
	"sync"
	"time"
)

type Level int

const (
	DEBUG Level = iota
	INFO
	WARN
	ERROR
)

func (l Level) String() string {
	switch l {
	case DEBUG:
		return "DEBUG"
	case INFO:
		return "INFO"
	case WARN:
		return "WARN"
	case ERROR:
		return "ERROR"
	default:
		return "UNKNOWN"
	}
}

func ParseLevel(s string) Level {
	switch strings.ToLower(s) {
	case "debug":
		return DEBUG
	case "info":
		return INFO
	case "warn", "warning":
		return WARN
	case "error":
		return ERROR
	default:
		return INFO
	}
}

type Logger struct {
	name         string
	debugEnabled bool
	manager      *LogManager
}

func (l *Logger) Debug(format string, args ...any) {
	if l.debugEnabled {
		l.manager.log(DEBUG, l.name, format, args...)
	}
}

func (l *Logger) Info(format string, args ...any) {
	l.manager.log(INFO, l.name, format, args...)
}

func (l *Logger) Warn(format string, args ...any) {
	l.manager.log(WARN, l.name, format, args...)
}

func (l *Logger) Error(format string, args ...any) {
	l.manager.log(ERROR, l.name, format, args...)
}

type LogManager struct {
	mu              sync.Mutex
	globalLevel     Level
	debugComponents map[string]bool
	stdoutWriter    io.Writer // for INFO and DEBUG
	stderrWriter    io.Writer // for WARN and ERROR
	timestamp       bool      // include timestamps in logs
}

var (
	defaultManager *LogManager
	once           sync.Once
)

func runningUnderManager() bool {
	_, ok := os.LookupEnv("XORMON_PROCESS_ID")
	return ok
}

func Init(level string, debugComponents []string, logFile string, timestamp bool) {
	once.Do(func() {
		if !runningUnderManager() {
			timestamp = true
		}
		fmt.Printf("Initializing logger with level=%s, debugComponents=%v, logFile=%s, timestamp=%v\n", level, debugComponents, logFile, timestamp)
		debugMap := make(map[string]bool, len(debugComponents))
		for _, name := range debugComponents {
			debugMap[strings.TrimSpace(name)] = true
		}

		var stdoutWriter io.Writer = os.Stdout
		var stderrWriter io.Writer = os.Stderr

		// If log file is specified, both stdout and stderr logs go to the file
		if logFile != "" {
			f, err := os.OpenFile(logFile, os.O_CREATE|os.O_WRONLY|os.O_APPEND, 0644)
			if err != nil {
				fmt.Fprintf(os.Stderr, "logger: failed to open log file %s: %v, falling back to stdout/stderr\n", logFile, err)
			} else {
				stdoutWriter = f
				stderrWriter = f
			}
		}

		defaultManager = &LogManager{
			globalLevel:     ParseLevel(level),
			debugComponents: debugMap,
			stdoutWriter:    stdoutWriter,
			stderrWriter:    stderrWriter,
			timestamp:       timestamp,
		}
	})
}

func GetLogger(name string) *Logger {
	mgr := getManager()
	debugEnabled := mgr.debugComponents[name]
	return &Logger{
		name:         name,
		debugEnabled: debugEnabled,
		manager:      mgr,
	}
}

func getManager() *LogManager {
	if defaultManager == nil {
		Init("info", nil, "", true) // default initialization if not already done
	}
	return defaultManager
}

func (m *LogManager) log(level Level, name string, format string, args ...any) {
	// ERROR and WARN always print, regardless of globalLevel
	// INFO only prints if globalLevel <= INFO
	// DEBUG only prints if explicitly enabled per-component (checked in Logger.Debug)
	if level == INFO && m.globalLevel > INFO {
		return
	}

	msg := fmt.Sprintf(format, args...)
	line := ""
	if m.timestamp {
		timestamp := time.Now().Format("2006-01-02 15:04:05")
		line = fmt.Sprintf("%s [%s] [%s] %s\n", timestamp, level, name, msg)
	} else {
		line = fmt.Sprintf("[%s] [%s] %s\n", level, name, msg)
	}
	m.mu.Lock()
	defer m.mu.Unlock()

	// ERROR and WARN go to stderr, INFO and DEBUG go to stdout
	if level >= WARN {
		fmt.Fprint(m.stderrWriter, line)
	} else {
		fmt.Fprint(m.stdoutWriter, line)
	}
}
