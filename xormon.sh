#!/usr/bin/env bash
#
# XorMon build helper script
#

BASEDIR=$PWD
ERRLOG=$BASEDIR/error.log

# list of commands available in production environment (see NODE_ENV in server-nest/.env)
PRODUCTION_CMDS="start upgrade_start stop restart status ver logs upgrade password mspatch rollback unlock"

RED="\e[1;91m"
GREEN="\e[1;92m"
ENDCOLOR="\e[0m"

if [ -f "$ERRLOG" ]; then
  ERR_START=$(grep -vc nohup "$ERRLOG")
else
  ERR_START=0
fi

if [ "$EUID" -eq 0 ]
then
  echo -e -n "${RED}WARNING:${ENDCOLOR} You're running the script as ${RED}root${ENDCOLOR}, do you want to proceed? (y/n) "
  read -r yn
  case $yn in
    y ) echo ok, we will proceed;;
    n ) echo exiting...;
      exit;;
    * ) echo invalid response;
      exit 1;;
  esac
fi

#UV_THREADPOOL_SIZE=12

if [ -f server-nest/.env ]; then
  echo "Loading environment from server-nest/.env"
  . server-nest/.env
else
  echo "server-nest/.env not found!"
fi

# warns about new NG metric definition gaps; dev builds only, never stops the build
metadata_gate_warn()
{
  if [[ "$NODE_ENV" && "$NODE_ENV" == "production" ]]; then
    return 0
  fi
  local gate="$BASEDIR/server-nest/pyxbotagent/tools/metadata_gate.sh"
  local py="$BASEDIR/server-nest/pyxbotagent/.venv/bin/python"
  if [[ ! -f "$gate" || ! -x "$py" ]]; then
    echo "NG metadata gate skipped: the tool or its Python is not here"
    return 0
  fi
  echo "Running the NG metadata gate (warning only)"
  # stderr joins stdout so the gate never counts as a build error in error.log
  bash "$gate" 2>&1
  local rc=$?
  if [[ $rc -eq 0 ]]; then
    echo "NG metadata gate passed"
  elif [[ $rc -eq 3 ]]; then
    echo "NG metadata gate skipped: nothing checked, its reader or the NG build is missing"
  else
    echo "WARNING: the NG metadata gate did not pass (new gaps or unread sources), see gate.md above. The build goes on."
  fi
  return 0
}

build_be()
{
  echo "============================================================================="
  echo "BUILDING BACKEND..."

  # Cleanup previous build outputs
  rm -rf "$BASEDIR/server-nest/dist/"*
  rm -rf "$BASEDIR/server-nest/microservices/node/dist/"*

  # Build main-app
  echo "Building main-app..."
  cd "$BASEDIR/server-nest" || { echo "Failed to change directory to server-nest"; exit 1; }
  echo "Running npm ci"
  npm ci || { echo "npm ci failed for main-app"; exit 1; }
  echo "Running npx nest build for main-app"
  npx nest build || { echo "npx nest build failed for main-app"; exit 1; }

  # Build node-microservice
  echo "Building node-microservice..."
  cd "$BASEDIR/server-nest/microservices/node" || { echo "Failed to change directory to node-microservice"; exit 1; }
  echo "Running npm ci"
  npm ci || { echo "npm ci failed for node-microservice"; exit 1; }
  echo "Running npx nest build for node-microservice"
  npx nest build || { echo "npx nest build failed for node-microservice"; exit 1; }

  # Save git version
  git describe > "$BASEDIR/server-nest/logs/git_version.txt"
  echo "Git version saved to logs/git_version.txt"

  metadata_gate_warn

  echo "BUILDING BACKEND FINISHED"
  echo "============================================================================="
  echo
}

rebuild_be()
{
  echo "============================================================================="
  echo "REBUILDING BACKEND..."

  # Cleanup previous build outputs
  rm -rf "$BASEDIR/server-nest/dist/"*
  rm -rf "$BASEDIR/server-nest/microservices/node/dist/"*

  # Rebuild main-app
  echo "Rebuilding main-app..."
  cd "$BASEDIR/server-nest" || { echo "Failed to change directory to server-nest"; exit 1; }
  echo "Running npx nest build for main-app"
  npx nest build || { echo "npx nest build failed for main-app"; exit 1; }

  # Rebuild node-microservice
  echo "Rebuilding node-microservice..."
  cd "$BASEDIR/server-nest/microservices/node" || { echo "Failed to change directory to node-microservice"; exit 1; }
  echo "Running npx nest build for node-microservice"
  npx nest build || { echo "npx nest build failed for node-microservice"; exit 1; }

  # Save git version
  git describe > "$BASEDIR/server-nest/logs/git_version.txt"
  echo "Git version saved to logs/git_version.txt"

  metadata_gate_warn

  echo "REBUILDING BACKEND FINISHED"
  echo "============================================================================="

  start_manager
}

rebuild_be_no_ms()
{
  echo "============================================================================="
  echo "REBUILDING BACKEND..."

  # Cleanup previous build outputs
  rm -rf "$BASEDIR/server-nest/dist/"*

  # Rebuild main-app
  echo "Rebuilding main-app..."
  cd "$BASEDIR/server-nest" || { echo "Failed to change directory to server-nest"; exit 1; }
  echo "Running npx nest build for main-app"
  npx nest build || { echo "npx nest build failed for main-app"; exit 1; }

  metadata_gate_warn

  echo "REBUILDING BACKEND FINISHED"
  echo `date`;
  echo "============================================================================="

  start_manager
}

build_fe()
{
  echo "============================================================================="
  echo "BUILDING FRONTEND..."
  cd "$BASEDIR"/ui-react || { echo "Failed to change directory to ui-react"; exit 1; }
  npm ci && CI='' npm run build || { echo "Frontend build failed"; exit 1; }
  rm -rf ../server-nest/client/
  cp -a build/. ../server-nest/client/
  echo "BUILDING FRONTEND FINISHED"
  echo "============================================================================="
  echo
}

migration()
{
  echo "============================================================================="
  echo "MIGRATION..."
  cd "$BASEDIR"/server-nest && npm run typeorm:migration:run || { echo "Migration failed"; exit 1; }
  echo "MIGRATION FINISHED"
  echo "============================================================================="
  echo
}

versions()
{
  echo "Versions"
  echo "--------------------"
  echo "Backend  : $(grep '"version"' ./server-nest/package.json | awk '{gsub(/"|,/, "", $2); print $2}')"
  # echo "Frontend : $(grep '"version"' ./ui-react/package.json | awk '{gsub(/"|,/, "", $2); print $2}')"
  echo "Node.js  : $(node -v)"
  echo "NPM      : $(npm -v  2>/dev/null)"
  echo
}

stop_pm2_daemon()
{
  # pm2.pid is not always present (deleted/never written), so also look the daemon up by its process title
  # pm2.pid has no trailing newline, the echo keeps it from merging with pgrep's output
  pids="$( { cat ~/.pm2/pm2.pid 2>/dev/null; echo; pgrep -u "$(id -u)" -f 'PM2 v[0-9.]*: God Daemon' 2>/dev/null; } | sort -u)"
  pids="$(for pid in $pids; do kill -0 "$pid" 2>/dev/null && echo "$pid"; done)"
  [ -z "$pids" ] && return 0

  echo "Stopping PM2 daemon (migrating to xormon-manager)..."
  # SIGTERM lets the God daemon stop its managed apps before exiting
  kill $pids 2>/dev/null || true
  for _ in $(seq 1 15); do
    alive="$(for pid in $pids; do kill -0 "$pid" 2>/dev/null && echo "$pid"; done)"
    [ -z "$alive" ] && break
    sleep 1
  done
  if [ -n "$alive" ]; then
    echo "PM2 daemon did not stop, killing it..."
    kill -9 $alive 2>/dev/null || true
  fi
  rm -f ~/.pm2/pm2.pid
}

# Optional systemd support (xormon.service, see the installation guide). Without the service enabled or running
# nothing changes. With it, start/restart/stop always go through systemd, so the manager runs in the service
# with its capabilities (CAP_NET_BIND_SERVICE for port 443) and systemd keeps tracking its PID:
#  - called by systemd itself (ExecStart/ExecStop): run the original logic below,
#  - called from inside the service (web UI restart, upgrade): queue the job and return, the job stops this script too,
#  - called from outside (terminal): run the job and wait for the result.
# Needs the sudoers rule from /etc/sudoers.d/xormon.
systemd_delegate()
{
  [ -d /run/systemd/system ] || return 0
  if [ "$SYSTEMD_EXEC_PID" = "$$" ]; then
    unset SYSTEMD_EXEC_PID   # not inherited by the manager and scripts it spawns
    return 0
  fi
  local no_block=
  if grep -q '/xormon\.service$' /proc/self/cgroup 2>/dev/null; then
    no_block=--no-block
  else
    systemctl is-enabled --quiet xormon.service 2>/dev/null || systemctl is-active --quiet xormon.service 2>/dev/null || return 0
  fi
  echo "XorMon is managed by systemd, running: systemctl ${no_block:+$no_block }$1 xormon.service"
  if [ "$EUID" -eq 0 ]; then
    systemctl $no_block "$1" xormon.service
  else
    sudo -n /usr/bin/systemctl $no_block "$1" xormon.service
  fi
  rc=$?
  [ $rc -ne 0 ] && echo "systemctl $1 xormon.service failed (rc=$rc), see: systemctl status xormon.service"
  exit $rc
}

start_manager()
{
  systemd_delegate restart
  check_running_user
  echo "============================================================================="
  echo "STARTING UP xormon-manager..."
  cd "$BASEDIR"/server-nest || exit 1

  # Migration: stop PM2 God daemon if still running from previous installation
  stop_pm2_daemon

  # Stop existing manager if running
  node dist/process-manager/cli.js stop > /dev/null 2>&1 || true
  sleep 1

  node dist/verify.js || { echo "Startup check failed, exiting..."; exit 1; }

  mkdir -p logs files
  nohup node dist/process-manager/index.js >> logs/manager.log 2>&1 &

  sleep 3   # give manager a moment to fork workers
  if node dist/process-manager/cli.js status 2>/dev/null | grep -q "running"; then
    echo "Application launched successfully"
    exit 0
  else
    echo "An error occurred while starting the application."
    exit 1
  fi
}

upgrade_start()
{
  # When spawned by the backend (not from a terminal), stdout may be a pipe to the PM2 daemon we are
  # about to kill; writing to it afterwards would SIGPIPE this script before the manager is started.
  if [ ! -t 1 ]; then
    mkdir -p "$BASEDIR"/server-nest/logs
    exec >>"$BASEDIR"/server-nest/logs/upgrade.log 2>>"$BASEDIR"/server-nest/logs/upgrade-error.log
  fi
  systemd_delegate restart
  check_running_user
  echo "============================================================================="
  echo "STARTING AFTER INSTALL / UPGRADE..."
  cd "$BASEDIR"/server-nest || exit 1

  # Migration: stop PM2 God daemon if still running from previous installation
  stop_pm2_daemon

  node dist/process-manager/cli.js stop > /dev/null 2>&1 || true
  sleep 1

  node dist/verify.js || { echo "Startup check failed, exiting..."; exit 1; }

  mkdir -p logs files
  nohup node dist/process-manager/index.js >> logs/manager.log 2>&1 &

  sleep 3
  if node dist/process-manager/cli.js status 2>/dev/null | grep -q "running"; then
    echo "Application launched successfully"
    exit 0
  else
    echo "An error occurred while starting the application."
    exit 1
  fi
}

stop_manager()
{
  systemd_delegate stop
  echo "============================================================================="
  echo "SHUTTING DOWN xormon-manager..."
  cd "$BASEDIR"/server-nest || exit 1
  node dist/process-manager/cli.js stop || { echo "Failed to stop xormon-manager"; exit 1; }
}

usage()
{
  echo
  printf 'Usage: %s [arguments] \n' "$(basename "$0")" >&2
  echo
  if [[ $NODE_ENV && $NODE_ENV == "production" ]]; then
    echo "  start [ID]                start all processes (or just ID)"
    echo "  stop [ID]                 stop all processes (or just ID)"
    echo "  restart [ID]              restart application (or just ID)"
    echo "  status                    process list"
    echo "  ver                       print versions"
    echo "  logs                      backend logs"
    echo "  upgrade                   install new version from package"
    echo "  mspatch                   patch microservice code from package"
    echo "  rollback                  revert to the previous XorMon version"
    echo "  unlock [username]         unlock user"
  else
    echo "  all                       build all"
    echo "  be                        build backend"
    echo "  fe                        build frontend"
    echo "  ver                       print versions"
    echo "  logs                      backend logs"
    echo "  migration                 run DB migrations"
    echo "  rollback                  revert to the previous XorMon version"
    echo "  start [ID]                npm run start all (or just ID)"
    echo "  stop [ID]                 stop all processes"
    echo "  rebuild                   nest build && reset (without npm ci)"
    echo "  rebuild_nms               nest build && reset (without npm ci and TSMS)"
    echo "  status                    process list"
    echo "  test                      run unit tests"
  fi
  echo "  password [user] [pass]    change user password"
  echo
}

show_errors()
{
  if [ -f "$ERRLOG" ]; then
    ERR_END=$(grep -cv nohup "$ERRLOG")
  else
    ERR_END=0
  fi
  ERR_TOT=$((ERR_END - ERR_START))
  if [ $ERR_TOT -gt 0 ]; then
    echo -e "${RED}>>> !!!${ENDCOLOR} Some error(s) occured, check $ERRLOG and output of $0"
    echo ""
    echo "tail -$ERR_TOT $ERRLOG"
    echo "------------------------------------"
    tail -$ERR_TOT "$ERRLOG"
    echo ""
    date >> "$ERRLOG"
  fi
}

if (($# < 1))
then
  usage
  exit 2;
fi

node_version_check()
{
NODEVERSION=$(node -v | sed "s/v\([^.]*\).*/\1/")

if ((NODEVERSION < 24))
then
  echo "Node.js should be at least version 24, detected version is $NODEVERSION"
  exit 2;
fi
}

if [[ "$NODE_ENV" && "$NODE_ENV" == "production" ]]; then
  if echo "$PRODUCTION_CMDS" | grep -qvw "$1"; then
    echo
    echo "Since you are in PRODUCTION environment, you can only use the following commands:"
    usage;
    exit;
  fi
fi

unlock_user() {
  TARGET_USERNAME=$1

  cd "server-nest/"
  node "dist/cli-unlock.js" unlock "$TARGET_USERNAME"

  if [[ $? -eq 0 ]]; then
    echo "Operation completed successfully."
  else
    echo "Operation failed."
  fi
}

build_linux_go_grpc()
{
  echo "============================================================================="
  echo "CHECKING Go + BUILDING Linux Go gRPC artifacts..."

  # --- Check Go ---
  if ! command -v go >/dev/null 2>&1; then
    echo "Go not installed – skipping Linux Go gRPC build"
    echo "============================================================================="
    return 0
  fi

  # --- Check protoc ---
  if ! command -v protoc >/dev/null 2>&1; then
    echo "protoc not installed – skipping Linux Go gRPC build"
    echo "============================================================================="
    return 0
  fi

  # Ensure Go bin on PATH
  export PATH="$(go env GOPATH)/bin:$PATH"

  # --- Check plugins ---
  if ! command -v protoc-gen-go >/dev/null 2>&1; then
    echo "Installing protoc-gen-go..."
    go install google.golang.org/protobuf/cmd/protoc-gen-go@latest || return 1
  fi

  if ! command -v protoc-gen-go-grpc >/dev/null 2>&1; then
    echo "Installing protoc-gen-go-grpc..."
    go install google.golang.org/grpc/cmd/protoc-gen-go-grpc@latest || return 1
  fi

  GRPC_ROOT="$BASEDIR/server-nest/microservices/linux-go"
  GRPC_DIR="$GRPC_ROOT/linux-grpc"

  if [ ! -d "$GRPC_DIR" ]; then
    echo "Linux gRPC directory not found: $GRPC_DIR"
    return 1
  fi

  echo "Generating gRPC code from $GRPC_DIR"
  cd "$GRPC_ROOT" || return 1

  protoc \
    -I . \
    --experimental_allow_proto3_optional \
    --go_out=. --go_opt=paths=source_relative \
    --go-grpc_out=. --go-grpc_opt=paths=source_relative \
    linux-grpc/linux.proto \
    linux-grpc/metadata.proto || return 1

  echo "Linux Go gRPC build finished"
  echo "============================================================================="
  echo
}

build_otel_exporter()
{
  echo "============================================================================="
  echo "BUILDING OTel exporter..."

  if ! command -v go >/dev/null 2>&1; then
    echo "Go not installed – skipping OTel exporter build"
    echo "============================================================================="
    return 0
  fi

  OTEL_SRC="$BASEDIR/server-nest/src/otel-exporter"

  if [ ! -d "$OTEL_SRC" ]; then
    echo "otel-exporter source not found – skipping"
    echo "============================================================================="
    return 0
  fi

  OUTDIR="$BASEDIR/server-nest/microservices/otel-exporter/bin"
  mkdir -p "$OUTDIR" || return 1

  rm "$OUTDIR/otel-exporter" 2>/dev/null || true

  cd "$OTEL_SRC" || return 1


  if command -v protoc >/dev/null 2>&1; then
    export PATH="$(go env GOPATH)/bin:$PATH"

    if ! command -v protoc-gen-go >/dev/null 2>&1; then
      echo "Installing protoc-gen-go..."
      go install google.golang.org/protobuf/cmd/protoc-gen-go@latest || return 1
    fi

    echo "Generating OTLP protobuf types"
    OTEL_PB="otel-exporter/internal/otlppb"
    protoc -I otel-proto \
      --experimental_allow_proto3_optional \
      --go_out=. --go_opt=module=otel-exporter \
      --go_opt=Mopentelemetry/proto/common/v1/common.proto="$OTEL_PB/common/v1" \
      --go_opt=Mopentelemetry/proto/resource/v1/resource.proto="$OTEL_PB/resource/v1" \
      --go_opt=Mopentelemetry/proto/metrics/v1/metrics.proto="$OTEL_PB/metrics/v1" \
      --go_opt=Mopentelemetry/proto/collector/metrics/v1/metrics_service.proto="$OTEL_PB/collector/metrics/v1" \
      otel-proto/opentelemetry/proto/common/v1/common.proto \
      otel-proto/opentelemetry/proto/resource/v1/resource.proto \
      otel-proto/opentelemetry/proto/metrics/v1/metrics.proto \
      otel-proto/opentelemetry/proto/collector/metrics/v1/metrics_service.proto || return 1
  elif [ ! -d "internal/otlppb" ]; then
    echo "protoc not installed and no generated types – skipping OTel exporter build"
    echo "============================================================================="
    return 0
  fi

  CGO_ENABLED=0 GOOS=linux GOARCH=amd64 \
    go build -trimpath -ldflags "-s -w" -o "$OUTDIR/otel-exporter" . || return 1

  echo "otel-exporter built"

  echo "Binary available in $OUTDIR"
  echo "============================================================================="
  echo
}

build_linux_go_binaries()
{
  echo "============================================================================="
  echo "BUILDING Linux Go binaries..."

  if ! command -v go >/dev/null 2>&1; then
    echo "Go not installed – skipping Linux Go build"
    echo "============================================================================="
    return 0
  fi

  LINUX_GO_ROOT="$BASEDIR/server-nest/microservices/linux-go"
  OUTDIR="$LINUX_GO_ROOT/bin"

  echo "Cleaning up previous build outputs..."
  rm "$OUTDIR/linux-service" 2>/dev/null || true
  rm "$OUTDIR/linux-router" 2>/dev/null || true
  rm "$OUTDIR/xormon-agent" 2>/dev/null || true

  # rm -rf "$OUTDIR"

  # mkdir -p "$OUTDIR" || {
  #  echo "Failed to create output directory $OUTDIR"
  #  return 1
  #}

  # -------------------------
  # Build router.go
  # -------------------------
  echo "Building linux-go router..."
  cd "$LINUX_GO_ROOT" || return 1

  CGO_ENABLED=0 GOOS=linux GOARCH=amd64 \
    go build -o "$OUTDIR/linux-router" router.go || return 1

  echo "linux-router built"

  # -------------------------
  # Build linux-service
  # -------------------------
  SERVICE_DIR="$LINUX_GO_ROOT/linux-service"

  if [ ! -d "$SERVICE_DIR" ]; then
    echo "linux-service directory not found – skipping"
    echo "============================================================================="
    return 0
  fi

  echo "Building linux-service..."

  cd "$SERVICE_DIR" || return 1

  CGO_ENABLED=0 GOOS=linux GOARCH=amd64 \
    go build -o "$OUTDIR/linux-service" . || return 1

  echo "linux-service built"

  echo "Building agent..."

  cd "../agent" || return 1

  CGO_ENABLED=0 GOOS=linux GOARCH=amd64 \
    go build -o "$OUTDIR/xormon-agent" . || return 1

  echo "agent built"

  echo "Binaries available in $OUTDIR"
  echo "============================================================================="
  echo
}

check_running_user()
{
  UID_FILE="./.xormon.uid"
  SCRIPT_UID=$(id -u)
  if [ -s $UID_FILE ]; then
    read -r XORMON_UID < $UID_FILE
    if [ "$XORMON_UID" -eq "$SCRIPT_UID" ]; then
      echo "Xormon is running under the same UID ($SCRIPT_UID)"
    else
      if [ -t 0 ]; then # check if running from CLI
        XORMON_USER=$(getent passwd "$XORMON_UID" | cut -d: -f1)
        echo "WARNING: you are trying to run Xormon as different user: was $XORMON_USER (UID $XORMON_UID), now running as UID $SCRIPT_UID"
        read -rp "Do you really want to continue? [y/N] " ANSWER
        case "$ANSWER" in
          [yY][eE][sS]|[yY]) echo "Continuing..."; echo $SCRIPT_UID > $UID_FILE ;;
          *) echo "Aborted."; exit 1 ;;
        esac
      else
        echo "WARNING: you are trying to run Xormon as different user: was $XORMON_USER (UID $XORMON_UID), now running as UID $SCRIPT_UID – aborting..." >&2
        exit 1
      fi
    fi
  else
    echo "Xormon is running for the first time, saving UID ($SCRIPT_UID)"
    echo $SCRIPT_UID > $UID_FILE
  fi
}

case $1 in
  all)
    node_version_check;
    { build_linux_go_grpc; build_linux_go_binaries; build_otel_exporter; build_be; build_fe; } 2> >(tee -a "$ERRLOG" >&2)
    rc=$?
    show_errors;
    [ $rc -ne 0 ] && exit $rc;
    start_manager
    ;;
  be)
    node_version_check
    { build_linux_go_grpc; build_linux_go_binaries; build_otel_exporter; build_be; } 2> >(tee -a "$ERRLOG" >&2)
    rc=$?
    show_errors;
    [ $rc -ne 0 ] && exit $rc;
    start_manager
    ;;
  fe)
    node_version_check
    { build_fe; } 2> >(tee -a "$ERRLOG" >&2)
    rc=$?
    show_errors;
    [ $rc -ne 0 ] && exit $rc;
    start_manager
    ;;
  logs)
    cd "$BASEDIR/server-nest" && node dist/process-manager/cli.js logs "${@:2}"
    exit;
    ;;
  migration)
    node_version_check
    migration 2> >(tee -a "$ERRLOG" >&2)
    show_errors;
    exit;
    ;;
  ver)   versions;
    ;;
  test)
    echo "Running tests..."
    cd "$BASEDIR"/server-nest && npm run test || { echo "Tests failed"; exit 1; }
    ;;
  start)
    if [ -n "$2" ]; then
      cd "$BASEDIR"/server-nest || exit 1
      node dist/process-manager/cli.js start-service "$2"
      exit;
    fi
    . server-nest/.env
    if [ -z ${DB_DATABASE+x} ]; then
      echo "Missing basic configuration, initial run needed";
      upgrade_start;
    else
      # Clean up /tmp directory
      user=$(id -un)
      if [ -n "$user" ]; then
        if [ "$user" != "root" ]; then
          find /tmp -user "$user" -delete 2>/dev/null
        fi
      fi
      start_manager;
      exit;
    fi
    exit;
    ;;
  stop)
    if [ -n "$2" ]; then
      cd "$BASEDIR"/server-nest || exit 1
      node dist/process-manager/cli.js stop-service "$2"
    else
      stop_manager
    fi
    exit;
    ;;
  restart)
    if [ -n "$2" ]; then
      cd "$BASEDIR"/server-nest || exit 1
      node dist/process-manager/cli.js restart "$2"
      exit;
    fi
    # Clean up /tmp directory
    user=$(id -un)
    if [ -n "$user" ]; then
      if [ "$user" != "root" ];then
        find /tmp -user "$user" -delete 2>/dev/null
      fi
    fi
    start_manager;
    exit;
    ;;
  upgrade_start)
    upgrade_start;
    exit;
    ;;
  rebuild)
    node_version_check;
    { build_linux_go_grpc; build_linux_go_binaries; build_otel_exporter; rebuild_be; } 2> >(tee -a "$ERRLOG" >&2)
    show_errors;
    exit;
    ;;
  rebuild_nms)
    node_version_check;
    { build_linux_go_grpc; build_linux_go_binaries; build_otel_exporter; rebuild_be_no_ms; } 2> >(tee -a "$ERRLOG" >&2)
    show_errors;
    exit;
    ;;
  status)
    cd "$BASEDIR"/server-nest || exit
    node dist/process-manager/cli.js status
    exit;
    ;;
  password)
    if (($# == 3))
    then
      echo "============================================================================="
      echo "CHANGING password for user $2 ..."
      cd "$BASEDIR"/server-nest && node dist/change-password "$2" "$3"
    else
      echo "------------------------------------"
      echo "You must specify both username and password:"
      echo "$(basename "$0") password [user] [pass]"
      echo
      exit;
    fi
    exit;
    ;;
  upgrade)
    if (($# == 2))
    then
      UPGRADE_LOG="$BASEDIR/server-nest/logs/upgrade.log"
      mkdir -p "$BASEDIR/server-nest/logs"
      echo "=============================================================================" | tee -a "$UPGRADE_LOG"
      echo "Installing upgrade ... (log: $UPGRADE_LOG)"
      echo "[$(date -u '+%Y-%m-%dT%H:%M:%S.000Z')] Starting upgrade: $2" >> "$UPGRADE_LOG"
      cd "$BASEDIR"/server-nest && node dist/cli-upgrade "$2" 2>&1 | tee -a "$UPGRADE_LOG"
      if [ ${PIPESTATUS[0]} = 0 ]; then
        cd "$BASEDIR" && "$BASEDIR/xormon.sh" upgrade_start 2>&1 | tee -a "$UPGRADE_LOG"
        UPGRADE_RC=${PIPESTATUS[0]}
        echo "[$(date -u '+%Y-%m-%dT%H:%M:%S.000Z')] Upgrade finished (rc=$UPGRADE_RC)" | tee -a "$UPGRADE_LOG"
        exit $UPGRADE_RC;
      fi
      echo "[$(date -u '+%Y-%m-%dT%H:%M:%S.000Z')] Upgrade FAILED" | tee -a "$UPGRADE_LOG"
      exit 1;
    else
      echo "------------------------------------"
      echo "You must specify path to the upgrade package:"
      echo "$(basename "$0") upgrade [path_to_package]"
      echo
      exit 1;
    fi
    exit;
    ;;
  mspatch)
    if (($# == 2))
    then
      MSNAME=`basename $2`
      MSNAME=${MSNAME%.tar}
      MSNAME=${MSNAME//xormon_ms_patch-/}
      if [ ! -d "$BASEDIR/server-nest/microservices/$MSNAME" ]; then
        echo "Microservice $MSNAME not found, exiting..."
        echo
        exit;
      fi
      echo "============================================================================="
      echo "Patching microservice $MSNAME..."
      cd "$BASEDIR" && tar xvf "$2"
      echo
      echo "Restarting microservice $MSNAME..."
      cd "$BASEDIR"/server-nest && node dist/process-manager/cli.js restart "$MSNAME" 2>/dev/null || true

    else
      echo "------------------------------------"
      echo "You must specify path to the patch package:"
      echo "$(basename "$0") mspatch [path_to_package]"
      echo
      exit;
    fi
    exit;
    ;;
  unlock)
    if [[ -z $2 ]]; then
      echo "Usage: ./xormon.sh unlock <user_to_be_unlocked>"
      exit 1
    fi
    unlock_user "$2"
    exit
    ;;
  rollback)
    read -p "Do you really want to revert to the previous XorMon version? (y/n)" -n 1 -r
    echo
    if [[ $REPLY =~ ^[Yy]$ ]]
    then
      cd "$BASEDIR"/server-nest && node dist/rollback || { echo "Rollback failed, remaining with the original version..."; exit 1; }
      UPGRADE_LOG="$BASEDIR/server-nest/logs/upgrade.log"
      mkdir -p "$BASEDIR/server-nest/logs"
      echo "=============================================================================" | tee -a "$UPGRADE_LOG"

      # If process-manager was running, stop it before starting the restored version.
      # The restored xormon.sh (old version) does not know about process-manager,
      # so we must stop it here while we still can.
      LOCK_FILE="$HOME/.xormon/manager.lock"
      if [ -f "$LOCK_FILE" ]; then
        MANAGER_PID=$(cat "$LOCK_FILE" 2>/dev/null)
        if [ -n "$MANAGER_PID" ] && kill -0 "$MANAGER_PID" 2>/dev/null; then
          echo "Stopping process-manager (PID $MANAGER_PID)..."
          kill "$MANAGER_PID" 2>/dev/null || true
          sleep 3
        fi
      fi

      echo "Starting previous version... (log: $UPGRADE_LOG)"
      echo "[$(date -u '+%Y-%m-%dT%H:%M:%S.000Z')] Starting previous version: $2" >> "$UPGRADE_LOG"
      cd "$BASEDIR" && "$BASEDIR/xormon.sh" upgrade_start 2>&1 | tee -a "$UPGRADE_LOG"
      UPGRADE_RC=${PIPESTATUS[0]}
      echo "[$(date -u '+%Y-%m-%dT%H:%M:%S.000Z')] Rollback finished (rc=$UPGRADE_RC)" | tee -a "$UPGRADE_LOG"
      exit $UPGRADE_RC;
    fi
    exit;
    ;;
  *) usage
    exit 2
    ;;

esac