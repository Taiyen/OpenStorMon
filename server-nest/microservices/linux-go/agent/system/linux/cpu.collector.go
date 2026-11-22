package linux

import (
	"fmt"
	"myagent/logger"
	"myagent/model"
	"myagent/system/extendables"
	"myagent/system/shared"
	"os/exec"
	"runtime"
	"strconv"
	"strings"
	"sync"
)

type LinuxCPUCollector struct {
	cpuMetricLabelMap map[string]string
	extendables.SystemUUID
	logger *logger.Logger
}

func (c *LinuxCPUCollector) TryInit() error {
	return nil
}

func (c *LinuxCPUCollector) Collect() (model.MetricsCollection, []model.Architecture, error) {
	collection := model.NewMetricsCollection()
	metrics := make(map[string]int32)
	var architectures []model.Architecture

	//exec vmstat 60 2
	//run commands in goroutine and get output
	wg := sync.WaitGroup{}
	wg.Add(3)
	vmstat := make(chan string, 1)
	cores := make(chan string, 1)
	loadAvg := make(chan string, 1)
	errChan := make(chan error, 3)

	//run cmd in goroutine
	go func() {
		defer wg.Done()
		cmd := exec.Command("vmstat", "60", "2")
		output, err := cmd.Output()
		vmstat <- string(output)
		errChan <- err
	}()
	go func() {
		defer wg.Done()
		c.logger.Debug("Collecting CPU core count using nproc or lparstat")
		c.logger.Debug("Detected architecture: %s", runtime.GOARCH)
		if runtime.GOARCH == "ppc64le" {
			//need cores from lparstat -i
			//output: Online Virtual CPUs                          : 3
			cmd := exec.Command("lparstat", "-i")
			output, err := cmd.Output()
			if err != nil {
				cores <- "0"
				errChan <- fmt.Errorf("error executing lparstat: %w", err)
			}
			lines := strings.Split(string(output), "\n")
			for _, line := range lines {
				if strings.Contains(line, "Online Virtual CPUs") {
					c.logger.Debug("Found line for Online Virtual CPUs: %s", line)
					parts := strings.Split(line, ":")
					if len(parts) == 2 {
						coreCountStr := strings.TrimSpace(parts[1])
						cores <- coreCountStr
						errChan <- nil
					} else {
						cores <- "0"
						errChan <- fmt.Errorf("unexpected format for Online Virtual CPUs line: %s", line)
					}
				}
			}
		} else {
			cmd := exec.Command("nproc")
			output, err := cmd.Output()
			cores <- string(output)
			errChan <- err
		}
	}()
	go func() {
		defer wg.Done()
		cmd := exec.Command("cat", "/proc/loadavg")
		output, err := cmd.Output()
		loadAvg <- string(output)
		errChan <- err
	}()
	wg.Wait()

	vmstatResult := <-vmstat
	coresResult := <-cores
	loadAvgResult := <-loadAvg

	//check errors
	for i := 0; i < 3; i++ {
		err := <-errChan
		if err != nil {
			c.logger.Error("Error executing command: %v", err)
			return collection, nil, fmt.Errorf("error executing command: %w", err)
		}
	}
	// Parse and store the output
	lines := strings.Split(vmstatResult, "\n")[1:]
	if len(lines) < 3 {
		c.logger.Error("Unexpected vmstat output: %s", vmstatResult)
		return collection, nil, fmt.Errorf("unexpected vmstat output: %s", vmstatResult)
	}
	//split first line by white space
	fields := strings.Fields(lines[0])
	stats := strings.Fields(lines[2])
	for i, field := range fields {
		if val, ok := c.cpuMetricLabelMap[field]; ok {
			stat, err := strconv.ParseInt(stats[i], 10, 32)
			if err != nil {
				c.logger.Error("Failed to parse stat %s: %s", stats[i], err)
				continue
			}
			metrics[val] = int32(stat)
		}
	}

	//get cpu cores
	coreCountStr := strings.TrimSpace(coresResult)
	coreCount, err := strconv.ParseInt(coreCountStr, 10, 32)
	if err != nil {
		c.logger.Error("Failed to parse core count %s: %s", coreCountStr, err)
	} else {
		//metrics["cpu_cores"] = int32(coreCount)
		metrics["logical_processors"] = int32(coreCount)
	}

	//get load avg
	loadAvgFields := strings.Fields(loadAvgResult)
	if len(loadAvgFields) < 1 {
		c.logger.Error("Unexpected loadavg output: %s", loadAvgResult)
	} else {
		load1min, err := strconv.ParseFloat(loadAvgFields[0], 32)
		if err != nil {
			c.logger.Error("Failed to parse load avg %s: %s", loadAvgFields[0], err)
		} else {
			metrics["load_avrg"] = int32(load1min)
			metrics["load_avrg_perc"] = int32(load1min / float64(coreCount) * 100)
		}
	}

	metrics["cpu_idle"] = 100 - (metrics["cpu_usr"] + metrics["cpu_sys"] + metrics["cpu_wait"])
	metrics["cpu_util"] = metrics["cpu_usr"] + metrics["cpu_sys"]

	shared.SetServerCpuUtil(float64(metrics["cpu_util"]))

	//metrics["cpu_core"] =
	c.logger.Debug("Collected CPU metrics: %v", metrics)

	metricSet := model.NewMetricSet()
	for key, value := range metrics {
		metricSet.AddMetricValue(key, fmt.Sprintf("%d", value))
	}
	//add cpu_core cos its float
	metricSet.AddMetricValue("cpu_core", fmt.Sprintf("%.2f", (float64(metrics["cpu_util"]+metrics["cpu_wait"])*float64(coreCount))/100.0))
	collection.AddEntity(c.UUID, metricSet)

	return collection, architectures, nil
}

func (c *LinuxCPUCollector) GetEntityType() model.EntityType {
	return model.EntityType(EntityServer)
}

func (c *LinuxCPUCollector) Name() string {
	return "linux_cpu"
}

func NewLinuxCPUCollector(UUID string) *LinuxCPUCollector {
	collector := new(LinuxCPUCollector)
	collector.UUID = UUID
	collector.cpuMetricLabelMap = map[string]string{
		"us": "cpu_usr",
		"sy": "cpu_sys",
		"id": "cpu_idle",
		"wa": "cpu_wait",
		"st": "st_cpu",
		"b":  "blocked_processes",
	}
	collector.logger = logger.GetLogger("linux_cpu")
	return collector
}
