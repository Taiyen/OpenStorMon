package manager

import (
	"context"
	"fmt"
	"myagent/builders"
	"myagent/client"
	"myagent/config"
	"myagent/logger"
	"myagent/model"
	"myagent/system"
	"sort"
	"sync"
	"time"
)

// dumpCollectedData prints the architectures, configuration and metrics gathered
// in a single collection cycle to stdout. It is used only by debug/-d mode so
// the data can be inspected before it is sent to the server. Keys are sorted so
// the output is stable between runs.
func dumpCollectedData(archs []model.Architecture, conf model.ConfigurationMetricsCollection, col model.EntityMetricsCollection, sysLogs []model.SyslogEntry) {
	fmt.Println("\n========== Collected data (debug) ==========")

	fmt.Printf("\n-- Architectures (%d) --\n", len(archs))
	for i := range archs {
		a := &archs[i]
		fmt.Printf("  [%s] item=%s label=%q subsystem=%s agentType=%s\n",
			a.GetHWType(), a.GetItemID(), a.GetLabel(), a.GetSubsystem(), a.GetAgentType())
		if len(a.GetParents()) > 0 {
			fmt.Printf("    parents=%v\n", a.GetParents())
		}
		if len(a.GetChildren()) > 0 {
			fmt.Printf("    children=%v\n", a.GetChildren())
		}
		if a.GetAgentMapping() != "" {
			fmt.Printf("    agentMapping=%s\n", a.GetAgentMapping())
		}
	}

	fmt.Printf("\n-- Configuration (%d items) --\n", len(conf))
	for _, uuid := range sortedKeys(conf) {
		fmt.Printf("  uuid=%s\n", uuid)
		metrics := conf[uuid]
		for _, key := range sortedKeys(metrics) {
			fmt.Printf("    %s = %s\n", key, metrics[key])
		}
	}

	fmt.Printf("\n-- Metrics (%d entity types) --\n", len(col))
	for entityType, mc := range col {
		fmt.Printf("  [%s]\n", entityType)
		for _, uuid := range sortedKeys(mc) {
			fmt.Printf("    uuid=%s\n", uuid)
			set := mc[uuid]
			for _, name := range sortedKeys(set) {
				fmt.Printf("      %s = %s\n", name, set[name].Value)
			}
		}
	}

	if len(sysLogs) > 0 {
		fmt.Printf("\n-- Syslogs (%d) --\n", len(sysLogs))
		for _, e := range sysLogs {
			fmt.Printf("  [%s] item=%s %s\n", e.Level, e.ItemId, e.Message)
		}
	}

	fmt.Println("\n============================================")
}

// sortedKeys returns the keys of any string-keyed map in sorted order.
func sortedKeys[V any](m map[string]V) []string {
	keys := make([]string, 0, len(m))
	for k := range m {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	return keys
}

type Manager struct {
	// Add fields as necessary
	clients []*client.AgentClient
	system  system.SystemInterface

	wg   sync.WaitGroup
	lock sync.Mutex

	ctx    context.Context
	cancel context.CancelFunc

	bufferedMetricsSamples []model.TimestampedMetricsCollection
	bufferedArchitectures  []model.Architecture
	bufferedConfigurations model.ConfigurationMetricsCollection
	bufferedSysLogs        []model.SyslogEntry

	lastFlush              time.Time
	firstRun               bool

	logger                 *logger.Logger
}

// mappingRetryInterval is how often the agent re-asks each server for its
// mapping ID while that server has not yet returned one. Mapping state is
// tracked per AgentClient — once a server resolves it, that client stops
// asking. Different system types (linux/aix/power/...) build their own
// MappingRequest via SystemInterface.BuildMappingRequest.
const mappingRetryInterval = time.Hour

//TODO: manager saves metrics even after send failure, and retries sending them later
//TODO: manager retries clients periodically if they fail

func NewManager(cfg config.AgentConfig) *Manager {

	return &Manager{
		clients:  make([]*client.AgentClient, 0),
		system:   system.NewSystem(cfg),
		logger:   logger.GetLogger("application"),
		firstRun: true,
	}
}

func (m *Manager) Init() {
	err := m.LoadClients()
	//TODO: try again later if failed
	if err != nil {
		m.logger.Error("Failed to load clients: %v", err)
	}
	m.system.InitCollectorManager()
}

func (m *Manager) LoadClients() error {
	config := m.system.GetConfig()
	var err error
	err = nil
	//init per server gRPC clients
	grpcClients := make([]*client.AgentClient, 0)
	//assume one server for now
	for _, addr := range config.GetServersWithPorts() {
		grpcClient, err := client.NewAgentClient(fmt.Sprintf("%s", addr), config.TLS, config.TLSSkipVerify)
		if err != nil {
			m.logger.Error("Failed to create gRPC client: %v", err)
			err = fmt.Errorf("failed to create gRPC client: %v", err)
			break
		}
		_, resolvedAgentId, initErr := grpcClient.InitializeAgent(context.Background(), m.system.GetHostId())
		if initErr != nil {
			m.logger.Error("Failed to initialize gRPC client for %s: %v", addr, initErr)
		} else if resolvedAgentId != "" && resolvedAgentId != m.system.GetHostId() {
			m.logger.Info("Server %s resolved agent id %s -> %s, updating", addr, m.system.GetHostId(), resolvedAgentId)
			m.system.SetHostId(resolvedAgentId)
		}
		m.logger.Info("Created gRPC client: %v", grpcClient.GetClientConfig())
		grpcClients = append(grpcClients, grpcClient)
	}
	m.clients = grpcClients
	return err
}

// RunDebugMode performs a single test cycle, mirroring the old lpar2rrd agent's
// -d option: it verifies the agent can reach at least one configured server,
// then collects one minute of metric samples and sends everything immediately.
//
// It deliberately does NOT use the periodic loop or buffering: if no server can
// be reached it stops right away (returning an error) instead of starting up.
func (m *Manager) RunDebugMode() error {
	m.ctx, m.cancel = context.WithCancel(context.Background())
	defer m.cancel()

	cfg := m.system.GetConfig()
	addrs := cfg.GetServersWithPorts()
	if len(addrs) == 0 {
		return fmt.Errorf("no target servers configured")
	}

	// 1) Test the connection to each configured server. Initialize is the first
	//    real gRPC call (grpc.NewClient dials lazily), so a successful response
	//    means the server is reachable and we also pick up its send config.
	fmt.Println("Testing connection to server(s)...")
	reachable := make([]*client.AgentClient, 0, len(addrs))
	for _, addr := range addrs {
		c, err := client.NewAgentClient(addr, cfg.TLS, cfg.TLSSkipVerify)
		if err != nil {
			fmt.Printf("  - %s: FAILED to create client (%v)\n", addr, err)
			continue
		}
		_, resolvedID, err := c.InitializeAgent(m.ctx, m.system.GetHostId())
		if err != nil {
			fmt.Printf("  - %s: connection FAILED (%v)\n", addr, err)
			continue
		}
		if resolvedID != "" && resolvedID != m.system.GetHostId() {
			m.system.SetHostId(resolvedID)
		}
		fmt.Printf("  - %s: connected\n", addr)
		reachable = append(reachable, c)
	}
	if len(reachable) == 0 {
		return fmt.Errorf("could not connect to any configured server, aborting")
	}
	m.clients = reachable

	// 2) Collect one minute of metric samples. A single Collect() blocks for
	//    ~60s because the CPU collector runs `vmstat 60 2`, so this is already a
	//    full minute of sampling.
	m.system.InitCollectorManager()
	fmt.Println("Connection OK. Collecting one minute of metric samples...")
	col, archs, conf, sysLogs, err := m.system.Collect()
	if err != nil {
		return fmt.Errorf("failed to collect metrics: %w", err)
	}

	sample := model.TimestampedMetricsCollection{
		Timestamp: time.Now().Unix(),
		Metrics:   col,
	}
	if cfg.SelfMonitoring {
		conf.SetValue(m.system.GetHostId(), "selfmonitoring", "yes")
	}
	if cfg.Version != "" {
		conf.SetValue(m.system.GetHostId(), "version", cfg.Version)
	}
	conf.SetValue(m.system.GetHostId(), "isBetterAndFunctional", "yes")

	m.bufferedMetricsSamples = append(m.bufferedMetricsSamples, sample)
	m.bufferedArchitectures = model.ReplaceOldArchitectures(m.bufferedArchitectures, archs)
	if m.bufferedConfigurations == nil {
		m.bufferedConfigurations = make(model.ConfigurationMetricsCollection)
	}
	for uuid, metrics := range conf {
		for key, value := range metrics {
			m.bufferedConfigurations.SetValue(uuid, key, value)
		}
	}

	// Resolve mappings so the architecture is stamped with the right item id.
	m.RefreshMappings()

	// Print exactly what was collected so it can be eyeballed before sending.
	dumpCollectedData(m.bufferedArchitectures, m.bufferedConfigurations, col, sysLogs)

	// 3) Send everything immediately. The Flush helpers log per-server success
	//    or failure (visible because debug mode forces the logger to stdout).
	fmt.Printf("Collected %d metric entities and %d architectures. Sending to server(s)...\n", len(col), len(archs))
	m.FlushBufferedArchitectures()
	m.FlushBufferedConfigurations()
	m.FlushBufferedMetrics()
	if len(sysLogs) > 0 {
		m.FlushBufferedSyslogs(sysLogs)
	}

	fmt.Println("Debug run complete.")
	return nil
}

func (m *Manager) StartManager() {
	m.ctx, m.cancel = context.WithCancel(context.Background())
	m.wg.Add(1)
	m.loop()
}

func (m *Manager) StopManager() {
	if m.cancel != nil {
		m.cancel()
	}
	m.wg.Wait()
}

func (m *Manager) loop() {
	defer m.wg.Done()

	for {
		//timer triggered at the start of each minute
		now := time.Now()
		next := now.Truncate(time.Minute).Add(time.Minute)

		timer := time.NewTimer(time.Until(next))

		select {
		case <-m.ctx.Done():
			timer.Stop()
			return

		case <-timer.C:
			m.logger.Info("Collecting metrics at %v", time.Now())
			go m.CollectAndSendMetrics() //dosent blovck the loop so it gets right to truncating the next minute
			timer.Stop()
		}
	}
}

// RefreshMappings asks each unresolved client's server for this agent's
// mapping ID. Returns true if any client was newly mapped this call.
func (m *Manager) RefreshMappings() bool {
	if !m.system.GetMappingInformation() {
		return false
	}
	req := m.system.BuildMappingRequest()
	if req == nil {
		return false
	}
	newlyMapped := false
	for _, c := range m.clients {
		if c.ResolveMappingIfNeeded(m.ctx, req, mappingRetryInterval) {
			newlyMapped = true
		}
	}
	return newlyMapped
}

// archsWithMapping returns a copy of archs with the host's parent
// architecture stamped with the given mapping ID. If mappingID is empty,
// the original slice is returned unchanged.
func (m *Manager) archsWithMapping(archs []model.Architecture, mappingID string) []model.Architecture {
	if mappingID == "" {
		return archs
	}
	hostID := m.system.GetHostId()
	out := make([]model.Architecture, len(archs))
	copy(out, archs)
	for i := range out {
		if out[i].GetItemID() == hostID {
			out[i].SetAgentMapping(mappingID)
		}
	}
	return out
}

func (m *Manager) CollectAndSendMetrics() {
	// Resolve mapping concurrently so it never delays the collection start.
	// The channel is buffered so the goroutine never leaks even if we return early.
	mappingCh := make(chan bool, 1)
	go func() { mappingCh <- m.RefreshMappings() }()

	col, archs, conf, sysLogs, err := m.system.Collect()
	if err != nil {
		m.logger.Error("Failed to collect metrics: %v", err)
		return
	}

	currentTs := time.Now().Unix()
	sample := model.TimestampedMetricsCollection{
		Timestamp: currentTs,
		Metrics:   col,
	}

	if m.firstRun {
		if m.system.GetConfig().SelfMonitoring {
			conf.SetValue(m.system.GetHostId(), "selfmonitoring", "yes")
		}
		if m.system.GetConfig().Version != "" {
			conf.SetValue(m.system.GetHostId(), "version", m.system.GetConfig().Version)
		}
		conf.SetValue(m.system.GetHostId(), "isBetterAndFunctional", "yes")
	}

	m.AddMetricsSample(sample)
	m.AddArchitectures(archs)

	// Wait for mapping result
	if newlyMapped := <-mappingCh; newlyMapped {
		///m.lock.Lock()
		//m.FlushBufferedArchitectures()
		//m.lock.Unlock()
	}

	m.AddConfigurations(conf)
	m.AddSysLogs(sysLogs)

	if m.firstRun {
		m.firstRun = false
	}

	m.logger.Debug("Collected %d metrics and %d architectures at %d", len(col), len(archs), currentTs)
}

func (m *Manager) AddArchitectures(archs []model.Architecture) {
	m.logger.Info("Adding %d architectures to buffer", len(archs))
	m.lock.Lock()
	defer m.lock.Unlock()
	m.bufferedArchitectures = model.ReplaceOldArchitectures(m.bufferedArchitectures, archs)

	//if fisrt run or minutes at 0,15,30,45 flush architectures
	m.logger.Debug("Current minute: %d", time.Now().Minute())
	m.logger.Debug("First run: %v", m.firstRun)
	if m.firstRun || time.Now().Minute()%15 == 0 {
		m.FlushBufferedArchitectures()
	}
}

func (m *Manager) AddConfigurations(confs model.ConfigurationMetricsCollection) {
	m.logger.Info("Adding configurations to buffer")
	m.lock.Lock()
	defer m.lock.Unlock()
	if m.bufferedConfigurations == nil {
		m.bufferedConfigurations = make(model.ConfigurationMetricsCollection)
	}
	for uuid, metrics := range confs {
		for key, value := range metrics {
			m.bufferedConfigurations.SetValue(uuid, key, value)
		}
	}

	//if fisrt run or minutes at 0,15,30,45 flush configurations
	m.logger.Debug("Current minute: %d", time.Now().Minute())
	m.logger.Debug("First run: %v", m.firstRun)
	if m.firstRun || time.Now().Minute()%15 == 0 {
		m.FlushBufferedConfigurations()
	}
}

func (m *Manager) AddSysLogs(sysLogs []model.SyslogEntry) {
	m.logger.Info("Adding %d syslogs to buffer", len(sysLogs))
	m.lock.Lock()
	defer m.lock.Unlock()
	m.bufferedSysLogs = append(m.bufferedSysLogs, sysLogs...)
	//if fisrt run or minutes at 0,15,30,45 flush syslogs
	if m.firstRun || time.Now().Minute()%15 == 0 || len(m.bufferedSysLogs) >= 1000 {
		m.FlushBufferedSyslogs(m.bufferedSysLogs)
		m.bufferedSysLogs = []model.SyslogEntry{} //clear buffer after sending
	}
}

func (m *Manager) AddMetricsSample(sample model.TimestampedMetricsCollection) {
	m.logger.Debug("Adding metrics sample %v to buffer", sample)
	m.lock.Lock()
	defer m.lock.Unlock()
	m.bufferedMetricsSamples = append(m.bufferedMetricsSamples, sample)
	if len(m.bufferedMetricsSamples) >= 5 { // 5 minutes of data
		//TODO: like every client has different settings :/ so we will have to change it so it gets flushed once the biggest setting is reached
		//but how can we know which part of batch to send to clients with smaller buffer sizes?
		m.FlushBufferedMetrics()
	}
}

func (m *Manager) FlushBufferedMetrics() {

	// Send the buffered metrics to each client
	protoBatch, err := builders.BuildLinuxSystemMetricBatches(m.system.GetHostId(), m.bufferedMetricsSamples)
	if err != nil {
		m.logger.Error("Failed to build metric batch: %v", err)
		return
	}
	for _, client := range m.clients {

		err := client.SendMetrics(m.ctx, protoBatch)
		if err != nil {
			m.logger.Error("Failed to send metrics to client: %v", err)
		} else {
			m.logger.Info("Successfully sent metrics to client %s", m.system.GetHostId())
		}
	}

	// Clear the buffered samples
	m.bufferedMetricsSamples = []model.TimestampedMetricsCollection{}
}

func (m *Manager) FlushBufferedArchitectures() {
	m.logger.Info("Flushing buffered architectures...,")
	// Send the buffered architectures to each client
	for _, client := range m.clients {
		m.logger.Debug("Flushing architectures to client: %v", client.GetClientConfig())
		m.logger.Debug("Architectures to send: %d", len(m.bufferedArchitectures))
		err := client.SendArchitecture(m.ctx, builders.ArchitectureToProtoArchBatch(m.archsWithMapping(m.bufferedArchitectures, client.MappingID())))
		if err != nil {
			m.logger.Error("Failed to send architectures to client: %v", err)
		} else {
			m.logger.Info("Successfully sent architectures to client %s, length: %d", m.system.GetHostId(), len(m.bufferedArchitectures))
		}
	}

	// Clear the buffered architectures
	m.bufferedArchitectures = []model.Architecture{}
}

func (m *Manager) FlushBufferedConfigurations() {
	m.logger.Info("Flushing buffered configurations...,")
	// Send the buffered configurations to each client
	for _, client := range m.clients {
		m.logger.Debug("Flushing configurations to client: %v", client.GetClientConfig())
		m.logger.Debug("Configurations to send: %d", len(m.bufferedConfigurations))
		err := client.SendConfigurationMetrics(m.ctx, builders.ConfCollectionToProtoConfBatch(m.bufferedConfigurations))
		if err != nil {
			m.logger.Error("Failed to send configurations to client: %v", err)
		} else {
			m.logger.Info("Successfully sent configurations to client %s", m.system.GetHostId())
		}
	}
}

func (m *Manager) FlushBufferedSyslogs(sysLogs []model.SyslogEntry) {
	//batch by 1000 and send to each client
	//cos of grpc message size limits and also we dont want to flood the network if there are a lot of syslogs
	batchSize := 1000
	for _, client := range m.clients {
		for i := 0; i < len(sysLogs); i += batchSize {
			end := i + batchSize
			if end > len(sysLogs) {
				end = len(sysLogs)
			}
			batch := sysLogs[i:end]
			err := client.SendSysLogs(m.ctx, builders.SysLogEntriesToProtoSysLogBatch(batch))
			if err != nil {
				m.logger.Error("Failed to send syslogs to client: %v", err)
			} else {
				m.logger.Info("Successfully sent %d syslogs to client %s", len(batch), m.system.GetHostId())
			}
		}
	}

}
