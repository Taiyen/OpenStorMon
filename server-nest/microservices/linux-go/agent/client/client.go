package client

import (
	"context"
	"crypto/tls"
	"time"

	"google.golang.org/grpc"
	"google.golang.org/grpc/credentials"
	grpcInsecure "google.golang.org/grpc/credentials/insecure"

	"myagent/config"
	"myagent/logger"

	pb "linux-go/linux-grpc"
)

type AgentClient struct {
	client       pb.LinuxServiceClient
	clientConfig config.AgentClientConfig
	logger       *logger.Logger

	// Mapping state — each server returns its own mapping ID for this agent,
	// so it must be tracked per client. Once mappingFound is true, no more
	// mapping requests are issued to this server.
	mappingID          string
	mappingFound       bool
	lastMappingAttempt time.Time
}

func NewAgentClient(addr string, useTLS bool, skipVerify bool) (*AgentClient, error) {
	var creds grpc.DialOption
	if useTLS {
		creds = grpc.WithTransportCredentials(credentials.NewTLS(&tls.Config{
			InsecureSkipVerify: skipVerify,
		}))
	} else {
		creds = grpc.WithTransportCredentials(grpcInsecure.NewCredentials())
	}

	conn, err := grpc.NewClient(
		addr,
		creds,
	)
	if err != nil {
		return nil, err
	}

	client := pb.NewLinuxServiceClient(conn)
	return &AgentClient{client: client, logger: logger.GetLogger("application")}, nil
}

func (ac *AgentClient) RpcCtx(ctx context.Context) (context.Context, context.CancelFunc) {
	timeout := ac.clientConfig.GetTimeoutDuration()
	if timeout <= 0 {
		timeout = 60 * time.Second // default, matches InitializeAgent's fallback
	}
	return context.WithTimeout(ctx, timeout)
}

func (ac *AgentClient) InitializeAgent(ctx context.Context, agentId string) (selfMonUUID string, resolvedAgentId string, err error) {
	timeout_ctx, cancel := context.WithTimeout(ctx, 60_000_000_000) //defualt 60 seconds for first connection
	defer cancel()
	resp, err := ac.client.Initialize(timeout_ctx, &pb.InitializeRequest{AgentId: agentId})
	if err != nil {
		return "", "", err
	}
	ac.clientConfig = *config.NewAgentClientConfig(resp.SendIntervalSeconds, resp.SendOffsetSeconds, 60)
	ac.logger.Info("Initialized agent client config: %+v", ac.clientConfig)
	return resp.SelfMonUuid, resp.ResolvedAgentId, nil
}

func (ac *AgentClient) GetClientConfig() config.AgentClientConfig {
	return ac.clientConfig
}

func (ac *AgentClient) SendMetrics(ctx context.Context, metricBatch *pb.MetricBatch) error {
	//timeout_ctx, cancel := context.WithTimeout(ctx, ac.clientConfig.GetTimeoutDuration())
	//defer cancel()
	_, err := ac.client.SendMetricBatch(ctx, metricBatch)
	return err
}

func (ac *AgentClient) SendArchitecture(ctx context.Context, archBatch *pb.ArchitectureBatch) error {
	//timeout_ctx, cancel := ac.RpcCtx(ctx)
	//defer cancel()
	_, err := ac.client.SendArchitecture(ctx, archBatch)
	return err
}

func (ac *AgentClient) GetAgentMappingInfo(ctx context.Context, mappingRequest *pb.MappingRequest) (*pb.MappingResponse, error) {
	timeout_ctx, cancel := ac.RpcCtx(ctx)
	defer cancel()
	return ac.client.GetAgentMappingInfo(timeout_ctx, mappingRequest)
}

// MappingID returns the mapping ID resolved for this client, or "" if none
// has been resolved yet.
func (ac *AgentClient) MappingID() string {
	return ac.mappingID
}

// HasMapping returns true once the server has returned a mapping ID for this
// agent — at that point no more mapping requests should be issued to it.
func (ac *AgentClient) HasMapping() bool {
	return ac.mappingFound
}

// ResolveMappingIfNeeded asks the server for this agent's mapping ID, but
// only when:
//   - no mapping has been resolved yet for this client, AND
//   - at least retryInterval has passed since the previous attempt.
//
// On a successful lookup the result is cached on the client and no further
// mapping requests will be issued to this server.
// ResolveMappingIfNeeded asks the server for this agent's mapping ID and
// returns true if mapping was newly resolved on this call.
func (ac *AgentClient) ResolveMappingIfNeeded(ctx context.Context, req *pb.MappingRequest, retryInterval time.Duration) bool {
	if ac.mappingFound {
		return false
	}
	if !ac.lastMappingAttempt.IsZero() && time.Since(ac.lastMappingAttempt) < retryInterval {
		return false
	}
	ac.lastMappingAttempt = time.Now()

	resp, err := ac.GetAgentMappingInfo(ctx, req)
	if err != nil {
		ac.logger.Warn("Mapping request failed for agent %s: %v", req.GetAgentId(), err)
		return false
	}
	if resp.GetFound() && resp.GetItemId() != "" {
		ac.mappingID = resp.GetItemId()
		ac.mappingFound = true
		ac.logger.Info("Agent %s mapped to item %s on this server", req.GetAgentId(), ac.mappingID)
		return true
	}
	ac.logger.Info("Agent %s not yet mapped on this server, will retry in %s", req.GetAgentId(), retryInterval)
	return false
}

func (ac *AgentClient) SendConfigurationMetrics(ctx context.Context, confBatch *pb.ItemPropertyObject) error {
	//timeout_ctx, cancel := ac.RpcCtx(ctx)
	//defer cancel()
	_, err := ac.client.SendItemProperties(ctx, confBatch)
	return err
}

func (ac *AgentClient) SendSysLogs(ctx context.Context, sysLogBatch *pb.SysLogEntryBatch) error {
	//timeout_ctx, cancel := ac.RpcCtx(ctx)
	//defer cancel()
	_, err := ac.client.SendSysLogEntries(ctx, sysLogBatch)
	return err
}

func (ac *AgentClient) SendProcessSnapshots(ctx context.Context, batch *pb.ProcessSnapshotBatch) error {
	_, err := ac.client.SendProcessSnapshots(ctx, batch)
	return err
}
