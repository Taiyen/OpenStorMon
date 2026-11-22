---
title: CMDB — Custom links
source: internal — written from the application source (no page on xormon.com)
written: 2026-07-27
category: Features
watch:
  - custom link
---

# CMDB — Custom links

**Custom links** let you attach your own hyperlinks to a monitored item — for example a link
to the device's own management GUI, to a runbook, a wiki page, a ticket queue or an internal
inventory record. The link then travels with the item in XorMon.

## Where to find it

**Settings ▸ Tools ▸ CMDB ▸ Custom links** — a central table of all items and the links
assigned to them, where you can add, edit and delete them.

Links can also be maintained directly in a device's configuration form when you add or edit
a device.

## What a link consists of

| Field | Meaning |
| --- | --- |
| **Label** | Text shown to the user |
| **URL** | Target address — only `http://` and `https://` are accepted |
| **Colour** | Colour of the link badge, so different link types are easy to tell apart |
| **Open in new tab** | Whether the link opens in a new browser tab (default) |

A single item can have several links.

## Where the links appear

- In the device **configuration** overview.
- In **Search** results — the custom links column, which is also searchable by label, so you
  can find items by the links attached to them.

## Notes

- Only `http`/`https` URLs are allowed; other protocols are rejected as unsafe.
- Both a label and a URL must be filled in, otherwise the link is discarded when saving.
- Related: *CMDB*, *Aliasing*, *Tags*.
