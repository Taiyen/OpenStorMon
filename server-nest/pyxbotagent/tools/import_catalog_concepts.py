"""Build catalog/concepts.json, bindings.json and gaps.json from the pilot concept files.

One-off import: reads <pilot>/<group>/<concept>.json (capacity, throughput, IOPS and latency come in two halves that
are merged), keeps only what has evidence (a value read on .40 or a collector line) as usable and marks the rest
unverified. Hand decisions live in DECISIONS below, never in the written files. Sign the catalog with
tools/build_catalog.py afterwards.

Evidence order, for the key, unit and role of a binding of the concepts in STEP6: (1) the collector code NG
runs (Microservice.ts names the service: aws-service.ts, not AmazonWebServices.pm), (2) real objects on .40, (3) NG's
definitions, (4) simulator values, a hint only. On .40 every host is a simulator ('SIM - ...') but hmc-alias (Power10
and its LPARs): a verdict from .40 values leaves such a key unverified and never refuses it, fixes its unit or moves its
role against (1)-(3). The concepts of steps 1-5 keep their reviewed verdicts until Lukas decides on them."""

from __future__ import annotations

import argparse
import json
import math
import re
import sys
from pathlib import Path
from typing import Any

CATALOG = Path(__file__).resolve().parents[1] / "catalog"

#: Pilot unit words -> the unit the reader says.
UNITS = {"b": "B", "bytes": "B", "byte": "B", "kib": "KiB", "mib": "MiB", "gib": "GiB", "tib": "TiB", "pib": "PiB",
         "kb": "KB", "mb": "MB", "gb": "GB", "tb": "TB", "s": "s", "sec": "s", "seconds": "s", "ms": "ms",
         "d": "d", "days": "d", "%": "%", "percent": "%", "w": "W", "watts": "W", "rpm": "RPM", "count": "count",
         "xids": "count", "hz": "Hz", "mhz": "MHz", "ghz": "GHz", "milliseconds": "ms", "µs": "µs", "us": "µs",
         "microseconds": "µs", "iops": "IOPS", "io/s": "IOPS", "ops/s": "ops/s", "pages/s": "pages/s"}
#: Rates whose case tells bytes from bits, read before the folded words.
CASED_UNITS = {"B/s": "B/s", "KiB/s": "KiB/s", "MiB/s": "MiB/s", "MB/s": "MB/s", "b/s": "b/s", "bit/s": "b/s",
               "bits/s": "b/s", "Mb/s": "Mb/s", "Gb/s": "Gb/s"}
#: Units read with a note in brackets ('s (seconds)'); the capacity halves' noted counts stay prose, as reviewed.
NOTED_UNITS = {"s", "ms", "µs", "B/s", "b/s", "Mb/s", "Gb/s", "IOPS", "pages/s", "MiB"}
_UNIT_NOTE = re.compile(r"^(\S+) \((.*)\)$")
#: A note saying the unit is a guess.
_GUESSED = re.compile(r"probab|suspect|assum|unverif|\?", re.I)
#: The pilot's sentence for a stored size with no unit in NG.
_BYTES_SAID = re.compile(r"^NG declares no unit; values are bytes\b")

#: Aggregation in machine form, written from each concept's aggregation text.
AGGREGATION: dict[str, dict[str, Any]] = {
    "capacity_total": {"across_objects": "sum", "over_time": "last", "same_variant": True},
    "capacity_used": {"across_objects": "sum", "over_time": "last", "same_variant": True,
                      "never_sum_roles": ["used_percent"],
                      "percent_from": [{"role": "used_percent", "part": "used", "whole": "total"}]},
    "capacity_free": {"across_objects": "sum", "over_time": "last", "same_variant": True,
                      "never_sum_roles": ["free_percent"],
                      "percent_from": [{"role": "free_percent", "part": "free", "whole": "total"}],
                      "derived_from": [{"role": "free_percent", "concept": "capacity_used",
                                        "from_role": "used_percent"}]},
    "capacity_provisioned": {"across_objects": "sum", "over_time": "last", "same_variant": True,
                             "never_sum_roles": ["overcommit_percent", "allocated_percent", "provisioned_percent"],
                             "percent_from": [{"role": "overcommit_percent", "part": "provisioned",
                                               "whole": "total"}]},
    "cpu_utilization": {"across_objects": "avg", "over_time": "avg", "never_sum_roles": ["percent_total"]},
    "cpu_pool": {"across_objects": "sum", "over_time": "avg", "never_sum_roles": ["member_used_percent"]},
    "vm_snapshots": {"across_objects": "sum", "over_time": "last"},
    "job_last_result": {"across_objects": "count", "over_time": "max"},
    "protected_vms": {"across_objects": "sum", "over_time": "last"},
    "restore_points": {"across_objects": "sum", "over_time": "last"},
    "retention": {"across_objects": "none", "over_time": "last"},
    "drives_failed": {"across_objects": "count", "over_time": "last"},
    "port_state": {"across_objects": "count", "over_time": "last"},
    "fan_speed": {"across_objects": "min", "over_time": "last"},
    "uptime": {"across_objects": "min", "over_time": "last"},
    "stack_members": {"across_objects": "count", "over_time": "last"},
    "poe_power": {"across_objects": "sum", "over_time": "last"},
    "db_space": {"across_objects": "sum", "over_time": "last", "never_sum_roles": ["used_percent"],
                 "percent_from": [{"role": "used_percent", "part": "used", "whole": "total"}]},
    "db_connections": {"across_objects": "sum", "over_time": "max", "never_sum_roles": ["usage_percent"]},
    "txid_wraparound": {"across_objects": "max", "over_time": "max", "never_sum_roles": ["frozen_xid_age"]},
    # memory adds up over objects of one kind and variant; a percent is worked out of the sums
    "memory_total": {"across_objects": "sum", "over_time": "last", "same_variant": True},
    "memory_used": {"across_objects": "sum", "over_time": "last", "same_variant": True,
                    "never_sum_roles": ["used_percent", "committed_percent"],
                    "percent_from": [{"role": "used_percent", "part": "used", "whole": "total"}]},
    "memory_free": {"across_objects": "sum", "over_time": "last", "same_variant": True,
                    "never_sum_roles": ["free_percent"],
                    "percent_from": [{"role": "free_percent", "part": "free", "whole": "total"}],
                    "derived_from": [{"role": "free_percent", "concept": "memory_used", "from_role": "used_percent"}]},
    # rates add up only over objects of one level (the variant), never a level and the one it rolls into
    "throughput": {"across_objects": "sum", "over_time": "avg", "same_variant": True},
    "iops": {"across_objects": "sum", "over_time": "avg", "same_variant": True},
    "latency": {"across_objects": "avg", "over_time": "avg", "same_variant": True,
                "never_sum_roles": ["total", "read", "write", "other"],
                "weighted_by": [{"role": "total", "concept": "iops", "by_role": "total"},
                                {"role": "read", "concept": "iops", "by_role": "read"},
                                {"role": "write", "concept": "iops", "by_role": "write"}]},
    "network_traffic": {"across_objects": "sum", "over_time": "avg", "same_variant": True},
    "link_utilization": {"across_objects": "max", "over_time": "avg",
                         "never_sum_roles": ["in_percent", "out_percent", "max_percent", "aggregate_percent"]},
    "alerts": {"across_objects": "count", "over_time": "last"},
    "tape_state": {"across_objects": "count", "over_time": "last"},
    "license": {"across_objects": "min", "over_time": "last"},
    "backup_target": {"across_objects": "none", "over_time": "last"},
}

#: Short meanings of the capacity roles; other roles explain themselves or carry their meaning in brackets.
ROLE_MEANINGS = {
    "total": "size of the container", "used": "space in use", "used_percent": "share of the total in use",
    "used_component": "one part of the used space (snapshots, admin)", "free": "space left",
    "free_component": "one part of the free space", "free_percent": "share of the total left (100 - used percent)",
    "provisioned": "space promised to volumes or VMs", "allocated": "space handed out to volumes",
    "overcommit_percent": "provisioned / total x 100", "oversubscribed_amount": "provisioned beyond the total",
    "oper_state": "whether the port works now (online/offline, up/down)",
    "port_state": "the port's state as NG keeps it", "link_state": "whether the link is up",
    "admin_state": "switched on or off by an admin", "physical_state": "cable or signal: why a port is down",
    "working_state": "in use or spare, not up or down", "port_health": "NG's health verdict of the port",
    "drive_state": "the drive's state as NG keeps it", "drive_status": "the drive's status as NG keeps it",
    "drive_health": "NG's health verdict of the drive", "failed_count": "how many drives failed",
    "offline_count": "how many drives are offline", "tolerance_remaining": "how many more drives may fail",
    "tolerance_max": "how many drives may fail at most", "fan_speed_rpm": "fan speed in RPM",
    "fan_speed_percent": "fan speed in percent of its maximum", "fan_state": "whether the fan works",
    "uptime_seconds": "time since start, in seconds", "uptime_days": "time since start, in days",
    "uptime_text": "time since start, as text", "boot_timestamp": "when it started",
    "start_timestamp": "when it started",
}
#: Meanings of the roles a concept names in its own way, before the shared ones above.
CONCEPT_ROLE_MEANINGS: dict[str, dict[str, str]] = {
    "memory_total": {"total": "memory size: installed, configured or allocated", "limit": "the most it may use",
                     "reservation": "memory set aside for it", "allocatable": "what pods may request on the node",
                     "target": "the memory a database aims to use", "bound_max": "the most its profile allows",
                     "bound_min": "the least its profile allows", "total_component": "one part of the size (a DIMM)"},
    "memory_used": {"used": "memory in use", "used_component": "one part of the memory in use (cache, buffers)",
                    "committed_percent": "share promised to VMs, not use"},
    "memory_free": {"free": "memory left", "unreserved": "not reserved by VMs, not free memory"},
    "throughput": {"total": "bytes read and written per second", "read": "bytes read per second",
                   "write": "bytes written per second"},
    "iops": {"total": "read and write operations per second", "read": "read operations per second",
             "write": "write operations per second", "other": "other operations (metadata, API calls)"},
    "latency": {"total": "average time of one operation (IOPS-weighted, not read + write)",
                "read": "average time of one read", "write": "average time of one write",
                "other": "one part of the response time"},
    "network_traffic": {"total": "received and sent per second", "in": "received per second",
                        "out": "sent per second"},
    "link_utilization": {"in_percent": "share of the link speed used inbound",
                         "out_percent": "share of the link speed used outbound",
                         "max_percent": "share used in the busier direction",
                         "aggregate_percent": "one share over all adapters of the object",
                         "speed": "the link speed itself"},
}
#: Roles renamed so that a percent says it is one (the concept's percents never sum).
ROLE_NAMES = {("link_utilization", "in"): "in_percent", ("link_utilization", "out"): "out_percent",
              ("link_utilization", "max"): "max_percent", ("link_utilization", "aggregate"): "aggregate_percent"}

#: The role a concept is asked about most, offered first.
LEAD_ROLES = {"port_state": ("oper_state", "port_state", "link_state"),
              "drives_failed": ("drive_state", "failed_count"), "fan_speed": ("fan_speed_rpm", "fan_state"),
              "capacity_used": ("used", "used_percent"), "capacity_free": ("free",), "capacity_total": ("total",),
              "capacity_provisioned": ("provisioned",), "memory_total": ("total",),
              "memory_used": ("used", "used_percent"), "memory_free": ("free", "free_percent"),
              "throughput": ("total", "read", "write"), "iops": ("total", "read", "write"),
              "latency": ("total", "read", "write"), "network_traffic": ("total", "in", "out"),
              "link_utilization": ("in_percent", "out_percent", "aggregate_percent", "max_percent", "speed")}

#: A unit fix of these explains a value off by a factor (500 GiB kept in MiB), so the key stays usable.
SCALED = {"KiB", "MiB", "GiB", "TiB", "PiB", "KB", "MB", "GB", "TB"}
#: A latency kept in seconds or microseconds is off by a factor too.
OFF_BY_UNIT = SCALED | {"s", "µs"}

#: Keys whose inconsistency the overcommit derivation needs as input: kept usable (proposal §3.9, answer 8).
DERIVATION_INPUTS = {"virtual_capacity_total"}

#: Hand decisions with their evidence (proposal §3, answers to the 25 questions), in the evidence order above.
DECISIONS: dict[tuple[str, str, str], dict[str, Any]] = {
    # NG declares bytes and aws-service.ts stores bytes (DataProcessor.ts:228); GiB fits only the lab value
    ("aws", "rds", "storage"): {"unit_fix": None},
    # step 2, kept until Lukas decides: the collector writes used + uncommitted (vmw2rrd.pl:3143-3145)
    ("vmware", "datastore", "ds_provisioned"): {
        "do_not_use": {"reason": "it is a copy of the used space (ds_used), not the provisioned space",
                       "evidence": "equals ds_used on 16 of 16 datastores on .40",
                       "instead": {"measure_kind": "metric", "key": "disk_provisioned"}}},
}
# read/write are KBps x 1024, read_avg/write_avg numberRead/WriteAveraged (vmw2rrd.pl:3694-3702), as NG defines them
DECISIONS.update({("vmware", "datastore", key): {"concept": concept, "evidence": "collector", "unit_fix": None}
                  for key, concept in (("read", "throughput"), ("write", "throughput"), ("read_avg", "iops"),
                                       ("write_avg", "iops"))})
# TrueNAS and Synology add read and write latency into the total, and their pools and devices average those
DECISIONS.update({(platform, kind, key): {"do_not_use": {
    "reason": "it is the read and the write latency added up, not an average; read resp_t_r and resp_t_w",
    "evidence": ("TruenasCollector.ts:1338 (truenascale-service.ts) adds resp_t_r and resp_t_w"
                 if platform == "truenascale" else "Truenas.pm:267,278 and SYNOLOGY.pm:1923,1930 add resp_t_r and "
                                                   "resp_t_w"),
    "instead": {"measure_kind": "metric", "key": key.replace("resp_t", "resp_t_r", 1)}}}
    for platform, kind, key in (("truenas", "drive", "resp_t"), ("truenas", "iscsi", "resp_t"),
                                ("truenas", "device", "resp_t"), ("truenas", "pool", "resp_t_b"),
                                ("truenascale", "drive", "resp_t"), ("truenascale", "device", "resp_t"),
                                ("truenascale", "pool", "resp_t_b"), ("synology", "device", "resp_t"),
                                ("synology", "lun", "resp_t"), ("synology", "lun", "disk_resp_t"),
                                ("synology", "lun", "port_resp_t"))})
# units the collector proves where a lab ratio or NG's own unit says otherwise
DECISIONS.update({
    # aws-service.ts divides the period's sum (DataProcessor.ts:43-44, MetricQueryBatcher.ts:100): bytes per second
    **{("aws", "ec2", key): {"unit_fix": None, "evidence": "collector"} for key in ("NetworkIn", "NetworkOut")},
    # azure-service.ts stores Azure's minute average or total as it comes (Azure.ts:456-459): its unit is not proven
    **{("azure", "vm", key): {"unit_fix": None, "evidence": "unverified"} for key in ("received_bytes", "sent_bytes")},
    **{("gcloud", kind, "received_bytes"): {"unit_fix": None, "do_not_use": {
        "reason": "NG says bytes per second, but the collector stores bytes per minute (it is not divided by 60)",
        "evidence": "GoogleCloud.pm L23 (gcloud-service.pl) lists 'recieved_bytes' for the division"}}
       for kind in ("compute", "database")},
    **{("firewallcisco", kind, "speed"): {"unit_fix": {"unit": "Mb/s", "proven": "FirewallCisco.pm:1256,1270"}}
       for kind in ("ha_port", "physical", "portchannel", "vlan")},
    # a scaled metric would stay unscaled in series and tables, so the ratio is not read at all
    ("fortigate", "hamember", "network_usage"): {"do_not_use": {
        "reason": "NG says percent, but the collector stores a ratio from 0 to 1",
        "evidence": "HaMemberProcessor.ts:134 (fortigate-service.ts) divides by 100"}},
    **{("windows", kind, "disk_tranfers_persec"): {"unit_fix": {"unit": "IOPS"}}  # Disk Transfers/sec, hyp2rrd.pl:5816
       for kind in ("server", "vm")},
    ("commvault", "library", "throughput_1h"): {"unit_fix": {"unit": "B/s"}},  # LibraryHandler.ts:302,373
    ("commvault", "library", "bytes_backed_up_1h"): {"unit_fix": {"unit": "B"},  # LibraryHandler.ts:303,374
                                                     "not_offered": "it is the amount backed up in the last hour, "
                                                                    "not a rate"},
    # frames per second (recv/trans_packets, linux-service.pl:3955-3964), not I/O operations
    **{(platform, kind, key): {"unit_fix": None, "evidence": "unverified"}
       for platform, kind, key in (("linux", "san", "iops_read"), ("linux", "san", "iops_write"),
                                   ("solaris", "sancdom", "io_read"), ("solaris", "sancdom", "io_write"),
                                   ("solaris", "sanldom", "io_read"), ("solaris", "sanldom", "io_write"))},
    **{(platform, kind, key): {
        "not_offered": "it is the highest hourly volume in TiB (NG says TB/h), not an average rate"}
       for platform in ("ibmts4500", "quantumscalar") for kind in ("device", "drive")
       for key in ("data_rate_max", "read_max", "write_max", "compressed_data_write_max")},
})
# keys the lab's simulators made look inconsistent, which the collector or the real HMC proves
DECISIONS.update({
    # the real HMC on .40 (Power10, 8 LPARs) agrees exactly; Power.pm:307-330 converts these from MiB to bytes
    **{("power", "server", key): {"evidence": "verified_40"} for key in (
        "totalMem", "InstalledSystemMemory", "availableMem", "CurrentAvailableSystemMemory")},
    ("power", "server", "MemoryUsedByHypervisor"): {"evidence": "verified_40", "unit_fix": {"unit": "B"}},
    ("power", "vm", "CurrentMemory"): {"evidence": "verified_40"},
    # mem/maxmem x 100 (proxmox-service.pl:565, 681); used is without the client cache (linux-service.pl:2584-2588)
    **{("proxmox", kind, "mem_util_host"): {"evidence": "collector"} for kind in ("vm", "lxc")},
    **{("solaris", "osagent", key): {"evidence": "collector"} for key in ("mem_percent", "mem_total", "mem_free")},
    # samples above the link speed are dropped by the collector (SanBrocadeRestApi.pm:863-866)
    **{("sanbrcdrestapi", "sanport", key): {"evidence": "collector"} for key in ("bits_data_in", "utilization_in")},
})
# link speeds NG keeps with no unit: the key names it, or the port's own speed_unit (Gb), or the stored size (b/s)
DECISIONS.update({
    **{(platform, kind, "speed_mbps"): {"unit_fix": {"unit": "Mb/s"}}
       for platform, kind in (("fortiswitch", "physical"), ("datadomain", "ethport"), ("nimble", "ethport"))},
    ("nimble", "fcport", "speed_gbs"): {"unit_fix": {"unit": "Gb/s"}},
    **{("quantumscalar", "fcport", key): {"unit_fix": {"unit": "Gb/s"}} for key in ("speed_actual", "speed_requested")},
    **{("unity", kind, "speed"): {"unit_fix": {"unit": "b/s"}} for kind in ("ethport", "fcport", "iscsifeport")},
})

#: Admin words naming an object, another concept or what other platforms hold too: each would name it wrongly.
WORDS_DROPPED = {"backup_target": {"repository", "backup repository", "storage pool", "storage unit", "stu", "vault",
                                   "cloud tier", "capacity tier", "offload", "sobr", "media pool", "target storage"},
                 "license": {"entitlement", "licensed capacity", "subscription"},  # CPU entitlement, slots, a cloud
                 "latency": {"i/o wait", "response time", "access time"},  # CPU iowait; a query's or an API's time
                 "iops": {"request rate", "transactions per second"},  # API requests and database transactions
                 "throughput": {"bandwidth", "data rate", "transfer rate", "mb/s", "gb/s", "bytes per second"},
                 "network_traffic": {"bandwidth"},  # a rate or its unit names either of the two
                 "tape_state": {"read-only volume", "volume access", "drive offline"}}  # disk arrays have these too
#: The bytes of a port are one of these or the other: neither does "not apply" where the other one holds them.
PAIRED = {"throughput": "network_traffic", "network_traffic": "throughput"}

#: Concepts with no gap: NG's own alerting covers every platform, a device with no alert list of its own included.
NO_GAPS = {"alerts"}
#: Meanings written here where the pilot's would send the reader to the wrong tool.
MEANINGS = {"alerts": "NG's own alerts are read with alerts_active, alert_events and alert_rules, what a device "
                      "reports itself with platform_events; the keys here are alert lists and counters a device "
                      "keeps. Not health status, a job result or a failed drive."}

#: Plain names of the concepts, as a person reads them.
NAMES = {"capacity_total": "total capacity", "capacity_used": "used capacity", "capacity_free": "free capacity",
         "capacity_provisioned": "provisioned capacity", "cpu_utilization": "CPU utilization",
         "cpu_pool": "CPU pool size", "vm_snapshots": "VM snapshots", "job_last_result": "backup job results",
         "protected_vms": "protected VMs", "restore_points": "restore points", "retention": "backup retention",
         "drives_failed": "failed drives", "port_state": "port state", "fan_speed": "fan speed",
         "uptime": "uptime", "stack_members": "stack members", "poe_power": "PoE power",
         "db_space": "database space", "db_connections": "database connections",
         "txid_wraparound": "transaction ID age", "memory_total": "total memory", "memory_used": "used memory",
         "memory_free": "free memory", "throughput": "throughput", "iops": "IOPS", "latency": "latency",
         "network_traffic": "network traffic", "link_utilization": "link utilization", "alerts": "alerts",
         "tape_state": "tape state", "license": "license", "backup_target": "backup target"}

#: State words the model writes in a condition, by concept and role: (for the bad values, for the good values).
STATE_PHRASES: dict[tuple[str, str], tuple[tuple[str, ...], tuple[str, ...]]] = {
    ("port_state", "oper_state"): (("down", "offline"), ("up", "online")),
    ("port_state", "port_state"): (("down", "offline"), ("up", "online")),
    ("drives_failed", "drive_state"): (("failed", "faulty"), ("healthy", "ok")),
    ("drives_failed", "drive_status"): (("failed", "faulty"), ("healthy", "ok")),
    ("drives_failed", "drive_health"): (("failed", "faulty"), ("healthy", "ok")),
    ("drives_failed", "mdisk_state"): (("failed", "faulty"), ("healthy", "ok")),
    ("fan_speed", "fan_state"): (("failed", "faulty"), ("healthy", "ok")),
}
#: State words of a job's result, by the pilot's class of its values.
RESULT_PHRASES = {"success": ("success", "succeeded", "successful"), "warning": ("warning",),
                  "failed": ("failed", "failure")}
RESULT_ROLES = {"last_result_of_job", "result_of_this_job_execution", "last_backup_result_per_instance"}

_COLLECTOR = re.compile(r"\b[\w.-]+\.(?:pm|pl|py|ts|js)\b|collector", re.I)
#: A line of collector code cited (Power.pm:307).
_CODE = re.compile(r"\b[\w.-]+\.(?:pm|pl|py|ts|js)\b")
#: Units that state nothing: a fix there fills a gap of NG, it contradicts nothing NG says.
_NO_UNIT = {"", "quantity", "none"}
#: The concepts of step 6: the evidence order and this step's reading rules hold for them; those of steps 1-5 stay as
#: the live catalogue has them until Lukas decides (k6/stare-zakazy-k-preverenni.md).
STEP6 = {"memory_total", "memory_used", "memory_free", "throughput", "iops", "latency", "network_traffic",
         "link_utilization", "alerts", "tape_state", "license", "backup_target"}
_SIZE_IN_NAME = re.compile(r"_(?:K|M|G|T)B$", re.I)


def _text(value: Any) -> str:
    return " ".join(str(value or "").split())


def _short(value: Any, most: int = 200) -> str:
    said = _text(value)
    return said if len(said) <= most else said[: most - 1].rstrip() + "…"


def role_of(raw: Any) -> tuple[str, str | None]:
    """'name (meaning)' -> (name with underscores, meaning)."""
    said = _text(raw)
    name, _, rest = said.partition(" (")
    meaning = rest.rstrip(")").strip() or None
    return re.sub(r"[^0-9A-Za-z_%]+", "_", name).strip("_")[:60] or "value", meaning


def unit_of(word: Any) -> str | None:
    said = _text(word)
    return CASED_UNITS.get(said) or UNITS.get(said.casefold())


def _noted_unit(word: Any) -> str | None:
    """A unit with a note in brackets ('s (seconds)'); none when the note says it is a guess."""
    found = _UNIT_NOTE.match(_text(word))
    unit = unit_of(found.group(1)) if found and not _GUESSED.search(found.group(2)) else None
    return unit if unit in NOTED_UNITS else None


def machine_unit_fix(binding: dict[str, Any]) -> dict[str, Any] | None:
    """The pilot's unit fix as {"unit": ...} (plus "dimension" when NG's family names another one); None for prose."""
    fix = binding.get("unit_fix")
    if isinstance(fix, dict) and "unit" in fix:
        unit = unit_of(fix["unit"]) or _noted_unit(fix["unit"])
        return {"unit": unit} if unit else None
    if isinstance(fix, dict) and "fix" in fix:
        named = re.search(r'unit "([^"]+)"', str(fix["fix"]))
        unit = unit_of(named.group(1)) if named else None
        if unit == "count" and "never seconds" in str(fix["fix"]):
            # the word after the unit in brackets is how a person says it ('XIDs' (transaction IDs, ...))
            spelled = re.search(r'unit "[^"]+" \(([^,)]+)', str(fix["fix"]))
            return {"unit": "count", "dimension": "count", "not": "a time",
                    "said": _text(spelled.group(1)) if spelled else named.group(1)}
        return {"unit": unit} if unit else None
    if isinstance(fix, str):
        unit = unit_of(fix) or _noted_unit(fix) or ("B" if _BYTES_SAID.match(_text(fix)) else None)
        return {"unit": unit} if unit else None
    key, note = str(binding.get("key") or ""), _text(binding.get("note"))
    if _SIZE_IN_NAME.search(key) and unit_of(binding.get("ng_unit")) == "B" and "bytes" in note:
        return {"unit": "B", "not": f"{key[-2:].upper()} as the key says"}
    return None


def evidence_of(binding: dict[str, Any]) -> str:
    """verified_40 (a value read on .40), collector (a collector line says it) or unverified."""
    seen = binding.get("verified_40")
    if isinstance(seen, dict):
        status = _text(seen.get("status")).casefold()
        counted = [seen.get(name) for name in ("items_with_values", "stored_rows_40", "rows_1d", "rows_24h", "rows",
                                               "objects")]
        unverified = any(word in _text(seen.get("note")).casefold() for word in ("unverified", "not verifiable",
                                                                                 "no objects", "not found"))
        if status in ("verified", "ok") or (seen.get("sql_ref") and seen.get("sample")):
            return "verified_40"
        if not status and not unverified and any(isinstance(one, (int, float)) and one > 0 for one in counted):
            return "verified_40"
        if not status and not unverified and seen.get("sql") and (seen.get("objects_40") or 0) > 0:
            return "verified_40"
        if not status and not unverified and seen.get("sql_ref") and seen.get("values"):
            return "verified_40"  # the values a SELECT read on .40, counted
    fix = binding.get("unit_fix")
    texts = [binding.get("note"), binding.get("notes"), binding.get("unit_fix_evidence"),
             fix.get("evidence") if isinstance(fix, dict) else fix,
             seen.get("reason") if isinstance(seen, dict) else seen]
    if any(_COLLECTOR.search(_text(one)) for one in texts if one):
        return "collector"
    return "unverified"


def plausibility_of(binding: dict[str, Any]) -> tuple[bool | None, str]:
    seen = binding.get("verified_40")
    if not isinstance(seen, dict):
        return None, ""
    said = _text(seen.get("plausibility"))
    plausible = seen.get("plausible")
    if "Infinity" in said or "WARNING" in said:
        return False, said
    return (plausible if isinstance(plausible, bool) else None), said


def _why_implausible(said: str) -> str:
    """The pilot's plausibility test in a person's words."""
    if "used+free~total 0/" in said:
        return "used and free do not add up to the total"
    if "oversubscr" in said:
        return "it does not agree with provisioned minus total"
    if "exceeds" in said or "above capacity_tot" in said or "constant" in said:
        return "it is above the total capacity"
    return "it does not agree with the other capacity keys of the same objects"


#: The pilot's verdicts in a binding's unit field that leave its unit open.
UNRESOLVED_UNITS = {"unresolved", "unverified", "none", ""}


def _number_of(value: Any) -> float | None:
    if isinstance(value, bool):
        return None
    try:
        return float(value) if isinstance(value, (int, float, str)) else None
    except ValueError:
        return None


def not_offered(binding: dict[str, Any], not_this: Any) -> str | None:
    """Why a concept entry never offers a binding as the key of its role, from structured fields only: a size the
    pilot gave no resolvable unit while NG gives none, a negative or impossible sampled value, or a not_this row of
    the concept naming this very key where it lies."""
    fix = binding.get("unit_fix")
    said = _text(fix.get("unit")).casefold() if isinstance(fix, dict) and "unit" in fix else None
    if said is not None and not _text(binding.get("ng_unit")) and (said in UNRESOLVED_UNITS
                                                                     or said.endswith("(probable)")):
        return "its unit is not resolved"
    seen = binding.get("verified_40") if isinstance(binding.get("verified_40"), dict) else {}
    numbers = [_number_of(one.get("value") if isinstance(one, dict) else one)
               for one in list(seen.get("samples") or []) + [seen.get("min")]]
    if any(one is not None and (one < 0 or not math.isfinite(one)) for one in numbers):
        return "it holds negative or impossible values"
    where = f"{_text(binding.get('platform'))}/{_text(binding.get('kind'))}"
    for row in not_this or []:
        if (isinstance(row, dict) and isinstance(row.get("key"), str) and isinstance(row.get("where"), list)
                and _text(binding.get("key")) in re.split(r"[^0-9A-Za-z_]+", row["key"]) and where in row["where"]):
            return "the concept's not_this names it"
    return None


def check_of(concept: str, role: str) -> dict[str, Any] | None:
    """Plausibility test in machine form: a part never above the whole, a percent within 0-100."""
    if concept.startswith(("capacity_", "memory_")) and role in ("used", "free", "used_component", "free_component"):
        return {"at_most_role": "total"}
    if role in ("used_percent", "free_percent", "percent_total", "usage_percent"):
        return {"range": [0, 100]}
    return None


def _measure_kind(raw: Any) -> tuple[str, bool]:
    raw = _text(raw)
    if raw.startswith("metric") or raw.startswith("db_column"):
        return "metric", raw == "metric"
    return "property", raw == "prop"


def _dimensions(text: str) -> list[str]:
    said = text.casefold()
    found = [name for name, words in (("bytes", ("byte", " b ", "(b)", "gib", "tib")), ("percent", ("percent", "%")),
                                      ("count", ("count",)), ("duration", ("second", "days", "duration")),
                                      ("state", ("categorical", "enum", "value set", "state")),
                                      ("time", ("timestamp", "instant")), ("power", ("watt",)),
                                      ("speed", ("rpm",)), ("cores", ("core", "processing unit")),
                                      ("frequency", ("hertz", " hz"))) if any(word in said for word in words)]
    return found or ["other"]


def _listed(value: Any) -> str:
    return _text(value if not isinstance(value, list) else ", ".join(map(str, value)))


def _not_this(rows: list[Any], *, whole: bool = True) -> list[dict[str, str]]:
    """Each look-alike with the keys it means and every platform it lies on: the checks find a key there. Not
    `whole`: as steps 1-5 wrote it (no keys beside words, the platforms cut with the line)."""
    out = []
    for row in rows or []:
        if not isinstance(row, dict):
            continue
        what = _listed(row.get("look_alike") or row.get("what") or row.get("key") or row.get("keys"))
        if whole and row.get("what") and row.get("keys"):
            what += ": " + _listed(row["keys"])
        where = row.get("where")
        if whole:
            what = _short(what, 240)
        if isinstance(where, list) and where:
            what += " on " + (_short(", ".join(map(str, where)), 400) if whole else ", ".join(map(str, where)))
        if what:
            out.append({"what": what if whole else _short(what, 240), "why": _short(row.get("why"), 240)})
    return out


def _gap_verdict(raw: Any) -> str | None:
    said = _text(raw).casefold().replace("_", " ")
    if said.startswith("gap"):
        return "not_collected"
    if said.startswith("not applicable"):
        return "not_applicable"
    return None


def _fix_holds(raw: dict[str, Any], fix: dict[str, Any]) -> bool:
    """A unit fix fills a unit NG leaves open or says it again; against a unit NG states it needs the collector's
    code."""
    if _text(raw.get("ng_unit")).casefold() in _NO_UNIT or unit_of(raw.get("ng_unit")) == fix["unit"]:
        return True
    fix = raw.get("unit_fix")
    said = [fix.get("evidence") if isinstance(fix, dict) else fix, raw.get("unit_fix_evidence")]
    return any(_CODE.search(_text(one)) for one in said if one)


def _second_choice(raw: dict[str, Any]) -> bool:
    """A binding the pilot ranks after another of the same role: not preferred, a qualified slice, a duplicate."""
    return raw.get("preferred") is False or raw.get("canonical") is False or bool(raw.get("dup"))


def _not_a_key(raw: dict[str, Any]) -> bool:
    """Rows of NG's events table and look-alikes are no key of the concept."""
    return _text(raw.get("source")) == "events_table" or _text(raw.get("match")) == "lookalike"


def _unproven_direction(raw: dict[str, Any], role: str) -> bool:
    """In or out of a port that NG names read and write is only assumed, and a host FC adapter is borderline."""
    return (role in ("in", "out") and _text(raw.get("direction_basis")).startswith("assumed")) or raw.get(
        "borderline") is True


def _why_not_offered(raw: dict[str, Any]) -> str | None:
    """What makes a binding no key of its role: a formula over other keys, or a byte count per sample."""
    if _text(raw.get("source")) == "derived":
        return "it is worked out from other keys, not a key NG holds"
    if raw.get("volume") is True:
        return "it is a byte count per sample, not a rate"
    return None


def read_pilot(pilot: Path) -> dict[str, list[dict[str, Any]]]:
    """concept -> its pilot files (capacity, throughput, IOPS and latency have two halves)."""
    by_concept: dict[str, list[dict[str, Any]]] = {}
    for path in sorted(pilot.glob("*/*.json")):
        data = json.loads(path.read_text(encoding="utf-8"))
        if isinstance(data, dict) and data.get("concept") and isinstance(data.get("bindings"), list):
            data["_file"] = f"{path.parent.name}/{path.stem}"
            by_concept.setdefault(str(data["concept"]), []).append(data)
    return by_concept


def build(pilot: Path) -> tuple[list[dict[str, Any]], list[dict[str, Any]], list[dict[str, Any]]]:
    concepts: list[dict[str, Any]] = []
    bindings: list[dict[str, Any]] = []
    gaps: list[dict[str, Any]] = []
    # the concepts of steps 1-5 first: their bindings keep the order the live catalogue has
    for name, parts in sorted(read_pilot(pilot).items(), key=lambda one: (one[0] in STEP6, one[0])):
        words: list[str] = []
        roles: dict[str, str | None] = {}
        units: list[str] = []
        notes: list[str] = []
        not_this: list[dict[str, str]] = []
        bound: set[tuple[str, str]] = set()
        for part in parts:
            words += [_text(one) for one in part.get("admin_words_en") or []
                      if _text(one) and _text(one).casefold() not in WORDS_DROPPED.get(name, ())]
            units.append(_text(part.get("unit_dimension")))
            aggregation = part.get("aggregation")
            notes.append(_text(aggregation if isinstance(aggregation, str) else " ".join(
                f"{key}: {value}" for key, value in (aggregation or {}).items())))
            not_this += _not_this(part.get("not_this"), whole=name in STEP6)
            # the binding the pilot prefers comes first: a reader offers the first of a role
            for raw in sorted(part["bindings"], key=_second_choice):
                if name in STEP6 and _not_a_key(raw):
                    continue
                role, meaning = role_of(raw.get("role"))
                role = ROLE_NAMES.get((name, role), role)
                roles.setdefault(role, meaning or CONCEPT_ROLE_MEANINGS.get(name, {}).get(role)
                                 or ROLE_MEANINGS.get(role))
                measure_kind, declared = _measure_kind(raw.get("source"))
                key, platform, kind = _text(raw.get("key")), _text(raw.get("platform")), _text(raw.get("kind"))
                if not (key and platform and kind):
                    continue
                bound.add((platform, kind))
                evidence = "unverified" if _unproven_direction(raw, role) else evidence_of(raw)
                entry: dict[str, Any] = {"platform": platform, "kind": kind, "measure_kind": measure_kind,
                                         "key": key, "declared": declared, "concept": name, "role": role,
                                         "evidence": evidence, "ng_unit": _text(raw.get("ng_unit")) or None,
                                         "source": "pilot " + part["_file"]}
                variant = "; ".join(_text(one) for one in (raw.get("variant"), raw.get("qualifier")) if _text(one))
                if variant:
                    entry["variant"] = _short(variant, 60)
                fix = machine_unit_fix(raw)
                if fix and name in STEP6 and not _fix_holds(raw, fix):
                    fix = None
                    entry["_prose_fix"] = True
                if fix:
                    entry["unit_fix"] = fix
                elif raw.get("unit_fix"):
                    entry["_prose_fix"] = True
                if _text(raw.get("label_fix")):
                    entry["label_fix"] = _short(raw["label_fix"], 80)
                check = check_of(name, role)
                if check:
                    entry["check"] = check
                plausible, said = plausibility_of(raw)
                if "Infinity" in said:
                    entry["invalid_values"] = "NG stores ±Infinity for it on .40"
                elif plausible is False and key not in DERIVATION_INPUTS and not (fix and fix["unit"] in OFF_BY_UNIT):
                    if name in STEP6:
                        entry["evidence"] = "unverified"  # a verdict from simulator values refuses nothing
                    else:
                        entry["do_not_use"] = {"reason": f"NG stores it inconsistently: {_why_implausible(said)}",
                                               "evidence": _short(said, 160)}
                why_not = (name in STEP6 and _why_not_offered(raw)) or not_offered(raw, part.get("not_this"))
                if why_not:
                    entry["not_offered"] = why_not
                decided = DECISIONS.get((platform, kind, key))
                if decided:
                    entry.update(decided)
                    entry = {field: value for field, value in entry.items() if value is not None or field == "ng_unit"}
                bindings.append(entry)
            for raw in part.get("platforms_without") or []:
                verdict = _gap_verdict(raw.get("verdict"))
                platform = _text(raw.get("platform"))
                if verdict and platform and name not in NO_GAPS:
                    why = re.sub(r"^gap:\s*NG has no such key;\s*", "", _text(raw.get("why") or raw.get("reason")))
                    gaps.append({"platform": platform, "kind": _text(raw.get("kind")) or None, "concept": name,
                                 "verdict": verdict, "reason": _short(why, 240),
                                 "source": "pilot " + part["_file"]})
        machine = dict(AGGREGATION.get(name, {"across_objects": "none"}))
        machine["note"] = _short(" ".join(one for one in notes if one), 600)
        concepts.append({"concept": name, "name": NAMES.get(name, name.replace("_", " ")),
                         "meaning": _short(MEANINGS.get(name) or parts[0].get("meaning_en"), 400),
                         "admin_words": list(dict.fromkeys(words)),
                         "roles": [{"role": role, "meaning": roles[role]} for role in sorted(
                             roles, key=lambda one: (LEAD_ROLES.get(name, ()) + (one,)).index(one))],
                         "unit": {"dimensions": _dimensions(" ".join(units)), "note": _short(" ".join(units), 400)},
                         "aggregation": machine, "not_this": not_this,
                         "source": "pilot " + ", ".join(part["_file"] for part in parts)})
        # a gap stands only where the concept has no binding on that platform (or that kind) at all
        platforms_bound = {platform for platform, _kind in bound}
        gaps = [gap for gap in gaps if gap["concept"] != name or (
            (gap["platform"], gap["kind"]) not in bound if gap["kind"] else gap["platform"] not in platforms_bound)]
    bindings = _offered_alike(_merged(bindings))
    held = {(one["concept"], one["platform"]) for one in bindings}
    gaps = [gap for gap in gaps if not (gap["verdict"] == "not_applicable" and gap["concept"] in PAIRED
                                        and (PAIRED[gap["concept"]], gap["platform"]) in held)]
    return concepts, bindings, _unique_gaps(gaps)


def clean_gaps(gaps: list[dict[str, Any]], evidence: dict[str, Any] | None) -> tuple[list[dict[str, Any]], int]:
    """A not_collected gap stands only where .40 has objects of the platform and NG's health status never mentions
    the concept: where it does, NG holds it after all. Without the evidence no such gap stands."""
    live = set((evidence or {}).get("platforms_with_objects") or [])
    mentioned = {concept: set(platforms) for concept, platforms in ((evidence or {}).get("health_mentions")
                                                                     or {}).items()}
    kept = [gap for gap in gaps if gap["verdict"] != "not_collected"
            or (gap["platform"] in live and gap["platform"] not in mentioned.get(gap["concept"], set()))]
    return kept, len(gaps) - len(kept)


def _merged(bindings: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """One key read the same way everywhere: a unit fix the bindings of one key disagree on is dropped, and a key
    one binding refuses is refused in every binding."""
    by_key: dict[tuple[str, str, str, str], list[dict[str, Any]]] = {}
    for one in bindings:
        by_key.setdefault((one["platform"], one["kind"], one["measure_kind"], one["key"]), []).append(one)
    out = []
    for rows in by_key.values():
        proven = [row for row in rows if row["evidence"] != "unverified"]
        said = {json.dumps(row.get("unit_fix"), sort_keys=True) if row.get("unit_fix") else
                "prose" if row.get("_prose_fix") else None for row in proven}
        fixes = {one for one in said if one not in (None, "prose")}
        fix = json.loads(next(iter(fixes))) if len(fixes) == 1 and "prose" not in said else None
        if fix and fix["unit"] in SCALED and None in said:
            fix = None  # a scaled fix every proven binding of the key does not say is no fix
        refused = next((row["do_not_use"] for row in rows if row.get("do_not_use")), None)
        invalid = next((row["invalid_values"] for row in rows if row.get("invalid_values")), None)
        seen: set[tuple[str, str]] = set()
        for row in rows:
            row.pop("_prose_fix", None)
            if (row["concept"], row["role"]) in seen:
                continue
            seen.add((row["concept"], row["role"]))
            row.pop("unit_fix", None)
            if fix and row["evidence"] != "unverified":
                row["unit_fix"] = fix
            if refused:
                row["do_not_use"] = refused
            if invalid:
                row["invalid_values"] = invalid
            out.append(row)
    return out


def _offered_alike(bindings: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """A key a binding is not offered as is offered by none of the bindings of its platform and kind (step 6 and the
    steps before it apart, so the earlier concepts stay as reviewed)."""
    def slot(one: dict[str, Any]) -> tuple[str, str, str, bool]:
        return one["platform"], one["kind"], one["key"], one["concept"] in STEP6

    why = {slot(one): one["not_offered"] for one in bindings if one.get("not_offered")}
    for one in bindings:
        if slot(one) in why:
            one["not_offered"] = why[slot(one)]
    return bindings


def _unique_gaps(gaps: list[dict[str, Any]]) -> list[dict[str, Any]]:
    seen: set[tuple[str, str | None, str]] = set()
    out = []
    for gap in gaps:
        key = (gap["platform"], gap["kind"], gap["concept"])
        if key not in seen:
            seen.add(key)
            out.append(gap)
    return out


#: A key with more values than this is no state: its stored values are not read as state words.
MAX_STATE_VALUES = 30


def state_words(pilot: Path, written: dict[str, list[str]] | None = None) -> list[dict[str, Any]]:
    """State words from the pilot bindings that carry value sets: each value NG writes stands for itself, and a
    word for one side stands for that side's value when it has only one (one word, one value)."""
    out: dict[tuple[str, str, str, str], dict[str, Any]] = {}

    def add(phrase: str, platform: str, kind: str, key: str, value: str, source: str) -> None:
        out.setdefault((_text(phrase).casefold(), platform, kind, key), {
            "phrase": _text(phrase), "grain": {"platform": platform, "kind": kind}, "property": key, "value": value,
            "source": f"{source}: {platform} {kind} {key} {value!r}, as NG records it"})

    for name, parts in sorted(read_pilot(pilot).items()):
        for part in parts:
            oper = {(_text(raw.get("platform")), _text(raw.get("kind"))) for raw in part["bindings"]
                    if role_of(raw.get("role"))[0] == "oper_state"}
            for raw in part["bindings"]:
                role = role_of(raw.get("role"))[0]
                platform, kind, key = _text(raw.get("platform")), _text(raw.get("kind")), _text(raw.get("key"))
                if _measure_kind(raw.get("source"))[0] != "property" or evidence_of(raw) == "unverified":
                    continue
                sides: list[tuple[tuple[str, ...], list[Any]]] = []
                if (name, role) in STATE_PHRASES and not (role == "port_state" and (platform, kind) in oper):
                    bad, good = STATE_PHRASES[(name, role)]
                    sides = [(bad, raw.get("bad_values") or []), (good, raw.get("good_values") or [])]
                elif role in RESULT_ROLES and isinstance(raw.get("values"), dict):
                    sides = [(RESULT_PHRASES[group], held) for group, held in raw["values"].items()
                             if group in RESULT_PHRASES and isinstance(held, list)]
                stored = (written or {}).get(f"{platform}/{kind}/{key}") or []
                if any(one[:1] in "{[" for one in stored):
                    continue  # a JSON record holds no state value of its own
                for phrases, held in sides:
                    values = [value for one in held if isinstance(one, str) and (value := _plain_value(one))]
                    for value in values:
                        add(value, platform, kind, key, value, "pilot " + part["_file"])
                    for phrase in phrases if len(values) == 1 else ():
                        add(phrase, platform, kind, key, values[0], "pilot " + part["_file"])
                if sides and len(stored) <= MAX_STATE_VALUES:
                    # every value NG writes is read as itself, so a value no word names is still decided
                    for value in stored:
                        add(value, platform, kind, key, value, "values on .40")
    return list(out.values())


def _plain_value(said: str) -> str | None:
    """A value as NG writes it: a note in brackets dropped; a pattern ('Warning|Critical', 'Enabled/OK') is none."""
    value = _text(re.sub(r"\s*\([^)]*\)\s*$", "", said))
    return value if value and not re.search(r"[|/]| or ", value) else None


def merged_state_words(directory: Path, generated: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """The hand-kept state words, then the generated ones a hand-kept word does not already name."""
    path = directory / "state-words.json"
    kept = [row for row in (json.loads(path.read_text(encoding="utf-8")) if path.is_file() else [])
            if not str(row.get("source") or "").startswith("pilot ")]
    named = {(row["phrase"].casefold(), row["grain"]["platform"], row["grain"]["kind"], row["property"])
             for row in kept}
    return kept + [row for row in generated if (row["phrase"].casefold(), row["grain"]["platform"],
                                                 row["grain"]["kind"], row["property"]) not in named]


def write(directory: Path, name: str, rows: list[dict[str, Any]]) -> int:
    # one entry per line keeps a diff readable
    text = "[\n" + ",\n".join(json.dumps(row, ensure_ascii=False, separators=(",", ":")) for row in rows) + "\n]\n"
    (directory / name).write_text(text, encoding="utf-8")
    return len(text.encode("utf-8"))


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("pilot", type=Path, help="the pilot folder with <group>/<concept>.json")
    parser.add_argument("--catalog", type=Path, default=CATALOG, help="catalog directory (default: this tree's)")
    parser.add_argument("--health-evidence", type=Path, default=None,
                        help="SELECT results of NG's health status on .40 (default: <pilot>/health-evidence.json)")
    args = parser.parse_args(argv)
    concepts, bindings, gaps = build(args.pilot)
    found = args.health_evidence or args.pilot / "health-evidence.json"
    evidence = json.loads(found.read_text(encoding="utf-8")) if found.is_file() else None
    gaps, dropped = clean_gaps(gaps, evidence)
    print(f"not_collected gaps left out where NG's health status mentions it or .40 has no object: {dropped}")
    for name, rows in (("concepts.json", concepts), ("bindings.json", bindings), ("gaps.json", gaps)):
        size = write(args.catalog, name, rows)
        print(f"{name}: {len(rows)} entries, {size} bytes")
    values = args.pilot / "state-values.json"
    written = json.loads(values.read_text(encoding="utf-8")).get("values") if values.is_file() else None
    words = merged_state_words(args.catalog, state_words(args.pilot, written))
    (args.catalog / "state-words.json").write_text(json.dumps(words, ensure_ascii=False, indent=1) + "\n",
                                                   encoding="utf-8")
    print(f"state-words.json: {len(words)} entries ({sum(1 for one in words if one['source'].startswith('pilot '))} "
          "from the pilot)")
    used = [one for one in bindings if one["evidence"] != "unverified"]
    print(f"bindings with evidence: {len(used)}; unit fixes: {sum(1 for one in used if one.get('unit_fix'))}; "
          f"do not use: {sum(1 for one in bindings if one.get('do_not_use'))}; "
          f"invalid values: {sum(1 for one in bindings if one.get('invalid_values'))}")
    print("sign with: tools/build_catalog.py")
    return 0


if __name__ == "__main__":
    sys.exit(main())
