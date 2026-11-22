---
title: Logs viewer and support log export
source: internal — written from the application source (no page on xormon.com)
written: 2026-07-27
category: Admin / Users
watch:
  - logs viewer
  - log viewer
  - support log
---

# Logs

The **Logs** section makes the log files of the XorMon application itself readable directly
in the web UI — useful when a collector fails, a device stops delivering data, or support
asks for logs.

## Where to find it

**Help ▸ Logs** (requires manager/administrator rights).

## What is available

- **Application and collector logs** — a tree of the available log files, grouped by type
  (for example the individual technology collectors / microservices). Selecting one opens it
  in the log viewer, where you can read and search the content.
- **Audit** — the audit log: who logged in and what configuration changes were made, with a
  date filter.
- **UI** — log of the web front-end.
- **Support Log** — exports logs into a single package to send to XorMon support.

## Support log export

Open **Help ▸ Logs ▸ Support Log** and generate the export; the resulting archive is
downloaded through your browser (so it lands in your browser's normal download folder). Send
that file to support together with your problem description.

## Notes

- Logs are a diagnostic of **XorMon itself**. Events reported by monitored devices are shown
  on the device's *Events* page, and device state is on *Health Status*.
- Related: *Support*, *Self health status check*, *Events*.
