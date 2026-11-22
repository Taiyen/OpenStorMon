---
title: Kvm Monitoring
source: https://xormon.com/KVM-monitoring.php
fetched: 2026-11-09
category: Features
aliases:
  - https://xormon.com/KVM-monitoring-installation.php
---

# Kvm Monitoring

KVM Monitoring

Kernel-based Virtual Machine (KVM) hypervisors are not monitored directly by XorMon.
However XorMon monitoring virtualization layer above KVM.
It provides all data from that layer include detailed performance and configuration statistic per each KVM host.

#### Supported virtualizations built on the KVM stack

| Vendor | Server Virtualization Technology | XorMon Data Source |
| --- | --- | --- |
| HPE | [Morpheus VM Essentials](https://xormon.com/server/monitoring/HPE-Morpheus/HPE-Morpheus-monitoring.php) | HPE Morpheus VM Essentials Manager |
| Huawei | [FusionCompute](https://xormon.com/server/monitoring/Huawei-FusionCompute/Huawei-FusionCompute-monitoring.php) | Virtual Resource Manager (VRM) |
| Nutanix | [Nutanix AHV](https://xormon.com/server/monitoring/Nutanix/Nutanix-performance-monitoring.php) | Prism Central, Prism Element |
| OpenSource | [Kubernetes](https://xormon.com/Kubernetes-monitoring.php) | KubeVirt |
| OpenSource | [oVirt](https://xormon.com/server/monitoring/oVirt/oVirt-RedHat-Virtualization-performance-monitoring.php) | oVirt |
| Oracle | [Oracle Linux Virtualization Manager (OLVM)](https://xormon.com/server/monitoring/oVirt/oVirt-RedHat-Virtualization-performance-monitoring.php) | Oracle Linux Virtualization Manager (OLVM) |
| Proxmox | [Proxmox VE](https://xormon.com/server/monitoring/Proxmox/Proxmox-monitoring.php) | Proxmox VE manager |
| Red Hat | [Red Hat Virtualization (RHV)](https://xormon.com/server/monitoring/oVirt/oVirt-RedHat-Virtualization-performance-monitoring.php) | Red Hat Virtualization Manager |
| Red Hat | [OpenShift](https://xormon.com/OpenShift-monitoring.php) | Red Hat OpenShift Cluster Manager |
