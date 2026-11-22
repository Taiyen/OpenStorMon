---
title: INFINIDAT InfiniBox Monitoring
source: https://xormon.com/storage/monitoring/INFINIDAT/INFINIDAT-Infinibox-monitoring.php
fetched: 2024-11-24
category: Storage
aliases:
  - https://xormon.com/INFINIDAT-Infinibox-monitoring.php
---

# INFINIDAT InfiniBox Monitoring

Infinidat monitoring

XorMon, open source under GPL v3, monitors Infinidat InfiniBox storage through the InfiniBox REST API interface (management API + LiveCounters API) natively provided by the storage. It graphs capacity, IO, data, latency and block size per pool, IO, data, latency and block size per volume, plus drive, port, node and host statistics, with health status and alerts.

## Does XorMon support Infinidat InfiniBox and InfiniGuard?

**XorMon supports Infinidat InfiniBox, listed among the supported storage systems; InfiniGuard monitoring is supported by STOR2RRD, a legacy tool, only so far.**

Infinidat InfiniGuard is on the list of devices not supported in XorMon yet. LPAR2RRD and STOR2RRD are legacy tools. XorMon is their full-stack successor, and all new development goes into XorMon.

Sources: [Storage monitoring](https://xormon.com/Storage-performance-monitoring.php), updated 2026-11-07, [Not supported yet](https://xormon.com/not-supported-devices.php), updated 2026-10-04, and [InfiniGuard tab below](https://xormon.com/storage/monitoring/INFINIDAT/INFINIDAT-Infinibox-monitoring.php#InfiniGuard), updated 2026-11-09.

## Which InfiniBox storage metrics does XorMon monitor?

**Per [pool](https://xormon.com/glossary.php#term-storage-pool), XorMon graphs capacity, [IO](https://xormon.com/glossary.php#term-iops), [data](https://xormon.com/glossary.php#term-throughput), [latency](https://xormon.com/glossary.php#term-storage-latency) and block size; per volume, IO, data, latency and block size; per drive, queue and latency.**

The Infinidat tab of the feature matrix also lists IO, data and latency per port and per host, IO, data, latency and cache per node, health status, and performance and hardware event alerting. InfiniBox is one of the storage systems that provide direct host based performance statistics, so XorMon shows real data for every attached host.

Sources: [Feature matrix](https://xormon.com/feature-matrix.php), Infinidat tab, and [Host data](https://xormon.com/host_docu.php), updated 2026-05-04.

## How does XorMon connect to the InfiniBox REST API?

**XorMon connects from the XorMon host to the Infinidat InfiniBox storage on port 443 (https) and reads the InfiniBox REST API interface (management API + LiveCounters API) with a read-only user.**

The XorMon deployment table lists Infinidat InfiniBox with read-only access, REST API as the protocol and port 443.

Sources: [installation steps below](https://xormon.com/storage/monitoring/INFINIDAT/INFINIDAT-Infinibox-monitoring.php), updated 2026-11-09, and [XorMon deployment](https://xormon.com/install-ng.php).

## Key points

- Monitors Infinidat InfiniBox through its REST API interface (management API + LiveCounters API).
- Pool: capacity, IO, data, latency and block size; volume: IO, data, latency and block size.
- Drive queue and latency, plus port, node and host statistics, with direct host based performance data.
- InfiniGuard monitoring is supported by STOR2RRD, a legacy tool, only so far.
- Health status, performance and hardware event alerts, open source license (GPL v3).

## Installation and configuration for Infinidat InfiniBox

Tabs on this page: InfiniBox, InfiniGuard.

## InfiniGuard

InfiniGuard monitoring is supported by [STOR2RRD](https://stor2rrd.com/INFINIDAT-Infinibox-monitoring.php#InfiniGuard), a legacy tool, only so far.

Do you want to let us know your priorities? [Vote](https://xormon.com/voting.php) for your missing features and device support. More votes, bigger priority for us.
[List of not supported technologies yet](https://xormon.com/not-supported-devices.php)

## InfiniBox

The product uses Infinidat InfiniBox REST API interface (management API + LiveCounters API) natively provided by the storage to get all necessary data.

#### Storage connectivity

- Allow access from the XorMon host to the Infinidat InfiniBox storage on port 443 (https).
- Create user xormon on the Infinidat InfiniBox storage with read\_only role.

#### XorMon storage configuration

- Add storage into configuration from the UI:
  Settings icon ➡ Storage ➡ New ➡ Vendor:device ➡ Infinidat InfiniBox

  |  |
  | --- |
  | Infinidat InfiniBox storage monitoring |
- Run "Test" for configured storage device, it must show "OK"
- Wait about 1 hour, then reload the web browser, you should see it in XorMon UI

The full list of [supported storage systems](https://xormon.com/Storage-performance-monitoring.php) is on one page.
