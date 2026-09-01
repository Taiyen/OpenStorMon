# Nutanix API volani podle deployment typu

## Prehled sbiranych dat

| Entita | element_old | element | central | central_v4 | Poznamka |
|--------|:-----------:|:-------:|:-------:|:----------:|----------|
| cluster | v1 | v2 | v3 | v4 | |
| host | v1 | v2 | v3 | v4 | |
| vm | v1 | v1 | v3 | v4 | |
| disk | v1 | v2 | v2 | v4 | |
| container | v1 | v1 | v1 | v4 | |
| pool | v1 | v1 | v1 | v4 (z cluster stats) | odvozeno z cluster v4 stats, 0 API volani |
| vdisk | v1 | v2 | v2 | v4 (VM sub-resource) | v4 cte pres `/vms/{uuid}/disks`, stejna data |
| volume_group | — | — | — | v4 | pouze v4 |
| vm_disk | — | — | — | v4 | pouze v4, per-VM disk perf |
| health | v1 | v1 | v1 | v4 (z kontextu) | odvozeno z host/cluster/alerts dat v4 |
| health_check | v1 | v2 | v2 | v4 (alerts) | v4 alerts nahrazuji NCC checks |
| events | v1 | v2 | v2 | v4 (fallback v2) | v4: `prism/v4.0.a2/config/events` |
| alerts | — | v2 | v2 | v4 (fallback v2) | v4: `prism/v4.0.a2/config/alerts` |

Vsechny entity jsou sbirane ve vsech deployment typech. Kde v4 endpoint neexistuje, pouziva se starsi verze API (v1/v2). Kde v4 cte z jineho endpointu (vdisk -> VM disks), ziskavame stejna nebo lepsi data.

---

## Detailni endpointy

### Clusters

**Config:**

| Verze | Metoda | Endpoint | Strankovani |
|-------|--------|----------|-------------|
| v1/v2 | GET | `/PrismGateway/services/rest/v1/clusters/` | Ne |
| v3 | POST | `/api/nutanix/v3/clusters/list` | Ne |
| v4 | GET | `/api/clustermgmt/v4.0/config/clusters` | Ano (`$limit`, `$page`) |

**Perf:**

| Verze | Endpoint | Batch |
|-------|----------|-------|
| v1 | `GET .../v1/clusters/{uuid}/stats/` | 2x (storage + SSD) |
| v4 | `GET /api/clustermgmt/v4.0/stats/clusters/{uuid}` | 1x |

### Hosts

**Config:**

| Verze | Metoda | Endpoint | Strankovani |
|-------|--------|----------|-------------|
| v1/v2 | GET | `.../v1/hosts/` | Ne |
| v3 | POST | `/api/nutanix/v3/hosts/list` | Ne |
| v4 | GET | `/api/clustermgmt/v4.0/config/hosts` | Ano |

**Perf:**

| Verze | Endpoint | Batch |
|-------|----------|-------|
| v1 | `GET .../v1/hosts/{uuid}/stats/` | 1x |
| v4 | `GET /api/clustermgmt/v4.0/stats/clusters/{cl_uuid}/hosts/{uuid}` | 1x |

### VMs

**Config:**

| Verze | Metoda | Endpoint | Strankovani |
|-------|--------|----------|-------------|
| v1 | GET | `.../v1/vms/?projection=BASIC_INFO` | Ano (`count`, `page`) |
| v3 | POST | `/api/nutanix/v3/vms/list` | Ano (`offset`, `length`) |
| v4 | GET | `/api/vmm/v4.0/ahv/config/vms` | Ano (`$limit`, `$page`) |

**Perf (async — 3 batche pro v1/v3, 1 batch pro v4):**

| Verze | Endpoint |
|-------|----------|
| v1 | `GET .../v1/vms/{uuid}/stats/` |
| v4 | `GET /api/vmm/v4.0/ahv/stats/vms/{uuid}` |

Metriky v1/v3 (3 batche):

1. `controller_read_io_bandwidth_kBps`, `hypervisor_cpu_usage_ppm`, `controller_write_io_bandwidth_kBps`, `controller_io_bandwidth_kBps`
2. `controller_avg_write_io_latency_usecs`, `controller_avg_read_io_latency_usecs`, `controller_avg_io_latency_usecs`, `memory_usage_ppm`, `guest.memory_usage_bytes`
3. `controller_num_read_io`, `controller_num_write_io`, `controller_num_io`, `hypervisor_num_transmitted_bytes`, `hypervisor_num_received_bytes`

### Disks

**Config:**

| Verze | Endpoint | Strankovani |
|-------|----------|-------------|
| v1 | `GET .../v1/disks/` | Ano |
| v2 | `GET .../v2.0/disks/` | Ano |
| v4 | `GET /api/clustermgmt/v4.0/config/disks` | Ano |

**Perf:**

| Verze | Endpoint | Batch |
|-------|----------|-------|
| v1/v2 | `GET .../v1/disks/{uuid}/stats/` | 2x |
| v4 | `GET /api/clustermgmt/v4.0/stats/disks/{uuid}` | 1x |

### Containers

**Config:**

| Verze | Endpoint | Strankovani |
|-------|----------|-------------|
| v1 | `GET .../v1/containers/?projection=BASIC_INFO` | Ne |
| v2 | `GET .../v2.0/storage_containers/?projection=BASIC_INFO` | Ne |
| v4 | `GET /api/clustermgmt/v4.0/config/storage-containers` | Ano |

**Perf:**

| Verze | Endpoint | Batch |
|-------|----------|-------|
| v1 | `GET .../v1/containers/{uuid}/stats/` | 2x |
| v4 | `GET /api/clustermgmt/v4.0/stats/storage-containers/{uuid}` | 1x |

### Pools

**v1 (element_old, element, central):**

| Endpoint | Strankovani |
|----------|-------------|
| `GET .../v1/storage_pools/` | Ne |
| **Perf:** `GET .../v1/storage_pools/{uuid}/stats/` | 2 batche |

**v4 (central_v4) — odvozeno z cluster stats (0 API volani):**

V4 endpoint pro storage pools neexistuje. Pool entity i perf se odvozuji z cluster v4 stats endpointu (`clustermgmt/v4.0/stats/clusters/{uuid}`). Synteticky pool UUID se generuje deterministicky z cluster UUID. IO metriky (IOPS, bandwidth, latency) se kopiruji z cluster time-series.

### Vdisks

**v1/v2 (element_old, element, central) — standalone endpoint:**

| Verze | Endpoint | Strankovani |
|-------|----------|-------------|
| v1 | `GET .../v1/virtual_disks/?projection=BASIC_INFO` | Ano |
| v2 | `GET .../v2.0/virtual_disks/?projection=BASIC_INFO` | Ano |

**Perf (async):** `GET .../v1(v2)/virtual_disks/{uuid}/stats/` — 2 batche

**v4 (central_v4) — VM sub-resource (stejna data, jiny endpoint):**

| Typ | Endpoint |
|-----|----------|
| Config | `GET /api/vmm/v4.0/ahv/config/vms/{vm_uuid}/disks` |
| Perf | `GET /api/vmm/v4.0/ahv/stats/vms/{vm_uuid}/disks/{disk_uuid}` |

V4 nema standalone `/virtual_disks/` endpoint. Vdisk data se ziskavaji jako pod-resource VM. Vysledna conf i perf data jsou ekvivalentni, v4 navic poskytuje read/write latency a SSD usage metriky.

### Volume Groups (jen v4)

| Endpoint | Strankovani |
|----------|-------------|
| `GET /api/volumes/v4.0/config/volume-groups` | Ano |
| **Perf:** `GET /api/volumes/v4.0/stats/volume-groups/{uuid}` | 1x |

### VM Disks (jen v4)

Per-VM disk konfigurace a performance. Sbirano spolecne s vdisk procesorem.

| Typ | Endpoint |
|-----|----------|
| Config | `GET /api/vmm/v4.0/ahv/config/vms/{vm_uuid}/disks` |
| Perf | `GET /api/vmm/v4.0/ahv/stats/vms/{vm_uuid}/disks/{disk_uuid}` |

### Health

| Volani | Verze | Endpoint |
|--------|-------|----------|
| Summary | v1 | `GET .../v1/ncc/run_summary/` |
| VM health | v1 | `GET .../v1/vms/?projection=health` |
| Host health | v1 | `GET .../v1/hosts/?projection=health` |
| Cluster health | v1 | `GET .../v1/clusters/?projection=health` |
| Health checks | v1/v2 | `GET .../v1(v2)/health_checks/{check_id}` |

Pro element_old/element/central se pouziva v1/v2 NCC API. Pro central_v4 se health odvozuje z kontextovych dat (host node_status/acropolis_state, cluster conf, v4 alerts) bez primych API volani na health endpointy.

### Events & Alerts

| Typ | element_old | element/central | central_v4 |
|-----|------------|----------------|------------|
| Events | `GET .../v1/events/` | `GET .../v2.0/events/` | `GET /api/prism/v4.0.a2/config/events` (fallback v2) |
| Alerts | (nepodporovano v1) | `GET .../v2.0/alerts/` | `GET /api/prism/v4.0.a2/config/alerts` (fallback v2) |

central_v4 pouziva v4 endpoint z `prism` namespace. Pokud v4 selze nebo vrati prazdnou odpoved, automaticky se pouzije v2 fallback.

---

## Klicove rozdily v4

| Oblast | v1/v2/v3 | v4 |
|--------|----------|-----|
| Base path | `/PrismGateway/services/rest/` | `/api/{service}/v4.0/` |
| UUID pole | `uuid` (v1/v2), `metadata.uuid` (v3) | `extId` |
| Timestamps | Unix us | ISO 8601 (`2026-01-15T12:31:00Z`) |
| Strankovani | `count` + `page` (1-based) | `$limit` + `$page` (0-based, max 100) |
| Perf batche | 2-3 per entita | 1 (vse najednou) |
| Nove entity | — | volume_group, vm_disk |

## Kde v4 nema primy endpoint (jiny zdroj dat)

| Entita | Pouzita verze | Duvod |
|--------|---------------|-------|
| pool | v4 (z cluster stats) | Odvozeno z cluster v4 stats, 0 API volani |
| health | v4 (z kontextu) | Odvozeno z host/cluster conf + v4 alerts, bez API volani |
| health_check | v4 (alerts) | V4 alerts nahrazuji NCC health checks |
| events | v4 (fallback v2) | V4: `prism/v4.0.a2/config/events`, fallback na v2 |
| alerts | v4 (fallback v2) | V4: `prism/v4.0.a2/config/alerts`, fallback na v2 |

## Kde v4 cte odjinud (jiny endpoint, stejna data)

| Entita | Stary endpoint | V4 endpoint | Poznamka |
|--------|---------------|-------------|----------|
| vdisk | `GET /virtual_disks/` | `GET /vms/{uuid}/disks` | Pod-resource VM, stejna + extra data |
