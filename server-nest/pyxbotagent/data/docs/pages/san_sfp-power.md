---
title: SAN SFP Power
source: https://xormon.com/SAN_SFP-Power.php
fetched: 2026-11-06
category: SAN
---

# SAN SFP Power

SFP Power monitoring

Shows graphical visualisation of SAN SFP IN/OUT Power in dBm.
These metrics are important in prediction of variour errors on the SAN.
It is supported only Brocade based switches, Cisco MDS does not have it as per Cisco support.

There are 3 levels available:

- Total level (table): UI ➡ SAN ➡ Total ➡ SFP power
- Switch level (graph): UI ➡ SAN ➡ Fabric ➡ Switch ➡ SFP power
- Port level (graph): UI ➡ SAN ➡ Fabric ➡ Switch ➡ Port ➡ SFP power

#### Examples

|  |
| --- |
| **Total graph** [SAN SFP monitoring example](https://xormon.com/pics/SAN-monitoring/SAN-SFP-Power-table-total1.jpg) |
| **Total table** [SAN SFP monitoring example](https://xormon.com/pics/SAN-monitoring/SAN-SFP-Power-table-total.jpg) |
| **Switch** [SAN SFP monitoring example](https://xormon.com/pics/SAN-monitoring/SAN-SFP-Power-graph-switch.jpg) |
| **Port** [SAN SFP monitoring example](https://xormon.com/pics/SAN-monitoring/SAN-SFP-Power-graph-port.jpg) |

#### SFP Alerting

You can use native Brocade alerting capability for SFP alerting, this is not implemented

```
mapsrule --create monitor_ALL_16GSWL_SFPTXP_251 -monitor TXP -group ALL_16GSWL_SFP -value 251 -op LE -action SFP_MARGINAL,RASLOG -policy
mapsrule --clone defALL_16GSWL_SFPRXP_0200 -monitor RXP -group ALL_SFP -timebase none -op ge -value 200 -action raslog,email -policy new_conservative_policy
```

[docs.broadcom.com/doc/FOS-82x-MAPS-UG](https://docs.broadcom.com/doc/FOS-82x-MAPS-UG)

|  |
| --- |
| **Port** [SAN SFP alerting](https://xormon.com/pics/SAN-monitoring/SAN-SFP-alerting.jpg) |

New to the terms used on this page? See the glossary entry for [SFP optical power](https://xormon.com/glossary-SFP-power.php).
