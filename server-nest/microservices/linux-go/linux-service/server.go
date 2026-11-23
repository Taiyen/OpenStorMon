package main

import (
	"context"
	"crypto/tls"
	"fmt"
	pb "linux-go/linux-grpc"
	"linux-go/proxyproto"
	"net"
	"sync/atomic"

	"google.golang.org/grpc"
	"google.golang.org/grpc/credentials"
)

type LinuxServiceServer struct {
	pb.UnimplementedLinuxServiceServer
	initializedServers      int32
	subsystemChannelMap     map[string]chan MetricSubsystemBatch
	subsystemHeaderMap      map[string][]string
	subsystemTableMap       map[string]string
	subsystemSecondTableMap map[string]SecondTableDefinition
	architectureChannel     chan []*pb.Architecture
	configurationChannel    chan ItemPropertyObject
	healthStatusChannel     chan []HealthStatusRow
	syslogChannel           chan [][]interface{}
	aixLogChannel           chan [][]interface{}
	processSnapshotChannel  chan [][]interface{}

	ctx    context.Context
	cancel context.CancelFunc

	appConfig     *AppConfig
	runtimeConfig *RuntimeConfig
}

func NewLinuxService() *LinuxServiceServer {
	return &LinuxServiceServer{initializedServers: 0}
}

func (ls *LinuxServiceServer) RegisterServer() int32 {
	return atomic.AddInt32(&ls.initializedServers, 1)
}

func (ls *LinuxServiceServer) UnregisterServer() int32 {
	atomic.AddInt32(&ls.initializedServers, -1)
	return ls.initializedServers
}

func (ls *LinuxServiceServer) GetServerCount() int32 {
	return atomic.LoadInt32(&ls.initializedServers)
}

func (ls *LinuxServiceServer) Start(port int, tlsPort int, controlPort int) error {

	ls.runtimeConfig = DefaultRuntimeConfig()

	_, err := ls.InitializeAppConfig()
	if err != nil {
		return fmt.Errorf("failed to initialize app config: %v", err)
	}

	datasource, err := ls.InitializeDatasource()
	if err != nil {
		return fmt.Errorf("failed to initialize datasource: %v", err)
	} else {
		fmt.Println("Successfully connected to the database.")
	}

	rawLis, err := net.Listen("tcp", fmt.Sprintf(":%d", port))
	if err != nil {
		return fmt.Errorf("failed to listen on plain port: %v", err)
	}
	// Optional-mode PROXY v2: peers that don't carry a header still work,
	// the listener falls back to the real socket peer in that case.
	lis := &proxyproto.Listener{Listener: rawLis}

	ls.ctx, ls.cancel = context.WithCancel(context.Background())

	ls.StartControlPlane(controlPort)
	ls.StartConcurrencyHTTPServer(ls.appConfig.ConcurrencyHTTPPort)
	ls.appConfig.StartActiveItemIdsSweeper(ls.ctx)
	ls.PreloadActiveItemIdsFromDB(datasource)

	// Plain gRPC server
	grpcServer := grpc.NewServer(grpc.MaxRecvMsgSize(32 * 1024 * 1024))
	pb.RegisterLinuxServiceServer(grpcServer, ls)

	ls.InitPerMetricSubsystemChannels()
	ls.InitArchitectureChannel()
	ls.InitConfigurationChannel()
	ls.InitHealthStatusChannel()
	ls.InitSysLogChannel(datasource)
	ls.InitAixLogChannel(datasource)
	ls.InitProcessSnapshotChannel(datasource)
	ls.appConfig.StartSavedArchIdsSweeper(ls.ctx)

	//start per-metric subsystem channel processors here (not implemented yet)
	for metricType, ch := range ls.subsystemChannelMap {
		tableName := ls.subsystemTableMap[metricType]
		secondTableDef := ls.subsystemSecondTableMap[metricType]
		go processMetricSubsystemChannel(ls.ctx, metricType, ch, tableName, secondTableDef, ls.subsystemHeaderMap[metricType], datasource, ls.runtimeConfig)
	}

	errCh := make(chan error, 2)

	// Start TLS gRPC server if certs are available
	var grpcTLSServer *grpc.Server
	if ls.appConfig.SSL_CRT_PATH != "" && ls.appConfig.SSL_KEY_PATH != "" {
		cert, err := tls.LoadX509KeyPair(ls.appConfig.SSL_CRT_PATH, ls.appConfig.SSL_KEY_PATH)
		if err != nil {
			return fmt.Errorf("failed to load TLS cert/key for gRPC: %v", err)
		}

		tlsCreds := credentials.NewTLS(&tls.Config{
			Certificates: []tls.Certificate{cert},
			NextProtos:   []string{"h2"},
		})

		rawTLSLis, err := net.Listen("tcp", fmt.Sprintf(":%d", tlsPort))
		if err != nil {
			return fmt.Errorf("failed to listen on TLS port: %v", err)
		}
		tlsLis := &proxyproto.Listener{Listener: rawTLSLis}

		grpcTLSServer = grpc.NewServer(grpc.Creds(tlsCreds), grpc.MaxRecvMsgSize(32*1024*1024))
		pb.RegisterLinuxServiceServer(grpcTLSServer, ls)

		fmt.Printf("LinuxService gRPC TLS server listening on port %d\n", tlsPort)
		go func() {
			errCh <- grpcTLSServer.Serve(tlsLis)
		}()
	} else {
		fmt.Println("No SSL_CRT_PATH/SSL_KEY_PATH set, skipping TLS gRPC listener")
	}

	fmt.Printf("LinuxService gRPC server listening on port %d\n", port)
	go func() {
		errCh <- grpcServer.Serve(lis)
	}()

	select {
	case err := <-errCh:
		ls.cancel()
		return err

	case <-ls.ctx.Done():
		fmt.Println("Shutting down gRPC servers...")
		grpcServer.GracefulStop()
		if grpcTLSServer != nil {
			grpcTLSServer.GracefulStop()
		}
	}
	return nil
}

func (ls *LinuxServiceServer) Stop() {
	if ls.cancel != nil {
		ls.cancel()
	}
}
