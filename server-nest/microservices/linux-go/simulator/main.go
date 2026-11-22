package main

import (
	"context"
	"crypto/tls"
	"encoding/json"
	"flag"
	"fmt"
	pb "linux-go/linux-grpc"
	"math"
	"math/rand"
	"os"
	"os/signal"
	"sync"
	"sync/atomic"
	"syscall"
	"time"

	"google.golang.org/grpc"
	"google.golang.org/grpc/credentials"
	"google.golang.org/grpc/credentials/insecure"
	"google.golang.org/protobuf/types/known/timestamppb"
)

var (
	target     = flag.String("target", "localhost:8164", "gRPC server address")
	agents     = flag.Int("agents", 15000, "Number of simulated agents")
	useTLS     = flag.Bool("tls", false, "Use TLS connection")
	skipVerify = flag.Bool("skip-verify", true, "Skip TLS certificate verification")
	rampUp     = flag.Duration("ramp-up", 60*time.Second, "Time to ramp up all agents (spread connections)")
	interval   = flag.Duration("interval", 60*time.Second, "Metric send interval per agent")
	batchSize  = flag.Int("batch-size", 5, "Number of samples per metric batch (agent buffers this many before sending)")
	fsItems    = flag.Int("fs-items", 3, "Number of filesystem items per agent")
	lanItems   = flag.Int("lan-items", 2, "Number of LAN interfaces per agent")
	procItems  = flag.Int("proc-items", 5, "Number of processes per agent")
	conns      = flag.Int("connections", 50, "Number of shared gRPC connections")
	sendArch   = flag.Bool("arch", true, "Send architecture and configuration")
	sendSyslog = flag.Bool("syslog", false, "Send syslog entries")
	verbose    = flag.Bool("v", false, "Verbose logging per agent")
)

// stats tracks global counters for the simulator
var stats struct {
	batchesSent  atomic.Int64
	samplesSent  atomic.Int64
	errors       atomic.Int64
	activeAgents atomic.Int64
	initialized  atomic.Int64
}

func main() {
	flag.Parse()

	fmt.Println("=== Linux-Go Service Load Simulator ===")
	fmt.Printf("Target:      %s (TLS: %v)\n", *target, *useTLS)
	fmt.Printf("Agents:      %d\n", *agents)
	fmt.Printf("Connections: %d (shared)\n", *conns)
	fmt.Printf("Ramp-up:     %s\n", *rampUp)
	fmt.Printf("Interval:    %s\n", *interval)
	fmt.Printf("Batch size:  %d samples\n", *batchSize)
	fmt.Printf("Per agent:   %d fs, %d lan, %d processes\n", *fsItems, *lanItems, *procItems)
	fmt.Println()

	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	// Handle graceful shutdown
	sigCh := make(chan os.Signal, 1)
	signal.Notify(sigCh, syscall.SIGINT, syscall.SIGTERM)
	go func() {
		<-sigCh
		fmt.Println("\nShutting down...")
		cancel()
	}()

	// Create shared gRPC connections
	connections := make([]pb.LinuxServiceClient, *conns)
	for i := 0; i < *conns; i++ {
		conn, err := dialGRPC(*target, *useTLS, *skipVerify)
		if err != nil {
			fmt.Fprintf(os.Stderr, "Failed to connect (#%d): %v\n", i, err)
			os.Exit(1)
		}
		defer conn.Close()
		connections[i] = pb.NewLinuxServiceClient(conn)
	}
	fmt.Printf("Established %d gRPC connections\n", *conns)

	// Launch agents with ramp-up
	var wg sync.WaitGroup
	rampDelay := *rampUp / time.Duration(*agents)

	for i := 0; i < *agents; i++ {
		wg.Add(1)
		agentID := fmt.Sprintf("sim-agent-%05d", i)
		client := connections[i%*conns]

		go func(id string, cl pb.LinuxServiceClient, idx int) {
			defer wg.Done()
			runAgent(ctx, id, cl, idx)
		}(agentID, client, i)

		// Stagger agent starts across ramp-up window
		if i > 0 && i%500 == 0 {
			fmt.Printf("  Launched %d/%d agents...\n", i, *agents)
		}

		select {
		case <-ctx.Done():
			return
		case <-time.After(rampDelay):
		}
	}
	fmt.Printf("All %d agents launched\n\n", *agents)

	// Stats reporter
	go reportStats(ctx)

	wg.Wait()
	fmt.Println("Simulator stopped.")
}

func dialGRPC(target string, useTLS, skipVerify bool) (*grpc.ClientConn, error) {
	var opts []grpc.DialOption
	if useTLS {
		opts = append(opts, grpc.WithTransportCredentials(credentials.NewTLS(&tls.Config{
			InsecureSkipVerify: skipVerify,
		})))
	} else {
		opts = append(opts, grpc.WithTransportCredentials(insecure.NewCredentials()))
	}
	opts = append(opts, grpc.WithDefaultCallOptions(grpc.MaxCallSendMsgSize(64*1024*1024)))
	return grpc.NewClient(target, opts...)
}

func reportStats(ctx context.Context) {
	ticker := time.NewTicker(5 * time.Second)
	defer ticker.Stop()

	var lastBatches, lastSamples int64
	lastTime := time.Now()

	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			now := time.Now()
			elapsed := now.Sub(lastTime).Seconds()

			batches := stats.batchesSent.Load()
			samples := stats.samplesSent.Load()
			errors := stats.errors.Load()
			active := stats.activeAgents.Load()
			inited := stats.initialized.Load()

			batchRate := float64(batches-lastBatches) / elapsed
			sampleRate := float64(samples-lastSamples) / elapsed

			fmt.Printf("[%s] agents: %d/%d init | batches: %d (%.0f/s) | samples: %d (%.0f/s) | errors: %d\n",
				now.Format("15:04:05"),
				inited, active,
				batches, batchRate,
				samples, sampleRate,
				errors,
			)

			lastBatches = batches
			lastSamples = samples
			lastTime = now
		}
	}
}

// runAgent simulates a single agent lifecycle
func runAgent(ctx context.Context, agentID string, client pb.LinuxServiceClient, index int) {
	stats.activeAgents.Add(1)
	defer stats.activeAgents.Add(-1)

	// Step 1: Initialize
	initResp, err := client.Initialize(ctx, &pb.InitializeRequest{AgentId: agentID})
	if err != nil {
		if ctx.Err() != nil {
			return
		}
		stats.errors.Add(1)
		if *verbose {
			fmt.Printf("[%s] Initialize failed: %v\n", agentID, err)
		}
		return
	}
	stats.initialized.Add(1)

	sendOffset := time.Duration(initResp.SendOffsetSeconds) * time.Second
	hostID := fmt.Sprintf("host-%05d", index)

	// Generate stable item IDs for this agent
	serverItemID := fmt.Sprintf("item-server-%05d", index)
	fsItemIDs := make([]string, *fsItems)
	fsMountPoints := []string{"/", "/boot", "/boot/efi", "/home", "/var", "/tmp", "/opt", "/srv"}
	fsLabels := []string{"/dev/sda1", "/dev/sda2", "/dev/sda3", "/dev/sdb1", "/dev/sdb2", "/dev/sdc1", "/dev/sdc2", "/dev/sdd1"}
	for i := range fsItemIDs {
		fsItemIDs[i] = fmt.Sprintf("item-fs-%05d-%d", index, i)
	}
	lanItemIDs := make([]string, *lanItems)
	for i := range lanItemIDs {
		lanItemIDs[i] = fmt.Sprintf("item-lan-%05d-%d", index, i)
	}
	procItemIDs := make([]string, *procItems)
	for i := range procItemIDs {
		procItemIDs[i] = fmt.Sprintf("item-proc-%05d-%d", index, i)
	}

	// Step 2: Send architecture and configuration (once at start)
	if *sendArch {
		archItems := buildArchitecture(serverItemID, fsItemIDs, lanItemIDs, procItemIDs, hostID)
		_, err := client.SendArchitecture(ctx, &pb.ArchitectureBatch{Items: archItems})
		if err != nil && ctx.Err() == nil {
			stats.errors.Add(1)
			if *verbose {
				fmt.Printf("[%s] SendArchitecture failed: %v\n", agentID, err)
			}
		}

		// Send full item properties matching real agent format
		props := buildItemProperties(serverItemID, hostID, agentID, index, fsItemIDs, fsMountPoints, fsLabels)
		_, err = client.SendItemProperties(ctx, props)
		if err != nil && ctx.Err() == nil {
			stats.errors.Add(1)
		}
	}

	// Step 3: Metric loop — collect every minute, send every batchSize minutes
	// Apply the server-assigned offset so agents don't all fire at once
	now := time.Now()
	nextMinute := now.Truncate(time.Minute).Add(time.Minute).Add(sendOffset)
	initialWait := time.Until(nextMinute)
	select {
	case <-ctx.Done():
		return
	case <-time.After(initialWait):
	}

	ticker := time.NewTicker(*interval)
	defer ticker.Stop()

	sampleBuffer := 0

	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			sampleBuffer++

			// Real agents buffer N samples before sending
			if sampleBuffer < *batchSize {
				continue
			}
			sampleBuffer = 0

			batch := buildMetricBatch(hostID, serverItemID, fsItemIDs, lanItemIDs, procItemIDs, *batchSize)
			_, err := client.SendMetricBatch(ctx, batch)
			if err != nil {
				if ctx.Err() != nil {
					return
				}
				stats.errors.Add(1)
				if *verbose {
					fmt.Printf("[%s] SendMetricBatch failed: %v\n", agentID, err)
				}
				continue
			}
			stats.batchesSent.Add(1)

			totalSamples := int64(len(batch.SystemSamples) + len(batch.FilesystemSamples) +
				len(batch.LanSamples) + len(batch.ProcessSamples))
			stats.samplesSent.Add(totalSamples)

			// Optionally send syslog
			if *sendSyslog {
				syslogBatch := buildSyslogBatch(serverItemID, 5)
				_, err := client.SendSysLogEntries(ctx, syslogBatch)
				if err != nil && ctx.Err() == nil {
					stats.errors.Add(1)
				}
			}
		}
	}
}

// ============================================================
// Data generators — produce realistic-looking synthetic metrics
// ============================================================

func optFloat(v float64) *float32 {
	f := float32(v)
	return &f
}

func optInt32(v int) *int32 {
	i := int32(v)
	return &i
}

func jitter(base, spread float64) float64 {
	return base + (rand.Float64()-0.5)*2*spread
}

func buildMetricBatch(hostID, serverItemID string, fsItemIDs, lanItemIDs, procItemIDs []string, numSamples int) *pb.MetricBatch {
	batch := &pb.MetricBatch{HostId: hostID}

	for s := 0; s < numSamples; s++ {
		ts := timestamppb.New(time.Now().Add(-time.Duration(numSamples-s) * time.Minute))

		// System metrics — all 45 optional fields populated
		cpuUsr := jitter(25, 15)
		cpuSys := jitter(5, 3)
		cpuWait := jitter(2, 2)
		cpuIdle := 100 - cpuUsr - cpuSys - cpuWait
		if cpuIdle < 0 {
			cpuIdle = 0
		}
		cpuUtil := 100 - cpuIdle

		memTotal := 32768.0 // MB
		memUsed := jitter(memTotal*0.75, memTotal*0.15)
		memFree := memTotal - memUsed
		memFsCache := jitter(3000, 1000)
		memUtil := memUsed / memTotal * 100

		loadAvrg := jitter(2.5, 2.0)
		logicalProcs := 12.0

		batch.SystemSamples = append(batch.SystemSamples, &pb.LinuxServerMetrics{
			Time:   ts,
			ItemId: serverItemID,

			// CPU (fields 3-7)
			CpuIdle: optInt32(int(cpuIdle)),
			CpuSys:  optInt32(int(cpuSys)),
			CpuUsr:  optInt32(int(cpuUsr)),
			CpuWait: optInt32(int(cpuWait)),
			CpuUtil: optInt32(int(cpuUtil)),

			// Network & Memory (fields 8-16)
			ReceivedBytes: optFloat(jitter(5000000, 3000000)),
			SendBytes:     optFloat(jitter(3000000, 2000000)),
			MemTotal:      optFloat(memTotal),
			Mem2:          optFloat(jitter(500, 200)),
			MemFree:       optFloat(memFree),
			Mem4:          optFloat(jitter(200, 100)),
			MemUsed:       optFloat(memUsed),
			MemFsCache:    optFloat(memFsCache),
			MemUtil:       optFloat(memUtil),

			// Process & Load (fields 17-26)
			CpuPhysical:       optFloat(6),
			Pgs1:              optFloat(jitter(50, 30)),
			Pgs2:              optFloat(jitter(40, 20)),
			Pgs3:              optFloat(jitter(10, 8)),
			Pgs4:              optFloat(jitter(5, 4)),
			LoadAvrg:          optFloat(loadAvrg),
			LogicalProcessors: optFloat(logicalProcs),
			BlockedProcesses:  optFloat(math.Max(0, jitter(1, 2))),
			BlockedRaw:        optFloat(math.Max(0, jitter(0.5, 1))),
			BlockedDirect:     optFloat(math.Max(0, jitter(0.2, 0.5))),

			// Disk I/O (fields 27-32)
			ReadIops:     optFloat(jitter(150, 100)),
			ReadData:     optFloat(jitter(5000, 3000)),
			ReadLatency:  optFloat(math.Max(0.1, jitter(1.5, 1.0))),
			WriteIops:    optFloat(jitter(80, 50)),
			WriteData:    optFloat(jitter(3000, 2000)),
			WriteLatency: optFloat(math.Max(0.1, jitter(2.0, 1.5))),

			// Additional CPU & Compression (fields 33-37)
			StCpu:      optFloat(math.Max(0, jitter(0.5, 0.5))),
			AmeCompres: optFloat(jitter(1.2, 0.3)),
			AmeDeficit: optFloat(math.Max(0, jitter(0, 50))),
			AmeRatio:   optFloat(jitter(1.5, 0.5)),
			CpuCore:    optFloat(6),

			// SAN & Processor (fields 38-40) — goes into second table
			SanReceivedBytes: optFloat(jitter(1000000, 800000)),
			SanSendBytes:     optFloat(jitter(800000, 600000)),
			PhysProcessors:   optFloat(1),

			// Cache & Performance (fields 41-47) — second table
			HitPercent:    optFloat(jitter(85, 10)),
			IohPercent:    optFloat(jitter(5, 3)),
			MissPercent:   optFloat(jitter(15, 10)),
			L2HitPercent:  optFloat(jitter(90, 8)),
			L2MissPercent: optFloat(jitter(10, 8)),
			L2MissPref:    optFloat(jitter(2, 1.5)),
			LoadAvrgPerc:  optFloat(loadAvrg / logicalProcs * 100),
		})

		// Filesystem metrics
		for _, fsID := range fsItemIDs {
			total := 500000.0
			used := jitter(total*0.6, total*0.2)
			batch.FilesystemSamples = append(batch.FilesystemSamples, &pb.FileSystemMetrics{
				Time:        ts,
				ItemId:      fsID,
				FsTotal:     optFloat(total),
				FsUsed:      optFloat(used),
				FsAvailable: optFloat(total - used),
				FsUsage:     optFloat(used / total * 100),
			})
		}

		// LAN metrics
		for _, lanID := range lanItemIDs {
			batch.LanSamples = append(batch.LanSamples, &pb.LanMetrics{
				Time:         ts,
				ItemId:       lanID,
				RecvBytes:    optFloat(jitter(2000000, 1500000)),
				TransBytes:   optFloat(jitter(1500000, 1000000)),
				RecvPackets:  optFloat(jitter(5000, 3000)),
				TransPackets: optFloat(jitter(4000, 2500)),
				LanError:     optFloat(math.Max(0, jitter(0, 2))),
			})
		}

		// Process metrics
		for _, procID := range procItemIDs {
			batch.ProcessSamples = append(batch.ProcessSamples, &pb.ProcessMetrics{
				Time:           ts,
				ItemId:         procID,
				Time_1Sec:      optFloat(jitter(0.5, 0.4)),
				TimeDifference: optFloat(jitter(60, 5)),
				Rss:            optFloat(jitter(50000, 30000)),
				Vzs:            optFloat(jitter(200000, 100000)),
			})
		}
	}

	return batch
}

func buildArchitecture(serverItemID string, fsItemIDs, lanItemIDs, procItemIDs []string, hostID string) []*pb.Architecture {
	var items []*pb.Architecture

	// Server item — no children list; children declare their parent instead
	items = append(items, &pb.Architecture{
		ItemId:    serverItemID,
		Label:     hostID,
		ObjectId:  "linux",
		HwType:    "linux",
		Subsystem: "server",
		Parents:   []string{},
		Children:  []string{},
		AgentType: "linux-go",
	})

	// Filesystem items
	for i, fsID := range fsItemIDs {
		label := "/dev/sda"
		if i < 8 {
			label = fmt.Sprintf("/dev/sd%c", 'a'+i)
		}
		items = append(items, &pb.Architecture{
			ItemId:    fsID,
			Label:     label,
			ObjectId:  "linux",
			HwType:    "linux",
			Subsystem: "filesystem",
			Parents:   []string{serverItemID},
			Children:  []string{},
			AgentType: "linux-go",
		})
	}

	// LAN items
	for i, lanID := range lanItemIDs {
		items = append(items, &pb.Architecture{
			ItemId:    lanID,
			Label:     fmt.Sprintf("eth%d", i),
			ObjectId:  "linux",
			HwType:    "linux",
			Subsystem: "lan",
			Parents:   []string{serverItemID},
			Children:  []string{},
			AgentType: "linux-go",
		})
	}

	// Process items
	for i, procID := range procItemIDs {
		items = append(items, &pb.Architecture{
			ItemId:    procID,
			Label:     fmt.Sprintf("process-%d", i),
			ObjectId:  "linux",
			HwType:    "linux",
			Subsystem: "job",
			Parents:   []string{serverItemID},
			Children:  []string{},
			AgentType: "linux-go",
		})
	}

	return items
}

func buildItemProperties(serverItemID, hostID, agentID string, index int, fsItemIDs []string, fsMountPoints, fsLabels []string) *pb.ItemPropertyObject {
	ipAddr := fmt.Sprintf("10.%d.%d.%d", (index/65536)%256, (index/256)%256, index%256)
	macAddr := fmt.Sprintf("%02x:%02x:%02x:%02x:%02x:%02x", 0x08, 0x3a, (index>>16)&0xff, (index>>8)&0xff, index&0xff, 0x01)

	// Build FS JSON matching real agent format: {"0": {"mounted_on": "/dev", "label": "udev", ...}, ...}
	fsMap := make(map[string]map[string]string)
	for i, fsID := range fsItemIDs {
		mountPoint := "/"
		if i < len(fsMountPoints) {
			mountPoint = fsMountPoints[i]
		}
		label := "/dev/sda1"
		if i < len(fsLabels) {
			label = fsLabels[i]
		}
		total := fmt.Sprintf("%.2f", 231.76+float64(i)*50)
		used := fmt.Sprintf("%.2f", 74.43+float64(i)*10)
		avail := fmt.Sprintf("%.2f", 145.49+float64(i)*40)
		usage := fmt.Sprintf("%d", 34+i*5)
		_ = fsID // fsMap is indexed by position, not item ID
		fsMap[fmt.Sprintf("%d", i)] = map[string]string{
			"mounted_on": mountPoint,
			"label":      label,
			"total":      total,
			"used":       used,
			"available":  avail,
			"usage":      usage,
		}
	}
	fsJSON, _ := json.Marshal(fsMap)

	// Build disk_table JSON
	diskTable := map[string]map[string]interface{}{
		"0": {
			"disk_space": 256060514304,
			"path_disk":  "sda",
		},
	}
	diskTableJSON, _ := json.Marshal(diskTable)

	// Build volgroup JSON
	volgroup := map[string]map[string]interface{}{
		fmt.Sprintf("%s-vg", hostID): {
			"logical_volume": []string{"root", "swap_1"},
			"disks":          []string{},
			"disk-lun_id":    map[string]string{},
			"filesystems":    []string{"/", "[SWAP]"},
			"lun_id":         []string{},
		},
	}
	volgroupJSON, _ := json.Marshal(volgroup)

	memTotalBytes := int64(32768) * 1024 * 1024 // 32 GB

	return &pb.ItemPropertyObject{
		Items: map[string]*pb.PropertyMap{
			serverItemID: {
				Properties: map[string]string{
					"hostname":              hostID,
					"ip_address":            ipAddr,
					"mac_address":           macAddr,
					"architecture":          "x86_64",
					"linux_distro":          "Debian GNU/Linux 12 (bookworm)",
					"model_name":            "AMD Ryzen 5 PRO 4650GE with Radeon Graphics",
					"sockets":               "1",
					"cores_per_socket":      "6",
					"threads_per_core":      "2",
					"cpu_count":             "12",
					"cpu_mhz":               "4001.83",
					"mem_total":             fmt.Sprintf("%d", memTotalBytes),
					"memory_total_kb":       fmt.Sprintf("%d", memTotalBytes+315392),
					"disk_space":            "256060514304",
					"disk-total":            "1775649540",
					"disk_table":            string(diskTableJSON),
					"uptime":                fmt.Sprintf("0d %dh %dm %ds", rand.Intn(720), rand.Intn(60), rand.Intn(60)),
					"pgs":                   fmt.Sprintf("%.2f", jitter(0.13, 0.05)),
					"FS":                    string(fsJSON),
					"linux_volgroup_list":   string(volgroupJSON),
					"selfmonitoring":        "no",
					"isBetterAndFunctional": "yes",
					"version":               "0.9.0-go",
				},
			},
		},
	}
}

func buildSyslogBatch(itemID string, count int) *pb.SysLogEntryBatch {
	levels := []string{"info", "warn", "error", "debug"}
	batch := &pb.SysLogEntryBatch{}
	now := time.Now().Unix()

	for i := 0; i < count; i++ {
		batch.Entries = append(batch.Entries, &pb.SysLogEntry{
			Timestamp: now - int64(count-i),
			ItemId:    itemID,
			Level:     levels[rand.Intn(len(levels))],
			Message:   fmt.Sprintf("Simulated log entry #%d from %s", i, itemID),
		})
	}
	return batch
}
