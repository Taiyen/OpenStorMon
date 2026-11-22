# NG metadata baseline, last rewrite

Rewritten 2026-09-28T22:36:04+00:00: 4269 finding(s) before, 3218 now. Every current row is in `findings.csv`; the run's gate.md lists every changed row.

Not checked: views, view_occurrences (the graph extractor is not ported); the verdict rests on the definitions and table columns only.

## Accepted difference

| problem | role | new | gone | not checked |
|---|---|---|---|---|
| missing_definition | blocks | 1 | 3 | 2 |
| unknown_unit | blocks | 0 | 1 | 0 |
| wrong_kind | blocks | 4 | 0 | 0 |
| unpublished_definition | blocks | 0 | 1 | 0 |
| stale_client_listing | reported | 0 | 87 | 0 |
| missing_enum_values | blocks | 0 | 1 | 0 |
| label_conflict | reported | 89 | 32 | 0 |
| ambiguous_label | reported | 0 | 940 | 0 |
| undeclared_derivation | reported | 0 | 64 | 0 |
| extraction_error | blocks | 0 | 1 | 13 |

## New findings that block, accepted (5)

- missing_definition `cloud/azure/account` `container_count`: stored column (float4), no definition in cloud/azure/account
- wrong_kind `lan/fortiswitch/device` `crc_errors`: defined on device; stored on physical; a graph of device reads the child
- wrong_kind `lan/fortiswitch/device` `power_usage`: defined on device; stored on physical; a graph of device reads the child
- wrong_kind `lan/fortiswitch/device` `utilization_in`: defined on device; stored on physical; a graph of device reads the child
- wrong_kind `lan/fortiswitch/device` `utilization_out`: defined on device; stored on physical; a graph of device reads the child

## Why

The gate now reads NG's own build (server-nest/dist) with `tools/read-ng-definitions.js`, in place of
the eight extractor scripts that stayed on the old machine. Nothing of NG is copied into the gate.
The graph stage (which page draws which metric) has no replacement yet, so it is not checked.

**(a) Caused by the new reader or the changed inputs, not by NG**

- 87 stale_client_listing gone: the gate no longer reads the old client CSV listing.
- 15 graph-stage rows not checked (13 views_unproved, 2 drawn_without_definition).
- 1 stale_extractor_class gone: the old extractor listed a class NG does not have (Gpu).
- 89 label_conflict new, 32 gone: the reader sees the class trees as NG builds them at run time
  (shared overview blocks, filtered chassis graphs) and does not read capacity-table captions.
- A kind's second table (metrics_<platform>_<kind>_1) counts as that kind's storage, as NG's
  PerformanceBuilder reads it. Without that, the columns kept there would look missing.

**(c) Gone because NG states it now**

- 940 ambiguous_label: NG's metrics answer carries long_label. Only metrics with the same label and
  the same long label stay ambiguous (306).
- 64 undeclared_derivation: the answer carries derived_from for every `_max` companion.
- 1 missing_enum_values (format): a property can state its allowed values.
- 3 missing_definition on tape/ibmts4500/drive (drive_cartridge_name, drive_operation,
  utilization_percent): NG withholds them and says why.

**(b) Real NG problems, kept in the baseline so the gate warns only about new ones**

- lan/fortiswitch/device: NG lists crc_errors, power_usage, utilization_in and utilization_out as
  switch metrics, but they are stored on the physical ports (4 wrong_kind).
- cloud/azure/account: the stored column is container_count, while the definition is
  blob_container_count, which has no column. The old gate reported this under other names.

