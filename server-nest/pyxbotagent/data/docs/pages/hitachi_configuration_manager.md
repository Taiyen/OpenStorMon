---
title: Hitachi Configuration Manager
source: https://xormon.com/Hitachi_Configuration_Manager.php
fetched: 2026-10-31
category: Storage
---

# Hitachi Configuration Manager

Hitachi Configuration Manager can be used as a replacement of Hitachi CCI, its configuration is much easier than CCI.
Either use direct storage REST API instead of CCI, which is not however available on older systems like the VSP G1000 or VSP G200/400 which have no REST API support.
Therefore its implemented Hitachi Configuration Manager support to enable REST API access even for these storage devices.

Configuration is easy, create an account on Hitachi Configuration Manager and put its hostname and user credentials into XorMon configuration.
You have to define also device id of the storage.

[Hitachi Configuration Manager](https://knowledge.hitachivantara.com/Documents/Management_Software/Configuration_Manager) is apparently free for Hitachi customers.

#### Prerequisities

- Open port to the HCP are 23450 (HTTP) or 23451 (HTTPS) from XorMonserver
- It uses same user account which is used for Export Tool already created on the back-end storage

#### Storage Device ID

For the storage device ID, specify a 12-digit value consisting of the fixed value designated for the model of the storage system and the storage system's 6-digit serial number. If the serial number is less than six digits, pad it with leading zeros. The fixed value designated for the storage system model is as follows.

|  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Storage system | Fixed value |||  |  |
| --- | --- |
| VSP 5100, 5100H, 5500, 5500H | 900000 (1) |
| VSP E990 | 936000 |
| VSP E590, E790 | 934000 |
| VSP F370, F700, F900, G370, G700, G900 | 886000 |
| VSP F350, G350 | 882000 |
| VSP G130 (2) | 880000 |

#1: These storage systems have serial numbers that are less than 6 digits. Pad the storage device ID with zeros, added after this designated value and before the serial number, to bring the total number of digits for the storage device ID up to 12.

#2: This model is available only in select markets. Contact your local sales representative for availability.

More information at [knowledge.hitachivantara.com/Documents/Storage/VSP\_5000\_Series/90-06-2x/REST\_API\_Reference\_Guide/01\_Overview\_of\_the\_REST\_API](https://knowledge.hitachivantara.com/Documents/Storage/VSP_5000_Series/90-06-2x/REST_API_Reference_Guide/01_Overview_of_the_REST_API)

#### Hitachi VSP G/F/E, HUS-VM monitoring setups

1. Storage REST API / Export Tool
2. CCI / Export Tool (not supported by XorMon actually)
3. HCM REST API / Export Tool

|  |
| --- |
| [Hitachi VSP monitoring scenarios](https://xormon.com/pics/storage-monitoring/Hitachi-VSP-monitoring-scenarios.jpg) |
