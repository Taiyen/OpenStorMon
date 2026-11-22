package utils

import (
	"crypto/md5"
	"encoding/hex"
	"fmt"
	"os/exec"
	"strconv"
	"strings"
	"time"
)

func ExecuteCmdCommand(command string) (string, error) {
	cmd := exec.Command("bash", "-c", command)
	output, err := cmd.Output()
	if err != nil {
		return "", fmt.Errorf("command execution failed: %w", err)
	}
	return strings.TrimSpace(string(output)), nil
}

// ExecuteArgs runs a command without a shell. The command line is split on
// whitespace, so it must not rely on quoting, pipes or redirects.
func ExecuteArgs(command string) (string, error) {
	args := strings.Fields(command)
	if len(args) == 0 {
		return "", fmt.Errorf("empty command")
	}
	output, err := exec.Command(args[0], args[1:]...).Output()
	if err != nil {
		return "", fmt.Errorf("command execution failed: %w", err)
	}
	return strings.TrimSpace(string(output)), nil
}

// ExecuteAndParse executes a command and parses the output using the provided parser function
func ExecuteAndParse[T any](command string, parser func(string) (T, error)) (T, error) {
	var zero T
	output, err := ExecuteCmdCommand(command)
	if err != nil {
		return zero, err
	}
	return parser(output)
}

func BenchmarkTime[T any, U any](f func() (T, U, error), isDebug bool) (T, U, error) {
	var zeroT T
	var zeroU U
	if !isDebug {
		return f()
	}
	start := time.Now()
	resultT, resultU, err := f()
	if err != nil {
		return zeroT, zeroU, err
	}
	fmt.Println("Function execution took", time.Since(start))
	return resultT, resultU, nil
}

func BenchmarkTimeConf[T any, U any, V any](f func() (T, U, V, error), isDebug bool) (T, U, V, error) {
	var zeroT T
	var zeroU U
	var zeroV V
	if !isDebug {
		return f()
	}
	start := time.Now()
	resultT, resultU, resultV, err := f()
	if err != nil {
		return zeroT, zeroU, zeroV, err
	}
	fmt.Println("Function execution took", time.Since(start))
	return resultT, resultU, resultV, nil
}

func CreateHashKey(s string) string {
	// 1. Calculate the MD5 checksum (returns a 16-byte array)
	hash := md5.Sum([]byte(s))

	// 2. Convert the byte array to a hex string
	hashString := hex.EncodeToString(hash[:])

	// 3. Take the first 10 characters (equivalent to substr index 0, length 10)
	return hashString[:10]
}

func ConvertKbToBytes(kbStr string) string {
	kbValue, err := strconv.ParseInt(kbStr, 10, 64)
	if err != nil {
		fmt.Println("Error converting KB to Bytes:", err)
		return "0"
	}
	bytesValue := kbValue * 1024
	return strconv.FormatInt(bytesValue, 10)
}

func ConvertKbToGb(kbStr string) string {
	kbValue, err := strconv.ParseFloat(kbStr, 64)
	if err != nil {
		fmt.Println("Error converting KB to GB:", err)
		return "0"
	}
	gbValue := kbValue / (1024 * 1024)
	return fmt.Sprintf("%.2f", gbValue)
}
