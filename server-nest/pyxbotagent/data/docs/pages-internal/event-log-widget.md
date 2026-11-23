---
title: Events (event log widget)
source: internal — written from the application source (no page on xormon.com)
written: 2026-07-27
category: Features
watch:
  - event log
---

# Events

The **Events** page shows events reported by the monitored device itself — for example
hardware events, state changes or messages from the device's own event log — for a selected
time range.

## Where to find it

Left menu ▸ technology or device ▸ **Events** (the exact tab label depends on the technology;
some devices expose several event tables, e.g. a system event log and an error log).

## How it works

- Pick a **time range**; the table loads the events recorded in that period.
- The columns are defined per technology (typically time, severity/type, item and message).
- Events can be shown for a single device or for a whole group of items.

> **"Normal" events are not displayed.** The widget deliberately hides events with a normal /
> OK severity so that only things worth attention remain in the list.

## Notes

- This is the device's **own event log**, which is different from:
  - **Alerting** — thresholds and notifications raised by XorMon itself,
  - **Health Status** — the current state of a device,
  - **Logs viewer** (*Help ▸ Logs*) — logs of the XorMon application.
- If a technology has no event table of the requested type, the page states that no event
  table was found.
