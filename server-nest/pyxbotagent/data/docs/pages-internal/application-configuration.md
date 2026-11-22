---
title: Application configuration
source: internal — written from the application source (no page on xormon.com)
written: 2026-07-27
category: Admin / Users
watch:
  - application configuration
  - smtp
  - mail server
---

# Application configuration

The **Application configuration** screen is the central place for settings of the XorMon
application itself (as opposed to configuration of monitored devices).

## Where to find it

**Settings ▸ Configuration ▸ Application** (administrator access).

## Tabs

| Tab | What it configures |
| --- | --- |
| **Services** | State of XorMon services / collectors — see which run and control them |
| **Jobs** | Scheduled jobs (data collection, housekeeping, reporting) and their runs |
| **Options** | General application options — global behaviour and defaults |
| **Password** | Password policy for local accounts |
| **SMTP** | Mail server used for alert e-mails, reports and notifications |
| **SSL Cert** | The web server certificate — upload/renew; a warning badge appears when it is about to expire |
| **Advanced** | Advanced/low-level settings, including data retention |
| **Grafana** | Grafana integration |
| **AI** | Settings for the built-in AI assistant (AI chat) |
| **Health Check** | Self health check of the XorMon installation |

## Notes

- Some individual areas have their own documentation pages — for example data retention,
  SMTP/alerting integration, LDAP/SSO users and the self health status check. This page is
  the umbrella screen containing them.
- Changes here affect the whole installation and all users.
- Related: *Users*, *Data retention*, *Self health status check*, *Certificate load*, *AI*.
