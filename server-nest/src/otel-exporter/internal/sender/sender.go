package sender

import (
	"bytes"
	"compress/gzip"
	"crypto/tls"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"sync"
	"time"
)

type Sender struct {
	http *http.Client

	// splitting a batch turns one push into a burst, which trips vendor rate limits
	mu       sync.Mutex
	lastSent map[string]time.Time
}

func New(insecureTLS bool) *Sender {
	return &Sender{
		http: &http.Client{
			Timeout: 120 * time.Second,
			Transport: &http.Transport{
				TLSClientConfig: &tls.Config{InsecureSkipVerify: insecureTLS},
			},
		},
		lastSent: map[string]time.Time{},
	}
}

type Target struct {
	Endpoint string
	Headers  map[string]string
	// wire format of the body: the `encoding` quirk, "json" or "protobuf"
	Encoding string
	// requests per second the destination tolerates; nil means unpaced
	MaxRequestsPerSecond *int
}

const (
	contentTypeJSON     = "application/json"
	contentTypeProtobuf = "application/x-protobuf"
)

func (t Target) contentType() string {
	if t.Encoding == "protobuf" {
		return contentTypeProtobuf
	}
	return contentTypeJSON
}

func (s *Sender) pace(t Target) {
	if t.MaxRequestsPerSecond == nil || *t.MaxRequestsPerSecond <= 0 {
		return
	}

	gap := time.Second / time.Duration(*t.MaxRequestsPerSecond)

	s.mu.Lock()
	wait := time.Duration(0)
	if last, ok := s.lastSent[t.Endpoint]; ok {
		if since := time.Since(last); since < gap {
			wait = gap - since
		}
	}
	// reserved before unlocking, so concurrent callers queue rather than collide
	s.lastSent[t.Endpoint] = time.Now().Add(wait)
	s.mu.Unlock()

	if wait > 0 {
		time.Sleep(wait)
	}
}

// retryable=true means the caller should leave the cursor alone and try again.
func (s *Sender) Send(t Target, body []byte) (retryable bool, err error) {
	s.pace(t)

	var buf bytes.Buffer
	zw := gzip.NewWriter(&buf)
	if _, err := zw.Write(body); err != nil {
		return false, err
	}
	if err := zw.Close(); err != nil {
		return false, err
	}

	req, err := http.NewRequest("POST", t.Endpoint, bytes.NewReader(buf.Bytes()))
	if err != nil {
		return false, err
	}
	req.Header.Set("Content-Type", t.contentType())
	req.Header.Set("Content-Encoding", "gzip")
	for k, v := range t.Headers {
		req.Header.Set(k, v)
	}

	res, err := s.http.Do(req)
	if err != nil {
		return true, err
	}
	defer res.Body.Close()

	payload, _ := io.ReadAll(io.LimitReader(res.Body, 2048))

	switch {
	case res.StatusCode >= 200 && res.StatusCode < 300:
		return false, nil
	case res.StatusCode == 429 || res.StatusCode >= 500:
		return true, fmt.Errorf("%s: %s", res.Status, payload)
	default:
		// 4xx other than 429: the request itself is wrong, retrying would spin
		return false, fmt.Errorf("%s: %s", res.Status, payload)
	}
}

func RetryAfter(res *http.Response, fallback time.Duration) time.Duration {
	if res == nil {
		return fallback
	}
	if v := res.Header.Get("Retry-After"); v != "" {
		if seconds, err := strconv.Atoi(v); err == nil && seconds > 0 {
			return time.Duration(seconds) * time.Second
		}
	}
	return fallback
}
