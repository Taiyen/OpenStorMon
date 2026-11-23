---
title: Job Top
source: https://xormon.com/job-top.php
fetched: 2026-10-31
category: Features
---

# Job Top

JOB TOP

This feature tracks CPU and Memory usage of running processes in the time (for last 7 days).
OS agent takes 50 processes which utilize CPU the most for last 30 minutes and sends their CPU utilization and memory usage to the XorMon server.

It is not a general solution for every case, but it might help especially in scenarios when you are interested in CPU utilization and memory consumptions of long running processes.
This is not intended to show processes running just shortly or processes that use CPU just once in a while and then do nothing.
Processes must run and do something at least for an hour to appear in graphs.

Nice examples are Java processes on application level, backup processes and batch jobs generally.
You can nicely see when Java process hangs and consumes all CPU resources. You can easily trace when it happen and which process it is.

The data for this feature is collected by the [OS agent](https://xormon.com/server/monitoring/Linux/Linux-agent.php).

Example:

|  |  |
| --- | --- |
| [JOB TOP CPU](https://xormon.com/pics/job_top_cpu.jpg) | |
| [JOB TOP Memory](https://xormon.com/pics/job_top_mem.jpg) | |
