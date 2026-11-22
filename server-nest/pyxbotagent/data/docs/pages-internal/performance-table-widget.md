---
title: Performance table
source: internal — written from the application source (no page on xormon.com)
written: 2026-07-27
category: Features
watch:
  - performance table
---

# Performance table

The **Performance table** shows all child items of a device side by side with their key
performance metrics, so you can compare them at a glance instead of opening one graph per
item.

## Where to find it

It appears as a section of a device **Overview / Summary** page — for example:

- a storage device → its **volumes** (IOPS, data rate, latency, block size),
- a LAN switch → its **ports**,
- a server → its **VMs / LPARs**.

## What it shows

- One **row per child item** (volume, port, VM…).
- Metric columns grouped by topic — e.g. *IOPS*, *Data*, *Latency*, *Block size* — where each
  group can have sub-columns (read / write / total).
- For each metric an **average** and a **maximum** over the displayed period.

The table is **sortable** — click a column header to order by that metric and find the
busiest item. Values can be colour-highlighted ("heated") so outliers stand out. Rows link
through to the item's own detail page.

By default only the first rows are displayed and the rest is loaded on demand, which keeps
devices with hundreds of volumes or ports fast to open.

## Notes

- The metric set is defined per technology and subsystem.
- Related: *TOP* (ranking across the whole fleet, not just one device's children),
  *Overview* (the page this table is part of), *Heatmap*.
