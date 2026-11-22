---
title: VMware Tanzu Monitoring
source: https://xormon.com/VMware-Tanzu-monitoring.php
fetched: 2026-10-31
category: Containers
---

# VMware Tanzu Monitoring

|  |
| --- |
| [Kubernetes monitoring schema](https://xormon.com/pics/Kubernetes-monitoring/VMware-Tanzu-monitoring.jpg) |

Data is gathered via VMware Tanzu API server.

### Collected Metrics

- #### Node

  - CPU %
  - CPU
  - Memory
  - Pods
  - Containers data per Node
  - Containers IOPS per Node
  - Pods net per Node
- #### Pod

  - CPU
  - Containers CPU per Pod
  - Memory
  - Containers memory per Pod
  - Network
  - Containers data per Pod
  - Containers IOPS per Pod
- #### Container

  - CPU
  - Memory
  - Data
  - IOPS
- #### Others

  - Monitoring stateful sets, deployments, replica sets, cron jobs and jobs
  - Health status
  - Event log
