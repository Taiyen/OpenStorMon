---
title: Install Agent
source: https://xormon.com/install-agent.php
fetched: 2026-10-31
category: Install / Getting started
---

# Install Agent

Agent monitoring summary

There are two OS agents available which (XorMon v2.3.x) provide the same data set.

- **LPAR2RRD agent**: is written in Perl and starts from crontab every minute.
- **XorMon agent**: is written in GO, compiled and running as a daemon when collecting data also every minute.

#### Operating systems support by agents

- **Linux** : LPAR2RRD, XorMon
- **Linux** with NVIDIA support: XorMon
- **AIX, VIOS**: LPAR2RRD, XorMon
- **IBM i**: LPAR2RRD
- **Oracle Solaris**: LPAR2RRD
- **Microsoft Windows / Hyper-V**: LPAR2RRD

#### XorMon agent

The XorMon agent is much more effective in data collection, particularly in passing data to the XorMon server.
It is designed for environments with 10,000+ agents.
Data handling on the XorMon server is much faster and uses fewer resources.

The XorMon agent will be significantly enhanced with new features in the near future.

#### XorMon agent features only

- [Process list snapshot](https://xormon.com/Process-list-snapshot.php)
