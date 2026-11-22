# Third-party notices

OpenStorMon is a modified work based on XorMon. It also consumes or is deployed
with independent third-party software. This document is informational and does
not replace the license texts delivered with those components.

## XorMon upstream

The XorMon-derived source is licensed under GNU GPL version 3 or later. The
complete GPL text in `LICENSE`, source file headers, and the upstream statement
in `COPYRIGHT` are retained. XorMon and Xorux names and marks belong to their
respective owner(s).

## JavaScript and Node.js dependencies

Backend and frontend dependencies keep their individual licenses. Release
automation generates an SPDX SBOM and exports the frontend license report. The
repository lock files are authoritative for exact dependency versions.

Some inherited components have terms different from GPL, including packages
under MIT, Apache-2.0, BSD-family, ISC, CDDL, AGPL or project-specific terms.
Redistribution must preserve their applicable notices and source obligations.

## Device SDKs, MIBs and agents

Vendor SDKs, MIB files, protocol definitions and agent binaries present in the
upstream runtime may carry vendor-specific terms. They are not relicensed by
OpenStorMon. Review their embedded notices before redistributing a runtime
image outside the intended organization.

## Official XorMon runtime base

The OpenStorMon container is assembled from the official XorMon 2.3.21 runtime
plus rebuilt OpenStorMon backend and frontend trees. The base image may include
operating-system and package-manager components under their own licenses.

## TimescaleDB companion image

`timescale/timescaledb:2.29.2-pg16` is a separate image and is not renamed or
relicensed. It retains the original Timescale/PostgreSQL copyright, license and
notice files. Deployment uses the community feature set expected by the
inherited XorMon runtime. Consult the image and upstream project for the exact
terms that apply to the selected version.

## 2.4.30 runtime review

The official Docker Hub digest and the SourceForge archive are separately
identified in UPSTREAM.yml. OpenStorMon does not grant additional rights in
vendor SDKs, MIBs, external agents, Java or vendor firmware utilities.
The official runtime SBOM identifies the inherited package inventory. Several
dependencies carry per-component terms and the runtime assembly procedure
must be followed separately from application source obligations. Review open
GitHub Issue #1 before distributing an image beyond the review environment.
