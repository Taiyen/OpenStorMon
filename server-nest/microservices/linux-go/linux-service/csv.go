package main

import (
	pb "linux-go/linux-grpc"
	"strconv"
	"strings"
)

/*
this was supposed to stream csv to database copy, but pgx has its own encoding to do it so i use that
*/

type CsvLineBuilder struct {
	strings.Builder
}

func NewCsvLineBuilder() *CsvLineBuilder {
	return &CsvLineBuilder{}
}

func (clb *CsvLineBuilder) WriteOptFloat(field *float32, separator string) *CsvLineBuilder {
	if field != nil {
		clb.WriteString(strconv.FormatFloat(float64(*field), 'f', -1, 32) + separator)
	} else {
		clb.WriteString("NULL" + separator)
	}
	return clb
}

func (c *CsvLineBuilder) WriteOptFloats(vals ...*float32) *CsvLineBuilder {
	for _, v := range vals {
		c.WriteOptFloat(v, ";")
	}
	return c
}

func (clb *CsvLineBuilder) WriteOptInt32(field *int32, separator string) *CsvLineBuilder {
	if field != nil {
		clb.WriteString(strconv.FormatInt(int64(*field), 10) + separator)
	} else {
		clb.WriteString("NULL" + separator)
	}
	return clb
}

func (c *CsvLineBuilder) WriteOptInt32s(vals ...*int32) *CsvLineBuilder {
	for _, v := range vals {
		c.WriteOptInt32(v, ";")
	}
	return c
}

func (clb *CsvLineBuilder) WriteInt64(field int64, separator string) *CsvLineBuilder {
	clb.WriteString(strconv.FormatInt(field, 10) + separator)
	return clb
}

func (clb *CsvLineBuilder) WriteOptInt64(field *int64, separator string) *CsvLineBuilder {
	if field != nil {
		clb.WriteString(strconv.FormatInt(*field, 10) + separator)
	} else {
		clb.WriteString("NULL" + separator)
	}
	return clb
}

func (clb *CsvLineBuilder) WriteOptString(field *string, separator string) *CsvLineBuilder {
	if field != nil {
		clb.WriteString(*field + separator)
	} else {
		clb.WriteString("NULL" + separator)
	}
	return clb
}

func (clb *CsvLineBuilder) Finish() string {
	clb.WriteString("\n")
	return clb.String()
}

/*
	each struct csv conversion manually for now... will add reflection based later (performance concerns)
	OKAY WILL NOT USE THIS COS.... PGX HAS OPTIMALIZED FUCKING COPY ENCODINGS WHICH I DIDNT KNOW FUCK THIS SHIT REALLY
*/

func LinuxServerMetricsToCSV(sample *pb.LinuxServerMetrics) string {
	return NewCsvLineBuilder().
		WriteInt64(sample.Time.AsTime().UnixMilli(), ";").
		WriteOptString(&sample.ItemId, ";").
		WriteOptInt32s(
			sample.CpuIdle,
			sample.CpuSys,
			sample.CpuUsr,
			sample.CpuWait,
			sample.CpuUtil,
		).
		WriteOptFloats(
			sample.ReceivedBytes,
			sample.SendBytes,
			sample.MemTotal,
			sample.Mem2,
			sample.MemFree,
			sample.Mem4,
			sample.MemUsed,
			sample.MemFsCache,
			sample.MemUtil,
			sample.CpuPhysical,
			sample.Pgs1,
			sample.Pgs2,
			sample.Pgs3,
			sample.Pgs4,
			sample.LoadAvrg,
			sample.LogicalProcessors,
			sample.BlockedProcesses,
			sample.BlockedRaw,
			sample.BlockedDirect,
			sample.ReadIops,
			sample.ReadData,
			sample.ReadLatency,
			sample.WriteIops,
			sample.WriteData,
			sample.WriteLatency,
			sample.StCpu,
			sample.AmeCompres,
			sample.AmeDeficit,
			sample.AmeRatio,
			sample.CpuCore,
			sample.SanReceivedBytes,
			sample.SanSendBytes,
			sample.PhysProcessors,
			sample.HitPercent,
			sample.IohPercent,
			sample.MissPercent,
			sample.L2HitPercent,
			sample.L2MissPercent,
			sample.L2MissPref,
		).
		WriteOptFloat(sample.LoadAvrgPerc, "").
		Finish()
}
