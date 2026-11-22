---
title: Install Appliance
source: https://xormon.com/install-appliance.php
fetched: 2026-11-09
category: Install / Getting started
---

# Install Appliance

XorMon appliance

[XorMon Virtual Appliance](https://xormon.com/userfiles/file/Readme_XorMon_Virtual_Appliance.pdf) is an image for fast product start up.
It contains installed and configured XorMon product with all its prerequisites.
Note: this is a different appliance than [Xorux Virtual Appliance](https://stor2rrd.com/LPAR2RRD_and_STOR2RRD_Virtual_Appliance.php)
we use for our legacy tools (XorMon Original / LPAR2RRD / STOR2RRD).

- Deploy Virtual Appliance as per technology below
- Appliance operating system: Debian 13
- Appliance HW setup: 6 vCPU, 24GB RAM, 500GB disk (thin), 1 x Eth (DHCP)
- Log to the XorMon UI: https://<machine hostname or IP>/
  Default login: xormon / xormon
- Upgrade to the latest available XorMon version (just in case the appliance does not contain the latest one)
  [Upgrade docu](https://xormon.com/xormon-upgrade.php)

Tabs on this page: VMware, Nutanix, KVM (Proxmox, RHV, oVirt ...), MS Hyper-V.

## VMware

1. [Download](https://xormon.com/download.php) XorMon-NG-<ver>-OVF.zip and unzip it
2. Deploy the image as OVF template
3. Start up the VM
4. Open the console, it will print out the IP acquired by DHCP once it is up
5. When you want to set IP manually then log in as root (for password check attached pdf) and follow the [Static IP setup](https://xormon.com/static-IP-setup.php)
6. Open: **https://<appliance IP>/** (https is required)
7. Use "xormon" user with "xormon" password to reach the product UI
8. [User credentials](https://xormon.com/userfiles/file/Readme_XorMon_Virtual_Appliance.pdf) and further installation advices.
9. [Download](https://xormon.com/download.php) the latest XorMon tar package (xormon-ng-2.X.XX.tar.gz) if there is a newer version than the appliance version and [upgrade](https://xormon.com/xormon-upgrade.php) the appliance to it, it is easy and fast

In case you need more disk space for XorMon application than default 500GB, increase it as per [this procedure](https://xormon.com/XorMon-appliance-disk-increase.php)
[NTP setup](https://xormon.com/install-appliance-NTP.php)

## Nutanix

[Download](https://xormon.com/download.php) VMware appliance XorMon-NG-<ver>-OVF.zip and load it as per below

1. Unzip downloaded ZIP archive
2. Open Nutanix Prism UI
   - Find Image Configuration in Settings
   - Create image named xormon-vmdk with image type DISK and appropriate Storage Container
   - Upload \*.vmdk file extracted from ZIP archive
3. Wait until import operations are complete and create new VM using imported image as primary disk (Add Disk, select Operation Clone from Image Service and select xormon-vmdk as Image)
4. Size it as per [readme docu](https://xormon.com/userfiles/file/Readme_XorMon_Virtual_Appliance.pdf) which contains also user access.
5. Change Boot Configuration of created VM to use DISK instead of CD-ROM (you can remove CD-ROM safely, you don't need it), don't forget to add Network adapter
6. When you want to set IP manually then log in as root (for password check attached pdf) and follow the [Static IP setup](https://xormon.com/static-IP-setup.php)
7. [Download](https://xormon.com/download.php) the latest XorMon tar package (xormon-ng-2.X.XX.tar.gz) if there is a newer version than the appliance version and [upgrade](https://xormon.com/xormon-upgrade.php) the appliance to it, it is easy and fast

[NTP setup](https://xormon.com/install-appliance-NTP.php)

## KVM (Proxmox, RHV, oVirt ...)

It should work for all [KVM based](https://xormon.com/KVM-monitoring.php) virtualizations.
[Download](https://xormon.com/download.php) the latest version of XorMon Appliance OVF and import it into Proxmox following the steps below.

1. Unzip the compressed file XorMon-NG-<ver>-OVF.zip into a separate folder
2. Upload the folder containg uncomperssed OVF to a Proxmox node as root
3. Change into the folder
4. Import OVF

   ```
   qm importovf <vmid> <manifest> <storage> [OPTIONS]
   ```

   Example:

   ```
   qm importovf 103 XorMon-NG-2.1.14.ovf datastore01
   ```
5. Wait until import operations are complete
6. Edit the new VM properties in Proxmox UI
   - Add network interface
   - Adjust sizing according to [documentation](https://xormon.com/userfiles/file/Readme_XorMon_Virtual_Appliance.pdf)
   - Enable Qemu guest agent
7. Start the VM
8. Configure XorMon appliance
   - To configure a static IP address follow [Static IP setup](https://xormon.com/static-IP-setup.php)
   - Upgrade XorMon to the latest version [Upgrade guide](https://xormon.com/xormon-upgrade.php)
   - [Configure NTP](https://xormon.com/install-appliance-NTP.php)

## MS Hyper-V

1. [Download](https://xormon.com/download.php) XorMon-NG-<ver>-HyperV.zip and unzip it
2. Deploy it in Microsoft Hyper-V.

   |  |
   | --- |
   | [Microsoft Hyper-V deployment](https://xormon.com/pics/Windows-Hyper-V-import.png) |
3. Start up the VM
4. Open the console, it will print out the IP acquired by DHCP once it is up
5. When you want to set IP manually then log in as root (for password check attached pdf) and follow the [Static IP setup](https://xormon.com/static-IP-setup.php)
6. Open: **https://<appliance IP>/** (https is required)
7. Use "xormon" user with "xormon" password to reach the product UI
8. [User credentials](https://xormon.com/userfiles/file/Readme_XorMon_Virtual_Appliance.pdf) and further installation advices.
9. [Download](https://xormon.com/download.php) the latest XorMon tar package (xormon-ng-2.X.XX.tar.gz) if there is a newer version than the appliance version and [upgrade](https://xormon.com/xormon-upgrade.php) the appliance to it, it is easy and fast

[NTP setup](https://xormon.com/install-appliance-NTP.php)
