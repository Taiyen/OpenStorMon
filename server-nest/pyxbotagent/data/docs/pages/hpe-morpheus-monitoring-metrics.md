---
title: HPE Morpheus Monitoring Metrics
source: https://xormon.com/HPE-Morpheus-monitoring-metrics.php
fetched: 2026-10-31
category: Servers / Virtualization
---

# HPE Morpheus Monitoring Metrics

HPE Morpheus - metrics

### Appliance

Metrics Specific to HPE VME Manager VM

#### CPU (%)

|  |
| --- |
| [HPE Morpheus monitoring :](https://xormon.com/pics/HPE-VME-performance-monitoring/HPE-Morpheus-monitoring-metrics-CPU.jpg) |

| Metric | Description |
| --- | --- |
|  |  |
| --- | --- |
| **HPE VME CPU** | CPU consumed by the Morpheus application (JVM and its services) |
| **System CPU** | CPU consumed by the entire appliance — OS, database, Elastic, RabbitMQ, … |

#### Memory %

|  |
| --- |
| [HPE Morpheus monitoring :](https://xormon.com/pics/HPE-VME-performance-monitoring/HPE-Morpheus-monitoring-metrics-Memory.jpg) |

| Metric | Description |
| --- | --- |
| **HPE VME Used** | JVM heap utilization of the Morpheus application |
| **System Used** | Appliance system memory utilization |

#### Memory (GiB) — JVM heap

|  |
| --- |
| [HPE Morpheus monitoring :](https://xormon.com/pics/HPE-VME-performance-monitoring/HPE-Morpheus-monitoring-metrics-Java.jpg) |

| Metric | Description |
| --- | --- |
| **JVM Used** | Used Java memory of Morpheus |
| **JVM Free** | Free Java memory of Morpheus |
| **Total** | Total JVM heap size |

### Cluster

Metrics Specific to HPE VME Manager Cluster
These metrics match the CPU gauges on the Morpheus cluster dashboard

#### Avg Per Cluster (%)

|  |
| --- |
| [HPE Morpheus monitoring :](https://xormon.com/pics/HPE-VME-performance-monitoring/HPE-Morpheus-monitoring-metrics-CPU-Mean.jpg) |

| Metric | Description |
| --- | --- |
| **CPU Mean (%)** | Average CPU utilisation across all hosts in the cluster (0–100%)  Overall cluster load — how busy the cluster is on average  CPU Mean treats all hosts in the cluster equally; it does not weight by cluster size when comparing many clusters |

#### CPU Hot Spot Per Cluster (%)

|  |
| --- |
| [HPE Morpheus monitoring :](https://xormon.com/pics/HPE-VME-performance-monitoring/HPE-Morpheus-monitoring-metrics-CPU-HotSpot.jpg) |

| Metric | Description |
| --- | --- |
| **CPU Hot Spot Host (%)** | CPU utilisation of the busiest host in the cluster at that moment (0–100%)  CPU Hot Spot Host shows the busiest host within each cluster |
