---
title: TOP (top consumers)
source: internal — written from the application source (no page on xormon.com)
written: 2026-07-27
category: Features
watch:
  - top widget
  - top consumers
---

# TOP — top consumers

The **TOP** page ranks all items of one kind by a chosen metric over a chosen time period, so
you can immediately see the biggest consumers — the busiest volumes, the hottest VMs, the most
loaded SAN ports.

## Where to find it

Left menu ▸ technology ▸ **TOP**.

It exists at the technology / fleet level for example under **Storage**, **SAN**, **LAN**,
**Linux**, **Docker**, **Nutanix**, **Oracle VM**, **IBM Cloud** and **Skytap**. Storage
devices also have a per-device **TOP** page listing that device's own volumes.

## How it works

1. Choose the **time range** for the ranking.
2. Choose the **metric(s)** to rank by (when the page offers a metric selector) — e.g. IOPS,
   data rate, latency, CPU or memory usage.
3. Optionally narrow the scope with an **item group** selector.

The result is a sortable table of items with an **average** and a **maximum** value of the
metric in the selected period. Clicking an item takes you to its detail page.

## Typical uses

- *Which volumes generate the most IO?*
- *Which VMs consumed the most CPU last week?*
- *Which SAN ports are the busiest?*
- *Which containers use the most memory?*

## Notes

- Ranking is computed from the stored performance data for the selected period, so both the
  average and the peak (max) are meaningful — an item with a low average but a very high
  maximum indicates a spike.
- The table can be exported.
- Related: *Performance table* (all children of one device with their metrics),
  *Heatmap* (visual comparison across items).
