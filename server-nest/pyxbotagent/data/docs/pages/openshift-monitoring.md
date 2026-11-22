---
title: OpenShift Monitoring
source: https://xormon.com/OpenShift-monitoring.php
fetched: 2026-11-09
category: Containers
---

# OpenShift Monitoring

Red Hat OpenShift Monitoring

Red Hat OpenShift monitoring in XorMon gathers data via the OpenShift API server. XorMon graphs CPU, memory, pods, container data, IOPS and pod network per node, CPU, memory, data and IOPS per project, pod and container, and also covers stateful sets, deployments, replica sets, cron jobs, jobs, health status and the event log.

## Which Red Hat OpenShift metrics does XorMon collect for nodes and projects?

**For each node, XorMon collects CPU %, CPU, memory, pods, containers data, containers [IOPS](https://xormon.com/glossary.php#term-iops) and pods net; for each project, it collects pods CPU, containers CPU, pods memory, containers memory, pods net, containers data and containers IOPS.**

This page shows graph examples for total deployment CPU, project CPU and node container latency. Red Hat OpenShift is also in the supported technologies of the Resource Configuration Advisor, which checks the CPU, memory and IO setup based on historical utilization data.

Sources: [Red Hat OpenShift monitoring](https://xormon.com/OpenShift-monitoring.php), updated 2026-11-09, and [Resource Configuration Advisor](https://xormon.com/Resource-Configuration-Advisor.php), updated 2026-10-28.

## How does XorMon monitor OpenShift pods and containers?

**XorMon graphs CPU, memory, network, containers CPU, containers memory, containers data and containers IOPS per pod, and CPU, memory, data and IOPS per container.**

It also monitors stateful sets, deployments, replica sets, cron jobs and jobs. The OpenShift Topology view shows the logical connections between volumes and pods inside a cluster.

Sources: [Red Hat OpenShift monitoring](https://xormon.com/OpenShift-monitoring.php), updated 2026-11-09, and [OpenShift Topology](https://xormon.com/RedHat-OpenShift-Topology.php), updated 2026-07-26.

## How does XorMon connect to Red Hat OpenShift?

**XorMon gathers data via the OpenShift API server, through the REST API with a read-only account, from the XorMon server on port 443 or 6443.**

The data frequency table lists a 1 minute sample rate and data collection every 20 minutes for OpenShift. Kubernetes monitoring works the same way, with data gathered via the Kubernetes API server.

Sources: [XorMon deployment](https://xormon.com/install-ng.php), [Data frequency](https://xormon.com/data-frequency.php), updated 2026-05-04, and [Kubernetes monitoring](https://xormon.com/Kubernetes-monitoring.php), updated 2026-07-26.

## Does XorMon show OpenShift health status and events?

**Yes: XorMon shows the health status of Red Hat OpenShift and its event log.**

The Kubernetes monitoring page lists the same health status and event log for Kubernetes.

Sources: [Red Hat OpenShift monitoring](https://xormon.com/OpenShift-monitoring.php), updated 2026-11-09, and [Kubernetes monitoring](https://xormon.com/Kubernetes-monitoring.php), updated 2026-07-26.

## Key points

- Gathers data via the OpenShift API server, through the REST API with a read-only account.
- CPU, memory, data and IOPS at node, project, pod and container level; network at node, project and pod level.
- Covers stateful sets, deployments, replica sets, cron jobs and jobs, health status and the event log.
- Topology of volumes and pods inside a cluster, and Resource Configuration Advisor support.
- 1 minute sample rate, data collection every 20 minutes.

## OpenShift metrics and graph examples

|  |
| --- |
| [Red Hat OpenShift monitoring : node summary](https://xormon.com/pics/OpenShift-monitoring/RedHat-OpenShift-monitoring-node-summary.jpg) |

Data is gathered via OpenShift API server.

### Collected Metrics

- #### Node

  - CPU %
  - CPU
  - Memory
  - Pods
  - Containers data per Node
  - Containers IOPS per Node
  - Pods net per Node
- #### Project

  - Pods CPU
  - Containers CPU
  - Pods Memory
  - Containers memory
  - Pods Net
  - Containers data
  - Containers IOPS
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

**Total deployment CPU**

|  |
| --- |
| [Red Hat OpenShift monitoring : Total deployment CPU](https://xormon.com/pics/OpenShift-monitoring/RedHat-OpenShift-monitoring-total-deployment-CPU.jpg) |

**Project CPU**

|  |
| --- |
| [Red Hat OpenShift monitoring : Project CPU](https://xormon.com/pics/OpenShift-monitoring/RedHat-OpenShift-monitoring-project-CPU.jpg) |

**Node container latency**

|  |
| --- |
| [Red Hat OpenShift monitoring : Node container latency](https://xormon.com/pics/OpenShift-monitoring/RedHat-OpenShift-monitoring-node-container-latency.jpg) |
