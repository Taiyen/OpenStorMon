package main

import (
	"context"
	"fmt"
	pb "linux-go/linux-grpc"
	"net"
	"sort"
	"strings"
	"time"

	"google.golang.org/grpc/peer"
	"google.golang.org/protobuf/types/known/emptypb"
)

/*
 GRPC SERVICE DEFINITIONS
*/

func (s *LinuxServiceServer) Initialize(ctx context.Context, req *pb.InitializeRequest) (*pb.InitializeResponse, error) {
	// Here you can handle the initialization logic, e.g., store config, set up intervals, etc.
	fmt.Printf("Received Initialize request: %+v", req)

	sendInterval := int32(60) // For now
	sendOffset := s.RegisterServer() % sendInterval
	resolvedAgentId := s.ResolveAgentItemID(ctx, req.AgentId)

	resp := &pb.InitializeResponse{
		Success:             true,
		SendIntervalSeconds: sendInterval,
		SendOffsetSeconds:   sendOffset,
		UpdateConfig:        "config_data_here",
		UpdateAgent:         "agent_data_here",
		SelfMonUuid:         s.appConfig.SelfMonUUID,
		ResolvedAgentId:     resolvedAgentId,
	}
	return resp, nil
}

func (s *LinuxServiceServer) SendMetricBatch(ctx context.Context, req *pb.MetricBatch) (*emptypb.Empty, error) {
	s.MetricBatchToCSV(req)
	return &emptypb.Empty{}, nil
}

func (ls *LinuxServiceServer) GetAgentMappingInfo(ctx context.Context, req *pb.MappingRequest) (*pb.MappingResponse, error) {

	item, err := ls.FindMappedItem(ctx, req, false)
	if err != nil {
		// VMware can report a VM's UUID with the opposite byte order to the one
		// the agent reads from DMI; retry once with the bytes swapped before
		// giving up.
		item, err = ls.FindMappedItem(ctx, req, true)
	}
	if err != nil && req.CloudInstanceId != "" {
		// Machine-id based mapping found nothing; fall back to the cloud
		// instance id the agent read from /var/lib/cloud/data/instance-id.
		item, err = ls.FindMappedItemByCloudId(ctx, req.CloudInstanceId)
	}
	if err != nil {
		return &pb.MappingResponse{
			Found:  false,
			ItemId: "",
		}, nil
	}

	return &pb.MappingResponse{
		Found:  true,
		ItemId: item.item_id,
	}, nil
}

func (ls *LinuxServiceServer) SendArchitecture(ctx context.Context, req *pb.ArchitectureBatch) (*emptypb.Empty, error) {
	ls.architectureChannel <- req.Items
	now := time.Now().Unix()
	for _, item := range req.Items {
		if item.Subsystem == "server" {
			_, alreadyKnown := ls.appConfig.ActiveNewAgentItemIds.Load(item.ItemId)
			ls.appConfig.ActiveNewAgentItemIds.Store(item.ItemId, now)
			if !alreadyKnown {
				fmt.Printf("New agent registered: item_id=%s label=%s\n", item.ItemId, item.Label)
			}
		}
	}
	return &emptypb.Empty{}, nil
}

func PbConfObjectToMap(obj *pb.ItemPropertyObject) ItemPropertyObject {
	result := make(ItemPropertyObject)
	for itemId, properties := range obj.Items {
		propMap := make(map[string]string)
		for key, value := range properties.Properties {
			propMap[key] = value
		}
		result[itemId] = propMap
	}
	return result
}

func (ls *LinuxServiceServer) SendItemProperties(ctx context.Context, req *pb.ItemPropertyObject) (*emptypb.Empty, error) {
	// Peer IP as a fallback when interface configs don't carry one.
	var peerIP string
	if p, ok := peer.FromContext(ctx); ok {
		host, _, err := net.SplitHostPort(p.Addr.String())
		if err != nil {
			host = p.Addr.String()
		}
		if parsed := net.ParseIP(host); parsed != nil && !parsed.IsLoopback() && !parsed.IsUnspecified() {
			peerIP = host
		}
	}

	for itemId, properties := range req.Items {
		if _, isHost := properties.Properties["hostname"]; !isHost {
			continue
		}

		prefix := itemId + "."
		var childIds []string
		for childId, childProps := range req.Items {
			if !strings.HasPrefix(childId, prefix) {
				continue
			}
			if _, has := childProps.Properties["ip_address"]; !has {
				continue
			}
			childIds = append(childIds, childId)
		}
		sort.Strings(childIds)
		var ips []string
		for _, childId := range childIds {
			ip := req.Items[childId].Properties["ip_address"]
			if ip != "" && ip != "127.0.0.1" {
				ips = append(ips, ip)
			}
		}
		joined := strings.Join(ips, ",")
		if joined == "" {
			joined = peerIP
		}
		if joined != "" {
			req.Items[itemId].Properties["ip_address"] = joined
		}
	}
	items := PbConfObjectToMap(req)
	if rows := extractHealthStatus(items); len(rows) > 0 {
		ls.healthStatusChannel <- rows
	}
	ls.configurationChannel <- items
	return &emptypb.Empty{}, nil
}

func (ls *LinuxServiceServer) SendSysLogEntries(ctx context.Context, req *pb.SysLogEntryBatch) (*emptypb.Empty, error) {
	var syslogEntries, aixEntries []*pb.SysLogEntry
	for _, e := range req.Entries {
		if isAixErrlogEntry(e) {
			aixEntries = append(aixEntries, e)
		} else {
			syslogEntries = append(syslogEntries, e)
		}
	}
	if len(syslogEntries) > 0 {
		ls.syslogChannel <- Map(syslogEntries, LinuxSyslogEntryToInterfaceSlice)
	}
	if len(aixEntries) > 0 {
		ls.aixLogChannel <- Map(aixEntries, AixLogEntryToInterfaceSlice)
	}
	return &emptypb.Empty{}, nil
}

func (ls *LinuxServiceServer) SendProcessSnapshots(ctx context.Context, req *pb.ProcessSnapshotBatch) (*emptypb.Empty, error) {
	ls.processSnapshotChannel <- Map(req.Snapshots, LinuxProcessSnapshotToInterfaceSlice)
	return &emptypb.Empty{}, nil
}
