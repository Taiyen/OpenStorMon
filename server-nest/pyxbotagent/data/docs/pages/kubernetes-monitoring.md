---
title: Kubernetes Monitoring
source: https://xormon.com/Kubernetes-monitoring.php
fetched: 2026-11-11
category: Containers
---

# Kubernetes Monitoring

Kubernetes monitoring in XorMon gathers data via the Kubernetes API server. XorMon graphs CPU, memory, pods, containers data, IOPS and pods network per node, CPU, memory, data and IOPS per pod and container, and also covers stateful sets, deployments, replica sets, cron jobs, jobs, health status and the event log.

## Which Kubernetes metrics does XorMon collect for nodes, pods and containers?

**For each node, XorMon collects CPU %, CPU, memory, pods, containers data, containers IOPS and pods net; for each pod, it collects CPU, containers CPU, memory, containers memory, network, containers data and containers IOPS; for each container, it collects CPU, memory, data and IOPS.**

It also monitors stateful sets, deployments, replica sets, cron jobs and jobs, and this page shows graph examples for total stateful set memory, namespace CPU and node summary. The Kubernetes Topology view shows the logical connections between volumes and pods inside a cluster.

Sources: [Kubernetes monitoring](https://xormon.com/Kubernetes-monitoring.php), updated 2026-11-11, and [Kubernetes Topology](https://xormon.com/Kubernetes-Topology.php), updated 2026-07-26.

## How does XorMon connect to the Kubernetes API?

**XorMon gathers data via the Kubernetes API server, through the REST API, with connections from the XorMon server to Kubernetes on port 443 or 6443.**

The data frequency table lists the Kubernetes API as the source, with a 1 minute sample rate and data collection every 20 minutes. Red Hat OpenShift monitoring works the same way, with data gathered via the OpenShift API server.

Sources: [XorMon deployment](https://xormon.com/install-ng.php), [Data frequency](https://xormon.com/data-frequency.php), updated 2026-05-04, and [Red Hat OpenShift monitoring](https://xormon.com/OpenShift-monitoring.php), updated 2026-11-09.

## Can XorMon monitor Kubernetes and IBM Power Systems in one tool?

**Yes: XorMon monitors IBM Power Systems (AIX, IBM i, VIOS, Linux on Power, HMC), VMware, Nutanix, Kubernetes, SAN, storage, LAN, databases, backup, tape, cloud and mainframe.**

IBM Power Systems data comes from the [HMC](https://xormon.com/glossary-HMC.php) REST API and Kubernetes data from the Kubernetes API, both with a 1 minute sample rate and data collection every 20 minutes.

Sources: [About us](https://xormon.com/about-us.php) and [Data frequency](https://xormon.com/data-frequency.php), updated 2026-05-04.

## Key points

- Gathers data via the Kubernetes API server, through the REST API.
- CPU, memory, data and IOPS at node, pod and container level; network at node and pod level.
- Covers stateful sets, deployments, replica sets, cron jobs and jobs, health status and the event log.
- Topology of volumes and pods inside a cluster.
- 1 minute sample rate, data collection every 20 minutes.

## Kubernetes metrics and graph examples

|  |
| --- |
| [Kubernetes monitoring node total](https://xormon.com/pics/Kubernetes-monitoring/Kubernetes-monitoring-Total-node-CPU.jpg) |

Data is gathered via Kubernetes API server.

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

#### Examples

**Total stateful set: memory**

|  |
| --- |
| [Kubernetes monitoring : Total stateful set: memory](https://xormon.com/pics/Kubernetes-monitoring/Kubernetes-monitoring-Total-stateful-set-memory.jpg) |

**Namespace CPU**

|  |
| --- |
| [Kubernetes monitoring : Namespace CPU](https://xormon.com/pics/Kubernetes-monitoring/Kubernetes-monitoring-namespace-CPU.jpg) |

**Node summary**

|  |
| --- |
| [Kubernetes monitoring : node summary](https://xormon.com/pics/Kubernetes-monitoring/Kubernetes-monitoring-node-summary.jpg) |
