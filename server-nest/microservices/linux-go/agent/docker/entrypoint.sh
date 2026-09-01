#!/bin/sh
set -e

TARGET_IP="${TARGET_IP:-localhost}"
sed -i "s|^\([[:space:]]*-[[:space:]]*host:[[:space:]]*\)\"[^\"]*\"|\1\"$TARGET_IP\"|" /app/agent.yaml
sed -i '/self_monitoring: true/d' /app/agent.yaml

/app/getsysuuid.sh

exec /app/agent
