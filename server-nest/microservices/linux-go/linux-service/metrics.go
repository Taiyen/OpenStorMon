package main

import (
	"context"
	"fmt"
	pb "linux-go/linux-grpc"
	"reflect"
	"strings"
	"time"
)

type SecondTableDefinition struct {
	TableName         string
	ColumnsStartIndex int
}

// MetricSubsystemBatch carries all rows for one subsystem from a single gRPC call.
// This allows the consumer to add all rows in one lock acquisition instead of one per sample.
type MetricSubsystemBatch struct {
	table1Rows [][]interface{}
	table2Rows [][]interface{} // nil if no second table
}

func processMetricSubsystemChannel(ctx context.Context, metricType string, ch chan MetricSubsystemBatch, tableName string, secondTableDef SecondTableDefinition, header []string, datasource *Datasource, rc *RuntimeConfig) {
	snap := rc.Snapshot()
	batchProcessor := NewPostgresqlBatchInserter(metricType, snap.MetricsBatchSize, snap.MetricsFlushIntervalSec, header, tableName, secondTableDef, datasource, ctx)
	batchProcessor.configProvider = func() (int, int) {
		s := rc.Snapshot()
		return s.MetricsBatchSize, s.MetricsFlushIntervalSec
	}
	batchProcessor.StartFlushInterval()
	for {
		select {
		case msg, ok := <-ch:
			if !ok {
				fmt.Printf("Channel closed for %s", metricType)
				return
			}
			// Add all rows in one lock acquisition
			batchProcessor.AddArrayOfRows(msg.table1Rows)
			if msg.table2Rows != nil {
				for _, row := range msg.table2Rows {
					batchProcessor.AddSecondTableRow(row)
				}
			}
		case <-ctx.Done():
			fmt.Printf("Stopping processor for %s", metricType)
			return
		}
	}
}

func (ls *LinuxServiceServer) InitPerMetricSubsystemChannels() {
	// Placeholder for initializing per-metric subsystem channels
	fmt.Println("Initializing per-metric subsystem channels...")

	channelMap := make(map[string]chan MetricSubsystemBatch)
	headerMap := make(map[string][]string)

	ls.subsystemTableMap = make(map[string]string)
	ls.subsystemSecondTableMap = make(map[string]SecondTableDefinition)

	protobufReflectDebug := (*pb.MetricBatch)(nil).ProtoReflect()
	for i := 0; i < protobufReflectDebug.Descriptor().Fields().Len(); i++ {
		field := protobufReflectDebug.Descriptor().Fields().Get(i)
		if field.Message() != nil {
			//print message
			tableName := field.Message().Options().ProtoReflect().Get(pb.E_TableName.TypeDescriptor())
			secondTableName := field.Message().Options().ProtoReflect().Get(pb.E_SecondTableName.TypeDescriptor())
			columnsStartIndex := field.Message().Options().ProtoReflect().Get(pb.E_SecondTableColumnsStartIndex.TypeDescriptor())

			schemaName := strings.ToUpper(string(field.JSONName()[0])) + string(field.JSONName()[1:])

			//fmt.Printf("Metric Type: %s, Table Name: %v, Second Table Name: %v, Columns Start Index: %v", string(field.Name()), tableName, secondTableName, columnsStartIndex)
			if tableName.IsValid() && tableName.String() != "" {
				ls.subsystemTableMap[schemaName] = tableName.String()
			}

			if secondTableName.IsValid() && secondTableName.String() != "" && columnsStartIndex.IsValid() && columnsStartIndex.Int() > 0 {
				ls.subsystemSecondTableMap[schemaName] = SecondTableDefinition{
					TableName:         secondTableName.String(),
					ColumnsStartIndex: int(columnsStartIndex.Int() - 1), //proto is 1-based index
				}
			}

			for i := 0; i < field.Message().Fields().Len(); i++ {
				subField := field.Message().Fields().Get(i)
				headerMap[schemaName] = append(headerMap[schemaName], string(subField.Name()))
			}
		}
	}
	// obtain the reflect.Type of the pb.MetricBatch message type
	pbMetricBatchTypes := reflect.TypeOf((*pb.MetricBatch)(nil)).Elem()
	for i := 0; i < pbMetricBatchTypes.NumField(); i++ {
		field := pbMetricBatchTypes.Field(i)
		// Here you can create channels or other structures as needed per metric type
		if strings.Contains(field.Name, "Samples") {
			fmt.Printf("Creating channel for metric type: %s\n", field.Name)
			channelMap[field.Name] = make(chan MetricSubsystemBatch, 10000)
		}
	}
	ls.subsystemChannelMap = channelMap
	ls.subsystemHeaderMap = headerMap
	//fmt.Println(fmt.Sprintf("Channel Map: %v", channelMap))
	//fmt.Println(fmt.Sprintf("Header Map: %v", headerMap))
}

func (s *LinuxServiceServer) MetricBatchToCSV(batch *pb.MetricBatch) {
	// System metrics (has second table)
	if samples := batch.GetSystemSamples(); len(samples) > 0 {
		b := MetricSubsystemBatch{
			table1Rows: make([][]interface{}, 0, len(samples)),
			table2Rows: make([][]interface{}, 0, len(samples)),
		}
		for _, sample := range samples {
			t1, t2 := LinuxServerMetricsToInterfaceSlice(sample)
			b.table1Rows = append(b.table1Rows, t1)
			b.table2Rows = append(b.table2Rows, t2)
		}
		s.subsystemChannelMap["SystemSamples"] <- b
	}

	if samples := batch.GetFilesystemSamples(); len(samples) > 0 {
		b := MetricSubsystemBatch{table1Rows: make([][]interface{}, 0, len(samples))}
		for _, sample := range samples {
			b.table1Rows = append(b.table1Rows, LinuxFilesystemMetricsToInterfaceSlice(sample))
		}
		s.subsystemChannelMap["FilesystemSamples"] <- b
	}

	if samples := batch.GetPgsDeviceSamples(); len(samples) > 0 {
		b := MetricSubsystemBatch{table1Rows: make([][]interface{}, 0, len(samples))}
		for _, sample := range samples {
			b.table1Rows = append(b.table1Rows, LinuxPagingDeviceMetricsToInterfaceSlice(sample))
		}
		s.subsystemChannelMap["PgsDeviceSamples"] <- b
	}

	if samples := batch.GetSeaSamples(); len(samples) > 0 {
		b := MetricSubsystemBatch{table1Rows: make([][]interface{}, 0, len(samples))}
		for _, sample := range samples {
			b.table1Rows = append(b.table1Rows, LinuxSeaMetricsToInterfaceSlice(sample))
		}
		s.subsystemChannelMap["SeaSamples"] <- b
	}

	if samples := batch.GetSanSamples(); len(samples) > 0 {
		b := MetricSubsystemBatch{table1Rows: make([][]interface{}, 0, len(samples))}
		for _, sample := range samples {
			b.table1Rows = append(b.table1Rows, LinuxSanMetricsToInterfaceSlice(sample))
		}
		s.subsystemChannelMap["SanSamples"] <- b
	}

	if samples := batch.GetGpuSamples(); len(samples) > 0 {
		b := MetricSubsystemBatch{table1Rows: make([][]interface{}, 0, len(samples))}
		for _, sample := range samples {
			b.table1Rows = append(b.table1Rows, LinuxGPUMetricsToInterfaceSlice(sample))
		}
		s.subsystemChannelMap["GpuSamples"] <- b
	}

	if samples := batch.GetNfsSamples(); len(samples) > 0 {
		b := MetricSubsystemBatch{table1Rows: make([][]interface{}, 0, len(samples))}
		for _, sample := range samples {
			b.table1Rows = append(b.table1Rows, LinuxNFSMetricsToInterfaceSlice(sample))
		}
		s.subsystemChannelMap["NfsSamples"] <- b
	}

	if samples := batch.GetLanSamples(); len(samples) > 0 {
		b := MetricSubsystemBatch{table1Rows: make([][]interface{}, 0, len(samples))}
		for _, sample := range samples {
			b.table1Rows = append(b.table1Rows, LinuxLanMetricsToInterfaceSlice(sample))
		}
		s.subsystemChannelMap["LanSamples"] <- b
	}

	if samples := batch.GetProcessSamples(); len(samples) > 0 {
		b := MetricSubsystemBatch{table1Rows: make([][]interface{}, 0, len(samples))}
		for _, sample := range samples {
			b.table1Rows = append(b.table1Rows, LinuxProcessMetricsToInterfaceSlice(sample))
		}
		s.subsystemChannelMap["ProcessSamples"] <- b
	}

	if samples := batch.GetDockerContainerSamples(); len(samples) > 0 {
		b := MetricSubsystemBatch{table1Rows: make([][]interface{}, 0, len(samples))}
		for _, sample := range samples {
			b.table1Rows = append(b.table1Rows, LinuxDockerContainerMetricsToInterfaceSlice(sample))
		}
		s.subsystemChannelMap["DockerContainerSamples"] <- b
	}

	if samples := batch.GetDockerVolumeSamples(); len(samples) > 0 {
		b := MetricSubsystemBatch{table1Rows: make([][]interface{}, 0, len(samples))}
		for _, sample := range samples {
			b.table1Rows = append(b.table1Rows, LinuxDockerVolumeMetricsToInterfaceSlice(sample))
		}
		s.subsystemChannelMap["DockerVolumeSamples"] <- b
	}

	if samples := batch.GetZfsPoolSamples(); len(samples) > 0 {
		b := MetricSubsystemBatch{table1Rows: make([][]interface{}, 0, len(samples))}
		for _, sample := range samples {
			b.table1Rows = append(b.table1Rows, ZfsPoolMetricsToInterfaceSlice(sample))
		}
		s.subsystemChannelMap["ZfsPoolSamples"] <- b
	}

	if samples := batch.GetZfsVolumeSamples(); len(samples) > 0 {
		b := MetricSubsystemBatch{table1Rows: make([][]interface{}, 0, len(samples))}
		for _, sample := range samples {
			b.table1Rows = append(b.table1Rows, ZfsVolumeMetricsToInterfaceSlice(sample))
		}
		s.subsystemChannelMap["ZfsVolumeSamples"] <- b
	}

	if samples := batch.GetZfsDiskSamples(); len(samples) > 0 {
		b := MetricSubsystemBatch{table1Rows: make([][]interface{}, 0, len(samples))}
		for _, sample := range samples {
			b.table1Rows = append(b.table1Rows, ZfsDiskMetricsToInterfaceSlice(sample))
		}
		s.subsystemChannelMap["ZfsDiskSamples"] <- b
	}
}

/*
	create []interface{} from each batch struct for copy to pgx
	per subsystem Sample proto struct
*/

func opt[T any](v *T) interface{} {
	if v == nil {
		return nil
	}
	return *v
}

func LinuxServerMetricsToInterfaceSlice(sample *pb.LinuxServerMetrics) ([]interface{}, []interface{}) {
	//fmt.Println("Converting LinuxServerMetrics to interface slice for ItemId:", sample)
	table1 := []interface{}{
		sample.Time.AsTime(),
		sample.ItemId,
		opt(sample.CpuIdle),
		opt(sample.CpuSys),
		opt(sample.CpuUsr),
		opt(sample.CpuWait),
		opt(sample.CpuUtil),
		opt(sample.ReceivedBytes),
		opt(sample.SendBytes),
		opt(sample.MemTotal),
		opt(sample.Mem2),
		opt(sample.MemFree),
		opt(sample.Mem4),
		opt(sample.MemUsed),
		opt(sample.MemFsCache),
		opt(sample.MemUtil),
		opt(sample.CpuPhysical),
		opt(sample.Pgs1),
		opt(sample.Pgs2),
		opt(sample.Pgs3),
		opt(sample.Pgs4),
		opt(sample.LoadAvrg),
		opt(sample.LogicalProcessors),
		opt(sample.BlockedProcesses),
		opt(sample.BlockedRaw),
		opt(sample.BlockedDirect),
		opt(sample.ReadIops),
		opt(sample.ReadData),
		opt(sample.ReadLatency),
		opt(sample.WriteIops),
		opt(sample.WriteData),
		opt(sample.WriteLatency),
		opt(sample.StCpu),
		opt(sample.AmeCompres),
		opt(sample.AmeDeficit),
		opt(sample.AmeRatio),
		opt(sample.CpuCore),
		opt(sample.SanReceivedBytes),
		opt(sample.SanSendBytes),
	}
	table2 := []interface{}{
		sample.Time.AsTime(),
		sample.ItemId,
		opt(sample.PhysProcessors),
		opt(sample.HitPercent),
		opt(sample.IohPercent),
		opt(sample.MissPercent),
		opt(sample.L2HitPercent),
		opt(sample.L2MissPercent),
		opt(sample.L2MissPref),
		opt(sample.LoadAvrgPerc),
		opt(sample.PsiCpuFull),
		opt(sample.PsiCpuSome),
		opt(sample.PsiIoFull),
		opt(sample.PsiIoSome),
		opt(sample.PsiMemoryFull),
		opt(sample.PsiMemorySome),
	}
	//fmt.Println("Converted interface slice:", table1)
	//fmt.Println("Converted interface slice:", table2)
	return table1, table2
}

func LinuxFilesystemMetricsToInterfaceSlice(sample *pb.FileSystemMetrics) []interface{} {
	//fmt.Println("Converting LinuxFilesystemMetrics to interface slice for ItemId:", sample)
	table1 := []interface{}{
		sample.Time.AsTime(),
		sample.ItemId,
		opt(sample.FsTotal),
		opt(sample.FsUsed),
		opt(sample.FsAvailable),
		opt(sample.FsUsage),
	}
	return table1
}

func LinuxSeaMetricsToInterfaceSlice(sample *pb.SeaMetrics) []interface{} {
	table1 := []interface{}{
		sample.Time.AsTime(),
		sample.ItemId,
		opt(sample.RecvBytes),
		opt(sample.TransBytes),
		opt(sample.RecvPackets),
		opt(sample.TransPackets),
	}
	return table1
}

func LinuxSanMetricsToInterfaceSlice(sample *pb.SanMetrics) []interface{} {
	table1 := []interface{}{
		sample.Time.AsTime(),
		sample.ItemId,
		opt(sample.RecvBytes),
		opt(sample.TransBytes),
		opt(sample.IopsWrite),
		opt(sample.IopsRead),
		opt(sample.SanError),
		opt(sample.RespTR),
		opt(sample.RespTW),
		opt(sample.RxPower),
		opt(sample.TxPower),
	}
	return table1
}

func LinuxPagingDeviceMetricsToInterfaceSlice(sample *pb.PagingDeviceMetrics) []interface{} {
	table1 := []interface{}{
		sample.Time.AsTime(),
		sample.ItemId,
		opt(sample.PagingUsagePercent),
	}
	return table1
}

func LinuxGPUMetricsToInterfaceSlice(sample *pb.GpuMetrics) []interface{} {
	//fmt.Println("Converting LinuxGPUMetrics to interface slice for ItemId:", sample)
	table1 := []interface{}{
		sample.Time.AsTime(),
		sample.ItemId,
		opt(sample.FanSpeed),
		opt(sample.EncoderUtilization),
		opt(sample.DecoderUtilization),
		opt(sample.MemoryTotal),
		opt(sample.MemoryFree),
		opt(sample.MemoryUsed),
		opt(sample.GpuUtil),
		opt(sample.MemoryUtilGpu),
		opt(sample.Temperature),
		opt(sample.PowerUsage),
		opt(sample.PcieLinkgen),
		opt(sample.PcieLinkwidth),
		opt(sample.GraphicsClock),
		opt(sample.SmClock),
		opt(sample.MemoryClock),
		opt(sample.PcieRx),
		opt(sample.PcieTx),
		opt(sample.MemoryReserved),
		opt(sample.PowerUsageCap),
		opt(sample.MemoryActivity),
	}
	return table1
}

func LinuxNFSMetricsToInterfaceSlice(sample *pb.NfsIostatMetrics) []interface{} {
	//fmt.Println("Converting LinuxNFSMetrics to interface slice for ItemId:", sample)
	table1 := []interface{}{
		sample.Time.AsTime(),
		sample.ItemId,
		opt(sample.ReadIops),
		opt(sample.ReadData),
		opt(sample.ReadRetrans),
		opt(sample.ReadExecMs),
		opt(sample.ReadQueueMs),
		opt(sample.ReadErrors),
		opt(sample.WriteIops),
		opt(sample.WriteData),
		opt(sample.WriteRetrans),
		opt(sample.WriteExecMs),
		opt(sample.WriteQueueMs),
		opt(sample.WriteErrors),
	}
	return table1
}

func LinuxLanMetricsToInterfaceSlice(sample *pb.LanMetrics) []interface{} {
	//fmt.Println("Converting LinuxLanMetrics to interface slice for ItemId:", sample)
	table1 := []interface{}{
		sample.Time.AsTime(),
		sample.ItemId,
		opt(sample.RecvBytes),
		opt(sample.TransBytes),
		opt(sample.RecvPackets),
		opt(sample.TransPackets),
		opt(sample.LanError),
	}
	return table1
}

func LinuxSyslogEntryToInterfaceSlice(entry *pb.SysLogEntry) []interface{} {
	table1 := []interface{}{
		entry.ItemId,
		time.Unix(entry.Timestamp, 0),
		entry.Message,
		entry.Level,
	}
	return table1
}

func LinuxProcessMetricsToInterfaceSlice(sample *pb.ProcessMetrics) []interface{} {
	table1 := []interface{}{
		sample.Time.AsTime(),
		sample.ItemId,
		opt(sample.Time_1Sec),
		opt(sample.TimeDifference),
		opt(sample.Rss),
		opt(sample.Vzs),
	}
	return table1
}

func LinuxDockerContainerMetricsToInterfaceSlice(sample *pb.DockerContainerMetrics) []interface{} {
	table1 := []interface{}{
		sample.Time.AsTime(),
		sample.ItemId,
		opt(sample.CpuUsage),
		opt(sample.CpuCoresUsage),
		opt(sample.MemoryUsed),
		opt(sample.MemoryFree),
		opt(sample.MemoryAvailable),
		opt(sample.ReadBytes),
		opt(sample.WriteBytes),
		opt(sample.ReadIo),
		opt(sample.WriteIo),
		opt(sample.TxBytes),
		opt(sample.RxBytes),
		opt(sample.SizeRw),
		opt(sample.SizeRootFs),
	}
	return table1
}

func LinuxDockerVolumeMetricsToInterfaceSlice(sample *pb.DockerVolumeMetrics) []interface{} {
	table1 := []interface{}{
		sample.Time.AsTime(),
		sample.ItemId,
		opt(sample.Size),
	}
	return table1
}

func ZfsPoolMetricsToInterfaceSlice(sample *pb.ZfsPoolMetrics) []interface{} {
	return []interface{}{
		sample.Time.AsTime(),
		sample.ItemId,
		opt(sample.MemorySize),
		opt(sample.MemoryAllocated),
		opt(sample.MemoryFree),
		opt(sample.CapacityUsedPercent),
		opt(sample.FragmentationPercent),
		opt(sample.ReadIops),
		opt(sample.WriteIops),
		opt(sample.ReadData),
		opt(sample.WriteData),
	}
}

func ZfsVolumeMetricsToInterfaceSlice(sample *pb.ZfsVolumeMetrics) []interface{} {
	return []interface{}{
		sample.Time.AsTime(),
		sample.ItemId,
		opt(sample.MemoryAllocated),
		opt(sample.MemoryFree),
		opt(sample.ReadIops),
		opt(sample.WriteIops),
		opt(sample.ReadData),
		opt(sample.WriteData),
	}
}

func ZfsDiskMetricsToInterfaceSlice(sample *pb.ZfsDiskMetrics) []interface{} {
	return []interface{}{
		sample.Time.AsTime(),
		sample.ItemId,
		opt(sample.ReadIops),
		opt(sample.WriteIops),
		opt(sample.ReadData),
		opt(sample.WriteData),
	}
}
