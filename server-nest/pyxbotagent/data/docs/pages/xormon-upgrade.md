---
title: XorMon Upgrade
source: https://xormon.com/xormon-upgrade.php
fetched: 2026-11-09
category: Features
---

# XorMon Upgrade

Use one of these methods

Tabs on this page: UI, CLI, Container, Appliance OS, Downgrade.

## Downgrade

You can whenever return to the previous XorMon version, all will be re-verted, data perists, via single CLI command.
Under 'xormon' user:

```
cd xormon-ng
./xormon.sh rollback
  ...
  The rollback was successful
  =============================================================================
  Starting previous version... (log: /home/xormon/xormon-ng/server-nest/logs/upgrade.log)
  Xormon is running under the same UID (1000)
  =============================================================================
  STARTING AFTER INSTALL / UPGRADE...
  Connection to database postgres was successful!

  Looking for database xormon
  Connection to database xormon was successful!

  Exiting verify.ts...
  Application launched successfully
  [2026-06-29T14:15:51.000Z] Rollback finished (rc=0)
```

## Appliance OS

XorMon appliance is based on standard Debian Linux 13.
We do not provide operating system level patches or fixes.
Patch it as you need, XorMon application should not be affected anyhow by that.

## UI

#### Node.js

If you are upgrading XorMon from **v2.1.x** or earlier to **v2.2.0+** or later, you must upgrade Node.js before XorMon upgrade.
[Node.js v24 upgrade docu](https://xormon.com/upgrade-nodejs-v24.php)

#### XorMon

- Go to Settings icon on the top-right
- Select 'Help' -> 'Upgrade'
- Use the link provided to download the latest xormon-ng-<ver>.tar.gz to your workstation,
  or visit [Download](https://xormon.com/download.php)
- Click 'Select File' and provide path to xormon-ng-<ver>.tar.gz
- Click 'Upload & Apply' and wait for 'Upgrade Successful' message

|  |
| --- |
| [XorMon upgrade](https://xormon.com/pics/xormon-upgrade.png) |

- Wait for the browser to refresh. It can take up to 5 minutes.
- If the application does not come up even after 10 minutes, try to start it up manually and check for errors, at first check if it is running:

  ```
  cd /home/xormon/xormon-ng/
  ./xormon.sh status
  ./xormon.sh start
  ```

  Ignore message "PM2 fail to start" at the end of the start procedure if apears.
- In case of any error or fail, try [CLI](https://xormon.com/xormon-upgrade.php#CLI) method where errors are better visible.

## CLI

#### Node.js

If you are upgrading XorMon from **v2.1.x** or earlier to **v2.2.0+** or later, you must upgrade Node.js before XorMon upgrade.
[Node.js v24 upgrade docu](https://xormon.com/upgrade-nodejs-v24.php)

#### XorMon

- [Download](https://xormon.com/download.php) XorMon package file "xormon-ng-<ver>.tar.gz" to /tmp
- Log in as user xormon
- Upgrade

  ```
  cd /home/xormon/xormon-ng/
  ./xormon.sh stop

  # Use always absolute path to the xormon package!
  ./xormon.sh upgrade /tmp/xormon-ng-<ver>.tar.gz
  ```

  Application should come up in a few minutes, check the UI
- If the application does not come up even after 10 minutes, try to start it up and check for errors, at first check if it is running:

  ```
  cd /home/xormon/xormon-ng/
  ./xormon.sh status
  ./xormon.sh start
  ```

  Ignore message "PM2 fail to start" at the end of the start procedure if apears.

## Container

**Do not use 'Application Upgrade' in the UI!**

Follow the "XorMon Upgrade" instructions in the corresponding section:

- [Docker Compose](https://xormon.com/install-docker.php#compose)
- [Docker run](https://xormon.com/install-docker.php#docker-run)
- [Podman](https://xormon.com/install-docker.php#podman)
