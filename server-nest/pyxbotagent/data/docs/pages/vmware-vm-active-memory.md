---
title: VMware VM Active Memory
source: https://xormon.com/VMware-VM-active-memory.php
fetched: 2026-10-31
category: Servers / Virtualization
---

# VMware VM Active Memory

VM Active Memory

Active Memory – “Amount of memory that is actively used, as estimated by VMkernel based on recently touched memory pages.”
Hypervisor estimate of memory actively being used in the VM's guest OS. The hypervisor does not communicate with the guest OS, so it does not know if any memory allocated to the VM is no longer needed
[Detailed explanation](https://blogs.vmware.com/vsphere/2013/10/understanding-vsphere-active-memory.html)

XorMon presents VM active memory in

- Cluster memory usage total graph
- VM TOP as a table
- vCenter and cluster totals under "Memory VMs Active" tab as graphs

vCenter active memory example

|  |
| --- |
| [VMware active memory monitoring](https://xormon.com/pics/VMware-monitoring/VMware-active-memory.jpg) |
