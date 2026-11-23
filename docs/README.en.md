# OpenStorMon documentation

OpenStorMon is an independently maintained XorMon derivative. The current private prerelease is `v2.3.21-osm.1`. The 2.4.30 candidate is reviewed in PR #3.

| Task | Document |
| --- | --- |
| Understand release engineering evidence for 2.3.21 | [Release verification record](RELEASE-ACCEPTANCE-2.3.21-osm.1.en.md) |
| Install or verify the 2.4.30 candidate | [Docker Compose deployment](../deployment/README-DEPLOYMENT.en.md) |
| Upgrade or roll back from 2.3.21 | [Upgrade and rollback](upgrade/2.4/UPGRADE-ROLLBACK.en.md) |
| Choose a Hitachi collector | [Hitachi VSP collection methods](../deployment/HITACHI-VSP.md) |
| Accept a deployment at your site | [Enterprise acceptance checklist](ENTERPRISE-ACCEPTANCE-CHECKLIST.en.md) |
| Use the interface | [User guide](USER-GUIDE.en.md) |
| Operate an installation | [Operations runbook](OPERATIONS-RUNBOOK.en.md) |

For the 2.3.21 prerelease, download both images, the bundle, SBOMs, provenance, verification report and checksums from the same private release. Verify SHA-256 before transfer and again at the recipient, then install and complete site acceptance. Keep backup, acceptance evidence and live application data in the authorized enterprise systems.

The `v2.3.21-osm.1` tag records the published state. Later documentation stays versioned through Git branches and subsequent releases.

See the [bilingual document index](DOCUMENTATION-LANGUAGES.md) for all project-maintained guides, evidence and upgrade records.
