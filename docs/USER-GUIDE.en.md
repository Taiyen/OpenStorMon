# OpenStorMon user guide

This guide uses OpenStorMon `2.3.21-osm.1` as its baseline. Menus vary with access, enabled features and monitored devices. Some compatibility identifiers retain the name XorMon.

## 1. Sign in

Open the approved URL, typically `https://<host>:8443/`. Sign in with credentials issued by your administrator, change the initial password and verify your email and time zone. Check the version and independent-edition notice under **Help → About** and **Help → License**. Use the approved DNS name and trusted certificate for production.

## 2. Navigate

| Section | Purpose |
| --- | --- |
| Storage, SAN, Server | Browse capacity, performance and health by device, group or hardware type |
| Dashboard | View or build monitoring dashboards |
| Settings → Configuration | Devices, groups, dashboards, aliases, proxies, applications and users |
| Settings → Tools | Alerting, Change Tracker, CMDB, Exporter, Reporter, Tags, Topology and Public API |
| Settings → Help | Documentation, License, Logs, Support, About and Self Monitoring |
| Profile menu | Profile, API Keys and logout |

Operations staff upgrade the container using the [runbook](OPERATIONS-RUNBOOK.en.md). Use the published container procedure for version changes.

## 3. Add a device

1. Create a dedicated collection account with read-only or vendor-specified minimum access.
2. Under **Settings → Configuration → Device**, choose Storage, Server, Database, Container, Cloud, Network, Backup or Tape.
3. Select the vendor and enter the management address, connection method and credentials. Requirements vary by collector.
4. Save and inspect the connection and first collection attempt. Store approved SSH private keys under `ssh-keys/` with restricted permissions and compatible ownership, normally `1001:1001`.
5. After a complete collection cycle, verify the device name, time, capacity, performance and health. Assign a group, aliases, tags and dashboards as needed.

Start with representative devices and expand in batches once connection, data quality and capacity are understood. For Hitachi VSP in 2.4, see the [collection guide](../deployment/HITACHI-VSP.md).

## 4. View and organize data

Use Devices, Groups and HW Types views. Check the newest sample time before interpreting graphs. Put actionable metrics on dashboards and use Custom Group, Alias, Grouping and Tags for site or ownership conventions. Search finds known devices and objects.

## 5. Alerts, reports and exports

- **Alerting**. Test rule scope, trigger, delivery, acknowledgment and recovery in a controlled environment. Record the owner, severity, on-call steps and disable criteria before enabling a production rule.
- **Reporter and Exporter**. Check time ranges, time zone, columns and access. Store exported equipment names and capacity data under the appropriate classification.
- **Change Tracker, CMDB and Topology**. Compare the displayed changes and relationships with known systems and topology before acceptance.

## 6. Users, ACLs and API keys

Maintain users in **Settings → Configuration → Users**. Test access with real administrator, operator and read-only roles. Manage API keys under **Profile → API Keys** and use **Settings → Tools → Public API** for reference. Record purpose, owner, expiry, storage and revocation. Validate missing, invalid and expired keys and unauthorized queries. The expected unauthenticated response is HTTP 401.

## 7. Troubleshooting

- **No samples**. Check network access from the OpenStorMon host, DNS, time, firewall, proxy, collection credentials, protocol and device-side limits. Check application and container logs after a full collection cycle.
- **HTTP 401 or a missing device**. Check login, session, API key and ACLs using the affected account. Confirm roles and groups before changing privileges.
- **Invalid license, HTTP 402 or wrong identity**. Preserve the screen, time and logs. Ask operations to check the image tag and `OPENSTORMON_DISTRIBUTION=independent`. Follow the operating procedure for changes to license or database data.
- **Application or database trouble**. Record time, user, action, device, URL, error and screenshot for operations.

## 8. Handling sensitive data

Keep passwords, private keys and API keys out of tickets, email, chat and screenshots. Avoid storing shared admin credentials in browsers. Use approved destinations for monitoring data, reports, SBOMs and release assets. Report suspected privilege errors, exposures or unfamiliar administrator accounts through the security process.
