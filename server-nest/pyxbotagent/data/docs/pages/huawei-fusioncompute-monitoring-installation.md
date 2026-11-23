---
title: Huawei FusionCompute Monitoring Installation
source: https://xormon.com/Huawei-FusionCompute-monitoring-installation.php
fetched: 2026-10-31
category: Install / Getting started
---

# Huawei FusionCompute Monitoring Installation

Huawei FusionCompute

Implementation is agentless, all data is gathered from FusionCompute API.

#### Prerequisites

- Allow access from the XorMon host to FusionCompute management host on port 7443 (HTTPS)
- Create a xormon user with "Interface Interconnection user" role

  |  |
  | --- |
  | [Huawei FusionCompute monitoring user cfg 1](https://xormon.com/pics/Huawei-FusionCompute-monitoring-user-1.jpg) |
- Disable password aging in Rights Management Policy :

  |  |
  | --- |
  | [Huawei FusionCompute monitoring user cfg 2](https://xormon.com/pics/Huawei-FusionCompute-monitoring-user-2.jpg) |
- Select metrics for Host, Datastore, Cluster and VMs in monitoring settings:

  |  |
  | --- |
  | [Huawei FusionCompute monitoring user cfg 3](https://xormon.com/pics/Huawei-FusionCompute-monitoring-user-3.jpg) |

#### XorMon device configuration

- Add device into configuration from the UI:
  Settings icon ➡ Device ➡ Server ➡ Huawei FusionCompute ➡ New ➡

  |  |
  | --- |
  | Huawei FusionCompute monitoring in xormon |
- Run "Test" for configured device, it must show "OK"
- Wait about 1 hour, then reload the web browser, you should see it in XorMon UI
