---
title: Proxmox Monitoring Installation
source: https://xormon.com/server/monitoring/Proxmox/Proxmox-monitoring-installation.php
fetched: 2025-03-12
category: Install / Getting started
aliases:
  - https://xormon.com/Proxmox-monitoring-installation.php
---

# Proxmox Monitoring Installation

Proxmox

XorMon uses read-only access to the REST API to obtain performance and configuration data.

- Allow access from the XorMon host to Proxmox on port 8006 (TCP).
- Create new user group

  |  |
  | --- |
  | [Proxmox performance monitoring](https://xormon.com/pics/Proxmox-performance-monitoring/Proxmox-group.png) |
- Create new custom role with following privileges:
  Datastore.Audit, Mapping.Audit, Pool.Audit, SDN.Audit, Sys.Audit, VM.Audit, VM.Monitor
  **Note:**
  - Proxmox 9 has dropped the VM.Monitor privilege. It is no longer required. Please ignore the warning during connection test.

  |  |
  | --- |
  | [Proxmox performance monitoring](https://xormon.com/pics/Proxmox-performance-monitoring/Proxmox-role.png) |
- Assign new permissons

  |  |
  | --- |
  | [Proxmox performance monitoring](https://xormon.com/pics/Proxmox-performance-monitoring/Proxmox-permission.png) |
- Create new user in the monitoring group

  |  |
  | --- |
  | [Proxmox performance monitoring](https://xormon.com/pics/Proxmox-performance-monitoring/Proxmox-user.png) |
- Add Proxmox to XorMon
  XorMon UI ➡ Settings icon ➡ Device ➡ Server Virtualization ➡ Proxmox ➡ New

  |  |
  | --- |
  | [Proxmox monitoring: configuration](https://xormon.com/pics/Proxmox-monitoring/Proxmox-monitoring-cfg.jpg) |
- Run "Test" for configured Proxmox host, it must show "OK"
  **Note:**
  - Proxmox 9 has dropped the VM.Monitor privilege. It is no longer required. Please ignore the warning during connection test.
- Wait about 1 hour, then refresh the web browser cache by Ctrl-F5
