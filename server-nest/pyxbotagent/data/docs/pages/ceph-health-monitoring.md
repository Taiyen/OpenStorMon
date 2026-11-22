---
title: Ceph Health Monitoring
source: https://xormon.com/ceph-health-monitoring.php
fetched: 2026-11-09
category: Storage
---

# Ceph Health Monitoring

Ceph health monitoring

## Overview

XorMon-NG collects health data from the Ceph manager Prometheus module (default port **9283**).

| Area | Behavior |
| --- | --- |
| Health Status page | Shows active Ceph health checks and errored cephadm daemons |
| Device status | Driven by the **default baseline** checks below (plus errored daemons), unless you customize Advanced settings |

Official references:

- [Ceph Health
  Checks](https://docs.ceph.com/en/latest/rados/operations/health-checks/)
  — dictionary of all check types
- [Ceph
  Prometheus module – health checks](https://docs.ceph.com/en/latest/mgr/prometheus/#ceph-health-checks)
  — metric format

## Default behavior (no Advanced settings)

| Area | Behavior |
| --- | --- |
| UI | All active health checks and errored daemons are visible on the Health Status page |
| Device status | Default **baseline** checks (see table below) and any errored cephadm daemon |
| Ignored by default | `CEPHADM_PAUSED` is not counted toward device status |

### Default baseline

These check names must match the `name` label in Prometheus `ceph_health_detail` exactly.

| Check name | Typical meaning | Ceph documentation |
| --- | --- | --- |
| `CEPHADM_FAILED_DAEMON` | One or more cephadm daemons failed (for example osd in error state) | [CEPHADM\_FAILED\_DAEMON](https://docs.ceph.com/en/latest/rados/operations/health-checks/#cephadm-failed-daemon) |
| `OSD_DOWN` | OSD is down | [OSD\_DOWN](https://docs.ceph.com/en/latest/rados/operations/health-checks/#osd-down) |
| `OSD_FULL` | OSD is full | [OSD\_FULL](https://docs.ceph.com/en/latest/rados/operations/health-checks/#osd-full) |
| `POOL_FULL` | Pool is full | [POOL\_FULL](https://docs.ceph.com/en/latest/rados/operations/health-checks/#pool-full) |
| `PG_DAMAGED` | Damaged placement groups | [PG\_DAMAGED](https://docs.ceph.com/en/latest/rados/operations/health-checks/#pg-damaged) |
| `MON_DOWN` | Monitor is down | [MON\_DOWN](https://docs.ceph.com/en/latest/rados/operations/health-checks/#mon-down) |
| `MDS_ALL_DOWN` | All MDS daemons are down | [MDS\_ALL\_DOWN](https://docs.ceph.com/en/latest/rados/operations/health-checks/#mds-all-down) |
| `PG_RECOVERY_FULL` | Recovery blocked because cluster or OSD is full | [PG\_RECOVERY\_FULL](https://docs.ceph.com/en/latest/rados/operations/health-checks/#pg-recovery-full) |

**Typical cephadm failure:**
`HEALTH_WARN` with `CEPHADM_FAILED_DAEMON` and a daemon in error state is covered by the default
baseline — no Advanced settings required.

## Advanced settings (per Ceph device)

Configure in **Settings → Device → Storage → your Ceph device → Advanced settings**
(key/value pairs stored per device).

| Key | Purpose | Example value |
| --- | --- | --- |
| `health_extra_checks` | **Add** check names to the default baseline | `PG_NOT_SCRUBBED,PG_DEGRADED,POOL_NEAR_FULL` |
| `health_ignore_checks` | **Remove** check names from the effective set | `OSD_DOWN` |
| `health_alert_checks` | **Replace** the default baseline — only listed checks   (plus errored daemons) count toward device status | `CEPHADM_FAILED_DAEMON` |

The key name `health_alert_checks` is fixed in the product; it means which checks affect device status, not
a separate alerting UI on this page.

### Value format

- Use exact check names from Ceph (uppercase letters, digits, underscores), for example
  `CEPHADM_FAILED_DAEMON`.
- Do not paste CLI messages (for example `daemon osd.31 on node`).
- Separate multiple names with commas.
- Discover names on your Ceph:

```
curl -s http://<mgr-host>:9283/metrics | grep 'ceph_health_detail{name='
```

### Configuration examples

#### Default (recommended first test)

No Advanced settings. Baseline includes `CEPHADM_FAILED_DAEMON` and other critical checks.

#### Add monitoring for scrub backlog

| Key | Value |
| --- | --- |
| `health_extra_checks` | `PG_NOT_SCRUBBED,PG_NOT_DEEP_SCRUBBED` |

#### Exclude OSD\_DOWN from device status for this device

| Key | Value |
| --- | --- |
| `health_ignore_checks` | `OSD_DOWN` |

#### Monitor only cephadm failures

| Key | Value |
| --- | --- |
| `health_alert_checks` | `CEPHADM_FAILED_DAEMON` |

## Suggested optional checks (not in baseline)

Often added via `health_extra_checks` when a site wants more sensitivity.
See [Ceph
Health Checks](https://docs.ceph.com/en/latest/rados/operations/health-checks/) for full descriptions.

| Check name | Note |
| --- | --- |
| `PG_NOT_SCRUBBED` | Long-running WARN on busy clusters; common false-positive candidate |
| `PG_NOT_DEEP_SCRUBBED` | Same as above for deep scrub |
| `PG_DEGRADED` | Normal during recovery; may flap |
| `SLOW_OPS` | Often transient under load |
| `POOL_NEAR_FULL` | Capacity planning; usually WARN |

## References

- [XorMon Ceph Storage Monitoring (setup)](https://xormon.com/storage/monitoring/Ceph/Ceph-monitoring.php)
- [Ceph
  Health Checks](https://docs.ceph.com/en/latest/rados/operations/health-checks/)
- [Ceph
  Prometheus module](https://docs.ceph.com/en/latest/mgr/prometheus/#ceph-health-checks)
- [Ceph monitoring mixin](https://monitoring.mixins.dev/ceph/)
