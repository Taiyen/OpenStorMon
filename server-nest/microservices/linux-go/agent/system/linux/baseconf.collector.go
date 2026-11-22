package linux

import (
	"fmt"
	"myagent/logger"
	"myagent/model"
	"myagent/system/extendables"
	"myagent/utils"
	"os"
	"runtime"
	"strconv"
	"strings"
	"time"
)

type LinuxBaseconfCollector struct {
	extendables.SystemUUID
	firstRun bool
	logger   *logger.Logger
}

func (c *LinuxBaseconfCollector) TryInit() error {
	return nil
}

func NewLinuxBaseconfCollector(UUID string) *LinuxBaseconfCollector {
	collector := new(LinuxBaseconfCollector)
	collector.UUID = UUID
	collector.firstRun = true
	collector.logger = logger.GetLogger("linux_baseconf")
	return collector
}

func (c *LinuxBaseconfCollector) Collect() (model.ConfigurationMetricsCollection, model.MetricsCollection, []model.Architecture, error) {
	configurations := model.NewConfigurationMetricsCollection()

	if c.firstRun || time.Now().Minute()%15 == 0 {
		// cpu info
		c.GetCpuInfo(&configurations)
		c.firstRun = false
	}

	return configurations, nil, nil, nil
}

func (c *LinuxBaseconfCollector) GetCpuInfo(configurations *model.ConfigurationMetricsCollection) {

	out, err := utils.ExecuteCmdCommand("lscpu")
	if err != nil {
		c.logger.Error("Error executing command: %s", err)
		return
	}

	lines := strings.Split(string(out), "\n")

	foundCpuMhz := false

	for _, line := range lines {
		//split line to key and value by : with whitespace
		parts := strings.SplitN(line, ":", 2)
		if len(parts) != 2 {
			continue
		}
		key := strings.TrimSpace(parts[0])
		value := strings.TrimSpace(parts[1])

		switch key {
		case "CPU(s)":
			configurations.SetValue(c.UUID, "cpu_count", value)
		case "CPU MHz":
			// i need the string as string with only two decimals
			valueFloat, err := strconv.ParseFloat(value, 64)
			if err != nil {
				c.logger.Warn("Error parsing CPU MHz value: %s", err)
				configurations.SetValue(c.UUID, "cpu_mhz", value)
			} else {
				configurations.SetValue(c.UUID, "cpu_mhz", fmt.Sprintf("%.2f", valueFloat))
			}
			foundCpuMhz = true
		case "Thread(s) per core":
			configurations.SetValue(c.UUID, "threads_per_core", value)
		case "Core(s) per socket":
			configurations.SetValue(c.UUID, "cores_per_socket", value)
		case "Model name":
			configurations.SetValue(c.UUID, "model_name", value)
		case "Architecture":
			configurations.SetValue(c.UUID, "architecture", value)
		case "Socket(s)":
			configurations.SetValue(c.UUID, "sockets", value)
		case "Hypervisor vendor":
			configurations.SetValue(c.UUID, "hypervisor_vendor", value)
		}
	}

	out, err = utils.ExecuteCmdCommand("systemd-detect-virt")
	if err == nil {
		configurations.SetValue(c.UUID, "virtualization", strings.TrimSpace(string(out)))
	} else {
		configurations.SetValue(c.UUID, "virtualization", "n/a")
	}

	if runtime.GOARCH == "ppc64le" {
		//need to get it from lparstat -i (virt cpus)
		output, err := utils.ExecuteCmdCommand("lparstat -i")
		if err != nil {
			c.logger.Error("error executing lparstat: %s", err)
		} else {

			lines := strings.Split(string(output), "\n")
			for _, line := range lines {
				if strings.Contains(line, "Online Virtual CPUs") {
					parts := strings.Split(line, ":")
					if len(parts) == 2 {
						coreCountStr := strings.TrimSpace(parts[1])
						configurations.SetValue(c.UUID, "cpu_count", coreCountStr)
					}
				}
			}
		}
	}

	if !foundCpuMhz {
		//try to get from /proc/cpuinfo
		if runtime.GOARCH == "ppc64le" {
			out, err := utils.ExecuteCmdCommand("awk -F: '/clock/ {print $2; exit}' /proc/cpuinfo")
			if err == nil {
				value := strings.TrimSpace(string(out))
				if before, ok := strings.CutSuffix(value, "MHz"); ok {
					value = before
				}
				floatValue, err := strconv.ParseFloat(value, 64)
				if err != nil {
					c.logger.Warn("Error parsing CPU MHz value from /proc/cpuinfo: %s", err)
					configurations.SetValue(c.UUID, "cpu_mhz", value)
				} else {
					configurations.SetValue(c.UUID, "cpu_mhz", fmt.Sprintf("%.2f", floatValue))
				}
			}
		} else {
			out, err := utils.ExecuteCmdCommand("lscpu -e=MHZ 2>/dev/null")
			if err == nil {
				lines := strings.Split(string(out), "\n")
				value := strings.TrimSpace(lines[1])
				floatValue, err := strconv.ParseFloat(value, 64)
				if err != nil {
					c.logger.Debug("Error parsing CPU MHz value from lscpu -e: %s", err)
					configurations.SetValue(c.UUID, "cpu_mhz", value)
				} else {
					configurations.SetValue(c.UUID, "cpu_mhz", fmt.Sprintf("%.2f", floatValue))
				}
			} else {
				c.logger.Warn("Failed to execute lscpu -e command: %v", err)

				configurations.SetValue(c.UUID, "cpu_mhz", "unknown")
			}
		}
	}

	//add os info
	c.GetLinuxOs(configurations)

	//add uptime as configuration
	c.GetUptime(configurations)

	//add hostname as configuration
	out, err = utils.ExecuteCmdCommand("hostname")
	if err == nil {
		configurations.SetValue(c.UUID, "hostname", strings.TrimSpace(string(out)))
	} else {
		configurations.SetValue(c.UUID, "hostname", "unknown")
	}

	c.logger.Debug("Collected CPU info: %v", configurations)

}

func (c *LinuxBaseconfCollector) GetLinuxOs(configurations *model.ConfigurationMetricsCollection) {
	out, err := utils.ExecuteCmdCommand("cat /etc/system-release")
	if err == nil {
		configurations.SetValue(c.UUID, "OS", strings.TrimSpace(string(out)))
	} else {
		out, err := utils.ExecuteCmdCommand("cat /etc/os-release | grep PRETTY_NAME | cut -d '=' -f2 | tr -d '\"'")
		if err == nil {
			configurations.SetValue(c.UUID, "OS", strings.TrimSpace(string(out)))
			return
		}
		configurations.SetValue(c.UUID, "OS", "unknown")
	}
}

func (c *LinuxBaseconfCollector) GetUptime(configurations *model.ConfigurationMetricsCollection) {
	data, err := os.ReadFile("/proc/uptime")
	if err == nil {
		fields := strings.Fields(string(data))

		// 2. Convert string "12345.67" to a float, then to a Duration
		seconds, _ := strconv.ParseFloat(fields[0], 64)
		duration := time.Duration(seconds) * time.Second

		// 3. Format the duration as "1d 2h 3m 4s"
		formatted := fmt.Sprintf("%dd %dh %dm %ds",
			int(duration.Hours())/24,
			int(duration.Hours())%24,
			int(duration.Minutes())%60,
			int(duration.Seconds())%60)

		configurations.SetValue(c.UUID, "uptime", formatted)
	} else {
		c.logger.Error("Failed to read uptime: %s", err)
	}
}

func (c *LinuxBaseconfCollector) Name() string {
	return "linux_baseconf"
}

func (c *LinuxBaseconfCollector) GetEntityType() model.EntityType {
	return model.EntityType(EntityServer)
}
