---
title: VMware Monitoring Installation
source: https://xormon.com/server/monitoring/VMware/VMware-monitoring-installation.php
fetched: 2025-03-12
category: Install / Getting started
aliases:
  - https://xormon.com/VMware-monitoring-installation.php
---

# VMware Monitoring Installation

VMware

XorMon uses vCenter REST API access via read-only user

#### Create a user in the vCenter

create user xormon@vsphere.local with **read-only** role

- Newer vCenters:
  Login to the vCenter. Choose the hamburger menu from the top left and choose Administration.
  Then create your "xormon" user.

  |  |
  | --- |
  | [VMware monitoring: vCenter user setup](https://xormon.com/pics/VMware-monitoring/VMware-monitoring-vCenter-setup1.png) |

  Then assign the user the read only role. You must check "Propagate to children".

  |  |
  | --- |
  | [VMware monitoring: vCenter user setup](https://xormon.com/pics/VMware-monitoring/VMware-monitoring-vCenter-setup2.png) |

  Then when setting up in XorMon ensure you use the account **xormon@vsphere.local**
- Older vCenters:
  It must be the global one (like below lpar2rrd user in xorux.com domain)

  |  |
  | --- |
  | [VMware monitoring: user rights](https://xormon.com/pics/vmware-user.jpg) |
  | Assign xormon user read-only role |
  | [VMware monitoring: user rights 1](https://xormon.com/pics/vmware-user1.jpg) |

#### Connection access

- Allow access from the XorMon host to vCenter on port 443 TCP (https).

#### XorMon vCenter configuration

- Define VMware hosts (vCenter) in the XorMon UI:
  Settings ➡ Device ➡ Server Virtualization ➡ VMware ➡ New ➡ place credentials (username in format: xormon@your\_domain)
  [![VMware monitoring: install](https://xormon.com/pics/VMware-monitoring/VMmware-monitoring-cfg.jpg)](https://xormon.com/pics/VMware-monitoring/VMmware-monitoring-cfg.jpg)
- Run "Test" for the vCenter, it must show "OK"
- Wait about 1 hour, then refresh the web browser cache by Ctrl-F5

#### Troubleshooting

- Make sure vCenter connection is working from the cmd line using VMware Perl SDK:

  ```
  cd ~/xormon-ng/perl-modules
  perl vmware-lib/apps/connect.pl --server 192.168.1.1 --username "xormon@xorux.local"
    Enter password:
    Connection Successful
    Server Time : 2026-05-15T06:40:53.619768Z
  ```
