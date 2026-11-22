---
title: User Profile, API keys and e-mail notifications
source: internal — written from the application source (no page on xormon.com)
written: 2026-07-27
category: Admin / Users
watch:
  - user profile
  - api key
---

# User Profile

The **Profile** screen holds the personal settings of the currently logged-in user — how the
UI behaves for them, their API keys and which e-mail notifications they receive.

## Where to find it

User menu (top right) ▸ **Profile**.

## Tabs

### Profile

Account information and personal preferences:

| Setting | Meaning |
| --- | --- |
| **Username**, **Email** | Account identity |
| **Current / New / Confirm password** | Change your password (local accounts) |
| **Theme** | UI theme, including dark mode |
| **Timezone** | Time zone used to render timestamps and graphs |
| **Graph items limit** | Maximum number of items drawn in one graph |
| **Graph sort order by** | Default sort order of items in graphs |
| **Custom separators** | Number/decimal separator formatting |
| **Show release notes** | Whether release notes pop up after an upgrade |
| **Show search history** | Whether previous searches are offered |

The screen also shows read-only account facts: whether the user is **Admin** or **Readonly**,
their **Groups**, and for external accounts the **LDAP cfg** / **SSO server** they come from.

### API Keys

Create and revoke **API keys** for this user, used to authenticate against the XorMon REST
API instead of a username and password. A key can be added and deleted here; treat it as a
credential.

### Email

**E-mail notification settings** — which notification groups the user is subscribed to, i.e.
what alerting and report e-mails land in their mailbox.

## Notes

- These settings apply to **your own account** only. Creating accounts, granting admin rights
  and assigning users to groups is done in *Settings ▸ Users*.
- The mail server used for sending is configured globally in
  *Application configuration ▸ SMTP*.
- Related: *Users*, *LDAP / SSO*, *API*, *Alerting*, *Dark mode*, *Timezone setup*.
