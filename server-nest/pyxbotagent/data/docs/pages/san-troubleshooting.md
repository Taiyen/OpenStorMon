---
title: SAN Troubleshooting
source: https://xormon.com/SAN-troubleshooting.php
fetched: 2026-10-31
category: SAN
---

# SAN Troubleshooting

SAN monitoring: troubleshooting

Make sure that is open port 161 UDP to the switch from XorMon host.
Make sure with the security department that communication is not blocked, this fixes majority of problems.

[Perl SNMP v3 compatibility Auth & Priv support matrix](https://xormon.com/SNMPv3-compatability.php)

#### Brocade

1. When you get this error during connection test:

   ```
   Got authorizationError (access denied to that object) querying 10.76.xxx.xxx for sysDescr
   ```

   When you create a user on the new FOS you cannot specify the Home LF at time of creation, so it puts the user into the Home LF of 1.
   Changed it to 128 and now the noAuthNoPriv works for snmpv3
2. Brocade note: SNMPv2 is not supported in FOS v9.0.1a but is not blocked. SNMPv2 will be blocked beginning with FOS v9.1.0.
3. make sure that XorMon host/IP is on the switch access list

   ```
   SAN1:admin> snmpconfig --show accessControl
   ```
4. make sure that there are allowed these mibs at least on the switch

   ```
   SAN1:admin> snmpconfig --show mibCapability
     FE-MIB: YES
     SW-MIB: YES
     FA-MIB: YES
     FICON-MIB: YES
     HA-MIB: YES
     FCIP-MIB: YES
     ISCSI-MIB: YES
     IF-MIB: YES
     BD-MIB: YES
     BROCADE-MAPS-MIB: YES
     ...
   ```

   Activate missing MIBs like below:

   ```
   SAN1:admin> snmpconfig --enable mibCapability -mib_name FICON-MIB
   SAN1:admin> snmpconfig --enable mibCapability -mib_name HA-MIB
   SAN1:admin> snmpconfig --enable mibCapability -mib_name FCIP-MIB
   SAN1:admin> snmpconfig --enable mibCapability -mib_name ISCSI-MIB
   SAN1:admin> snmpconfig --enable mibCapability -mib_name BD-MIB
   ...
   ```

   make sure it works from XorMon server:

   ```
   $ /opt/freeware/bin/snmpwalk -v 1 -c <your community string> <Switch IP/hostname> 1.3.6.1.2.1.75.1.1.1
     SNMPv2-SMI::mib-2.75.1.1.1.0 = Hex-STRING: 10 00 00 27 F8 6E 88 CD
   ```
5. make sure community string is proper for v1 and v2c

   ```
   SAN1:admin> snmpconfig --show snmpv1
   ```
6. set SNMP GET security level to 0

   ```
   SAN1:admin> snmpconfig --show seclevel

   SAN1:admin> snmpconfig --set seclevel
     Select SNMP GET Security Level
     (0 = No security, 1 = Authentication only, 2 = Authentication and Privacy, 3 = No Access): (0..3) [3] 0
   ```

- SNMP mibCapability is turned off during some FOS upgrade. Most specially FCIP-MIB, enable it after the upgrade:

  ```
  SAN1:admin> snmpconfig --enable mibCapability -mib_name FCIP-MIB
  ```
- Note: when using AES256 privacy protocol, at least SHA256 must be used as authentication protocol
- [Setting upp SNMP v3 docu](https://xormon.com/Brocade-SNMP-v3-setup.php)

#### Cisco

- there should not be anything special, we do not register any issues in SNMP configuration on Cisco switches. Just follow up our docu.
  Definitely ask the security department if there is not any firewall blocking the traffic.

  This must go through (change the IP and community string):

  ```
  snmpwalk -v 2c -c <your community string> <Switch IP/hostname> 1.3.6.1.2.1.1.5
  ```

  If you go nowhere, contact the switch vendor support

#### Debug data - Brocade

To be able to debug SAN switch connectivity we would need this data:

1. from the switch:

   ```
   SAN1:admin> snmpconfig --show seclevel
   SAN1:admin> snmpconfig --show mibCapability
   SAN1:admin> snmpconfig --show accessControl
   ```
2. IP address of XorMon server

   ```
   ifconfig -a
   ```
3. this output:

   ```
   snmpwalk -v 2c -c <your community string> <Switch IP/hostname> 1.3.6.1.3.94.1.6.1.6
   ```
