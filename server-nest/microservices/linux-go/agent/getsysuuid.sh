#!/bin/sh

#
# for Linux x86 platform only
# script gets UUID, it works only under root user
# it runs only after a reboot, from systemd lpar2rrd-agent service
#
update_yaml_uuid() {
  yaml_file="$1"
  uuid="$2"

  if grep -q '^[[:space:]]*uuid:' "$yaml_file"; then
    # replace existing uuid, keep indentation
    sed -i "s/^\([[:space:]]*\)uuid:.*/\1uuid: \"$uuid\"/" "$yaml_file"
  else
    # add uuid under agent
    sed -i "/^agent:/a\  uuid: \"$uuid\"" "$yaml_file"
  fi
}

# returns 0 unless $1 is obviously NOT a usable UUID.
# deliberately lenient: we don't assume a fixed grouping/format, we only
# reject the junk we know about - empty, bogus dmidecode strings like
# "Not Settable" (contain non-hex letters), and the well-known constants
# that collide across machines. anything that is plausibly hex passes.
is_valid_uuid() {
  u=$(echo "$1" | tr 'A-Z' 'a-z' | tr -d '[:space:]')
  [ -n "$u" ] || return 1
  # only hex digits and dashes allowed -> kills "Not Settable", "Not Present", etc.
  echo "$u" | grep -Eq '^[0-9a-f-]+$' || return 1
  # need enough hex to be a real id, not e.g. "----"
  [ "$(echo "$u" | tr -cd '0-9a-f' | wc -c)" -ge 16 ] || return 1
  case "$u" in
    00000000-0000-0000-0000-000000000000) return 1 ;;  # all zeros
    ffffffff-ffff-ffff-ffff-ffffffffffff) return 1 ;;  # all F's
    03000200-0400-0500-0006-000700080009) return 1 ;;  # common vendor default
  esac
  return 0
}

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

UUID_YAML="$(ls "$SCRIPT_DIR"/*.yaml 2>/dev/null | head -1)"
UUID_FALLBACK="$SCRIPT_DIR/uuid.txt"

uuid=""

# try each hardware source in order, keep the first that passes validation
if [ -f /sys/class/dmi/id/product_uuid ]; then
  candidate=$(cat /sys/class/dmi/id/product_uuid 2>/dev/null)
  is_valid_uuid "$candidate" && uuid="$candidate"
fi

if [ -z "$uuid" ] && [ -f /usr/sbin/dmidecode ]; then
  candidate=$(/usr/sbin/dmidecode 2>/dev/null | grep UUID | head -1 | sed 's/.* //')
  is_valid_uuid "$candidate" && uuid="$candidate"
fi

if [ -z "$uuid" ] && [ -f /usr/bin/lshal ]; then
  candidate=$(/usr/bin/lshal 2>/dev/null | grep -i system.hardware.uuid | cut -d "'" -f 2)
  is_valid_uuid "$candidate" && uuid="$candidate"
fi

if [ -z "$uuid" ] && [ -f /sys/hypervisor/uuid ]; then
  candidate=$(cat /sys/hypervisor/uuid 2>/dev/null)
  is_valid_uuid "$candidate" && uuid="$candidate"
fi

# last resort: /etc/machine-id (stable per OS install; accepted as-is)
if [ -z "$uuid" ]; then
  uuid=$(cat /etc/machine-id 2>/dev/null | tr -d '[:space:]')
fi

if [ -n "$uuid" ]; then
  echo "XorMon Agent: UUID is $uuid"

  # Original behavior (keep it)
  # echo "$uuid" > /opt/lpar2rrd-agent/.uuid
  # chmod 444 /opt/lpar2rrd-agent/.uuid

  # YAML if it exists
  if [ -n "$UUID_YAML" ]; then
    echo "XorMon Agent: Updating UUID in $UUID_YAML"
    update_yaml_uuid "$UUID_YAML" "$uuid"
    chmod 644 "$UUID_YAML"
  else
    echo "XorMon Agent: No YAML found, creating fallback $UUID_FALLBACK"
    echo "$uuid" > "$UUID_FALLBACK"
    chmod 444 "$UUID_FALLBACK"
  fi
else
  echo "XorMon Agent ERROR: UUID has not been found"
fi