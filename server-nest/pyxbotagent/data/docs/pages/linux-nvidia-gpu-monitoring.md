---
title: Linux NVIDIA GPU Monitoring
source: https://xormon.com/Linux-NVIDIA-GPU-monitoring.php
fetched: 2026-11-03
category: Servers / Virtualization
---

# Linux NVIDIA GPU Monitoring

Linux GPU monitoring

|  |
| --- |
| [Linux NVIDIA GPU monitoring : summary](https://xormon.com/pics/Linux/monitoring/NVIDIA-GPU/Linux-Nvidia-GPU-monitoring-summary.jpg) |

XorMon monitors NVIDIA GPU attached to a Linux server.
It is done via XorMon NVIDIA agent which has linked necessary Nvidia libraries, [install instructions](https://xormon.com/install-agent-Linux.php#Linux-XorMon-NVIDIA).

#### Monitored metrics

- CPU usage[%]
- Memory usage [%]
- Memory activity [%]
- Memory used/free/reserved [GiB]
- Power [Watt]
- Temperature [°C]
- Encoder [%]
- Decoder [%]
- Clocks [Hertz]
- PCIe Rx/Tx [MB/sec]

#### Where to find it

- **Global**: "Linux GPU" under "Server" menu.
  It lists all attached Nvidia GPU and providing overall:
  - Total graphs for all GPU and metrics
  - [Heatmap](https://xormon.com/heatmap.php)- TOP tables (averaged per day/week/month)
    - Configuration
    - List of all Nvidia GPU hosts

  |  |
  | --- |
  | [Linux NVIDIA GPU monitoring : GPU](https://xormon.com/pics/Linux/monitoring/NVIDIA-GPU/Linux-Nvidia-GPU-monitoring-GPU.jpg) |
- **Local**: under standard "Linux" OS agent tabs is "GPU" one with all metrics

|  |
| --- |
| [Linux NVIDIA GPU monitoring : GPU local](https://xormon.com/pics/Linux/monitoring/NVIDIA-GPU/Linux-Nvidia-GPU-monitoring-GPU-local.jpg) |

#### Examples

**Memory**

|  |
| --- |
| [Linux NVIDIA GPU monitoring : memory](https://xormon.com/pics/Linux/monitoring/NVIDIA-GPU/Linux-Nvidia-GPU-monitoring-Memory.jpg) |

**Power**

|  |
| --- |
| [Linux NVIDIA GPU monitoring : Power](https://xormon.com/pics/Linux/monitoring/NVIDIA-GPU/Linux-Nvidia-GPU-monitoring-Power.jpg) |
