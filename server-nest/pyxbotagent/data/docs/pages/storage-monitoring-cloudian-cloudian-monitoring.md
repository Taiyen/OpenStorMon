---
title: Cloudian Monitoring
source: https://xormon.com/storage/monitoring/Cloudian/Cloudian-monitoring.php
fetched: 2026-09-29
category: Cloud
---

# Cloudian Monitoring

Cloudian HyperStore Monitoring

XorMon collects data via [Cloudian HyperIQ](https://cloudian.com/products/hyperiq/) monitoring VM (it contains Cloudian native monitoring based on Prometheus and Grafana).

#### Prerequisites

- Download and install Cloudian HyperIQ as per Cloudian instructions
- Enable network between XorMon and Cloudian HyperIQ machine, port 3443 TCP
- User 'cloudian\_admin' on Cloudian HyperIQ is used, there is no any other available user, it is not the user on the Cloudian HyperStore itself

#### XorMon storage configuration

- Add storage into configuration from the UI:
  XorMon UI ➡ Settings icon ➡ Device ➡ Storage ➡ New ➡ Vendor:device ➡ Cloudian ➡ HyperStore

  |  |
  | --- |
  | Cloudian HyperStore Storage monitoring |
- Run "Test" for configured storage device, it must show "OK"
- Wait about 1 hour, then reload the web browser, you should see it in XorMon UI

Other storage systems are covered as well: see [storage monitoring](https://xormon.com/Storage-performance-monitoring.php) in XorMon.
