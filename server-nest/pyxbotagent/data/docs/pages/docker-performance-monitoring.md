---
title: Docker Performance Monitoring
source: https://xormon.com/Docker-performance-monitoring.php
fetched: 2026-11-11
category: Containers
---

# Docker Performance Monitoring

Docker monitoring

Docker monitoring in XorMon is performed by the XorMon OS agent installed on each monitored Docker host, which collects the Docker data automatically. XorMon graphs CPU %, CPU, memory usage, data, IOPS, net, size and size RW for each container, and size for each volume. Graph examples include Total Host Read IO, Container TOP and Container CPU.

## Which Docker container performance metrics does XorMon collect?

**For each Docker container, XorMon collects CPU %, CPU, memory usage, data, [IOPS](https://xormon.com/glossary.php#term-iops), net, size and size RW; for each volume, it collects size.**

This page shows graph examples for Total Host Read IO, Container TOP and Container CPU. Docker containers and volumes are also available in custom groups, which show the performance metrics of their objects in one place.

Sources: [Docker monitoring](https://xormon.com/Docker-performance-monitoring.php), updated 2026-11-11, and [Custom Group](https://xormon.com/custom_groups.php), updated 2026-05-04.

## Can XorMon monitor Docker container memory usage?

**Yes: XorMon graphs memory usage for each Docker container.**

Memory usage sits in the same container metrics as CPU %, CPU, data, IOPS, net, size and size RW. For Kubernetes, XorMon graphs memory per node and per pod, and containers memory per pod.

Sources: [Docker monitoring](https://xormon.com/Docker-performance-monitoring.php), updated 2026-11-11, and [Kubernetes monitoring](https://xormon.com/Kubernetes-monitoring.php), updated 2026-07-26.

## How does XorMon connect to Docker hosts?

**The XorMon OS agent installed on each monitored Docker host collects the Docker data automatically and sends it to the XorMon server on port 8162; connections are initiated from the Docker host side.**

It is the same agent as for Linux monitoring, so no separate Docker container agent is needed, and it reads Docker through the Docker socket. The data frequency table lists the OS agent as the Docker source, with a 1 minute sample rate and data collection every 10 to 20 minutes. Kubernetes works differently: data is gathered via the Kubernetes API server.

Sources: [Container installation](https://xormon.com/install-container.php), updated 2026-07-26, [Data frequency](https://xormon.com/data-frequency.php), updated 2026-05-04, and [Kubernetes monitoring](https://xormon.com/Kubernetes-monitoring.php), updated 2026-07-26.

## Key points

- The XorMon OS agent on each monitored Docker host collects the Docker data automatically and initiates the connection to XorMon.
- Container metrics: CPU %, CPU, memory usage, data, IOPS, net, size and size RW.
- Volume metric: size.
- Docker containers and volumes can be added to custom groups.
- 1 minute sample rate, data collection every 10 to 20 minutes.

## Docker metrics and graph examples

|  |
| --- |
| [Docker monitoring :](https://xormon.com/pics/Docker/Docker-monitoring-Total-host-CPU.jpg) |

Docker host monitoring is performed via the XorMon OS agent installed on the host

#### Collected Metrics

- #### Container

  - CPU %
  - CPU
  - Memory usage
  - Data
  - IOPS
  - Net
  - Size
  - Size RW
- #### Volume

  - Size

#### Examples

**Total Host Read IO**

|  |
| --- |
| [Docker monitoring : Total Host Read IO](https://xormon.com/pics/Docker/Docker-monitoring-Total-host-Read-IO.jpg) |

**Container TOP**

|  |
| --- |
| [Docker monitoring : Container TOP](https://xormon.com/pics/Docker/Docker-monitoring-Container-TOP.jpg) |

**Container CPU**

|  |
| --- |
| [Docker monitoring : Container CPU](https://xormon.com/pics/Docker/Docker-monitoring-Container-CPU.jpg) |
