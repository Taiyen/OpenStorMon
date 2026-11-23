package builders

import (
	"fmt"
	"myagent/logger"
	"myagent/model"
	"myagent/system/linux"
	"myagent/system/linux/docker"
	"myagent/system/linux/zfs"
	"time"

	"google.golang.org/protobuf/types/known/timestamppb"

	pb "linux-go/linux-grpc"
)

func stringPtrOrNil(s string) *string {
	if s == "" {
		return nil
	}
	return &s
}

// TODO: use just the fucking pb.Architecture in the stupid model package
func ArchitectureToProtoArchBatch(archs []model.Architecture) *pb.ArchitectureBatch {
	batch := &pb.ArchitectureBatch{
		Items: make([]*pb.Architecture, 0),
	}
	log := logger.GetLogger("overview")
	for _, arch := range archs {
		log.Debug("Architecture itemId=%s label=%s hwType=%s subsystem=%s parents=%v children=%v",
			arch.GetItemID(), arch.GetLabel(), arch.GetHWType(), arch.GetSubsystem(), arch.GetParents(), arch.GetChildren())
		item := &pb.Architecture{
			ItemId:       arch.GetItemID(),
			Label:        arch.GetLabel(),
			HwType:       arch.GetHWType(),
			ObjectId:     arch.GetObjectID(),
			Subsystem:    arch.GetSubsystem(),
			Parents:      arch.GetParents(),
			Children:     arch.GetChildren(),
			AgentMapping: stringPtrOrNil(arch.GetAgentMapping()),
			Wwn:          stringPtrOrNil(arch.GetWWN()),
			Wwns:         arch.GetWWNs(),
			TargetWwn:    stringPtrOrNil(arch.GetTargetWWN()),
			TargetWwns:   arch.GetTargetWWNs(),
			AgentType:    arch.GetAgentType(),
			Interfaces:   ArchItemInterfacesToProtoInterfaces(arch.GetInterfaces()),
		}

		batch.Items = append(batch.Items, item)
	}

	return batch
}

func ArchItemInterfacesToProtoInterfaces(interfaces []model.ArchItemInterface) []*pb.ArchItemInterface {
	protoInterfaces := make([]*pb.ArchItemInterface, len(interfaces))
	for i, iface := range interfaces {
		protoInterfaces[i] = &pb.ArchItemInterface{
			ItemId:          iface.ItemId,
			InterfaceName:   iface.InterfaceName,
			InterfaceItemId: &iface.InterfaceItemId,
			Mac:             iface.Mac,
			Ips:             iface.IPs,
		}
	}
	return protoInterfaces
}

func ConfCollectionToProtoConfBatch(confs model.ConfigurationMetricsCollection) *pb.ItemPropertyObject {
	batch := &pb.ItemPropertyObject{
		Items: make(map[string]*pb.PropertyMap),
	}

	log := logger.GetLogger("overview")

	for key, values := range confs {
		log.Debug("Configuration itemId=%s properties=%v", key, values)
		for propName, value := range values {
			if batch.Items[key] == nil {
				batch.Items[key] = &pb.PropertyMap{
					Properties: make(map[string]string),
				}
			}
			batch.Items[key].Properties[propName] = value
		}
	}

	return batch
}

func ProcessSnapshotsToProtoBatch(snaps []model.ProcessSnapshot) *pb.ProcessSnapshotBatch {
	batch := &pb.ProcessSnapshotBatch{
		Snapshots: make([]*pb.ProcessSnapshot, len(snaps)),
	}
	for i, s := range snaps {
		procs := make([]*pb.ProcessInfo, len(s.Processes))
		for j, p := range s.Processes {
			procs[j] = &pb.ProcessInfo{
				Pid:     int32(p.Pid),
				Ppid:    int32(p.Ppid),
				User:    p.User,
				Cpu:     p.Cpu,
				Mem:     p.Mem,
				Vsz:     p.Vsz,
				Rss:     p.Rss,
				Tty:     p.Tty,
				Stat:    p.Stat,
				Start:   p.Start,
				Time:    p.Time,
				Command: p.Command,
			}
		}
		batch.Snapshots[i] = &pb.ProcessSnapshot{
			ItemId:    s.ItemId,
			Timestamp: s.Timestamp,
			Reason:    s.Reason,
			Processes: procs,
		}
	}
	return batch
}

func SysLogEntriesToProtoSysLogBatch(sysLogs []model.SyslogEntry) *pb.SysLogEntryBatch {
	batch := &pb.SysLogEntryBatch{
		Entries: make([]*pb.SysLogEntry, len(sysLogs)),
	}
	for i, entry := range sysLogs {
		batch.Entries[i] = &pb.SysLogEntry{
			ItemId:    entry.ItemId,
			Timestamp: entry.Timestamp,
			Level:     entry.Level,
			Message:   entry.Message,
		}
	}
	return batch
}

type EntityBatchHandler interface {
	Handle(
		batch *pb.MetricBatch,
		uuid string,
		ts time.Time,
		metrics *model.MetricSet,
	)
}

func setFloat(
	metrics *model.MetricSet,
	key string,
	dst **float32,
) {
	if val, ok := (*metrics)[key]; ok {
		v := float32(val.GetFloatValue())
		*dst = &v
	}
}

func setInt32(
	metrics *model.MetricSet,
	key string,
	dst **int32,
) {
	if val, ok := (*metrics)[key]; ok {
		v := int32(val.GetIntValue())
		*dst = &v
	}
}

type LinuxServerHandler struct{}

func (h LinuxServerHandler) Handle(
	batch *pb.MetricBatch,
	uuid string,
	ts time.Time,
	metrics *model.MetricSet,
) {
	msg := &pb.LinuxServerMetrics{
		ItemId: uuid,
		Time:   timestamppb.New(ts),
	}

	applySystemMetrics(msg, metrics)
	batch.SystemSamples = append(batch.SystemSamples, msg)
}

type LinuxProcessHandler struct{}

func (h LinuxProcessHandler) Handle(
	batch *pb.MetricBatch,
	uuid string,
	ts time.Time,
	metrics *model.MetricSet,
) {
	msg := &pb.ProcessMetrics{
		ItemId: uuid,
		Time:   timestamppb.New(ts),
	}

	applyProcessMetrics(msg, metrics)
	batch.ProcessSamples = append(batch.ProcessSamples, msg)
}

type LinuxLanHandler struct{}

func (h LinuxLanHandler) Handle(
	batch *pb.MetricBatch,
	uuid string,
	ts time.Time,
	metrics *model.MetricSet,
) {
	msg := &pb.LanMetrics{
		ItemId: uuid,
		Time:   timestamppb.New(ts),
	}

	applyLanMetrics(msg, metrics)
	batch.LanSamples = append(batch.LanSamples, msg)
}

type LinuxFileSystemHandler struct{}

func (h LinuxFileSystemHandler) Handle(
	batch *pb.MetricBatch,
	uuid string,
	ts time.Time,
	metrics *model.MetricSet,
) {
	msg := &pb.FileSystemMetrics{
		ItemId: uuid,
		Time:   timestamppb.New(ts),
	}

	applyFileSystemMetrics(msg, metrics)
	batch.FilesystemSamples = append(batch.FilesystemSamples, msg)
}

type LinuxPagingDeviceHandler struct{}

func (h LinuxPagingDeviceHandler) Handle(
	batch *pb.MetricBatch,
	uuid string,
	ts time.Time,
	metrics *model.MetricSet,
) {
	msg := &pb.PagingDeviceMetrics{
		ItemId: uuid,
		Time:   timestamppb.New(ts),
	}

	applyPagingDeviceMetrics(msg, metrics)
	batch.PgsDeviceSamples = append(batch.PgsDeviceSamples, msg)
}

type LinuxNfsIostatHandler struct{}

func (h LinuxNfsIostatHandler) Handle(
	batch *pb.MetricBatch,
	uuid string,
	ts time.Time,
	metrics *model.MetricSet,
) {
	msg := &pb.NfsIostatMetrics{
		ItemId: uuid,
		Time:   timestamppb.New(ts),
	}

	applyNfsMetrics(msg, metrics)
	batch.NfsSamples = append(batch.NfsSamples, msg)
}

type LinuxSeaHandler struct{}

func (h LinuxSeaHandler) Handle(
	batch *pb.MetricBatch,
	uuid string,
	ts time.Time,
	metrics *model.MetricSet,
) {
	msg := &pb.SeaMetrics{
		ItemId: uuid,
		Time:   timestamppb.New(ts),
	}

	applySeaMetrics(msg, metrics)
	batch.SeaSamples = append(batch.SeaSamples, msg)
}

type LinuxSanHandler struct{}

func (h LinuxSanHandler) Handle(
	batch *pb.MetricBatch,
	uuid string,
	ts time.Time,
	metrics *model.MetricSet,
) {
	msg := &pb.SanMetrics{
		ItemId: uuid,
		Time:   timestamppb.New(ts),
	}

	applySanMetrics(msg, metrics)
	batch.SanSamples = append(batch.SanSamples, msg)
}

type NvidiaGpuHandler struct{}

func (h NvidiaGpuHandler) Handle(
	batch *pb.MetricBatch,
	uuid string,
	ts time.Time,
	metrics *model.MetricSet,
) {
	msg := &pb.GpuMetrics{
		ItemId: uuid,
		Time:   timestamppb.New(ts),
	}

	applyGpuMetrics(msg, metrics)
	batch.GpuSamples = append(batch.GpuSamples, msg)
}

type LinuxDockerContainerHandler struct{}

func (h LinuxDockerContainerHandler) Handle(
	batch *pb.MetricBatch,
	uuid string,
	ts time.Time,
	metrics *model.MetricSet,
) {
	msg := &pb.DockerContainerMetrics{
		ItemId: uuid,
		Time:   timestamppb.New(ts),
	}

	applyDockerContainerMetrics(msg, metrics)
	batch.DockerContainerSamples = append(batch.DockerContainerSamples, msg)
}

type LinuxZFSPoolHandler struct{}

func (h LinuxZFSPoolHandler) Handle(
	batch *pb.MetricBatch,
	uuid string,
	ts time.Time,
	metrics *model.MetricSet,
) {
	msg := &pb.ZfsPoolMetrics{
		ItemId: uuid,
		Time:   timestamppb.New(ts),
	}

	applyZfsPoolMetrics(msg, metrics)
	batch.ZfsPoolSamples = append(batch.ZfsPoolSamples, msg)
}

type LinuxZFSVolumeHandler struct{}

func (h LinuxZFSVolumeHandler) Handle(
	batch *pb.MetricBatch,
	uuid string,
	ts time.Time,
	metrics *model.MetricSet,
) {
	msg := &pb.ZfsVolumeMetrics{
		ItemId: uuid,
		Time:   timestamppb.New(ts),
	}

	applyZfsVolumeMetrics(msg, metrics)
	batch.ZfsVolumeSamples = append(batch.ZfsVolumeSamples, msg)
}

type LinuxZFSDiskHandler struct{}

func (h LinuxZFSDiskHandler) Handle(
	batch *pb.MetricBatch,
	uuid string,
	ts time.Time,
	metrics *model.MetricSet,
) {
	msg := &pb.ZfsDiskMetrics{
		ItemId: uuid,
		Time:   timestamppb.New(ts),
	}

	applyZfsDiskMetrics(msg, metrics)
	batch.ZfsDiskSamples = append(batch.ZfsDiskSamples, msg)
}

type LinuxDockerVolumeHandler struct{}

func (h LinuxDockerVolumeHandler) Handle(
	batch *pb.MetricBatch,
	uuid string,
	ts time.Time,
	metrics *model.MetricSet,
) {
	msg := &pb.DockerVolumeMetrics{
		ItemId: uuid,
		Time:   timestamppb.New(ts),
	}

	applyDockerVolumeMetrics(msg, metrics)
	batch.DockerVolumeSamples = append(batch.DockerVolumeSamples, msg)
}

var entityHandlers = map[model.EntityType]EntityBatchHandler{
	model.EntityType(linux.EntityServer):           LinuxServerHandler{},
	model.EntityType(linux.EntityProcess):          LinuxProcessHandler{},
	model.EntityType(linux.EntityLAN):              LinuxLanHandler{},
	model.EntityType(linux.EntityFS):               LinuxFileSystemHandler{},
	model.EntityType(linux.EntityGPU):              NvidiaGpuHandler{},
	model.EntityType(linux.EntityNFS):              LinuxNfsIostatHandler{},
	model.EntityType(linux.EntityPgsDevice):        LinuxPagingDeviceHandler{},
	model.EntityType(linux.EntitySEA):              LinuxSeaHandler{},
	model.EntityType(linux.EntitySAN):              LinuxSanHandler{},
	model.EntityType(docker.EntityDockerContainer): LinuxDockerContainerHandler{},
	model.EntityType(docker.EntityDockerVolume):    LinuxDockerVolumeHandler{},
	model.EntityType(zfs.EntityZFSPool):            LinuxZFSPoolHandler{},
	model.EntityType(zfs.EntityZFSVolume):          LinuxZFSVolumeHandler{},
	model.EntityType(zfs.EntityZFSDisk):            LinuxZFSDiskHandler{},
}

func BuildLinuxSystemMetricBatches(
	hostID string,
	tsCollection []model.TimestampedMetricsCollection,
) (*pb.MetricBatch, error) {

	batch := &pb.MetricBatch{
		HostId: hostID,
	}

	log := logger.GetLogger("overview")

	for _, collection := range tsCollection {
		for eType, metricsCollection := range collection.Metrics {
			for uuid, entityMetrics := range metricsCollection {
				log.Debug("Metrics [%s] uuid=%s type=%s: %v", hostID, uuid, eType, entityMetrics)
				if handler, ok := entityHandlers[eType]; ok {
					handler.Handle(batch, uuid, time.Unix(collection.Timestamp, 0), &entityMetrics)
				} else {
					fmt.Println("Unknown entity type:", eType)
				}
			}
		}
	}
	return batch, nil
}

func applySystemMetrics(msg *pb.LinuxServerMetrics, metrics *model.MetricSet) {
	// CPU (int32)
	setInt32(metrics, "cpu_idle", &msg.CpuIdle)
	setInt32(metrics, "cpu_sys", &msg.CpuSys)
	setInt32(metrics, "cpu_usr", &msg.CpuUsr)
	setInt32(metrics, "cpu_wait", &msg.CpuWait)
	setInt32(metrics, "cpu_util", &msg.CpuUtil)

	// Network & memory
	setFloat(metrics, "received_bytes", &msg.ReceivedBytes)
	setFloat(metrics, "send_bytes", &msg.SendBytes)
	setFloat(metrics, "mem_total", &msg.MemTotal)
	setFloat(metrics, "mem2", &msg.Mem2)
	setFloat(metrics, "mem_free", &msg.MemFree)
	setFloat(metrics, "mem4", &msg.Mem4)
	setFloat(metrics, "mem_used", &msg.MemUsed)
	setFloat(metrics, "mem_fs_cache", &msg.MemFsCache)
	setFloat(metrics, "mem_util", &msg.MemUtil)

	// Process & load
	setFloat(metrics, "cpu_physical", &msg.CpuPhysical)
	setFloat(metrics, "pgs1", &msg.Pgs1)
	setFloat(metrics, "pgs2", &msg.Pgs2)
	setFloat(metrics, "pgs3", &msg.Pgs3)
	setFloat(metrics, "pgs4", &msg.Pgs4)
	setFloat(metrics, "load_avrg", &msg.LoadAvrg)
	setFloat(metrics, "logical_processors", &msg.LogicalProcessors)
	setFloat(metrics, "blocked_processes", &msg.BlockedProcesses)
	setFloat(metrics, "blocked_raw", &msg.BlockedRaw)
	setFloat(metrics, "blocked_direct", &msg.BlockedDirect)

	// Disk IO
	setFloat(metrics, "read_iops", &msg.ReadIops)
	setFloat(metrics, "read_data", &msg.ReadData)
	setFloat(metrics, "read_latency", &msg.ReadLatency)
	setFloat(metrics, "write_iops", &msg.WriteIops)
	setFloat(metrics, "write_data", &msg.WriteData)
	setFloat(metrics, "write_latency", &msg.WriteLatency)

	// Extra CPU
	setFloat(metrics, "st_cpu", &msg.StCpu)
	setFloat(metrics, "ame_compres", &msg.AmeCompres)
	setFloat(metrics, "ame_deficit", &msg.AmeDeficit)
	setFloat(metrics, "ame_ratio", &msg.AmeRatio)
	setFloat(metrics, "cpu_core", &msg.CpuCore)

	// SAN & cache
	setFloat(metrics, "san_received_bytes", &msg.SanReceivedBytes)
	setFloat(metrics, "san_send_bytes", &msg.SanSendBytes)
	setFloat(metrics, "phys_processors", &msg.PhysProcessors)
	setFloat(metrics, "hit_percent", &msg.HitPercent)
	setFloat(metrics, "ioh_percent", &msg.IohPercent)
	setFloat(metrics, "miss_percent", &msg.MissPercent)
	setFloat(metrics, "l2hit_percent", &msg.L2HitPercent)
	setFloat(metrics, "l2miss_percent", &msg.L2MissPercent)
	setFloat(metrics, "l2miss_pref", &msg.L2MissPref)
	setFloat(metrics, "load_avrg_perc", &msg.LoadAvrgPerc)

	// Pressure metrics
	setFloat(metrics, "psi_cpu_full", &msg.PsiCpuFull)
	setFloat(metrics, "psi_cpu_some", &msg.PsiCpuSome)
	setFloat(metrics, "psi_io_full", &msg.PsiIoFull)
	setFloat(metrics, "psi_io_some", &msg.PsiIoSome)
	setFloat(metrics, "psi_memory_full", &msg.PsiMemoryFull)
	setFloat(metrics, "psi_memory_some", &msg.PsiMemorySome)
}

func applyFileSystemMetrics(msg *pb.FileSystemMetrics, metrics *model.MetricSet) {
	setFloat(metrics, "fs_total", &msg.FsTotal)
	setFloat(metrics, "fs_used", &msg.FsUsed)
	setFloat(metrics, "fs_available", &msg.FsAvailable)
	setFloat(metrics, "fs_usage", &msg.FsUsage)
}

func applyPagingDeviceMetrics(msg *pb.PagingDeviceMetrics, metrics *model.MetricSet) {
	setFloat(metrics, "paging_usage_percent", &msg.PagingUsagePercent)
}

func applyProcessMetrics(msg *pb.ProcessMetrics, metrics *model.MetricSet) {
	setFloat(metrics, "time_1_sec", &msg.Time_1Sec)
	setFloat(metrics, "time_difference", &msg.TimeDifference)
	setFloat(metrics, "rss", &msg.Rss)
	setFloat(metrics, "vsz", &msg.Vzs)
}

func applyLanMetrics(msg *pb.LanMetrics, metrics *model.MetricSet) {
	setFloat(metrics, "recv_bytes", &msg.RecvBytes)
	setFloat(metrics, "trans_bytes", &msg.TransBytes)
	setFloat(metrics, "recv_packets", &msg.RecvPackets)
	setFloat(metrics, "trans_packets", &msg.TransPackets)
	setFloat(metrics, "lan_error", &msg.LanError)
}

func applyNfsMetrics(msg *pb.NfsIostatMetrics, metrics *model.MetricSet) {
	setFloat(metrics, "read_iops", &msg.ReadIops)
	setFloat(metrics, "read_data", &msg.ReadData)
	setFloat(metrics, "read_retrans", &msg.ReadRetrans)
	setFloat(metrics, "read_exec_ms", &msg.ReadExecMs)
	setFloat(metrics, "read_queue_ms", &msg.ReadQueueMs)
	setFloat(metrics, "read_errors", &msg.ReadErrors)
	setFloat(metrics, "write_iops", &msg.WriteIops)
	setFloat(metrics, "write_data", &msg.WriteData)
	setFloat(metrics, "write_retrans", &msg.WriteRetrans)
	setFloat(metrics, "write_exec_ms", &msg.WriteExecMs)
	setFloat(metrics, "write_queue_ms", &msg.WriteQueueMs)
	setFloat(metrics, "write_errors", &msg.WriteErrors)
}

func applySanMetrics(msg *pb.SanMetrics, metrics *model.MetricSet) {
	setFloat(metrics, "recv_bytes", &msg.RecvBytes)
	setFloat(metrics, "trans_bytes", &msg.TransBytes)
	setFloat(metrics, "iops_write", &msg.IopsWrite)
	setFloat(metrics, "iops_read", &msg.IopsRead)
	setFloat(metrics, "san_error", &msg.SanError)
	setFloat(metrics, "resp_t_r", &msg.RespTR)
	setFloat(metrics, "resp_t_w", &msg.RespTW)
	setFloat(metrics, "rx_power", &msg.RxPower)
	setFloat(metrics, "tx_power", &msg.TxPower)
}

func applySeaMetrics(msg *pb.SeaMetrics, metrics *model.MetricSet) {
	setFloat(metrics, "recv_bytes", &msg.RecvBytes)
	setFloat(metrics, "trans_bytes", &msg.TransBytes)
	setFloat(metrics, "recv_packets", &msg.RecvPackets)
	setFloat(metrics, "trans_packets", &msg.TransPackets)
}

func applyWlmMetrics(msg *pb.WlmMetrics, metrics *model.MetricSet) {
	setFloat(metrics, "wlm_cpu", &msg.WlmCpu)
	setFloat(metrics, "wlm_mem", &msg.WlmMem)
	setFloat(metrics, "wlm_dkio", &msg.WlmDkio)
}

func applyZfsDiskMetrics(msg *pb.ZfsDiskMetrics, metrics *model.MetricSet) {
	setFloat(metrics, "read_iops", &msg.ReadIops)
	setFloat(metrics, "write_iops", &msg.WriteIops)
	setFloat(metrics, "read_data", &msg.ReadData)
	setFloat(metrics, "write_data", &msg.WriteData)
}

func applyZfsPoolMetrics(msg *pb.ZfsPoolMetrics, metrics *model.MetricSet) {
	setFloat(metrics, "memory_size", &msg.MemorySize)
	setFloat(metrics, "memory_allocated", &msg.MemoryAllocated)
	setFloat(metrics, "memory_free", &msg.MemoryFree)
	setFloat(metrics, "capacity_used_percent", &msg.CapacityUsedPercent)
	setFloat(metrics, "fragmentation_percent", &msg.FragmentationPercent)
	setFloat(metrics, "read_iops", &msg.ReadIops)
	setFloat(metrics, "write_iops", &msg.WriteIops)
	setFloat(metrics, "read_data", &msg.ReadData)
	setFloat(metrics, "write_data", &msg.WriteData)
}

func applyZfsVolumeMetrics(msg *pb.ZfsVolumeMetrics, metrics *model.MetricSet) {
	setFloat(metrics, "memory_allocated", &msg.MemoryAllocated)
	setFloat(metrics, "memory_free", &msg.MemoryFree)
	setFloat(metrics, "read_iops", &msg.ReadIops)
	setFloat(metrics, "write_iops", &msg.WriteIops)
	setFloat(metrics, "read_data", &msg.ReadData)
	setFloat(metrics, "write_data", &msg.WriteData)
}

func applyGpuMetrics(msg *pb.GpuMetrics, metrics *model.MetricSet) {
	setFloat(metrics, "gpu_util", &msg.GpuUtil)
	setFloat(metrics, "memory_util_gpu", &msg.MemoryUtilGpu)
	setFloat(metrics, "memory_activity", &msg.MemoryActivity)
	setFloat(metrics, "temperature", &msg.Temperature)
	setFloat(metrics, "power_usage", &msg.PowerUsage)
	setFloat(metrics, "power_usage_cap", &msg.PowerUsageCap)
	setFloat(metrics, "fan_speed", &msg.FanSpeed)
	setFloat(metrics, "memory_used", &msg.MemoryUsed)
	setFloat(metrics, "memory_reserved", &msg.MemoryReserved)
	setFloat(metrics, "memory_total", &msg.MemoryTotal)
	setFloat(metrics, "memory_free", &msg.MemoryFree)
	setFloat(metrics, "pcie_rx", &msg.PcieRx)
	setFloat(metrics, "pcie_tx", &msg.PcieTx)
}

func applyDockerContainerMetrics(msg *pb.DockerContainerMetrics, metrics *model.MetricSet) {
	setInt32(metrics, "cpu_usage", &msg.CpuUsage)
	setFloat(metrics, "cpu_cores_usage", &msg.CpuCoresUsage)
	setFloat(metrics, "memory_used", &msg.MemoryUsed)
	setFloat(metrics, "memory_available", &msg.MemoryAvailable)
	setFloat(metrics, "memory_free", &msg.MemoryFree)
	setFloat(metrics, "size_rw", &msg.SizeRw)
	setFloat(metrics, "size_root_fs", &msg.SizeRootFs)
	setFloat(metrics, "read_bytes", &msg.ReadBytes)
	setFloat(metrics, "write_bytes", &msg.WriteBytes)
	setFloat(metrics, "read_io", &msg.ReadIo)
	setFloat(metrics, "write_io", &msg.WriteIo)
	setFloat(metrics, "rx_bytes", &msg.RxBytes)
	setFloat(metrics, "tx_bytes", &msg.TxBytes)
}

func applyDockerVolumeMetrics(msg *pb.DockerVolumeMetrics, metrics *model.MetricSet) {
	setFloat(metrics, "size", &msg.Size)
}
