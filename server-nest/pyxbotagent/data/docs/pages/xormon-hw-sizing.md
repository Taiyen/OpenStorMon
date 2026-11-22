---
title: XorMon HW Sizing
source: https://xormon.com/XorMon-HW-sizing.php
fetched: 2026-10-31
category: Features
---

# XorMon HW Sizing

HW sizing

#### Small env

Monitoring up to 2k VMs, 10 storage devices, 50 databases

- CPU: 6
- Memory: 24GB
- Disk: 500GB
- SWAP: 8GB

#### Middle env

Monitoring up to 10k VMs, 30 storage devices, 200 databases

- CPU: 12
- Memory: 40GB
- Disk: 800GB
- SWAP: 12GB

#### Huge env

Monitoring 30k VMs, 100 storage devices, 1k databases

- CPU: 32
- Memory: 64GB
- Disk: 1.5TB
- SWAP: 16GB

The numbers are very rough estimates.
Start with these and then monitor the XorMon host via the [self-monitoring](https://xormon.com/self-monitoring.php) feature to fine-tune the hardware resources.

There is no any limit in max number of monitored devices.
