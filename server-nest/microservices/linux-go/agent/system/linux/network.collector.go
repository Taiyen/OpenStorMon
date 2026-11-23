package linux

import (
	"bufio"
	"fmt"
	"myagent/config"
	"myagent/logger"
	"myagent/model"
	"myagent/system/extendables"
	"os/exec"
	"regexp"
	"strconv"
	"strings"
	"time"
)

var (
	reInterfaces = regexp.MustCompile(`^[a-zA-Z0-9]`)
	reInetOld    = regexp.MustCompile(`inet addr:([0-9.]+)`)
	reInetNew    = regexp.MustCompile(`inet ([0-9.]+)`)
	reInet6Old   = regexp.MustCompile(`inet6 addr: ([0-9a-fA-F:]+)`)
	reInet6New   = regexp.MustCompile(`inet6 ([0-9a-fA-F:]+)`)
	reRXPackets  = regexp.MustCompile(`RX packets:?\s?([0-9]+)`)
	reTXPackets  = regexp.MustCompile(`TX packets:?\s?([0-9]+)`)
	reRXBytes    = regexp.MustCompile(`RX bytes:\s?([0-9]+)`)
	reTXBytes    = regexp.MustCompile(`TX bytes:\s?([0-9]+)`)
	reRXBytesAlt = regexp.MustCompile(`RX packets.* bytes ([0-9]+)`)
	reTXBytesAlt = regexp.MustCompile(`TX packets.* bytes ([0-9]+)`)
	reMAC        = regexp.MustCompile(`ether ([0-9a-fA-F:]{17})`)
	reMacOld     = regexp.MustCompile(`HWaddr ([0-9a-fA-F:]{17})`)

	reStats = regexp.MustCompile(`(?s)([^:@]+).*?\n.*?\n\s+RX:.*?\n\s+(\d+)\s+(\d+).*?\n\s+TX:.*?\n\s+(\d+)\s+(\d+)`)
	reParts = regexp.MustCompile(`(?m)^\d+: `)
)

type LinuxNetworkCollector struct {
	extendables.SystemUUID
	NetworkConfig config.NetworkConfig
	prev          *NetworkIfSnapshot
	logger        *logger.Logger
	useIfConfig   bool
}

func (c *LinuxNetworkCollector) TryInit() error {
	return nil
}

type NetworkIfSnapshot struct {
	Timestamp time.Time
	PerIf     map[string]NetworkCounters
}

type NetworkCounters struct {
	RecvBytes    uint64
	TransBytes   uint64
	RecvPackets  uint64
	TransPackets uint64
}

func (ns *NetworkCounters) Diff(other *NetworkCounters) NetworkCounters {
	return NetworkCounters{
		RecvBytes:    other.RecvBytes - ns.RecvBytes,
		TransBytes:   other.TransBytes - ns.TransBytes,
		RecvPackets:  other.RecvPackets - ns.RecvPackets,
		TransPackets: other.TransPackets - ns.TransPackets,
	}
}

func (current *NetworkCounters) DidCounterReset(prev *NetworkCounters) bool {
	return prev.RecvBytes > current.RecvBytes ||
		prev.TransBytes > current.TransBytes ||
		prev.RecvPackets > current.RecvPackets ||
		prev.TransPackets > current.TransPackets
}

func NewLinuxNetworkCollector(UUID string, networkConfig config.NetworkConfig) *LinuxNetworkCollector {
	collector := new(LinuxNetworkCollector)
	collector.UUID = UUID
	collector.NetworkConfig = networkConfig
	collector.logger = logger.GetLogger("linux_network")
	collector.useIfConfig = networkConfig.UseIfconfig
	return collector
}

func (c *LinuxNetworkCollector) GetMacAdresses(names map[string]bool) map[string]string {
	macAdressMap := make(map[string]string)
	for name := range names {
		cmd := exec.Command("cat", "/sys/class/net/"+name+"/address")
		output, err := cmd.Output()
		if err == nil {
			macAdressMap[name] = strings.TrimSpace(string(output))
		} else {
			macAdressMap[name] = "unknown"
		}
		c.logger.Debug("Interface: %s, MAC Address: %s", name, macAdressMap[name])
	}
	return macAdressMap
}

func (c *LinuxNetworkCollector) Collect() (model.ConfigurationMetricsCollection, model.MetricsCollection, []model.Architecture, error) {
	configurations := model.NewConfigurationMetricsCollection()
	collection := model.NewMetricsCollection()
	archs := make([]model.Architecture, 0)
	ng_macs := strings.Builder{}

	noIpInterfaces := ""
	if len(c.NetworkConfig.IncludeInterfaces) > 0 {
		noIpInterfaces = strings.Join(c.NetworkConfig.IncludeInterfaces[:], "|")
	}

	var currentSnap *NetworkIfSnapshot
	var devices map[string]string
	var ifMacs map[string]string

	if !c.useIfConfig {
		c.logger.Debug("Using ip command for network metrics collection")
		cmd := exec.Command("ip", "-f", "inet", "addr")
		output, err := cmd.Output()
		if err != nil {
			c.logger.Error("ip addr failed, falling back to ifconfig: %v", err)
			c.useIfConfig = true
		} else {
			devices = c.parseIPAddr(string(output), noIpInterfaces)
			ipLinkCmd := exec.Command("ip", "-s", "link")
			ipLinkOutput, err := ipLinkCmd.Output()
			if err != nil {
				c.logger.Error("ip -s link failed, falling back to ifconfig: %v", err)
				c.useIfConfig = true
			} else {
				currentSnap = c.parseIPLink(string(ipLinkOutput), devices, noIpInterfaces)
			}
		}
	}

	if c.useIfConfig {
		c.logger.Debug("Using ifconfig for network metrics collection")
		var err error
		currentSnap, devices, ifMacs, err = c.collectIfconfigSnapshot(noIpInterfaces)
		if err != nil {
			return configurations, collection, archs, err
		}
	}

	c.logger.Debug("Current snapshot: %+v", currentSnap)
	c.logger.Debug("Devices: %+v", devices)

	if c.prev != nil && currentSnap.Timestamp.Sub(c.prev.Timestamp) < time.Second {
		c.logger.Debug("Interval since previous snapshot is under a second, skipping diff calculation")
	} else if c.prev != nil {
		c.logger.Debug("Previous snapshot: %+v", c.prev)
		recieved_total := uint64(0)
		send_total := uint64(0)
		recieved_packets_total := uint64(0)
		sent_packets_total := uint64(0)

		intervalSeconds := currentSnap.Timestamp.Sub(c.prev.Timestamp).Seconds()
		for name, currCounters := range currentSnap.PerIf {
			c.logger.Debug("Processing interface: %s", name)
			if prevCounters, ok := c.prev.PerIf[name]; ok {
				c.logger.Debug("Previous counters: %+v", prevCounters)
				if currCounters.DidCounterReset(&prevCounters) {
					continue
				}
				diff := prevCounters.Diff(&currCounters)
				recieved_total += diff.RecvBytes
				send_total += diff.TransBytes
				recieved_packets_total += diff.RecvPackets
				sent_packets_total += diff.TransPackets

				c.logger.Debug("Interface: %s, Diff: %+v", name, diff)

				metricSet := model.NewMetricSet()
				metricSet.AddMetricValue("trans_bytes", fmt.Sprintf("%d", diff.TransBytes/uint64(intervalSeconds)))
				metricSet.AddMetricValue("recv_bytes", fmt.Sprintf("%d", diff.RecvBytes/uint64(intervalSeconds)))
				metricSet.AddMetricValue("trans_packets", fmt.Sprintf("%d", diff.TransPackets/uint64(intervalSeconds)))
				metricSet.AddMetricValue("recv_packets", fmt.Sprintf("%d", diff.RecvPackets/uint64(intervalSeconds)))
				collection.AddEntity(c.UUID+"."+name, metricSet)
			}
		}

		metricSet := model.NewMetricSet()
		metricSet.AddMetricValue("received_bytes", fmt.Sprintf("%d", recieved_total/uint64(intervalSeconds)))
		metricSet.AddMetricValue("send_bytes", fmt.Sprintf("%d", send_total/uint64(intervalSeconds)))
		collection.AddEntity(c.UUID, metricSet)
	} else {
		c.logger.Info("No previous snapshot, skipping diff calculation")
	}
	c.prev = currentSnap

	uniqueInterfaces := make(map[string]bool)
	for uuid := range collection {
		parts := strings.SplitN(uuid, "-", 2)
		if len(parts) == 2 {
			uniqueInterfaces[parts[1]] = true
		}
	}
	for name := range devices {
		uniqueInterfaces[name] = true
	}

	macAddresses := ifMacs
	if !c.useIfConfig {
		macAddresses = c.GetMacAdresses(uniqueInterfaces)
	}

	for name, mac := range macAddresses {
		if val, ok := devices[name]; ok {
			arch := model.NewBasicArchitecture(c.UUID+"."+name, name, "linux", "lan", "linux")
			arch.AddParent(c.UUID)
			arch.AddInterface(model.ArchItemInterface{
				ItemId:          c.UUID,
				InterfaceName:   name,
				InterfaceItemId: c.UUID + "." + name,
				Mac:             mac,
				IPs:             strings.Split(val, ","),
			})
			archs = append(archs, arch)
			configurations.SetValue(c.UUID+"."+name, "mac_address", mac)
			configurations.SetValue(c.UUID+"."+name, "ip_address", val)
			ng_macs.WriteString(mac)
		}
	}

	configurations.SetValue(c.UUID, "mac_address", ng_macs.String())
	return configurations, collection, archs, nil
}

func (c *LinuxNetworkCollector) Name() string {
	return "linux_network"
}

func (c *LinuxNetworkCollector) GetEntityType() model.EntityType {
	return model.EntityType(EntityLAN)
}

type InterfaceStats struct {
	Name       string
	Inet       string
	Inet6      string
	TxBytes    string
	RxBytes    string
	TxPackets  string
	RxPackets  string
	MacAddress string
}

func parseIfconfig(output string) []InterfaceStats {
	scanner := bufio.NewScanner(strings.NewReader(output))

	var (
		interfaces []InterfaceStats
		current    *InterfaceStats
	)

	for scanner.Scan() {
		line := scanner.Text()
		if line == "" || strings.HasPrefix(line, "lo") {
			current = nil
			continue
		}

		// Start of new interface
		if m := reInterfaces.FindStringSubmatch(line); m != nil {
			fmt.Println("New interface line:", line)
			fields := strings.Fields(line)
			if len(fields) > 0 {
				name := strings.TrimSuffix(fields[0], ":")
				current = &InterfaceStats{Name: name}
			}
			if m := reMacOld.FindStringSubmatch(line); m != nil {
				fmt.Println(m[1])
				current.MacAddress = m[1]
			}
			continue
		}

		if current == nil {
			continue
		} else {
			line = strings.TrimSpace(line)
		}

		if m := reInetOld.FindStringSubmatch(line); m != nil {
			current.Inet = m[1]
		} else if m := reInetNew.FindStringSubmatch(line); m != nil {
			current.Inet = m[1]
		}

		if m := reInet6Old.FindStringSubmatch(line); m != nil {
			current.Inet6 = m[1]
		} else if m := reInet6New.FindStringSubmatch(line); m != nil {
			current.Inet6 = m[1]
		}

		if m := reRXPackets.FindStringSubmatch(line); m != nil {
			current.RxPackets = m[1]
		}
		if m := reTXPackets.FindStringSubmatch(line); m != nil {
			current.TxPackets = m[1]
		}
		if m := reRXBytes.FindStringSubmatch(line); m != nil {
			current.RxBytes = m[1]
		}
		if m := reTXBytes.FindStringSubmatch(line); m != nil {
			current.TxBytes = m[1]
		}
		if m := reRXBytesAlt.FindStringSubmatch(line); m != nil {
			current.RxBytes = m[1]
		}
		if m := reTXBytesAlt.FindStringSubmatch(line); m != nil {
			current.TxBytes = m[1]
		}
		if m := reMAC.FindStringSubmatch(line); m != nil {
			current.MacAddress = m[1]
		}

		// End of interface block if both RX/TX bytes captured
		if current.TxBytes != "" && current.RxBytes != "" {
			interfaces = append(interfaces, *current)
			fmt.Println("Captured interface:", *current)
			current = nil
		}
	}

	return interfaces
}

func (c *LinuxNetworkCollector) collectIfconfigSnapshot(sel string) (*NetworkIfSnapshot, map[string]string, map[string]string, error) {
	cmd := exec.Command("ifconfig", "-a")
	output, err := cmd.Output()
	if err != nil {
		return nil, nil, nil, fmt.Errorf("failed to execute ifconfig command: %w", err)
	}

	ifaces := parseIfconfig(string(output))

	snapshot := &NetworkIfSnapshot{
		Timestamp: time.Now(),
		PerIf:     make(map[string]NetworkCounters),
	}
	devices := make(map[string]string)
	macs := make(map[string]string)

	var selRe *regexp.Regexp
	if sel != "" {
		selRe = regexp.MustCompile(sel)
	}

	for _, iface := range ifaces {
		name := iface.Name
		if name == "" || name == "lo" {
			continue
		}
		if strings.HasPrefix(name, "br-") || strings.HasPrefix(name, "docker") || strings.HasPrefix(name, "veth") {
			continue
		}
		if selRe != nil && !selRe.MatchString(name) {
			continue
		}
		if iface.Inet == "" {
			continue
		}
		devices[name] = iface.Inet
		if iface.MacAddress != "" {
			macs[name] = iface.MacAddress
		}
		snapshot.PerIf[name] = NetworkCounters{
			RecvBytes:    parseUint64(iface.RxBytes),
			TransBytes:   parseUint64(iface.TxBytes),
			RecvPackets:  parseUint64(iface.RxPackets),
			TransPackets: parseUint64(iface.TxPackets),
		}
	}

	return snapshot, devices, macs, nil
}

func (c *LinuxNetworkCollector) parseIPAddr(ipAddr, sel string) map[string]string {
	devices := make(map[string]string)

	// Split interfaces by leading "number:"
	parts := regexp.MustCompile(`(?m)^\d+: `).Split(ipAddr, -1)
	if len(parts) > 0 {
		parts = parts[1:] // drop empty before first match
	}

	reInet := regexp.MustCompile(`\s+inet\s(\d{1,3}(?:\.\d{1,3}){3})`)
	for _, iface := range parts {
		lines := strings.Split(iface, "\n")
		if len(lines) == 0 {
			continue
		}

		// First line contains the name
		name := strings.SplitN(lines[0], ":", 2)[0]

		// skip docker/veth/bridge
		if strings.HasPrefix(name, "br-") || strings.HasPrefix(name, "docker") || strings.HasPrefix(name, "veth") {
			continue
		}

		for _, l := range lines {
			if m := reInet.FindStringSubmatch(l); m != nil {
				inet := m[1]

				// filter: skip lo, check regex selection
				if name != "" && name != "lo" &&
					(sel == "" || regexp.MustCompile(sel).MatchString(name)) {
					name = strings.SplitN(name, "@", 2)[0] // strip @bond0
					devices[name] = inet
				}
				break
			}
		}
	}

	return devices
}

func (c *LinuxNetworkCollector) parseIPLink(ipLink string, devices map[string]string, _ string) *NetworkIfSnapshot {

	// Split interfaces by leading "number:"
	newNetworkSnapshot := &NetworkIfSnapshot{
		Timestamp: time.Now(),
		PerIf:     make(map[string]NetworkCounters),
	}

	parts := reParts.Split(ipLink, -1)
	if len(parts) > 0 {
		parts = parts[1:]
	}

	for _, iface := range parts {
		m := reStats.FindStringSubmatch(iface)
		if m == nil {
			continue
		}
		name, RXB, RXP, TXB, TXP := m[1], m[2], m[3], m[4], m[5]

		// skip docker/veth/bridge
		if strings.HasPrefix(name, "br-") || strings.HasPrefix(name, "docker") || strings.HasPrefix(name, "veth") {
			continue
		}

		if inet, exists := devices[name]; exists && inet != "" {
			newNetworkSnapshot.PerIf[name] = NetworkCounters{
				RecvBytes:    parseUint64(RXB),
				TransBytes:   parseUint64(TXB),
				RecvPackets:  parseUint64(RXP),
				TransPackets: parseUint64(TXP),
			}
		}
		// filter: skip lo, check regex selection
		// if regexp.MustCompile(sel).MatchString(name) {
		// 	//TODO: come back here to understand this logic, seems like we are only adding interfaces that have an IP address, but what about the others? maybe we want to add them with empty IP?
		// 	newNetworkSnapshot.PerIf[name] = NetworkCounters{
		// 		RecvBytes:    parseUint64(RXB),
		// 		TransBytes:   parseUint64(TXB),
		// 		RecvPackets:  parseUint64(RXP),
		// 		TransPackets: parseUint64(TXP),
		// 	}
		// } else {
		// 	if inet := devices[name]; inet != "" {
		// 		newNetworkSnapshot.PerIf[name] = NetworkCounters{
		// 			RecvBytes:    parseUint64(RXB),
		// 			TransBytes:   parseUint64(TXB),
		// 			RecvPackets:  parseUint64(RXP),
		// 			TransPackets: parseUint64(TXP),
		// 		}
		// 	}
		// }

	}
	return newNetworkSnapshot
}

func parseUint64(s string) uint64 {
	var value uint64
	value, err := strconv.ParseUint(s, 10, 64)
	if err != nil {
		return 0
	}
	return value
}
