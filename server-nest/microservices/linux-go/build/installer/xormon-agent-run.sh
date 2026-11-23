#!/bin/sh
#
# SRC subsystem launcher for the XorMon agent on AIX.
#
# The System Resource Controller (mkssys) starts a program by absolute path
# with a fixed working directory of "/". The agent, however, looks for its
# agent.yaml relative to the current directory, so we cd into the install dir
# first and then exec the binary.
#
# exec REPLACES this shell with the agent, keeping the SAME PID. That is what
# lets SRC track the process, deliver its stop signals (SIGTERM/SIGKILL) to the
# agent directly, and respawn it (mkssys -R) when it dies abnormally.
#
cd /opt/xormon-agent || exit 1
exec ./xormon-agent
