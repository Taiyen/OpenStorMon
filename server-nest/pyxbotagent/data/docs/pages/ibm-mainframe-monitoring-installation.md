---
title: IBM Mainframe Monitoring Installation
source: https://xormon.com/server/monitoring/IBM-Mainframe/IBM-mainframe-monitoring-installation.php
fetched: 2025-03-12
category: Install / Getting started
aliases:
  - https://xormon.com/IBM-mainframe-monitoring-installation.php
---

# IBM Mainframe Monitoring Installation

IBM Z Mainframe / LinuxONE

The product uses REST API natively provided by the IBM Z Mainframe / IBM LinuxONE HMC to get all necessary data.
Supported are IBM Z Mainframe z12 and newer.

#### HMC connectivity

- Allow access from the XorMon host to the IBM Z Mainframe / IBM LinuxONE HMC on port 6794 (https)
- Create user 'xormon' on the HMC with selected roles

  Create new user

  |  |
  | --- |
  | [Mainframe monitoring - new user](https://xormon.com/pics/monitoring/mainframe/mainframe-create_new_user.png) |

  Select user role

  |  |
  | --- |
  | [Mainframe monitoring - select role](https://xormon.com/pics/monitoring/mainframe/mainframe-select_user_roles.png) |

  Required roles

  |  |
  | --- |
  | [Mainframe monitoring - required roles](https://xormon.com/pics/monitoring/mainframe/mainframe-required-user-roles.png) |
- Enable Web Services API on the HMC if it is not done yet

#### XorMon configuration

- Add the HMC into configuration from the UI:
  XorMon UI ➡ Settings icon ➡ Device ➡ Server virtualization ➡ IBM Z Mainframe

  |  |
  | --- |
  | IBM Mainframe monitoring |
- Run "Test" for configured device, it must show "OK"
- Wait about 1 hour, then reload the web browser, you should see it in XorMon UI
