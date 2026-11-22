package main

import (
	"bufio"
	"bytes"
	"encoding/binary"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"linux-go/proxyproto"
	"net"
	"runtime"
	"sync/atomic"
	"time"
)

var grpcPreface = []byte("PRI * HTTP/2.0\r\n\r\nSM\r\n\r\n")

const handshakeSniffTimeout = 5 * time.Second
const backendDialTimeout = 5 * time.Second

// Routing config

type RoutingConfig struct {
	ListenAddr string `json:"listen_addr"`

	LegacyPlain string `json:"legacy_plain"`
	LegacyTLS   string `json:"legacy_tls"`
	GrpcPlain   string `json:"grpc_plain"`
	GrpcTLS     string `json:"grpc_tls"`

	TLSCertPEM string `json:"tls_cert_pem"`
	TLSKeyPEM  string `json:"tls_key_pem"`
}

var currentConfig atomic.Value // *RoutingConfig

func waitForConfig() *RoutingConfig {
	for {
		if cfg := currentConfig.Load(); cfg != nil {
			return cfg.(*RoutingConfig)
		}
		time.Sleep(500 * time.Millisecond)
	}
}

func waitForConfigTimeout(d time.Duration) *RoutingConfig {
	deadline := time.Now().Add(d)
	for {
		if cfg := currentConfig.Load(); cfg != nil {
			return cfg.(*RoutingConfig)
		}
		if time.Now().After(deadline) {
			return nil
		}
		time.Sleep(500 * time.Millisecond)
	}
}

// Peekable connection

type peekConn struct {
	net.Conn
	r *bufio.Reader
}

func (p *peekConn) Read(b []byte) (int, error) {
	return p.r.Read(b)
}

// Listener manager

type ListenerManager struct {
	current     net.Listener
	currentPort string
	update      chan string
}

func NewListenerManager() *ListenerManager {
	return &ListenerManager{
		update: make(chan string, 1),
	}
}

func (lm *ListenerManager) Run() {
	for addr := range lm.update {

		if addr == lm.currentPort {
			continue
		}

		fmt.Println("Switching data listener to", addr)

		ln, err := net.Listen("tcp", addr)
		if err != nil {
			fmt.Println("Listen failed:", err)
			continue
		}

		old := lm.current
		lm.current = ln
		lm.currentPort = addr

		if old != nil {
			old.Close()
		}

		go lm.acceptLoop(ln)
	}
}

func (lm *ListenerManager) acceptLoop(ln net.Listener) {
	for {
		conn, err := ln.Accept()
		if err != nil {
			return
		}
		go handleConnection(conn)
	}
}

// Main

var (
	defaultAddr = flag.String("listen", ":8162", "Default data listen address")
	controlAddr = flag.String("control", ":8166", "Control plane listen address")
)

func main() {
	flag.Parse()
	runtime.GOMAXPROCS(runtime.NumCPU())

	lm := NewListenerManager()
	go lm.Run()

	// Start listening immediately on the default address
	lm.update <- *defaultAddr

	go startControlPlane(*controlAddr, lm)

	fmt.Println("Waiting for initial config...")
	waitForConfig()

	select {}
}

// Control plane

func startControlPlane(addr string, lm *ListenerManager) {
	ln, err := net.Listen("tcp", addr)
	if err != nil {
		panic(err)
	}

	fmt.Println("Control plane listening on", addr)

	for {
		conn, err := ln.Accept()
		if err != nil {
			// The listener being closed is terminal — stop.
			if errors.Is(err, net.ErrClosed) {
				fmt.Println("Control plane listener closed, stopping:", err)
				return
			}
			fmt.Println("Control plane accept error, backing off:", err)
			time.Sleep(50 * time.Millisecond)
			continue
		}
		go handleConfig(conn, lm)
	}
}

func handleConfig(conn net.Conn, lm *ListenerManager) {
	defer conn.Close()

	var cfg RoutingConfig
	if err := json.NewDecoder(conn).Decode(&cfg); err != nil {
		fmt.Println("Invalid config:", err)
		return
	}

	if cfg.ListenAddr == "" ||
		cfg.LegacyPlain == "" ||
		cfg.LegacyTLS == "" ||
		cfg.GrpcPlain == "" ||
		cfg.GrpcTLS == "" {
		fmt.Println("Incomplete config rejected")
		return
	}

	old := currentConfig.Load()
	currentConfig.Store(&cfg)

	if old == nil || old.(*RoutingConfig).ListenAddr != cfg.ListenAddr {
		lm.update <- cfg.ListenAddr
	}

	fmt.Println("Config applied")
}

// Data plane

func handleConnection(raw net.Conn) {
	cfg := waitForConfigTimeout(10 * time.Second)
	if cfg == nil {
		fmt.Printf("Dropping connection from %s: no config after timeout\n", raw.RemoteAddr())
		raw.Close()
		return
	}

	raw.SetReadDeadline(time.Now().Add(handshakeSniffTimeout))

	br := bufio.NewReader(raw)
	b, err := br.Peek(1)
	if err != nil {
		raw.Close()
		return
	}

	pc := &peekConn{Conn: raw, r: br}

	if b[0] == 0x16 {
		fmt.Printf("New connection from %s → TLS\n", raw.RemoteAddr())
		handleTLS(pc, cfg)
	} else {
		fmt.Printf("New connection from %s → plain (first byte: 0x%02x)\n", raw.RemoteAddr(), b[0])
		handlePlain(pc, cfg)
	}
}

// ---------------- TLS passthrough ----------------

// handleTLS sniffs the ALPN protocols from the TLS ClientHello without
// terminating TLS, then passes through the raw connection to the backend.
// The backend handles TLS termination itself.
func handleTLS(conn *peekConn, cfg *RoutingConfig) {
	alpn, err := parseALPNFromClientHello(conn.r)
	if err != nil {
		fmt.Println("✗ failed to parse ClientHello:", err)
		conn.Close()
		return
	}

	hasH2 := false
	for _, proto := range alpn {
		if proto == "h2" {
			hasH2 = true
			break
		}
	}

	if hasH2 {
		fmt.Println("→ routing to gRPC TLS:", cfg.GrpcTLS, "ALPN:", alpn)
		proxy(conn, cfg.GrpcTLS)
	} else {
		fmt.Println("→ routing to legacy TLS:", cfg.LegacyTLS, "ALPN:", alpn)
		proxy(conn, cfg.LegacyTLS)
	}
}

// parseALPNFromClientHello peeks at the TLS ClientHello record to extract
// ALPN protocol names without consuming any bytes from the reader.
func parseALPNFromClientHello(r *bufio.Reader) ([]string, error) {
	// TLS record header: type(1) + version(2) + length(2)
	header, err := r.Peek(5)
	if err != nil {
		return nil, fmt.Errorf("peek record header: %w", err)
	}
	if header[0] != 0x16 {
		return nil, fmt.Errorf("not a TLS handshake record (type=0x%02x)", header[0])
	}
	recordLen := int(binary.BigEndian.Uint16(header[3:5]))

	// Peek the entire TLS record
	full, err := r.Peek(5 + recordLen)
	if err != nil {
		return nil, fmt.Errorf("peek full record: %w", err)
	}

	rec := full[5:] // skip record header

	// Handshake header: type(1) + length(3)
	if len(rec) < 4 || rec[0] != 0x01 { // 0x01 = ClientHello
		return nil, fmt.Errorf("not a ClientHello (type=0x%02x)", rec[0])
	}
	rec = rec[4:]

	// ClientHello: version(2) + random(32)
	if len(rec) < 34 {
		return nil, fmt.Errorf("ClientHello too short")
	}
	rec = rec[34:]

	// Session ID (variable length)
	if len(rec) < 1 {
		return nil, fmt.Errorf("no session ID length")
	}
	sidLen := int(rec[0])
	rec = rec[1+sidLen:]

	// Cipher suites (variable length)
	if len(rec) < 2 {
		return nil, fmt.Errorf("no cipher suites length")
	}
	csLen := int(binary.BigEndian.Uint16(rec[:2]))
	rec = rec[2+csLen:]

	// Compression methods (variable length)
	if len(rec) < 1 {
		return nil, fmt.Errorf("no compression methods length")
	}
	cmLen := int(rec[0])
	rec = rec[1+cmLen:]

	// Extensions total length
	if len(rec) < 2 {
		return nil, nil // no extensions
	}
	extTotal := int(binary.BigEndian.Uint16(rec[:2]))
	rec = rec[2:]
	if len(rec) > extTotal {
		rec = rec[:extTotal]
	}

	// Walk extensions looking for ALPN (type 0x0010)
	for len(rec) >= 4 {
		extType := binary.BigEndian.Uint16(rec[:2])
		extLen := int(binary.BigEndian.Uint16(rec[2:4]))
		rec = rec[4:]
		if len(rec) < extLen {
			break
		}
		if extType == 0x0010 { // ALPN
			return parseALPNExtension(rec[:extLen])
		}
		rec = rec[extLen:]
	}

	return nil, nil // no ALPN extension found
}

func parseALPNExtension(data []byte) ([]string, error) {
	if len(data) < 2 {
		return nil, fmt.Errorf("ALPN extension too short")
	}
	listLen := int(binary.BigEndian.Uint16(data[:2]))
	data = data[2:]
	if len(data) < listLen {
		return nil, fmt.Errorf("ALPN list truncated")
	}
	data = data[:listLen]

	var protos []string
	for len(data) > 0 {
		strLen := int(data[0])
		data = data[1:]
		if len(data) < strLen {
			break
		}
		protos = append(protos, string(data[:strLen]))
		data = data[strLen:]
	}
	return protos, nil
}

// ---------------- Plain ----------------

func handlePlain(conn *peekConn, cfg *RoutingConfig) {
	// The first byte is already buffered from handleConnection.
	// gRPC preface starts with 'P' (0x50) — if it doesn't match,
	// route to legacy immediately without waiting for more bytes.
	first, _ := conn.r.Peek(1)
	if len(first) > 0 && first[0] == grpcPreface[0] {
		b, err := conn.r.Peek(len(grpcPreface))
		if err == nil && bytes.Equal(b, grpcPreface) {
			fmt.Println("→ routing to gRPC plain:", cfg.GrpcPlain)
			proxy(conn, cfg.GrpcPlain)
			return
		}
	}
	fmt.Println("→ routing to legacy plain:", cfg.LegacyPlain)
	proxy(conn, cfg.LegacyPlain)
}

// Transparent TCP proxy

func proxy(client net.Conn, target string) {
	client.SetReadDeadline(time.Time{})

	backend, err := net.DialTimeout("tcp", target, backendDialTimeout)
	if err != nil {
		fmt.Println("✗ dial backend failed:", target, err)
		client.Close()
		return
	}
	fmt.Println("✓ connected to backend:", target)

	// Carry the real client peer to the backend via PROXY v2.
	if err := proxyproto.WriteV2Header(backend, client.RemoteAddr(), backend.LocalAddr()); err != nil {
		fmt.Println("✗ write PROXY header failed:", err)
		client.Close()
		backend.Close()
		return
	}

	go func() {
		defer client.Close()
		defer backend.Close()
		io.Copy(backend, client)
	}()

	go func() {
		defer client.Close()
		defer backend.Close()
		io.Copy(client, backend)
	}()
}
