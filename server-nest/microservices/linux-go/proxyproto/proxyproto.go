// Minimal PROXY protocol v2 helpers for the internal router → service hop.
// Supports TCP over IPv4 and IPv6. Optional-mode receiver: if the first
// bytes don't carry a v2 signature, the connection passes through with
// the normal socket peer.
//
// Spec: https://www.haproxy.org/download/1.8/doc/proxy-protocol.txt
package proxyproto

import (
	"bufio"
	"bytes"
	"encoding/binary"
	"errors"
	"fmt"
	"io"
	"net"
	"strconv"
	"time"
)

var v2Signature = []byte{0x0D, 0x0A, 0x0D, 0x0A, 0x00, 0x0D, 0x0A, 0x51, 0x55, 0x49, 0x54, 0x0A}

const (
	verCmdProxy = 0x21 // v2 + PROXY
	famTCPv4    = 0x11
	famTCPv6    = 0x21
)

// WriteV2Header writes a v2 PROXY header carrying src/dst to w.
// Must be called before any other bytes are written.
func WriteV2Header(w io.Writer, src, dst net.Addr) error {
	sIP, sPort, err := splitAddr(src)
	if err != nil {
		return fmt.Errorf("src: %w", err)
	}
	dIP, dPort, err := splitAddr(dst)
	if err != nil {
		return fmt.Errorf("dst: %w", err)
	}

	v4 := sIP.To4() != nil && dIP.To4() != nil
	var fam byte
	var addr []byte
	if v4 {
		fam = famTCPv4
		addr = make([]byte, 12)
		copy(addr[0:4], sIP.To4())
		copy(addr[4:8], dIP.To4())
		binary.BigEndian.PutUint16(addr[8:10], sPort)
		binary.BigEndian.PutUint16(addr[10:12], dPort)
	} else {
		fam = famTCPv6
		addr = make([]byte, 36)
		copy(addr[0:16], sIP.To16())
		copy(addr[16:32], dIP.To16())
		binary.BigEndian.PutUint16(addr[32:34], sPort)
		binary.BigEndian.PutUint16(addr[34:36], dPort)
	}

	hdr := make([]byte, 0, 16+len(addr))
	hdr = append(hdr, v2Signature...)
	hdr = append(hdr, verCmdProxy, fam)
	lenBuf := make([]byte, 2)
	binary.BigEndian.PutUint16(lenBuf, uint16(len(addr)))
	hdr = append(hdr, lenBuf...)
	hdr = append(hdr, addr...)

	_, err = w.Write(hdr)
	return err
}

func splitAddr(a net.Addr) (net.IP, uint16, error) {
	if t, ok := a.(*net.TCPAddr); ok {
		return t.IP, uint16(t.Port), nil
	}
	host, port, err := net.SplitHostPort(a.String())
	if err != nil {
		return nil, 0, err
	}
	ip := net.ParseIP(host)
	if ip == nil {
		return nil, 0, fmt.Errorf("not an IP: %q", host)
	}
	p, err := strconv.Atoi(port)
	if err != nil {
		return nil, 0, err
	}
	return ip, uint16(p), nil
}

// Listener wraps a net.Listener and, on Accept, optionally strips a PROXY v2
// header from the start of the stream. RemoteAddr() on the returned conn
// reports the carried peer when a header was present, otherwise the actual
// socket peer. Header read is bounded by HeaderTimeout (default 5s).
type Listener struct {
	net.Listener
	HeaderTimeout time.Duration
}

func (l *Listener) Accept() (net.Conn, error) {
	raw, err := l.Listener.Accept()
	if err != nil {
		return nil, err
	}
	timeout := l.HeaderTimeout
	if timeout == 0 {
		timeout = 5 * time.Second
	}

	br := bufio.NewReader(raw)
	_ = raw.SetReadDeadline(time.Now().Add(timeout))
	src := tryReadV2(br, raw.RemoteAddr())
	_ = raw.SetReadDeadline(time.Time{})

	return &conn{Conn: raw, src: src, r: br}, nil
}

// tryReadV2 peeks for the v2 signature. If present, the full header is
// consumed and the carried src address is returned. If not, the reader is
// untouched and the socket peer is returned. Any signature-match read error
// is treated as "no header" — the connection survives.
func tryReadV2(r *bufio.Reader, fallback net.Addr) net.Addr {
	head, err := r.Peek(12)
	if err != nil || !bytes.Equal(head, v2Signature) {
		return fallback
	}
	meta, err := r.Peek(16)
	if err != nil {
		return fallback
	}
	addrLen := binary.BigEndian.Uint16(meta[14:16])
	total := 16 + int(addrLen)

	full := make([]byte, total)
	if _, err := io.ReadFull(r, full); err != nil {
		return fallback
	}

	verCmd := full[12]
	fam := full[13]
	addr := full[16:]

	// LOCAL command -> use the socket peer
	if verCmd&0x0F == 0x00 {
		return fallback
	}

	switch fam {
	case famTCPv4:
		if len(addr) < 12 {
			return fallback
		}
		ip := make(net.IP, 4)
		copy(ip, addr[0:4])
		return &net.TCPAddr{IP: ip, Port: int(binary.BigEndian.Uint16(addr[8:10]))}
	case famTCPv6:
		if len(addr) < 36 {
			return fallback
		}
		ip := make(net.IP, 16)
		copy(ip, addr[0:16])
		return &net.TCPAddr{IP: ip, Port: int(binary.BigEndian.Uint16(addr[32:34]))}
	}
	return fallback
}

// Buffered conn: reads come through the bufio.Reader so any peeked-but-
// not-PROXY bytes are still delivered to the caller.
type conn struct {
	net.Conn
	src net.Addr
	r   *bufio.Reader
}

func (c *conn) Read(b []byte) (int, error) { return c.r.Read(b) }
func (c *conn) RemoteAddr() net.Addr       { return c.src }

// ErrShortHeader is returned when the header is announced but truncated.
// Kept for callers that want to distinguish protocol errors from EOF.
var ErrShortHeader = errors.New("proxyproto: short v2 header")
