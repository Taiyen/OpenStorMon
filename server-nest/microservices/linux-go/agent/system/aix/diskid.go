package aix

import (
	"fmt"
	"regexp"
	"strings"
)

// The minimum length a resolved volume id must have. Real volume ids are 30+
// hex characters (e.g. 600507640081801EC00000000005B8E2); anything shorter is
// almost certainly a local serial and is rejected, matching the classic agent.
const minVolumeIDLen = 20

var (
	odmValueRe = regexp.MustCompile(`^\s*value\s*=\s*"(.*)"\s*$`)
	aixVscsiRe = regexp.MustCompile(`^\w+AIXvscsi$`)
	ibmFcpRe   = regexp.MustCompile(`^[\w-]+fcp$`)
	hexWwnRe   = regexp.MustCompile(`^(0x[0-9a-fA-F]+)`)
)

// baseconf, LVM and multipath look up the same disks; share the results.
var (
	diskUUIDCache = newTTLCache[[2]string](diskLookupTTL)
	diskSizeCache = newTTLCache[string](diskLookupTTL)
)

// cachedDiskUUID is getDiskUUID reused for diskLookupTTL.
func cachedDiskUUID(disk string) (string, string) {
	v := diskUUIDCache.get(disk, func() [2]string {
		uuid, nameServer := getDiskUUID(disk)
		return [2]string{uuid, nameServer}
	})
	return v[0], v[1]
}

// cachedDiskSizeMB returns the trimmed `getconf DISK_SIZE` output (MB), or ""
// when it failed.
func cachedDiskSizeMB(disk string) string {
	return diskSizeCache.get(disk, func() string {
		out, err := runCmd("getconf", "DISK_SIZE", "/dev/"+disk)
		if err != nil {
			return ""
		}
		return strings.TrimSpace(string(out))
	})
}

// getDiskUUID resolves a disk's volume/LUN id, mirroring the classic agent's
// get_uuid. It first tries `lscfg -vl` (the "Serial Number" line, else the
// "(Z1)" descriptor) and reads the storage array name from the "(Z7)" SysName
// descriptor. When that id is too short (< 20 chars) it falls back to
// `odmget CuAt unique_id` with vendor-specific decoders: AIX vSCSI, HITACHI
// (via ww_name), IBM FC ("fcp"), and a generic value. Returns ("", nameServer)
// when no id of at least 20 characters can be found.
func getDiskUUID(disk string) (string, string) {
	uuid := ""
	nameServer := ""

	if out, err := runCmd("lscfg", "-vl", disk); err == nil {
		lines := strings.Split(string(out), "\n")
		serial := firstLineContaining(lines, "Serial Number")
		if serial != "" {
			uuid = valueAfterDots(serial)
		} else if z1 := firstLineContaining(lines, "(Z1)"); z1 != "" {
			uuid = valueAfterDots(z1)
		}
		if z7 := firstLineContaining(lines, "(Z7)"); z7 != "" {
			nameServer = strings.TrimSpace(strings.TrimPrefix(valueAfterDots(z7), "SysName:"))
		}
	}

	if len(uuid) < minVolumeIDLen {
		if fromOdm := diskUUIDFromOdm(disk); fromOdm != "" {
			uuid = fromOdm
		}
	}

	if len(uuid) < minVolumeIDLen {
		return "", nameServer
	}
	return uuid, nameServer
}

// diskUUIDFromOdm resolves the volume id from the CuAt unique_id attribute,
// decoding the known storage-vendor encodings.
func diskUUIDFromOdm(disk string) string {
	out, err := runCmd("odmget", "-q", fmt.Sprintf("name=%s and attribute=unique_id", disk), "CuAt")
	if err != nil {
		return ""
	}
	uuid := ""
	for _, line := range strings.Split(string(out), "\n") {
		m := odmValueRe.FindStringSubmatch(line)
		if m == nil {
			continue
		}
		val := m[1]
		switch {
		case aixVscsiRe.MatchString(val):
			// AIX vSCSI: strip the 9-char prefix, take the next 32 chars
			uuid = substr(val, 9, 32)
		case strings.Contains(strings.ToUpper(val), "HITACHI"):
			uuid = hitachiUUID(disk, val)
		case ibmFcpRe.MatchString(val):
			// IBM FC (DS8k / SVC / Storwize / FlashSystem): strip the 5-char
			// length prefix, take the next 32 chars
			uuid = substr(val, 5, 32)
		default:
			// not always a volume id, but at least something usable
			uuid = val
		}
	}
	return uuid
}

// hitachiUUID reconstructs a HITACHI volume id from the ww_name attribute and
// the unique_id value, mirroring the classic agent's HITACHI branch.
func hitachiUUID(disk, uniqueVal string) string {
	hitachiID := ""
	if out, err := runCmd("odmget", "-q", fmt.Sprintf("name=%s and attribute=ww_name", disk), "CuAt"); err == nil {
		for _, line := range strings.Split(string(out), "\n") {
			m := odmValueRe.FindStringSubmatch(line)
			if m == nil {
				continue
			}
			w := hexWwnRe.FindStringSubmatch(m[1])
			if w == nil {
				continue
			}
			trimmed := substrFrom(w[1][2:], 3) // drop "0x", then 3 more chars
			for len(trimmed) < 15 {
				trimmed += "0"
			}
			hitachiID = trimmed
		}
	}
	serialID := substr(uniqueVal, 6, 6)
	ldevID := leftPadZero(substr(uniqueVal, 12, 4), 8)
	return strings.ToLower("600" + hitachiID + serialID + ldevID)
}

// firstLineContaining returns the first line containing sub, or "".
func firstLineContaining(lines []string, sub string) string {
	for _, l := range lines {
		if strings.Contains(l, sub) {
			return l
		}
	}
	return ""
}

// valueAfterDots returns the value following the final run of '.' in an lscfg
// descriptor line ("Serial Number...............<value>"), which is how lscfg
// pads its fixed-width label column.
func valueAfterDots(line string) string {
	if i := strings.LastIndex(line, "."); i != -1 {
		return strings.TrimSpace(line[i+1:])
	}
	return strings.TrimSpace(line)
}

// substr returns s[start:start+length], clamped to the bounds of s.
func substr(s string, start, length int) string {
	if start < 0 || start >= len(s) {
		return ""
	}
	end := start + length
	if end > len(s) {
		end = len(s)
	}
	return s[start:end]
}

// substrFrom returns s[start:], clamped.
func substrFrom(s string, start int) string {
	if start < 0 || start >= len(s) {
		return ""
	}
	return s[start:]
}

// leftPadZero left-pads s with '0' to at least width characters.
func leftPadZero(s string, width int) string {
	for len(s) < width {
		s = "0" + s
	}
	return s
}
