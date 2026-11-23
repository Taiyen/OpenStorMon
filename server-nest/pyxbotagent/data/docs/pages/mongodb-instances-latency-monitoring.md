---
title: MongoDB Instances Latency Monitoring
source: https://xormon.com/MongoDB-instances-latency-monitoring.php
fetched: 2026-10-31
category: Databases
---

# MongoDB Instances Latency Monitoring

Latency monitoring

XorMon monitoring latency of collections of each DB instance.

|  |
| --- |
| [MongoDB monitoring latency](https://xormon.com/pics/MongoDB-monitoring/MongoDB-monitoring-latency.jpg) |

This is time in seconds spent in queries for each item in the 5 minute interval.
MongoDB cmd line equivalent:

```
mongotop --host 192.168.1.1  --port 27017 -u xormon --authenticationDatabase "admin"

  2025-12-02T14:14:40.378-0500    connected to: mongodb://192.168.1.1:27017/

                          ns    total    read    write    2025-12-02T14:14:41-05:00
              Xreacher.leads    237ms    52ms    184ms
              Xreacher.lists     27ms     9ms     18ms
          Xreacher.campaigns      5ms     5ms      0ms
  Xreacher.campaign_messages      2ms     2ms      0ms
           Xreacher.accounts      1ms     1ms      0ms
   Xreacher.chatbot_messages      1ms     0ms      0ms
                XAC.accounts      0ms     0ms      0ms
              XAC.gmx_emails      0ms     0ms      0ms
                     XAC.log      0ms     0ms      0ms
               XAC.proxy_log      0ms     0ms      0ms
```
