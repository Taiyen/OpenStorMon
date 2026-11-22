---
title: Resource Configuration Advisor
source: https://xormon.com/Resource-Configuration-Advisor.php
fetched: 2026-10-31
category: Features
---

# Resource Configuration Advisor

The aim of that functionality is automatic verification of CPU/memory/IO logical setup of all your LPARs/VMs and CPU pools based on historical utilization data.
It is something what points you to potential problems in configuration setup and advises you changes which should increase performance of the HW and logical partitions running there.

Recommendations are based on our best practices
Consider it as an "advisor" only which does its job based on predefined logic which does not have to fit to all situations.
At the end the administrator have to decide what is really wrong and take appropriate action. It shows you all support data for the right decision.
It is batch job which runs once a day after the midnight and collects average and peak CPU/memory and IO utilization of all LPARs/VMs and CPU pools.
Then the script does calculations and suggesting resource changes.

**Time periods:**

- Last day
- Last week
- Last month

**Supported technologies:**

- IBM Power Systems
- VMware
- Nutanix
- Proxmox
- Linux
- Kubernetes
- RedHat OpenShift
- oVirt / RHV / OLVM
- Microsoft Windows, Hyper-V

#### Examples

**VMware VM**

|  |
| --- |
| [Resource Configuration Advisor Vmware VM](https://xormon.com/pics/advisor-VMware.jpg) |

**IBM Power Systems: LPAR**

|  |
| --- |
| [Resource Configuration Advisor IBM Power Systems: LPAR](https://xormon.com/pics/advisor-IBM-Power-Systems.jpg) |

**IBM Power Systems: POOL**

|  |
| --- |
| [Resource Configuration Advisor IBM Power Systems: POOL](https://xormon.com/pics/advisor-IBM-Power-Systems-POOL.jpg) |

**Advisor access from the 'settings' menu**

|  |
| --- |
| [Resource Configuration Advisor main menu](https://xormon.com/pics/advisor-main-menu.jpg) |
