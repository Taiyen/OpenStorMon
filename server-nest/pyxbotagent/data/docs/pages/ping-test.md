---
title: Ping testing
source: https://xormon.com/ping-test.php
fetched: 2026-10-31
category: Features
---

# Ping testing

Ping alerting

XorMon can ping VMs/hosts to check their availability
It presents it in the UI and can send alerts.

#### Support

Following server technologies are supported:

- IBM Power Systems: LPAR
- VMware: VM
- Proxmox: VM
- Nutanix: VM
- Kubernetes: host
- RedHat OpenShift: host
- VMware Tanzu: host
- Storage
- SAN switch
- LAN switch
- OS agent:
  - AIX
  - Linux
  - IBMi
  - Solaris
  - Hyper-V VM

#### Usage

- **Alert selection:**
  To use it, you have to at first configure in in Alerting what VMs will be ping and where to send alerts:

  |  |
  | --- |
  | [Ping tests setup](https://xormon.com/pics/ping-test-setup.jpg) |

  You can even exlude non pingable networks based on network mask.

  |  |
  | --- |
  | [Ping tests setup](https://xormon.com/pics/ping-test-setup-network-exclude.jpg) |
- You will find the output under XorMon ➡ Dashboard ➡ Health Status ➡ Ping:

  |  |
  | --- |
  | [Ping tests dashboard](https://xormon.com/pics/ping-test-dashboard.jpg) |
