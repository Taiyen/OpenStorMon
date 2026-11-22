package controlplane

import (
	"bytes"
	"crypto/tls"
	"crypto/x509"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"time"
)

// Plan mirrors OtelPlan on the backend. Fetched once at startup - it is
// immutable for a given Xormon build.
type Plan struct {
	Version    string      `json:"version"`
	PlanHash   string      `json:"planHash"`
	Instrument string      `json:"instrument"`
	TimeColumn string      `json:"timeColumn"`
	Tables     []PlanTable `json:"tables"`
}

type PlanTable struct {
	Table          string       `json:"table"`
	Overflow       []string     `json:"overflow"`
	Class          string       `json:"class"`
	HwType         string       `json:"hw_type"`
	Subsystem      string       `json:"subsystem"`
	MinGranularity string       `json:"minGranularity"`
	Granularities  []string     `json:"granularities"`
	Columns        []PlanColumn `json:"columns"`
}

type PlanColumn struct {
	Column        string   `json:"column"`
	Name          string   `json:"name"`
	Unit          string   `json:"unit"`
	Scale         *float64 `json:"scale"`
	Aggregate     string   `json:"aggregate"`
	Granularities []string `json:"granularities"`
	Label         string   `json:"label"`
}

// Destination as the exporter consumes it
type Destination struct {
	ID          string            `json:"otel_destination_id"`
	Label       string            `json:"label"`
	Platform    string            `json:"platform"`
	Endpoint    string            `json:"endpoint"`
	IntervalMin int               `json:"interval_minutes"`
	Headers     map[string]string `json:"headers"`
	Quirks      Quirks            `json:"quirks"`
	Selections  []Selection       `json:"selections"`
}

// Quirks are the per-platform deviations from plain OTLP. The exporter obeys
// these flags and never branches on the platform itself, so a new backend is a
// row of config on the server rather than a release here.
type Quirks struct {
	// transport; only "http" is implemented, see OTEL_PROTOCOL on the server
	Protocol             string `json:"protocol"`
	Encoding             string `json:"encoding"`
	MaxPayloadBytes      int    `json:"maxPayloadBytes"`
	PercentStyle         string `json:"percentStyle"`
	AttributeStyle       string `json:"attributeStyle"`
	MaxRequestsPerSecond *int   `json:"maxRequestsPerSecond"`
	DefaultPath          string `json:"defaultPath"`
	AuthHeader           string `json:"authHeader"`
	AuthPrefix           string `json:"authPrefix"`
}

type Selection struct {
	ID            string   `json:"otel_selection_id"`
	Class         string   `json:"class"`
	HwType        string   `json:"hw_type"`
	Subsystem     string   `json:"subsystem"`
	Granularity   string   `json:"granularity"`
	Metrics       []string `json:"metrics"`
	Configuration []string `json:"configuration"`
	Enabled       bool     `json:"enabled"`
	Sources       []Source `json:"sources"`
}

type Source struct {
	HostcfgID string   `json:"hostcfg_id"`
	ItemIDs   []string `json:"item_ids"`
}

type Resource struct {
	ItemID     string            `json:"item_id"`
	HostcfgID  string            `json:"hostcfg_id"`
	Attributes map[string]string `json:"attributes"`
	Routes     []Route           `json:"routes"`
	Deleted    bool              `json:"deleted"`
	Revision   string            `json:"revision"`
}

type Route struct {
	DestinationID string   `json:"otel_destination_id"`
	Granularity   string   `json:"granularity"`
	Metrics       []string `json:"metrics"`
	Configuration []string `json:"configuration"`
}

type Resources struct {
	Resources []Resource `json:"resources"`
	Unknown   []string   `json:"unknown"`
	Next      string     `json:"next"`
}

type Client struct {
	base  string
	token string
	http  *http.Client

	destinationsETag string
	destinations     []Destination
}

func New(base, token, caCertPath string) *Client {
	tlsConfig := &tls.Config{InsecureSkipVerify: true}

	if caCertPath != "" {
		if pem, err := os.ReadFile(caCertPath); err == nil {
			pool := x509.NewCertPool()
			if pool.AppendCertsFromPEM(pem) {
				tlsConfig = pinnedTLS(pool)
			}
		}
	}

	return &Client{
		base:  base,
		token: token,
		http: &http.Client{
			Timeout:   60 * time.Second,
			Transport: &http.Transport{TLSClientConfig: tlsConfig},
		},
	}
}

func pinnedTLS(pool *x509.CertPool) *tls.Config {
	return &tls.Config{
		// disables Go's built in verification, replaced by the callback below
		InsecureSkipVerify: true,
		VerifyPeerCertificate: func(rawCerts [][]byte, _ [][]*x509.Certificate) error {
			if len(rawCerts) == 0 {
				return errors.New("control plane presented no certificate")
			}

			certs := make([]*x509.Certificate, 0, len(rawCerts))
			for _, raw := range rawCerts {
				cert, err := x509.ParseCertificate(raw)
				if err != nil {
					return fmt.Errorf("control plane certificate: %w", err)
				}
				certs = append(certs, cert)
			}

			opts := x509.VerifyOptions{Roots: pool, Intermediates: x509.NewCertPool()}
			for _, intermediate := range certs[1:] {
				opts.Intermediates.AddCert(intermediate)
			}

			if _, err := certs[0].Verify(opts); err != nil {
				return fmt.Errorf("control plane certificate not trusted: %w", err)
			}
			return nil
		},
	}
}

func (c *Client) Plan() (Plan, error) {
	var out struct {
		Data Plan `json:"data"`
	}
	err := c.do("GET", "/api/otel/v1/plan", nil, &out)
	return out.Data, err
}

func (c *Client) Destinations() ([]Destination, error) {
	var out struct {
		Data []Destination `json:"data"`
	}

	status, etag, err := c.conditional("/api/otel/v1/exporter/destinations", c.destinationsETag, &out)
	if err != nil {
		return nil, err
	}

	if status == http.StatusNotModified {
		return c.destinations, nil
	}

	c.destinations = out.Data
	c.destinationsETag = etag
	return c.destinations, nil
}

func (c *Client) Resources(itemIDs []string) (Resources, error) {
	var out struct {
		Data Resources `json:"data"`
	}
	body := map[string][]string{"itemIds": itemIDs}
	err := c.do("POST", "/api/otel/v1/resources", body, &out)
	return out.Data, err
}

// AllResources pages through every item, for cold start.
func (c *Client) AllResources(after string) (Resources, error) {
	var out struct {
		Data Resources `json:"data"`
	}
	path := "/api/otel/v1/resources/all"
	if after != "" {
		path += "?after=" + url.QueryEscape(after)
	}
	err := c.do("GET", path, nil, &out)
	return out.Data, err
}

func (c *Client) conditional(path, etag string, out any) (int, string, error) {
	req, err := http.NewRequest("GET", c.base+path, nil)
	if err != nil {
		return 0, "", err
	}
	req.Header.Set("Authorization", "Bearer "+c.token)
	if etag != "" {
		req.Header.Set("If-None-Match", etag)
	}

	res, err := c.http.Do(req)
	if err != nil {
		return 0, "", fmt.Errorf("GET %s: %w", path, err)
	}
	defer res.Body.Close()

	if res.StatusCode == http.StatusNotModified {
		// drain so the connection can be reused
		_, _ = io.Copy(io.Discard, res.Body)
		return res.StatusCode, etag, nil
	}

	payload, err := io.ReadAll(res.Body)
	if err != nil {
		return res.StatusCode, "", err
	}
	if res.StatusCode < 200 || res.StatusCode >= 300 {
		return res.StatusCode, "", fmt.Errorf("GET %s: %s: %s", path, res.Status, truncate(payload, 300))
	}
	if err := json.Unmarshal(payload, out); err != nil {
		return res.StatusCode, "", err
	}

	return res.StatusCode, res.Header.Get("ETag"), nil
}

func (c *Client) do(method, path string, body any, out any) error {
	var reader io.Reader
	if body != nil {
		encoded, err := json.Marshal(body)
		if err != nil {
			return err
		}
		reader = bytes.NewReader(encoded)
	}

	req, err := http.NewRequest(method, c.base+path, reader)
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+c.token)
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}

	res, err := c.http.Do(req)
	if err != nil {
		return fmt.Errorf("%s %s: %w", method, path, err)
	}
	defer res.Body.Close()

	payload, err := io.ReadAll(res.Body)
	if err != nil {
		return err
	}
	if res.StatusCode < 200 || res.StatusCode >= 300 {
		return fmt.Errorf("%s %s: %s: %s", method, path, res.Status, truncate(payload, 300))
	}
	return json.Unmarshal(payload, out)
}

func truncate(b []byte, n int) string {
	if len(b) <= n {
		return string(b)
	}
	return string(b[:n]) + "..."
}
