---
title: Multipath
source: https://xormon.com/multipath.php
fetched: 2026-10-31
category: Storage
---

# Multipath

You can track adapter multipath status.

Supported operating systems:

- AIX
- VIO Server
- IBM i
- Linux on Power
- Linux x86

You must deploy [AIX , Linux](https://xormon.com/install-agent.php) and [IBM i](https://xormon.com/server/monitoring/IBM-i/IBM-i-monitoring.php) OS agents on monitored hosts.

|  |
| --- |
| [Server monitoring](https://xormon.com/pics/server-monitoring/multipath.png) |

#### OS agent configuration

- **AIX, VIOS**: nothing is needed, all works automatically
- **IBM i**: nothing is needed, all works automatically
- **Linux**:
  Mutltipath info on Linux is provided only via cmd '/usr/sbin/multipath -ll' which can run under root only.
  Follow these steps to make it work:
  1. enable sudo for xormon or lpar2rrd user via 'visudo':

     ```
     lpar2rrd  ALL = (root) NOPASSWD: /usr/sbin/multipath -ll
     ```
  2. Usage:
     - XorMon agent: restart the agent

       ```
       systemctl restart xormon-agent.service
       ```
     - LPAR2RRD agent: use this crontab cmd to run the agent, add "-m" option

       ```
       * * * * * /usr/bin/perl /opt/lpar2rrd-agent/lpar2rrd-agent.pl -m <XorMon server hostname/IP> > /var/tmp/lpar2rrd-agent.out 2>&1
       ```
