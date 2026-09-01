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

  echo "REBUILDING BACKEND FINISHED"
  echo "============================================================================="

  # Start the application with PM2
  echo "PM2 STARTING UP..."
  cd "$BASEDIR/server-nest" || { echo "Failed to return to server-nest"; exit 1; }
  npm run start:prod || { echo "PM2 failed to start"; exit 1; }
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

  echo "REBUILDING BACKEND FINISHED"
  echo `date`;
  echo "============================================================================="

  # Start the application with PM2
  echo "PM2 STARTING UP..."
  cd "$BASEDIR/server-nest" || { echo "Failed to return to server-nest"; exit 1; }
  npm run start:prod || { echo "PM2 failed to start"; exit 1; }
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

start_pm2()
{
  check_running_user
  if [[ $# -gt 0 ]]
  then
    echo "============================================================================="
    echo "STARTING UP PROCESS ID $1..."
    cd "$BASEDIR"/server-nest && npx pm2 start $1 && npx pm2 save || { echo "Failed to start process ID $1"; exit 1; }
  else
    echo "============================================================================="
    echo "PM2 STARTING UP..."
    # cd "$BASEDIR"/server-nest && npm run start:prod || { echo "PM2 failed to start"; exit 1; }
    # cd "$BASEDIR"/server-nest && node dist/verify.js && npx pm2 start production.config.js && npx pm2 save || { echo "PM2 failed to start"; exit 1; }
    cd "$BASEDIR"/server-nest && node dist/verify.js || { echo "Startup check failed, exiting..."; exit 1; }
    npx pm2 delete all > /dev/null 2>&1
    npx pm2 start production.config.js > /dev/null 2>&1
    sleep 3     # give PM2 a moment to settle
    PROCESS="0" # main backend process
    if npx pm2 info "$PROCESS" > /dev/null 2>&1; then
      STATUS=$(npx pm2 --no-color info "$PROCESS" | grep status | awk '{print $4}')
      if [ "$STATUS" = "online" ]; then
        npx pm2 save > /dev/null 2>&1
        echo "Application launched successfully"
        exit 0
      else
        echo "An error occurred while starting the application."
        exit 1
      fi
    else
      echo "Process '$PROCESS' does not exist in PM2."
      exit 1
    fi

  fi
}

upgrade_start()
{
  check_running_user
  echo "============================================================================="
  echo "STARTING AFTER INSTALL / UPGRADE..."
  cd "$BASEDIR"/server-nest && node dist/verify.js || { echo "Startup check failed, exiting..."; exit 1; }
  npx pm2 delete all > /dev/null 2>&1 # delete all processes first (ignore errors)
  sleep 1 # give PM2 a moment to process the deletions
  #npx pm2 kill > /dev/null 2>&1 || true # kill PM2 daemon to release any locked files (ignore errors)
  #sleep 1 # give PM2 a moment to shut down
  npx pm2 start production.config.js > /dev/null 2>&1
  sleep 3     # give PM2 a moment to settle
  PROCESS="0" # main backend process
  if npx pm2 info "$PROCESS" 2>&1 > /dev/null; then
    STATUS=$(npx pm2 --no-color info "$PROCESS" | grep status | awk '{print $4}')
    if [ "$STATUS" = "online" ]; then
      npx pm2 save > /dev/null 2>&1
      echo "Application launched successfully"
      exit 0
    else
      echo "An error occurred while starting the application."
      exit 1
    fi
  fi
  # check and install PM2 service (skip if running on virtual appliance)
  if [ ! -f /etc/rc.local.pass ]; then
    xormon_service_check || npx pm2 startup;
  fi
}

stop_pm2()
{
  if [[ $# -gt 0 ]]
  then
    echo "============================================================================="
    echo "SHUTTING DOWN PROCESS ID $1..."
    cd "$BASEDIR"/server-nest && npx pm2 stop $1 || { echo "Failed to stop process ID $1"; exit 1; }
  else
    echo "============================================================================="
    echo "PM2 SHUTTING DOWN..."
    cd "$BASEDIR"/server-nest && npx pm2 stop all || { echo "Failed to stop all PM2 processes"; exit 1; }
  fi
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
    echo "  stop [ID]                 stop all PM2 processes (or just ID)"
    echo "  rebuild                   nest build && reset (without npm ci)"
    echo "  rebuild_nms               nest build && reset (without npm ci and TSMS)"
    echo "  status                    PM2 process list"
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

xormon_service_check() {
  # Check if the service unit file exists
  service_name="pm2-xormon"

  if systemctl list-unit-files "$service_name.service" 2>/dev/null | grep -q "$service_name\.service"; then
    # echo -e "systemd service '$service_name' ${GREEN}exists${ENDCOLOR}"

    # Check if the service is enabled
    if systemctl is-enabled "$service_name" >/dev/null 2>&1; then
      # echo -e "systemd service '$service_name' ${GREEN}is enabled${ENDCOLOR}"
      return 0
    else
      echo -e "systemd service '$service_name' ${RED}is not enabled${ENDCOLOR}"
      return 1
    fi
  else
    echo -e "systemd service '$service_name' ${RED}does not exist${ENDCOLOR}"
    return 1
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

stop_process_manager()
{
  LOCK_FILE="$BASEDIR/server-nest/files/xormon-manager.lock"
  if [ -f "$LOCK_FILE" ]; then
    MANAGER_PID=$(cat "$LOCK_FILE" 2>/dev/null)
    if [ -n "$MANAGER_PID" ] && kill -0 "$MANAGER_PID" 2>/dev/null; then
      echo "Stopping xormon-manager (PID $MANAGER_PID)..."
      kill "$MANAGER_PID" 2>/dev/null || true
      sleep 3
    fi
  fi
}

case $1 in
  all)
    node_version_check;
    { build_linux_go_grpc; build_linux_go_binaries; build_be; build_fe; } 2> >(tee -a "$ERRLOG" >&2)
    rc=$?
    stop_process_manager;
    { cd "$BASEDIR"/server-nest && npm run start:prod; } 2> >(tee -a "$ERRLOG" >&2)
    show_errors;
    exit $rc;
    ;;
  be)
    node_version_check;
    stop_process_manager;
    { build_linux_go_grpc; build_linux_go_binaries; build_be; cd "$BASEDIR"/server-nest && npm run start:prod; } 2> >(tee -a "$ERRLOG" >&2)
    show_errors;
    exit;
    ;;
  fe)
    node_version_check;
    stop_process_manager;
    { build_fe; cd "$BASEDIR"/server-nest && npm run start:prod; } 2> >(tee -a "$ERRLOG" >&2)
    show_errors;
    ;;
  logs)
    { cd "$BASEDIR"/server-nest; npx pm2 logs; } 2> >(tee -a "$ERRLOG" >&2)
    show_errors;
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
      stop_process_manager;
      start_pm2 $2;
      exit;
    fi
    exit;
    ;;
  stop)
    stop_pm2 $2;
    exit;
    ;;
  restart)
    # Clean up /tmp directory
    user=$(id -un)
    if [ -n "$user" ]; then
      if [ "$user" != "root" ];then
        find /tmp -user "$user" -delete 2>/dev/null
      fi
    fi
    stop_process_manager;
    start_pm2 $2;
    exit;
    ;;
  upgrade_start)
    upgrade_start;
    exit;
    ;;
  rebuild)
    node_version_check;
    stop_process_manager;
    { build_linux_go_grpc; build_linux_go_binaries; rebuild_be; } 2> >(tee -a "$ERRLOG" >&2)
    show_errors;
    exit;
    ;;
  rebuild_nms)
    node_version_check;
    stop_process_manager;
    { build_linux_go_grpc; build_linux_go_binaries; rebuild_be_no_ms; } 2> >(tee -a "$ERRLOG" >&2)
    show_errors;
    exit;
    ;;
  status) cd "$BASEDIR"/server-nest || exit;
    npx pm2 status;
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
        upgrade_start 2>&1 | tee -a "$UPGRADE_LOG"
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
      start_pm2 $MSNAME;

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
      echo "Starting previous version... (log: $UPGRADE_LOG)"
      echo "[$(date -u '+%Y-%m-%dT%H:%M:%S.000Z')] Starting previous version: $2" >> "$UPGRADE_LOG"
      upgrade_start 2>&1 | tee -a "$UPGRADE_LOG"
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
