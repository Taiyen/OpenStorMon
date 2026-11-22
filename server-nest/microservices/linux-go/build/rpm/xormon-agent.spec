# Package/binary names are overridable so the same spec can build the plain
# agent (defaults) and the NVML-enabled "xormon-agent-nvidia" variant.
%{!?pkg_name: %global pkg_name xormon-agent}
%{!?bin_name: %global bin_name agent}

Name:           %{pkg_name}
Version:        %{version}
Release:        1
Summary:        Performance monitoring client OS agent
License:        GPL-3.0
Url:            https://xormon.com
AutoReqProv:    no
%if 0%{?nvidia_variant}
# NVML build installs the same files/paths/service as the base agent, so it
# replaces xormon-agent on a host rather than coexisting with it.
Provides:       xormon-agent = %{version}
Obsoletes:      xormon-agent
Conflicts:      xormon-agent
%endif

%define __strip /bin/true
%define debug_package %{nil}

%description
XorMon agent for XorMon infrastructure monitoring tool
More on: https://xormon.com/server/monitoring/Linux/Linux-agent.php

%install
mkdir -p %{buildroot}/opt/xormon-agent
mkdir -p %{buildroot}/usr/lib/systemd/system
mkdir -p %{buildroot}/etc/logrotate.d

install -m 755 %{source_dir}/bin/%{bin_name}-%{go_arch}                                %{buildroot}/opt/xormon-agent/xormon-agent
install -m 755 %{source_dir}/agent/getsysuuid.sh                                       %{buildroot}/opt/xormon-agent/getsysuuid.sh
install -m 644 %{source_dir}/bin/agent.yaml                                            %{buildroot}/opt/xormon-agent/agent.yaml
install -m 644 %{source_dir}/build/lib/systemd/system/xormon-agent.service             %{buildroot}/usr/lib/systemd/system/xormon-agent.service
install -m 644 %{source_dir}/build/etc/logrotate.d/xormon-agent                       %{buildroot}/etc/logrotate.d/xormon-agent

sed -i 's/self_monitoring: true/self_monitoring: false/' %{buildroot}/opt/xormon-agent/agent.yaml

# ps collection is self-monitoring only for now; comment out the ps: section for production
awk '/^ps:/{c=1} c&&/^[A-Za-z]/&&!/^ps:/{c=0} {print (c?"#":"")$0}' %{buildroot}/opt/xormon-agent/agent.yaml > %{buildroot}/opt/xormon-agent/agent.yaml.tmp && mv %{buildroot}/opt/xormon-agent/agent.yaml.tmp %{buildroot}/opt/xormon-agent/agent.yaml

%pre
# On upgrade: back up customer's config and current service user before new files are installed
# $1 is an integer on RPM (>=2 = upgrade), a string on alien-converted DEB ("upgrade")
if { [ "$1" -ge 2 ] 2>/dev/null || [ "$1" = "upgrade" ]; }; then
    [ -f /opt/xormon-agent/agent.yaml ] && cp -p /opt/xormon-agent/agent.yaml /opt/xormon-agent/agent.yaml.save
    for svc in /etc/systemd/system/xormon-agent.service /usr/lib/systemd/system/xormon-agent.service; do
        if [ -f "$svc" ]; then
            grep '^User=' "$svc" > /opt/xormon-agent/.saved-user 2>/dev/null || true
            break
        fi
    done
fi

%files
%dir /opt/xormon-agent
%attr(755, root, root) /opt/xormon-agent/xormon-agent
%attr(755, root, root) /opt/xormon-agent/getsysuuid.sh
%attr(644, root, root) /opt/xormon-agent/agent.yaml
%attr(644, root, root) /usr/lib/systemd/system/xormon-agent.service
%attr(644, root, root) /etc/logrotate.d/xormon-agent

%post
CONFIG=/opt/xormon-agent/agent.yaml
SAVE="${CONFIG}.save"
LOG=$(grep '^StandardOutput=\(file\|append\):' /usr/lib/systemd/system/xormon-agent.service 2>/dev/null | sed 's/StandardOutput=\(file\|append\)://')
LOG=${LOG:-/var/log/xormon-agent.log}

# On upgrade: %pre backed up customer's config; new defaults are now on disk.
# Merge customer's values back on top so new keys are picked up automatically.
# Works for both native RPM upgrades and alien-converted DEB upgrades.
if [ -f "$SAVE" ]; then
    if python3 - "$CONFIG" "$SAVE" >> "$LOG" 2>&1 <<'PYEOF'
import sys, re

def read_sections(path):
    header, sections, order, current, buf = [], {}, [], None, []
    with open(path) as f:
        for line in f:
            m = re.match(r'^([a-zA-Z_]\w*):', line)
            if m:
                if current is None:
                    header = buf[:]
                else:
                    sections[current] = ''.join(buf)
                    order.append(current)
                current, buf = m.group(1), [line]
            else:
                buf.append(line)
    if current:
        sections[current] = ''.join(buf)
        order.append(current)
    return ''.join(header), order, sections

new_header, new_order, new_secs = read_sections(sys.argv[1])
_, _, old_secs = read_sections(sys.argv[2])

# customer section wins; new sections added in this version keep their defaults
result = new_header + ''.join(old_secs.get(s, new_secs[s]) for s in new_order)

# always overwrite version with the new release value
ver = re.search(r'^  version:.*', new_secs.get('agent', ''), re.MULTILINE)
if ver:
    result = re.sub(r'^  version:.*', ver.group(), result, flags=re.MULTILINE)

with open(sys.argv[1], 'w') as f:
    f.write(result)
PYEOF
    then
        echo "XorMon Agent: config merged successfully"
        rm -f "$SAVE"
    else
        echo "XorMon Agent WARNING: config merge failed, restoring previous config. Review ${CONFIG} against new defaults manually."
        cp -p "$SAVE" "$CONFIG"
        rm -f "$SAVE"
    fi
fi

# Apply TARGET_IP only on fresh install — RPM: $1=1, alien-converted DEB: $1="configure" $2=""
# TARGET_IP accepts one host or a comma-separated list; each entry may carry an
# optional :port (default 8162). The whole servers: block is regenerated.
if { [ "$1" -eq 1 ] 2>/dev/null; } || { [ "$1" = "configure" ] && [ -z "$2" ]; }; then
    if [ -n "$TARGET_IP" ]; then
        awk -v ips="$TARGET_IP" '
        function emit_servers(   n,i,arr,e,host,port,c) {
          print "servers:"
          n = split(ips, arr, ",")
          for (i = 1; i <= n; i++) {
            e = arr[i]; gsub(/[[:space:]]/, "", e)
            if (e == "") continue
            c = index(e, ":")
            if (c > 0) { host = substr(e, 1, c - 1); port = substr(e, c + 1) }
            else       { host = e; port = "8162" }
            if (port !~ /^[0-9]+$/) port = "8162"
            printf "  - host: \"%s\"\n    port: %s\n    tls: false\n", host, port
          }
        }
        /^servers:/ { emit_servers(); skip = 1; next }
        skip == 1 { if ($0 ~ /^[[:space:]]+[^[:space:]]/) next; else skip = 0 }
        { print }
        ' "$CONFIG" > "$CONFIG.tmp" && mv "$CONFIG.tmp" "$CONFIG"
    fi
fi

sed -i '/self_monitoring: true/d' "$CONFIG"

if [ -n "$RUN_AS_USER" ]; then
    AGENT_USER="$RUN_AS_USER"
elif [ -f /opt/xormon-agent/.saved-user ]; then
    AGENT_USER=$(sed 's/^User=//' /opt/xormon-agent/.saved-user)
    rm -f /opt/xormon-agent/.saved-user
else
    AGENT_USER="xormon"
fi

if [ "$AGENT_USER" != "xormon" ] && ! id "$AGENT_USER" >/dev/null 2>&1; then
    echo "XorMon Agent ERROR: user '$AGENT_USER' does not exist. Create the user or set RUN_AS_USER to an existing user." >&2
    exit 1
fi

if [ "$AGENT_USER" = "xormon" ]; then
    if ! id xormon >/dev/null 2>&1; then
        useradd --system --no-create-home --shell /sbin/nologin xormon
    fi
fi

AGENT_GROUP=$(id -gn "$AGENT_USER" 2>/dev/null || echo "$AGENT_USER")
chown -R "$AGENT_USER:$AGENT_GROUP" /opt/xormon-agent

sed -i "s/^User=.*/User=$AGENT_USER/" /usr/lib/systemd/system/xormon-agent.service
sed -i "s/^Group=.*/Group=$AGENT_GROUP/" /usr/lib/systemd/system/xormon-agent.service

# If a real file (not a symlink) exists in /etc/systemd/system/, update it too
if [ -f /etc/systemd/system/xormon-agent.service ] && [ ! -L /etc/systemd/system/xormon-agent.service ]; then
    cp /usr/lib/systemd/system/xormon-agent.service /etc/systemd/system/xormon-agent.service
fi

if [ -x /opt/xormon-agent/getsysuuid.sh ]; then
    /opt/xormon-agent/getsysuuid.sh || echo "WARNING: getsysuuid.sh failed, UUID may not be set"
fi

systemctl daemon-reload || true
systemctl enable xormon-agent.service || true
systemctl restart xormon-agent.service || true

exit 0
