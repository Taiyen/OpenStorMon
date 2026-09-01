#!/usr/bin/env bash

#
#   Script to call HMC REST API via CLI for support
#
#   TODO: delete session
#   TODO: session per HMC
#   TODO: session active?
#   TODO: JSON responses

COMMAND=$1

SCRIPT=$(basename "$0")
SCRIPT_PATH=$(readlink -f "$0")
BASEDIR=$(dirname "$SCRIPT_PATH")

# CONSTANT PATHS
# TODO: session name includes HMC specifier
PATH_HMC_SESSION_COOKIE="${BASEDIR}/HMC_session.txt";
PATH_ACTIVE_HMC="${BASEDIR}/HMC_active_cfg.txt";
PATH_HMC_ID="${BASEDIR}/HMC_active_atomid.txt";

touch $PATH_ACTIVE_HMC
HMC_BASE=$(cat $PATH_ACTIVE_HMC)

function description_message() {
  echo "Script to call HMC REST API. It creates, prints and executes desired request as curl.";
  echo ""
  echo "logon <username> <password> <HMC_url>";
  echo "    where: HMC_url format is proto://host:port";
  echo "    Generate new session. Session must be created in order to call REST API endpoints.";
  echo "    Session file path: $PATH_HMC_SESSION_COOKIE";
  echo "    Note, that response includes username and password."
  echo ""
  echo "call <HMC_REST_API_ENDPOINT>";
  echo "    where: HMC_REST_API_ENDPOINT format is proto://host:port/resource";
  echo "    Use session file to call REST API endpoint"
  echo "    Note: XML endpoints only"
  echo ""
  echo "clirunner <ALLOWED_CLI_CMD>";
  echo "    Use CLIRunner utility to execute CLI command on currently logged in HMC"
  echo ""
  echo "job <JOB_ID>";
  echo "    GET existing job on currently logged in HMC"
  echo ""
  echo "Example:"
  echo "1) Generate new session:"
  echo "bash $SCRIPT logon hmc_user hmc_pwd https://hmc.com:443"
  echo ""
  echo "2) Call REST API Endpoints:"
  echo "bash $SCRIPT call https://hmc.com:443/rest/api/pcm/preferences"
  echo "bash $SCRIPT call https://hmc.com:443/rest/api/uom/VirtualIOServer"
  echo ""
}


function new_session_logon {
    _username=$1
    _password=$2
    _hmc_url=$3

LOGON_REQUEST_BODY=$(cat << SessionLogon
<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<LogonRequest xmlns="http://www.ibm.com/xmlns/systems/power/firmware/web/mc/2012_10/" schemaVersion="V1_0">
  <UserID kb="CUR" kxe="false">${_username}</UserID>
  <Password kb="CUR" kxe="false">${_password}</Password>
</LogonRequest>
SessionLogon
)

    LOGON_ENDPOINT="${_hmc_url}/rest/api/web/Logon";

    echo "curl: ${LOGON_ENDPOINT}";
    # show complete call

    # create session
    # write URL to PATH_ACTIVE_HMC
    curl -k -c $PATH_HMC_SESSION_COOKIE -i -X PUT \
    -H "Content-Type: application/vnd.ibm.powervm.web+xml; type=LogonRequest" \
    -H "Accept: application/vnd.ibm.powervm.web+xml; type=LogonResponse" \
    -d "$LOGON_REQUEST_BODY" \
    $LOGON_ENDPOINT

    touch $PATH_ACTIVE_HMC
    echo "$_hmc_url">$PATH_ACTIVE_HMC

    echo ""
    echo "New session created, cookie file: $PATH_HMC_SESSION_COOKIE"

    echo "Command for direct call:"
    echo ""

    echo "curl -k -c $PATH_HMC_SESSION_COOKIE -i -X PUT \\"
    echo "-H \"Content-Type: application/vnd.ibm.powervm.web+xml; type=LogonRequest\" \\"
    echo "-H \"Accept: application/vnd.ibm.powervm.web+xml; type=LogonResponse\" \\"
    echo "-d '$LOGON_REQUEST_BODY' \\"
    echo "$LOGON_ENDPOINT"
    echo ""
}


function call_url {
    _hmc_endpoint=$1

    echo "GET: $_hmc_endpoint";
    echo "RESPONSE PART:"
    echo ""

    if ! [ -f $PATH_HMC_SESSION_COOKIE ]; then
        echo "NO SESSION FILE.";

        echo ""
        echo "Call this script with logon parameter to create one."
        echo "logon <username> <password> <HMC_url>";
        echo "  where: HMC_url format is proto://host:port";
    fi

    curl -k \
        -c $PATH_HMC_SESSION_COOKIE \
        -b $PATH_HMC_SESSION_COOKIE \
        -H "Accept: application/atom+xml; charset=UTF-8" \
        $_hmc_endpoint

    echo ""
    echo "Done."
    echo "Command for direct call:"
    echo ""

    echo "curl -k \\"
    echo "-c $PATH_HMC_SESSION_COOKIE \\"
    echo "-b $PATH_HMC_SESSION_COOKIE \\"
    echo "-H \"Accept: application/atom+xml; charset=UTF-8\" \\"
    echo "$_hmc_endpoint"
    echo ""
}

function call_endpoint {
    _endpoint=$1
    call_url "$HMC_BASE$_endpoint"
}


function fetch_job {
    _job_id=$1
    hmc_endpoint="/rest/api/uom/jobs/$_job_id"
    call_endpoint $hmc_endpoint
}

function clirunner {
    _command=$1

JOB_PAYLOAD=$(cat << CLIJobPayload
    <JobRequest:JobRequest xmlns:JobRequest="http://www.ibm.com/xmlns/systems/power/firmware/web/mc/2012_10/" xmlns="http://www.ibm.com/xmlns/systems/power/firmware/web/mc/2012_10/" xmlns:ns2="http://www.w3.org/XML/1998/namespace/k2" schemaVersion="V1_2_0">
       <Metadata>
          <Atom />
       </Metadata>
       <RequestedOperation kxe="false" kb="CUR" schemaVersion="V1_2_0">
          <Metadata>
             <Atom />
          </Metadata>
          <OperationName kxe="false" kb="ROR">CLIRunner</OperationName>
          <GroupName kxe="false" kb="ROR">ManagementConsole</GroupName>
       </RequestedOperation>
       <JobParameters kxe="false" kb="CUR" schemaVersion="V1_2_0">
          <Metadata>
             <Atom />
          </Metadata>
          <JobParameter schemaVersion="V1_0">
             <Metadata>
                <Atom />
             </Metadata>
             <ParameterName kxe="false" kb="ROR">cmd</ParameterName>
             <ParameterValue kxe="false" kb="CUR">
                $_command
             </ParameterValue>
          </JobParameter>
          <JobParameter schemaVersion="V1_0">
             <Metadata>
                <Atom />
             </Metadata>
             <ParameterName kxe="false" kb="ROR">acknowledgeThisAPIMayGoAwayInTheFuture</ParameterName>
             <ParameterValue kxe="false" kb="CUR">true</ParameterValue>
          </JobParameter>
       </JobParameters>
    </JobRequest:JobRequest>
CLIJobPayload
)

    _hmc_id="98d10949-ed36-305a-b2e2-1b423f5f05b3"
    RES=$(curl -k \
        -c $PATH_HMC_SESSION_COOKIE \
        -b $PATH_HMC_SESSION_COOKIE \
        -i -X PUT \
        -H "Content-Type: application/vnd.ibm.powervm.web+xml; Type=JobRequest" \
        -H "Accept: application/atom+xml; charset=UTF-8" \
        -d "$JOB_PAYLOAD" \
        "$HMC_BASE/rest/api/uom/ManagementConsole/$_hmc_id/do/CLIRunner")

    echo $RES
    echo $RES | grep "JobID"
}

function fetch_console {
    call_endpoint "/rest/api/uom/ManagementConsole"
}

function test {
    RES=$(fetch_console)
    echo $RES
    RES=$(fetch_console | grep "AtomID")
    RESS=$(echo $RES | cut -d ">" -f 2)
    echo $RESS
    RESSS=$(echo $RESS | cut -d '<' -f 1)
    echo $RESSS
}

# Main functionality: Commands to call HMC REST API
case $COMMAND in
    logon)
        USERNAME=$2
        PASSWORD=$3
        HMC_URL=$4

        echo "Creating new session."
        new_session_logon $USERNAME $PASSWORD $HMC_URL
        ;;
    call)
        HMC_ENDPOINT=$2
        call_url $HMC_ENDPOINT
        ;;
    clirunner)
        # development
        HMC_COMMAND=$2
        clirunner $HMC_COMMAND
        ;;
    job)
        # development
        JOB_ID=$2
        fetch_job $JOB_ID
        ;;
    test)
        # development
        test
        ;;
    *)
        description_message
        ;;
esac

exit 0
