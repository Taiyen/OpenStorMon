package main

import (
	"context"
	"encoding/json"
	"fmt"
	pb "linux-go/linux-grpc"
	"net/http"
	"net/url"
	"strings"
)

/*
mapping functionality
*/

type MappingItem struct {
	item_id string
	label   string
}

// mappingResponse mirrors the JSON returned by the Nest mapping endpoint
// (ItemResponseDTO): a status code plus a nullable item payload. data is null
// (with a 200 status) when the agent isn't mapped yet.
type mappingResponse struct {
	StatusCode int `json:"statusCode"`
	Data       *struct {
		ItemID string `json:"item_id"`
		Label  string `json:"label"`
	} `json:"data"`
}

// uuidBigEndianFormat converts a UUID between the little-/mixed-endian and
// big-endian orderings of its first three fields. VMware can report a VM's
// SMBIOS UUID with the opposite byte order to what the agent reads from DMI
// (/sys/class/dmi/id/product_uuid), so when the straight mapping lookup misses
// we retry with this swapped form.
//
// It mirrors the old Perl agent's uuid_big_endian_format: the first three
// dash-separated groups (8, 4 and 4 hex chars) have their byte pairs reversed
// while the last two groups are left untouched. Applying it twice is a no-op.
// The input case is preserved so the two lookup attempts differ only in byte
// order. A value that isn't a canonical 5-group dashed UUID is returned as-is.
func uuidBigEndianFormat(uuid string) string {
	parts := strings.Split(uuid, "-")
	if len(parts) != 5 {
		return uuid
	}
	for i := range 3 {
		parts[i] = reverseHexBytes(parts[i])
	}
	return strings.Join(parts, "-")
}

// reverseHexBytes reverses the order of byte pairs in a hex string, e.g.
// "12345678" -> "78563412". Odd-length input is returned unchanged.
func reverseHexBytes(s string) string {
	if len(s)%2 != 0 {
		return s
	}
	var b strings.Builder
	b.Grow(len(s))
	for i := len(s) - 2; i >= 0; i -= 2 {
		b.WriteString(s[i : i+2])
	}
	return b.String()
}

func (ls *LinuxServiceServer) GetMappingURL(hw_type string, serial string, label string, lparID string, item_id string, bigEndian bool) string {
	base := strings.TrimRight(ls.appConfig.MappingURL, "/")
	if hw_type == "power" && label != "" && serial != "" {
		// metrics-server route: /power/:serial/:label/:lpar_id (findPowerVm)
		return fmt.Sprintf("%s/power/%s/%s/%s", base, url.PathEscape(serial), url.PathEscape(label), url.PathEscape(lparID))
	}
	//split item_id by _ and take the last part as the id (drops the "Linux_" prefix)
	parts := strings.Split(item_id, "_")
	id := parts[len(parts)-1]
	// VMware can report the UUID with the opposite byte order to what the agent
	// reads from DMI; retry the lookup with the bytes swapped when requested.
	if bigEndian {
		id = uuidBigEndianFormat(id)
	}
	return fmt.Sprintf("%s/%s/%s", base, hw_type, id)
}

type uuidCheckResponse struct {
	StatusCode int    `json:"statusCode"`
	Data       string `json:"data"`
}

func (ls *LinuxServiceServer) ResolveAgentItemID(ctx context.Context, agentId string) string {
	if agentId == "" {
		return ""
	}

	endpoint := fmt.Sprintf("https://localhost:%s%s%s",
		ls.appConfig.MetricsServerPort,
		ls.appConfig.UUIDCheckURL,
		url.PathEscape(agentId),
	)
	httpReq, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	if err != nil {
		fmt.Printf("failed to create uuid check request for agent %s: %v\n", agentId, err)
		return ""
	}
	httpReq.Header.Set("Authorization", fmt.Sprintf("Bearer %s", ls.appConfig.Token))

	res, err := ls.appConfig.httpClient.Do(httpReq)
	if err != nil {
		fmt.Printf("failed to check uuid for agent %s: %v\n", agentId, err)
		return ""
	}
	defer res.Body.Close()

	if res.StatusCode != http.StatusOK {
		fmt.Printf("uuid check returned non-200 status for agent %s: %d\n", agentId, res.StatusCode)
		return ""
	}

	var resp uuidCheckResponse
	if err := json.NewDecoder(res.Body).Decode(&resp); err != nil {
		fmt.Printf("failed to decode uuid check for agent %s: %v\n", agentId, err)
		return ""
	}

	return resp.Data
}

func (ls *LinuxServiceServer) fetchMappingItem(ctx context.Context, url string, subject string) (*MappingItem, error) {
	httpReq, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, fmt.Errorf("failed to create mapping request: %v", err)
	}
	httpReq.Header.Set("Authorization", fmt.Sprintf("Bearer %s", ls.appConfig.Token))
	res, err := ls.appConfig.httpClient.Do(httpReq)
	if err != nil {
		return nil, fmt.Errorf("failed to get mapping item: %v", err)
	}
	defer res.Body.Close()

	if res.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("mapping service returned non-200 status: %d", res.StatusCode)
	}

	var resp mappingResponse
	if err := json.NewDecoder(res.Body).Decode(&resp); err != nil {
		return nil, fmt.Errorf("failed to decode mapping item: %v", err)
	}

	// data is null (with a 200 status) when the agent isn't mapped yet.
	if resp.Data == nil || resp.Data.ItemID == "" {
		return nil, fmt.Errorf("no mapping found for %s", subject)
	}

	return &MappingItem{item_id: resp.Data.ItemID, label: resp.Data.Label}, nil
}

func (ls *LinuxServiceServer) FindMappedItem(ctx context.Context, req *pb.MappingRequest, bigEndian bool) (*MappingItem, error) {
	url := fmt.Sprintf("https://localhost:%s%s", ls.appConfig.MetricsServerPort, ls.GetMappingURL(req.HwType, req.ServerSerial, req.VmLabel, req.LparId, req.AgentId, bigEndian))
	item, err := ls.fetchMappingItem(ctx, url, fmt.Sprintf("agent %s", req.AgentId))
	if err != nil {
		return nil, err
	}

	fmt.Printf("Mapping found for agent %s: item_id=%s, label=%s\n", req.AgentId, item.item_id, item.label)

	return item, nil
}

func cloudProviderFor(cloudInstanceID string) string {
	if strings.HasPrefix(strings.ToLower(cloudInstanceID), "i-") {
		return "aws"
	}
	return "ibmcloud"
}

func (ls *LinuxServiceServer) FindMappedItemByCloudId(ctx context.Context, cloudInstanceID string) (*MappingItem, error) {
	hwType := cloudProviderFor(cloudInstanceID)
	url := fmt.Sprintf("https://localhost:%s%s", ls.appConfig.MetricsServerPort, ls.GetMappingURL(hwType, "", "", "", cloudInstanceID, false))
	item, err := ls.fetchMappingItem(ctx, url, fmt.Sprintf("cloud instance %s", cloudInstanceID))
	if err != nil {
		return nil, err
	}

	fmt.Printf("Mapping found for cloud instance %s: item_id=%s, label=%s\n", cloudInstanceID, item.item_id, item.label)

	return item, nil
}
