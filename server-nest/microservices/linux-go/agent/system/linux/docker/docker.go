package docker

import (
	"bufio"
	"context"
	"crypto/md5"
	"encoding/json"
	"fmt"
	"myagent/model"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"
)

const cgroupRoot = "/sys/fs/cgroup"

// ContainerSummary is returned by GET /containers/json
type ContainerSummary struct {
	Id         string           `json:"Id"`
	Names      []string         `json:"Names"`
	Image      string           `json:"Image"`
	Created    int64            `json:"Created"`
	State      string           `json:"State"`
	Status     string           `json:"Status"`
	SizeRw     int64            `json:"SizeRw"`
	SizeRootFs int64            `json:"SizeRootFs"`
	Mounts     []ContainerMount `json:"Mounts"`
}

type ContainerMount struct {
	Type   string `json:"Type"`
	Name   string `json:"Name"`
	Source string `json:"Source"`
}

type MemoryStats struct {
	Usage int64            `json:"usage"`
	Limit int64            `json:"limit"`
	Stats map[string]int64 `json:"stats"`
}

type CPUUsage struct {
	TotalUsage int64 `json:"total_usage"`
}

type CPUStats struct {
	CPUUsage       CPUUsage `json:"cpu_usage"`
	SystemCPUUsage int64    `json:"system_cpu_usage"`
	OnlineCPUs     int      `json:"online_cpus"`
}

type BlkioEntry struct {
	Major int64  `json:"major"`
	Minor int64  `json:"minor"`
	Op    string `json:"op"`
	Value int64  `json:"value"`
}

type BlkioStats struct {
	IoServiceBytesRecursive []BlkioEntry `json:"io_service_bytes_recursive"`
	IoServicedRecursive     []BlkioEntry `json:"io_serviced_recursive"`
}

type NetworkStats struct {
	RxBytes int64 `json:"rx_bytes"`
	TxBytes int64 `json:"tx_bytes"`
}

// ContainerStats is returned by GET /containers/{id}/stats?stream=false
type ContainerStats struct {
	MemoryStats MemoryStats             `json:"memory_stats"`
	CPUStats    CPUStats                `json:"cpu_stats"`
	BlkioStats  BlkioStats              `json:"blkio_stats"`
	Networks    map[string]NetworkStats `json:"networks"`
}

// ContainerInspect is the subset of GET /containers/{id}/json we need to locate
// a container's cgroup.
type ContainerInspect struct {
	State struct {
		Pid int `json:"Pid"`
	} `json:"State"`
}

type VolumeUsageData struct {
	Size     int64 `json:"Size"`
	RefCount int   `json:"RefCount"`
}

type Volume struct {
	Name       string           `json:"Name"`
	Driver     string           `json:"Driver"`
	Mountpoint string           `json:"Mountpoint"`
	UsageData  *VolumeUsageData `json:"UsageData"`
}

// VolumeListResponse is returned by GET /volumes
type VolumeListResponse struct {
	Volumes  []Volume `json:"Volumes"`
	Warnings []string `json:"Warnings"`
}

// SystemDFResponse is returned by GET /system/df. Unlike GET /volumes, this
// endpoint computes and populates UsageData (volume size) for every volume.
type SystemDFResponse struct {
	Volumes []Volume `json:"Volumes"`
}

// dockerClient communicates with the Docker daemon over a Unix socket.
type dockerClient struct {
	httpClient *http.Client
}

func newDockerClient(socketPath string) *dockerClient {
	transport := &http.Transport{
		DialContext: func(_ context.Context, _, _ string) (net.Conn, error) {
			return net.DialTimeout("unix", socketPath, 10*time.Second)
		},
	}
	return &dockerClient{
		httpClient: &http.Client{
			Transport: transport,
			Timeout:   30 * time.Second,
		},
	}
}

func (d *dockerClient) get(path string, v interface{}) error {
	resp, err := d.httpClient.Get("http://localhost" + path)
	if err != nil {
		return fmt.Errorf("GET %s failed: %w", path, err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("GET %s returned status %d", path, resp.StatusCode)
	}
	return json.NewDecoder(resp.Body).Decode(v)
}

func (d *dockerClient) listContainers() ([]ContainerSummary, error) {
	var containers []ContainerSummary
	err := d.get("/containers/json?all=true&size=true", &containers)
	return containers, err
}

func (d *dockerClient) getContainerStats(id string) (*ContainerStats, error) {
	var stats ContainerStats
	err := d.get("/containers/"+id+"/stats?stream=false", &stats)
	return &stats, err
}

func (d *dockerClient) getContainerPid(id string) (int, error) {
	var resp ContainerInspect
	if err := d.get("/containers/"+id+"/json", &resp); err != nil {
		return 0, err
	}
	if resp.State.Pid == 0 {
		return 0, fmt.Errorf("container %s reports no PID", id)
	}
	return resp.State.Pid, nil
}

func (d *dockerClient) listVolumes() (*VolumeListResponse, error) {
	var resp VolumeListResponse
	err := d.get("/volumes", &resp)
	return &resp, err
}

// getVolumeSizes returns a map of volume name to size in bytes, sourced from
// GET /system/df. GET /volumes leaves UsageData nil, so this is the only way
// to obtain per-volume size.
func (d *dockerClient) getVolumeSizes() (map[string]int64, error) {
	var resp SystemDFResponse
	if err := d.get("/system/df", &resp); err != nil {
		return nil, err
	}
	sizes := make(map[string]int64, len(resp.Volumes))
	for _, vol := range resp.Volumes {
		if vol.UsageData != nil && vol.UsageData.Size >= 0 {
			sizes[vol.Name] = vol.UsageData.Size
		}
	}
	return sizes, nil
}

func (d *dockerClient) GetHostArch() model.Architecture {

	hostname := os.Getenv("HOST_HOSTNAME")
	if hostname == "" {
		var err error
		hostname, err = os.Hostname()
		if err != nil {
			hostname = "Others"
		}
	}

	hash := md5.Sum([]byte("docker-" + hostname))
	arch := model.NewBasicArchitecture(
		fmt.Sprintf("%x", hash),
		hostname,
		"docker",
		"host",
		"linux",
	)
	return arch
}

// ioStatEntry holds the counters of one device from a cgroup v2 io.stat line,
// keyed elsewhere by "MAJ:MIN".
type ioStatEntry struct {
	rbytes int64
	wbytes int64
	rios   int64
	wios   int64
}

func cgroupV2() bool {
	_, err := os.Stat(filepath.Join(cgroupRoot, "cgroup.controllers"))
	return err == nil
}

func (c *DockerContainerCollector) containerIOStat(id string) map[string]ioStatEntry {
	path, cached := c.cgroupPaths[id]
	if !cached {
		var err error
		path, err = c.resolveCgroupPath(id)
		if err != nil {
			c.log.Error("Failed to resolve cgroup path for container %s: %v", id, err)
			return nil
		}
		c.cgroupPaths[id] = path
		c.log.Debug("Resolved cgroup path for container %s: %s", id, path)
	}

	// io.stat is hierarchical – the io controller propagates each cgroup's
	// delta up to its parent via rstat – so this single read already covers
	// any cgroups the container nests underneath itself.
	entries, err := readIOStat(filepath.Join(path, "io.stat"))
	if err != nil {
		c.log.Error("Failed to read io.stat under %s: %v", path, err)
		// The container may have been recreated under a different path; drop
		// the cache entry so the next cycle resolves it again.
		delete(c.cgroupPaths, id)
		return nil
	}
	return entries
}

func (c *DockerContainerCollector) resolveCgroupPath(id string) (string, error) {
	candidates := []string{
		// systemd driver (dockerd running as a system service)
		filepath.Join(cgroupRoot, "system.slice", "docker-"+id+".scope"),
		// cgroupfs driver
		filepath.Join(cgroupRoot, "docker", id),
	}
	for _, dir := range candidates {
		if _, err := os.Stat(filepath.Join(dir, "io.stat")); err == nil {
			return dir, nil
		}
	}

	pid, err := c.client.getContainerPid(id)
	if err != nil {
		return "", fmt.Errorf("failed to look up PID: %w", err)
	}
	return cgroupPathFromProc(pid)
}

// cgroupPathFromProc maps a PID to its absolute cgroup v2 directory.
func cgroupPathFromProc(pid int) (string, error) {
	procPath := fmt.Sprintf("/proc/%d/cgroup", pid)
	data, err := os.ReadFile(procPath)
	if err != nil {
		return "", fmt.Errorf("failed to read %s: %w", procPath, err)
	}
	for _, line := range strings.Split(string(data), "\n") {
		// The unified hierarchy is always the "0::<path>" entry.
		if rel, ok := strings.CutPrefix(strings.TrimSpace(line), "0::"); ok {
			return filepath.Join(cgroupRoot, rel), nil
		}
	}
	return "", fmt.Errorf("no cgroup v2 entry in %s", procPath)
}

// 8:0 rbytes=1095127040 wbytes=1067982848 rios=25123 wios=48221 dbytes=0 dios=0
func readIOStat(path string) (map[string]ioStatEntry, error) {
	file, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer file.Close()

	entries := make(map[string]ioStatEntry)
	scanner := bufio.NewScanner(file)
	for scanner.Scan() {
		fields := strings.Fields(scanner.Text())
		if len(fields) < 2 {
			continue
		}
		var entry ioStatEntry
		for _, field := range fields[1:] {
			key, rawValue, ok := strings.Cut(field, "=")
			if !ok {
				continue
			}
			value, err := strconv.ParseInt(rawValue, 10, 64)
			if err != nil {
				continue
			}
			switch key {
			case "rbytes":
				entry.rbytes = value
			case "wbytes":
				entry.wbytes = value
			case "rios":
				entry.rios = value
			case "wios":
				entry.wios = value
			}
		}
		entries[fields[0]] = entry
	}
	if err := scanner.Err(); err != nil {
		return nil, fmt.Errorf("failed to read %s: %w", path, err)
	}
	return entries, nil
}

// volumeID generates a stable, host-scoped identifier for a named Docker volume.
// Both the container and volume collectors call this so that container→volume
// parent/child links resolve to the same UUID.
func volumeID(hostUUID, volumeName string) string {
	hash := md5.Sum([]byte(hostUUID + ".dockervol." + volumeName))
	return fmt.Sprintf("%x", hash)
}
