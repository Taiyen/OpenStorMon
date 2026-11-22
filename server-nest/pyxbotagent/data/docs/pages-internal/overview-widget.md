---
title: Overview (device summary page)
source: internal — written from the application source (no page on xormon.com)
written: 2026-07-27
category: Features
watch:
  - overview widget
  - device summary
---

# Overview

**Overview** (on some technologies labelled **Summary**) is the landing page of a monitored
device. It puts the most important information about one item on a single screen, so you
don't have to open individual graph tabs to see how the device is doing.

## Where to find it

Left menu ▸ pick a technology ▸ pick a device ▸ **Overview** (or **Summary**).

It is available for most technologies — e.g. Server virtualization (Nutanix, VMware, oVirt,
Proxmox…), Storage devices, LAN and SAN devices, Cloud instances and tape libraries. Storage
devices additionally expose **TOP**, **Mapping** and **Volumes Inactive** pages next to it.

## What the page contains

The page is assembled from sections; which ones appear depends on the technology.

| Section | Content |
| --- | --- |
| **Configuration** | Key device properties grouped into blocks (e.g. *System*, *Network*, *Security*). Long blocks can be collapsed. |
| **Health Status** | Current health of the device, with the same colour coding as the Health Status pages. |
| **Capacity** | Total / used / free capacity of the device (storage-type technologies). |
| **Environment** | Child subsystems of the device (for example pools, drives, nodes) with a quick link into them. |
| **Tags** | Tags assigned to the item. |

Below the sections the Overview can show:

- **Simple graphs** — small single-metric trend charts (CPU, memory, IO rate, latency…).
- **Graphs** — full multi-metric charts, optionally aggregated over the device's children.
- **Performance table** — a sortable table of the device's child items with their key metrics
  (see *Performance table*).
- **Configuration table** — a table of child items and their properties.

## Notes

- The exact set of sections, graphs and tables is defined per technology, so an Overview of a
  storage array looks different from an Overview of a LAN switch.
- Some technologies define several Overview **variants** (a different layout for a different
  device role).
- The default order of sections is *Configuration → Health Status → Capacity → Environment*,
  but a technology may override it.
