package docker

import (
	"context"
	"crypto/md5"
	"encoding/json"
	"fmt"
	"myagent/model"
	"net"
	"net/http"
	"os"
	"time"
)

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

// volumeID generates a stable, host-scoped identifier for a named Docker volume.
// Both the container and volume collectors call this so that container→volume
// parent/child links resolve to the same UUID.
func volumeID(hostUUID, volumeName string) string {
	hash := md5.Sum([]byte(hostUUID + ".dockervol." + volumeName))
	return fmt.Sprintf("%x", hash)
}
