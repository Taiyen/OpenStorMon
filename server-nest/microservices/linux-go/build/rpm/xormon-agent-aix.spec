# AIX (ppc64) package of the XorMon agent, built on the Linux CI runner with
# --target ppc-IBM-aix5.1 like the lpar2rrd-agent rpm: AIX rpm refuses a bare
# "aix" OS but accepts aix5.1 on every newer level. AIX has no systemd: the scriptlets register the agent as an
# SRC subsystem (mkssys) with an /etc/inittab boot entry.
# Scriptlets run under AIX /bin/sh (ksh): no sed -i, no python, no GNU options.

Name:           xormon-agent
Version:        %{version}
Release:        1
Summary:        Performance monitoring client OS agent
License:        GPL-3.0
Url:            https://xormon.com
AutoReqProv:    no

%define __strip /bin/true
%define debug_package %{nil}
# AIX Toolbox rpm (4.9+) handles gzip payloads; newer defaults (zstd) it may not
%define _binary_payload w9.gzdio
# MD5 file digests, as in the lpar2rrd-agent AIX rpm, for older AIX rpm versions
%define _binary_filedigest_algorithm 1

%description
XorMon agent for XorMon infrastructure monitoring tool (AIX / VIOS)
More on: https://xormon.com

%install
mkdir -p %{buildroot}/opt/xormon-agent

install -m 755 %{source_dir}/bin/agent-aix-ppc64                      %{buildroot}/opt/xormon-agent/xormon-agent
install -m 755 %{source_dir}/build/installer/xormon-agent-run.sh      %{buildroot}/opt/xormon-agent/xormon-agent-run.sh
install -m 644 %{source_dir}/bin/agent.yaml                           %{buildroot}/opt/xormon-agent/agent.yaml

sed -i 's/self_monitoring: true/self_monitoring: false/' %{buildroot}/opt/xormon-agent/agent.yaml

%pre
# The Go runtime needs AIX 7.2+ and POWER8 instructions; on older systems the
# agent would die with SIGILL and SRC would respawn it forever. Compatibility
# mode counts (POWER9 in POWER7 mode can't run it), so prefer prtconf's
# implementation mode over the physical processor type.
AIX_V=`uname -v`; AIX_R=`uname -r`
if [ "$AIX_V" -lt 7 ] || { [ "$AIX_V" -eq 7 ] && [ "$AIX_R" -lt 2 ]; }; then
    echo "XorMon Agent ERROR: AIX $AIX_V.$AIX_R is not supported, AIX 7.2 or newer is required." >&2
    exit 1
fi
PMODE=`prtconf 2>/dev/null | sed -n 's/^Processor Implementation Mode: *//p'`
if [ -z "$PMODE" ]; then
    PMODE=`lsattr -El "\`lsdev -Cc processor -F name 2>/dev/null | head -1\`" -a type -F value 2>/dev/null`
fi
PGEN=`echo "$PMODE" | sed -n 's/.*POWER[ _]*\([0-9][0-9]*\).*/\1/p'`
if [ -n "$PGEN" ] && [ "$PGEN" -lt 8 ]; then
    echo "XorMon Agent ERROR: processor mode '$PMODE' is not supported, POWER8 or newer (including compatibility mode) is required." >&2
    exit 1
fi

# A previous tar install (install-aix.sh) leaves an agent.yaml that rpm doesn't
# own; rpm would move it aside as .rpmorig. Keep it so %post can put it back.
if [ "$1" -eq 1 ] && [ -f /opt/xormon-agent/agent.yaml ]; then
    cp -p /opt/xormon-agent/agent.yaml /opt/xormon-agent/agent.yaml.pre-rpm
fi
exit 0

%files
%dir %attr(755, root, system) /opt/xormon-agent
%attr(755, root, system) /opt/xormon-agent/xormon-agent
%attr(755, root, system) /opt/xormon-agent/xormon-agent-run.sh
%config(noreplace) %attr(644, root, system) /opt/xormon-agent/agent.yaml

%post
INSTALL_DIR=/opt/xormon-agent
CONFIG=$INSTALL_DIR/agent.yaml
SUBSYS=xormon-agent
INITTAB_ID=xmagt
LOG=/var/log/xormon-agent.log
ERRLOG=/var/log/xormon-agent.err

KEEP_CONFIG=no
if [ -f "$CONFIG.pre-rpm" ]; then
    mv "$CONFIG.pre-rpm" "$CONFIG"
    KEEP_CONFIG=yes
fi

# TARGET_IP only on a fresh install with no previous config. One host or a
# comma-separated list, each with an optional :port (default 8162).
if [ "$1" -eq 1 ] && [ "$KEEP_CONFIG" = no ] && [ -n "$TARGET_IP" ]; then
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
    ' "$CONFIG" > "$CONFIG.tmp" && cat "$CONFIG.tmp" > "$CONFIG" && rm -f "$CONFIG.tmp"
fi

# A kept config (noreplace / previous tar install) still carries the old
# version, which the agent reports to the server.
sed -e 's/self_monitoring: true/self_monitoring: false/' \
    -e 's/^\( *version:\).*/\1 "%{agent_version}"/' "$CONFIG" > "$CONFIG.tmp" \
  && cat "$CONFIG.tmp" > "$CONFIG" && rm -f "$CONFIG.tmp"

# Keep the user of an existing subsystem (rpm upgrade or previous tar install)
PREV_USER=""
if odmget -q "subsysname=$SUBSYS" SRCsubsys 2>/dev/null | grep -q subsysname; then
    PREV_UID=`odmget -q "subsysname=$SUBSYS" SRCsubsys 2>/dev/null | awk -F= '$1 ~ /^[ \t]*uid[ \t]*$/ {gsub(/[ \t"]/,"",$2);print $2;exit}'`
    [ -n "$PREV_UID" ] && PREV_USER=`awk -F: -v u="$PREV_UID" '$3==u{print $1;exit}' /etc/passwd`
    stopsrc -s "$SUBSYS" >/dev/null 2>&1
    sleep 2
    rmssys -s "$SUBSYS" >/dev/null 2>&1
fi

if   [ -n "$RUN_AS_USER" ]; then AGENT_USER="$RUN_AS_USER"
elif [ -n "$PREV_USER" ];   then AGENT_USER="$PREV_USER"
else                             AGENT_USER=xormon
fi

if [ "$AGENT_USER" != xormon ] && ! id "$AGENT_USER" >/dev/null 2>&1; then
    echo "XorMon Agent ERROR: user '$AGENT_USER' does not exist. Create the user or set RUN_AS_USER to an existing user." >&2
    exit 1
fi
if [ "$AGENT_USER" = xormon ] && ! id xormon >/dev/null 2>&1; then
    # AIX accepts only shells from /etc/security/login.cfg, so disable login instead
    useradd -c "XorMon Agent" xormon
    chuser login=false rlogin=false xormon 2>/dev/null
fi

AGENT_UID=`id -u "$AGENT_USER"`
AGENT_GROUP=`id -gn "$AGENT_USER" 2>/dev/null || echo staff`
chown -R "$AGENT_USER:$AGENT_GROUP" "$INSTALL_DIR"

mkssys -s "$SUBSYS" -p "$INSTALL_DIR/xormon-agent-run.sh" -u "$AGENT_UID" \
       -S -n 15 -f 9 -R -Q -o "$LOG" -e "$ERRLOG" \
  || { echo "XorMon Agent ERROR: mkssys failed" >&2; exit 1; }

if lsitab "$INITTAB_ID" >/dev/null 2>&1; then
    chitab "$INITTAB_ID:2:once:/usr/bin/startsrc -s $SUBSYS >/dev/console 2>&1" >/dev/null 2>&1
else
    mkitab "$INITTAB_ID:2:once:/usr/bin/startsrc -s $SUBSYS >/dev/console 2>&1" >/dev/null 2>&1
fi

startsrc -s "$SUBSYS"
exit 0

%preun
# $1 = 0 on erase, 1 on upgrade (the new package's %post redefines the subsystem)
if [ "$1" -eq 0 ]; then
    stopsrc -s xormon-agent >/dev/null 2>&1
    sleep 2
    rmssys -s xormon-agent >/dev/null 2>&1
    rmitab xmagt >/dev/null 2>&1
fi
exit 0
