---
title: Process List Snapshot
source: https://xormon.com/Process-list-snapshot.php
fetched: 2026-10-31
category: Storage
---

# Process List Snapshot

Process list snapshot

XorMon agent v1.2.x sends regulary every hour process list via this cmd:

```
ps -A -o pid,ppid,user,pcpu,pmem,vsz,rssize,tty,stat,etime,time,args
```

It can be found under a VM ➡ PS snap.
Data retention is 1 week.

There is easy form which enables user to select what every stored snapshot.
The table can be easilly sorted per any column and filtered as well.

**Example**:

|  |
| --- |
| [Process list snapshot](https://xormon.com/pics/Process-list-snapshot.jpg) |
