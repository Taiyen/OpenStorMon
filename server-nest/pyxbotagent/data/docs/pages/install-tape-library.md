---
title: Install Tape Library
source: https://xormon.com/install-tape-library.php
fetched: 2026-10-31
category: Install / Getting started
---

# Install Tape Library

Tape Library

Tabs on this page: Cybernetics, IBM TS4k, IBM TS2/3k, Quantum, Dell EMC², HPE, Fujitsu, Imation, Dell PowerVault, Overland NEO.

## Cybernetics

#### Tape connectivity

- Allow access from the XorMon host to the Cybernetics ISAN VTL on port 443 (https)
- Create user 'xormon' in the tape library and assign him read only rights for:
  - Physical Storage
  - Virtual Storage
  - VTL
  Just an example, use above rights:

  |  |
  | --- |
  | [Cybernetics VTL monitoring : user rights](https://xormon.com/pics/tape-monitoring/Cybernetics-VTL-monitoring-user-rights.jpg) |

#### XorMon configuration

- Add device into configuration from the UI:
  Settings icon ➡ Device ➡ Tape ➡ New ➡ Vendor:device ➡ Cybernetics ISAN

  |  |
  | --- |
  | Cybernetics ISAN monitoring |
- Run "Test" for configured device, it must show "OK"
- Wait about 1 hour, then reload the web browser, you should see it in XorMon UI

## Overland NEO

Overland Storage NEO 200s/400s G2 are [IBM TS3100/3200](https://xormon.com/install-tape-library.php#IBMTS2k) rebrands

## Dell PowerVault

Dell PowerVault TL2000/TL4000 are [IBM TS3100/3200](https://xormon.com/install-tape-library.php#IBMTS2k) rebrands

## Imation

Imation LR1200/LR1400 are [IBM TS3100/3200](https://xormon.com/install-tape-library.php#IBMTS2k) rebrands

## IBM TS2/3k

IBM TS2k and TS3k tape libraries do not support REST API.
Implementation is done through the SNMP protocol. Tape libraries however providing just limited set of data through that protocol, therefore persented data set is not so rich as for IBM TS4k.

#### Tape Library configuration

Configure SNMP access

|  |
| --- |
| [IBM TS2/3k tape library  monitoring : configuration](https://xormon.com/pics/tape-monitoring/IBM-TS-2000-monitoring-tape-cfg.jpg) |

|  |
| --- |
| [IBM TS2/3k tape library  monitoring : configuration 2](https://xormon.com/pics/tape-monitoring/IBM-TS-2000-monitoring-tape-cfg-2.jpg) |

#### XorMon configuration

- Add tape into configuration from the UI:
  Settings icon ➡ Device ➡ Tape ➡ New ➡ Vendor:device ➡ IBM ➡ TS2k TS3k

  |  |
  | --- |
  | IBM TS 2/3k tape library  monitoring |
- Run "Test" for configured tape device, it must show "OK"
- Wait about 1 hour, then reload the web browser, you should see it in XorMon UI

## HPE

HPE ESL G3 tape libraries are supported.
Connect them as [Quantum Scalar](https://xormon.com/install-tape-library.php#Quantum), they are rebrands.

## Fujitsu

Fujitsu Storage Scalar tape libraries are supported.
Connect them as [Quantum Scalar](https://xormon.com/install-tape-library.php#Quantum), they are rebrands.

## Dell EMC²

Dell EMC² ML3 tape libraries are supported.
Connect them as [IBM TS 4300](https://xormon.com/install-tape-library.php#IBM), they are re-brands.

## IBM TS4k

It gets data via tape library REST API.

Minimal firmware:

- TS4500: 1.10.0.0-F00
- TS4300: 1.4.0.0+
- Diamondback: 2.11.0.0-B00

#### IBM TS rebrands

- Dell EMC² ML3: it is IBM TS4300, supported
- Imation LR1200/LR1400: it is IBM TS3100/3200, not supported

#### Tape connectivity

- Allow access from the XorMon host to the tape libraries:
  - TS4500: 443 (https)
  - TS4300: 3031
  - Diamondback: 443 (https)
- Create a new user for XorMon on the library with monitor role

  - **CLI**:
    Create user with temporary password.
    In case of Diamondback use DiamondbackCLI.jar instead of TS4500CLI.jar in following examples.

    ```
    java -jar TS4500CLI.jar -ip 9.22.55.88 -u admin -p <admin password> --createUser –name “xormon" –role Monitor –sendToEmail no –tempPass <temp password> -ssl
    ```

    Note: -ssl … Required if SSL (HTTPS) is enabled.

    Run command as xormon user and change temporary password.

    ```
    java -jar TS4500CLI.jar -ip 9.22.55.88 -u xormon -p <temp password> --viewUsers -local -ssl
    ```
  - **Management UI**:
    1. Select Access ➡ Users. The Users page displays.
    2. Click Create User. The Create User window displays.
    3. Enter a name for the user and specify a role “Monitor".
    4. Create the password, uncheck the Send password to this email check box and enter the password in the provided fields.
    5. Click Create.
    6. Login again as new user.
- Set SSL on the tape (for TS4500 and Diamondback):

  |  |
  | --- |
  | [IBM Tape Library TS series monitoring](https://xormon.com/pics/tape-library-monitoring/IBM-Tape-TS-series.jpg) |

#### XorMon configuration

- Add tape into configuration from the UI:
  Settings icon ➡ Device ➡ Tape ➡ New ➡ Vendor:device ➡ IBM

  |  |
  | --- |
  | IBM TS tape library  monitoring |
- Run "Test" for configured storage device, it must show "OK"
- Wait about 1 hour, then reload the web browser, you should see it in XorMon UI

## Quantum

It gets data via tape library REST API.

#### Tape connectivity

- Allow access from the XorMon host to the tape library on https (443) port
- Create a new user for XorMon on the library with "user" role
  1. Log on as an administrator.
  2. Make sure that you are viewing the physical library. From the View menu, click the name of the physical library.
  3. Click Setup ➡ User Configuration ➡ Local Users.
  4. To create a user account, click Create.
  5. The Local Users - User Account Type dialog box appears.

     |  |
     | --- |
     | [Quantum Scalar Library monitoring user 1](https://xormon.com/pics/tape-library-monitoring/Quantum-Scalar-Tape-Library-monitoring-user1.jpg) |
  6. In the Enter User Name text box, type a user name.
  7. In the Enter Password text box, type a password.
  8. In the Confirm Password text box, type the password again.
  9. For Select Privilege, select a privilege level User.
  10. Click Next.
  11. The Local Users - User Account Type - Assign Partitions dialog box appears.

      |  |
      | --- |
      | [Quantum Scalar Library monitoring user 2](https://xormon.com/pics/tape-library-monitoring/Quantum-Scalar-Tape-Library-monitoring-user2.jpg) |
  12. Select the Select All check box to give the user access to all listed libraries.
  13. Click Finish.

#### XorMon configuration

- Add a tape into configuration from the UI:
  Settings icon ➡ Device ➡ Tape ➡ New ➡ Vendor:device ➡ Quantum

  |  |
  | --- |
  | Quantum Scalar tape library  monitoring |
- Run "Test" for configured storage device, it must show "OK"
- Wait about 1 hour, then reload the web browser, you should see it in XorMon UI
