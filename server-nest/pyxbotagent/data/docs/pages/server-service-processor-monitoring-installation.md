---
title: Server Service Processor Monitoring Installation
source: https://xormon.com/Server-service-processor-monitoring-installation.php
fetched: 2026-10-31
category: Install / Getting started
---

# Server Service Processor Monitoring Installation

Server Service Processor

Tabs on this page: Cisco UCS, Dell iDRAC, Dell OpenManage, HPE OneView, HPE iLO, Lenovo XClarity, Supermicro BMC.

## Dell OpenManage

#### Prerequisites

- Create a new read-only user in Dell OpenManage.
- Enable access from the XorMon host to Dell OpenManage, port 443.

#### XorMon configuration

- Add Dell OpenManage into configuration from the UI:
  XorMon UI ➡ Settings icon ➡ Device ➡ Server SP ➡ Add new device ➡ Dell OpenManage

  |  |
  | --- |
  | Dell OpenManage monitoring cfg |

  -->
- Run "Test" for configured device, it must show "OK"
- Wait about 1 hour, then reload the web browser, you should see it in XorMon UI

## Cisco UCS

h4>Prerequisites

- Create a new read-only user in Cisco UCS Manager host as per [this docu](https://www.cisco.com/en/US/docs/unified_computing/ucs/sw/gui/config/guide/141/UCSM_GUI_Configuration_Guide_141_chapter9.html#task_6260AECB05744B168BD87D54ECCA0079).
- Enable access from the XorMon host to Cisco UCS service processor, port 443.

#### XorMon configuration

- Add Cisco UCS Manager host into configuration from the UI:
  XorMon UI ➡ Settings icon ➡ Device ➡ Server SP ➡ Add new device ➡ Cisco UCS Manager

  |  |
  | --- |
  | Cisco UCS Manager monitoring cfg |
- Run "Test" for configured device, it must show "OK"
- Wait about 1 hour, then reload the web browser, you should see it in XorMon UI

## Supermicro BMC

#### Prerequisites

- Create a new read-only user in Supermicro host
- Enable access from the XorMon host to Supermicro service processor, port 443

#### XorMon configuration

- Add Supermicro host into configuration from the UI:
  XorMon UI ➡ Settings icon ➡ Device ➡ Server SP ➡ Add new device --> Supermicro

  |  |
  | --- |
  | Supermicro Service Processor monitoring cfg |
- Run "Test" for configured device, it must show "OK"
- Wait about 1 hour, then reload the web browser, you should see it in XorMon UI

## HPE OneView

Product uses HPE OneView REST API to get necessary data.

#### Prerequisites

- Enable access from the XorMon host to HPE OneView 443
- Create read-only user with access to all resources.
  - Go to Appliance ➡ User and Groups
  - Assign "Read only" role for all resources

  |  |
  | --- |
  | [HPE OneView monitoring](https://xormon.com/pics/server-monitoring/HPE-OneView-monitoring-setup1.png) |

  |  |
  | --- |
  | [HPE OneView monitoring 2](https://xormon.com/pics/server-monitoring/HPE-OneView-monitoring-setup2.png) |

#### XorMon configuration

- Add HPE OneView into configuration from the UI:
  XorMon UI ➡ Settings icon ➡ Device ➡ Server SP ➡ HPE OneView ➡ New:

  |  |
  | --- |
  | HPE OneView Server Service Processor monitoring cfg |
- **Transport Layer Security:**
  XorMon uses TLSv1.2 by default for Service Processors, connection can fail if the target device has stricter security settings.
  You can set the protocol version manually in Advanced settings for each device or on the microservice level.
  Configure TLS using OpenSSL vendor [docu](https://support.hpe.com/hpesc/public/docDisplay?docId=sd00006662en_us&page=GUID-4209D42E-1719-478F-906D-92B966572061.html&docLocale=en_US)

  - Per device setup: UI ➡ Settings ➡ Device ➡ Server SP ➡ [DEVICE] ➡ Advanced settings
  - Global setup: UI ➡ Settings ➡ Application ➡ Services ➡ HPE OneView ➡ Advanced settings

  |  |
  | --- |
  | [Service processor monitoring; TLS](https://xormon.com/pics/monitoring/Service-processor-monitoring-TLS-setup.jpg) |

  ```
  Key: tlsVersion
  Value: TLSv1.1 or TLSv1.2 or TLSv1.3
  ```
- Run "Test" for configured device, it must show "OK"
- Wait about 1 hour, then reload the web browser, you should see it in XorMon UI

## Dell iDRAC

#### Prerequisites

- Enable access from the XorMon host to one Dell iDRAC service processor on port 443
  Actually is not supported connection to more services processors on the single server
- Create a new user in iDRAC:

  Go to iDRAC Settings ➡ Users ➡ Local Users ➡ Add
  - User Role: Read Only
  - IPMI User Privileges: No access
  - SNMPv3 Settings: Disabled
  - 2-Factor Authentication: Disabled

  |  |
  | --- |
  | Dell iDRAC Server Service Processor monitoring cfg |

  |  |
  | --- |
  | Dell iDRAC Server Service Processor monitoring cfg |

#### XorMon configuration

- Add iDRAC into configuration from the UI:
  XorMon UI ➡ Settings icon ➡ Device ➡ Server SP ➡ Dell iDRAC ➡ New:

  |  |
  | --- |
  | Dell iDRAC Server Service Processor monitoring cfg |
- **Transport Layer Security:**
  XorMon uses TLSv1.2 by default for Service Processors, connection can fail if the target device has stricter security settings.
  You can set the protocol version manually in Advanced settings for each device or on the microservice level.
  Configure TLS using OpenSSL vendor [docu](https://www.dell.com/support/manuals/cs-cz/poweredge-r7725/idrac10_1.xx_scg/configuring-the-tls-protocol?guid=guid-d9568df9-6555-4e3d-99ab-629b55243c02&lang=en-us)

  - Per device setup: UI ➡ Settings ➡ Device ➡ Server SP ➡ [DEVICE] ➡ Advanced settings
  - Global setup: UI ➡ Settings ➡ Application ➡ Services ➡ Dell iDRAC ➡ Advanced settings

  |  |
  | --- |
  | [Service processor monitoring; TLS](https://xormon.com/pics/monitoring/Service-processor-monitoring-TLS-setup.jpg) |

  ```
  Key: tlsVersion
  Value: TLSv1.1 or TLSv1.2 or TLSv1.3
  ```
- Run "Test" for configured device, it must show "OK"
- Wait about 1 hour, then reload the web browser, you should see it in XorMon UI

## Lenovo XClarity

#### Prerequisites

- Enable access from the XorMon host to one Lenovo XClarity service processor on port 443
  Actually is not supported connection to more services processors on the single server
- Create a new user (xormon) as per [Lenovo XClarity docu](https://pubs.lenovo.com/xcc/NN1ia_c_useraccounts) with read only role

#### XorMon configuration

- Add Xclarity into configuration from the UI:
  XorMon UI ➡ Settings icon ➡ Device ➡ Server SP ➡ Lenovo XClarity ➡ New:

  |  |
  | --- |
  | Lenovo XClarity Server Service Processor monitoring cfg |
- **Transport Layer Security:**
  XorMon uses TLSv1.2 by default for Service Processors, connection can fail if the target device has stricter security settings.
  You can set the protocol version manually in Advanced settings for each device or on the microservice level.
  Configure TLS using OpenSSL vendor [docu](https://pubs.lenovo.com/lxca/cryptography_setmode)

  - Per device setup: UI ➡ Settings ➡ Device ➡ Server SP ➡ [DEVICE] ➡ Advanced settings
  - Global setup: UI ➡ Settings ➡ Application ➡ Services ➡ Lenovo XClarity ➡ Advanced settings

  |  |
  | --- |
  | [Service processor monitoring; TLS](https://xormon.com/pics/monitoring/Service-processor-monitoring-TLS-setup.jpg) |

  ```
  Key: tlsVersion
  Value: TLSv1.1 or TLSv1.2 or TLSv1.3
  ```
- Run "Test" for configured device, it must show "OK"
- Wait about 1 hour, then reload the web browser, you should see it in XorMon UI

## HPE iLO

Data is obtained from HPE iLO via its REST API.
Supported is iLO4 FW 2.30+, which was apparenty introduced on HPE gen9 servers.
Support for CPU Physical, IO Bus and Memory Bus graphs is from iLO5 1.40+.

#### Prerequisites

- Enable access from the XorMon host to one HPE iLO service processor on port 443
  Actually is not supported connection to more services processors on the single server
- Create a new user in iLO:
  Go to Administatration ➡ User Administration
  Create new user
  Do not assign any Permissions - this will create a read-only user.

  |  |
  | --- |
  | [Server Service Processor monitoring](https://xormon.com/pics/monitoring/HPE-iLO_monitoring_user.png) |

#### XorMon configuration

- Add iLO into configuration from the UI:
  XorMon UI ➡ Settings icon ➡ Device ➡ Server SP ➡ HPE iLO ➡ New:

  |  |
  | --- |
  | Server Service Processor monitoring cfg |
- **Transport Layer Security:**
  XorMon uses TLSv1.2 by default for Service Processors, connection can fail if the target device has stricter security settings.
  You can set the protocol version manually in Advanced settings for each device or on the microservice level.
  Configure TLS using OpenSSL vendor [docu](https://support.hpe.com/hpesc/public/docDisplay?docId=sd00006662en_us&page=GUID-4209D42E-1719-478F-906D-92B966572061.html&docLocale=en_US)

  - Per device setup: UI ➡ Settings ➡ Device ➡ Server SP ➡ [DEVICE] ➡ Advanced settings
  - Global setup: UI ➡ Settings ➡ Application ➡ Services ➡ HPE iLO ➡ Advanced settings

  |  |
  | --- |
  | [Service processor monitoring; TLS](https://xormon.com/pics/monitoring/Service-processor-monitoring-TLS-setup.jpg) |

  ```
  Key: tlsVersion
  Value: TLSv1.1 or TLSv1.2 or TLSv1.3
  ```
- Run "Test" for configured iLO device, it must show "OK"
- Wait about 1 hour, then reload the web browser, you should see it in XorMon UI
