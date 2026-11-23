---
title: Oracle Monitoring XorMon 240
source: https://xormon.com/database/monitoring/Oracle-DB/Oracle-monitoring-XorMon-240.php
fetched: 2026-09-04
category: Databases
---

# Oracle Monitoring XorMon 240

Oracle DB monitoring

XorMon [v2.4.0](https://xormon.com/note240.php) brings huge enhancements for Oracle Database monitoring
To get new features in place, you need to enhance user rights as per [installation docu](https://xormon.com/install-database.php#OracleDB), search a note "2.4.0".

#### New features

- [ASM monitoring](https://xormon.com/database/monitoring/Oracle-DB/Oracle-ASM-monitoring.php) include topology
- [SQL statements](https://xormon.com/database/monitoring/Oracle-DB/Oracle-SQL-statements-monitoring.php)
- 70% of original metrics saving 1 minute samples instead of 5 minutes how it was before
- Most of queries are adjusted and optimized, monitoring impact is much lower despite of many new queries
- Latency graphs under Instances was completelly re-build
- Alert history

#### New subsystems

- ASM diskgroup
- ASM disk
- Session
  - Sessions
  - Blocking
  - Long Running
  - Longest Block
- Service
  - Sessions
  - Active / Blocked
  - User Calls
  - Transaction
  - Execustion
  - Cursor
  - Logical Read
  - Physical IO
  - Redo
  - DB Time
  - AAS by Wait Time
- SQL Query
  - User Transaction
  - User Commit
  - Open Cursor
  - Current Open Cursor
  - Hard Parse
  - Execution
- Waitclass
  - Wait Time
  - Wait Time (foreground)
  - Wait
  - Avg Wait
- DataGuard
  - Configuration
  - Destination
  - Apply Lag
  - Gap

#### Examples

**Alert history**:

|  |
| --- |
| [Oracle DB monitoring: Alert history](https://xormon.com/pics/Oracle-DB-monitoring/Oracle-DB-alert-history.jpg) |

**DataGuard Gap**:

|  |
| --- |
| [Oracle DB monitoring: DataGuard Gap](https://xormon.com/pics/Oracle-DB-monitoring/Oracle-DB-monitoring-DataGuard-Gap.jpg) |

**SQL Query**:

|  |
| --- |
| [Oracle DB monitoring: SQL Query](https://xormon.com/pics/Oracle-DB-monitoring/Oracle-DB-monitoring-SQL-Query.jpg) |

**Service Session**:

|  |
| --- |
| [Oracle DB monitoring: Service Session](https://xormon.com/pics/Oracle-DB-monitoring/Oracle-DB-monitoring-Service-Session.jpg) |

**Service Transaction**:

|  |
| --- |
| [Oracle DB monitoring: Service Transaction](https://xormon.com/pics/Oracle-DB-monitoring/Oracle-DB-monitoring-Service-Transaction.jpg) |

**Wait Class: Wait Time**:

|  |
| --- |
| [Oracle DB monitoring: Wait Class: Wait Time](https://xormon.com/pics/Oracle-DB-monitoring/Oracle-DB-monitoring-Wait-Class-Wait-Time.jpg) |

**Sessions**:

|  |
| --- |
| [Oracle DB monitoring: Sessions](https://xormon.com/pics/Oracle-DB-monitoring/Oracle-DB-monitoring-sessions.jpg) |

**Session: Long Running**:

|  |
| --- |
| [Oracle DB monitoring: Session: Long Running](https://xormon.com/pics/Oracle-DB-monitoring/Oracle-DB-session-long-running.jpg) |
