import { Interval, TableGenerator } from "@xormon/service/metrics/TableGenerator";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";
import { MigrationInterface, QueryRunner } from "typeorm";

// NetFlow/IPFIX/sFlow ingestion: aggregate hypertables backing
// ManageEngine-NetFlow-Analyzer-style reports: top talkers (Source/
// Destination), conversations and per-interface bandwidth. Computed by
// netflow-collector from its in-memory flow buffer at each flush; individual
// flows are not stored.
//
// Also covers everything else needed for the NetFlow menu's Flow Count/
// Bandwidth/Throughput/Protocol/Application/QoS tabs (originally several
// separate migrations, squashed into this one — no installations with
// netflow data exist yet, so there's nothing to preserve by keeping them
// apart): the 'netflow' hw_type and fixed synthetic item_ids for Protocol
// groups, Application's ~50-service catalog + 4 fallback buckets, and
// QoS's ~20-DSCP catalog + 1 fallback bucket (see entity/metrics/netflow/
// netflowApplicationCatalog.ts / netflowQosCatalog.ts) as real
// object_items rows. Required not just for ACL, but because
// PerformanceBuilder.init() resolves every item_id's hw_type/subsystem
// (and thus which metrics_<hwtype>_<subsystem> table to query) via a
// lookup against object_items; with no row there, it finds zero items and
// returns no data at all, for every user including admins.
//
// Flow Count/Throughput/Bandwidth are stacked per NetFlow exporter instead
// of one fixed fleet-wide sum: the collector registers one object_items
// row per exporter per subsystem (netflow_exp_<ip>_totals /
// netflow_exp_<ip>_bandwidth, hw_type 'netflow') the first time it sees
// the exporter (netflow-collector/main.ts ensureExporterItems), so those
// rows are created at runtime, not here.
// metrics_netflow_totals/metrics_netflow_bandwidth/metrics_netflow_protocol/
// metrics_netflow_application/metrics_netflow_qos themselves need no DDL
// here — they're generic-schema (createSchema()) entities that
// MetricsTableService creates automatically on backend startup (see
// entity/metrics/netflow/*.entity.ts).
//
// netflow_agg_conversations/_talkers/_interfaces are plain source tables
// (no postfix, `time` column, like every TableGenerator-created metrics
// table) with continuous aggregates _5m/_20m/_1h/_6h/_1d built from
// TableGenerator's own interval definitions, so PerformanceBuilder's
// getInterval()/getTableByInterval() and the global retention settings
// apply to them unchanged. Hand-written since TableGenerator's pipeline is
// hardwired to group by (bucket, item_id) — these group by their own
// dimension columns instead. Read by the timeseries API
// (TimeseriesRequestDTO.custom.netflow, see NetflowTimeseries.ts).
//
// conversations/talkers hold flows deduplicated across
// exporters (netflow-collector dedupAcrossExporters()), so they have no
// exporter_ip — after dedup it would only name the arbitrary winner.
// netflow_agg_interfaces keeps it: if_index only means something per device.
//
// up() starts by dropping every object this migration creates (in any of
// its previous shapes), so it can be re-run over an older netflow schema.
export class Netflow1789200000000 implements MigrationInterface {
  name = 'Netflow1789200000000'

  // Source tables written by netflow-collector each flush, each rolled up
  // into the same continuous aggregate levels (see createAggregateSource()).
  // `dimensions` = the PRIMARY KEY columns besides time = the GROUP BY of
  // every aggregate level. Optional `levels`/`retention` limit the aggregate
  // levels and override their retention (default: all TableGenerator
  // intervals with their own retention), `indexes` adds a (column, bucket)
  // index to every level.
  private static readonly AGGREGATE_SOURCES: { table: string; dimensions: string; columns: string; levels?: string[]; retention?: string; indexes?: string[]; }[] = [
    {
      // Conversation shows only last day (_5m) and last week (_20m, _1h) —
      // its key space is large, so only a week of data is kept
      table: 'netflow_agg_conversations',
      levels: ['5m', '20m', '1h'],
      retention: '7 days',
      // per-IP lookups in either direction (addNetflowTab: src_ip OR dst_ip)
      indexes: ['src_ip', 'dst_ip'],
      dimensions: 'src_ip, dst_ip, protocol, service_port',
      columns: `
        src_ip       INET NOT NULL,
        dst_ip       INET NOT NULL,
        protocol     SMALLINT NOT NULL DEFAULT 0, -- 0 = unknown/not decoded
        service_port INTEGER NOT NULL DEFAULT 0,  -- 0 = no port info (e.g. ICMP)`,
    },
    {
      table: 'netflow_agg_talkers',
      dimensions: 'host_ip, role',
      // per-IP lookups: NetflowInterceptor's has-data check of a device page
      indexes: ['host_ip'],
      columns: `
        host_ip      INET NOT NULL,
        role         VARCHAR(3) NOT NULL, -- 'src' | 'dst'`,
    },
    {
      table: 'netflow_agg_interfaces',
      dimensions: 'exporter_ip, if_index, direction',
      columns: `
        exporter_ip  INET NOT NULL,
        if_index     INTEGER NOT NULL,
        direction    VARCHAR(3) NOT NULL, -- 'in' | 'out'`,
    },
  ];

  // Everything this migration creates now or created in a previous version,
  // coarsest aggregate first.
  private static readonly DROP_OBJECTS = [
    ...Netflow1789200000000.AGGREGATE_SOURCES.flatMap(({ table }) =>
      ['1d', '6h', '1h', '20m', '5m'].map(label => `${table}_${label}`).concat(table)),
    // raw flow archive of earlier versions, no longer collected
    'netflow_flows',
  ];

  private static readonly RECREATED_PERF_TABLES = [
    'metrics_netflow_totals', 'metrics_netflow_protocol', 'metrics_netflow_application', 'metrics_netflow_qos',
  ];

  private static readonly PROTOCOL_GROUP_IDS = ['netflow_fleet_tcp', 'netflow_fleet_udp', 'netflow_fleet_icmp', 'netflow_fleet_other'];

  // Mirrors entity/metrics/netflow/netflowQosCatalog.ts — same inline
  // id+label copy rationale as APPLICATION_ITEMS below.
  private static readonly QOS_ITEMS: [string, string][] = [
    ['netflow_qos_cs0', 'CS0 (Best Effort)'], ['netflow_qos_cs1', 'CS1'],
    ['netflow_qos_af11', 'AF11'], ['netflow_qos_af12', 'AF12'], ['netflow_qos_af13', 'AF13'],
    ['netflow_qos_cs2', 'CS2'], ['netflow_qos_af21', 'AF21'], ['netflow_qos_af22', 'AF22'], ['netflow_qos_af23', 'AF23'],
    ['netflow_qos_cs3', 'CS3'], ['netflow_qos_af31', 'AF31'], ['netflow_qos_af32', 'AF32'], ['netflow_qos_af33', 'AF33'],
    ['netflow_qos_cs4', 'CS4'], ['netflow_qos_af41', 'AF41'], ['netflow_qos_af42', 'AF42'], ['netflow_qos_af43', 'AF43'],
    ['netflow_qos_cs5', 'CS5'], ['netflow_qos_ef', 'EF'], ['netflow_qos_cs6', 'CS6'], ['netflow_qos_cs7', 'CS7'],
    ['netflow_qos_other', 'Other'],
  ];

  // Mirrors entity/metrics/netflow/netflowApplicationCatalog.ts — kept as
  // its own inline id+label copy here rather than importing it, matching
  // every other migration in this codebase (migrations never import
  // application code, so they stay stable/self-contained regardless of
  // later source changes).
  private static readonly APPLICATION_ITEMS: [string, string][] = [
    ['netflow_app_http', 'HTTP'], ['netflow_app_https', 'HTTPS'], ['netflow_app_http_alt', 'HTTP-Alt'],
    ['netflow_app_quic', 'QUIC'], ['netflow_app_http_proxy', 'HTTP-Proxy'],
    ['netflow_app_dns_tcp', 'DNS-TCP'], ['netflow_app_dns', 'DNS'],
    ['netflow_app_ldap', 'LDAP'], ['netflow_app_ldaps', 'LDAPS'],
    ['netflow_app_kerberos_tcp', 'Kerberos'], ['netflow_app_kerberos_udp', 'Kerberos'],
    ['netflow_app_ldap_gc', 'LDAP-GC'], ['netflow_app_kerberos_pwd', 'Kerberos-Password'], ['netflow_app_radius', 'RADIUS'],
    ['netflow_app_smb', 'SMB'], ['netflow_app_netbios_ssn', 'NetBIOS-SSN'], ['netflow_app_netbios_ns', 'NetBIOS-NS'],
    ['netflow_app_nfs', 'NFS'], ['netflow_app_ftp', 'FTP'], ['netflow_app_ftp_data', 'FTP-Data'],
    ['netflow_app_ssh', 'SSH'], ['netflow_app_rdp', 'RDP'], ['netflow_app_vnc', 'VNC'],
    ['netflow_app_winrm', 'WinRM'], ['netflow_app_winrm_ssl', 'WinRM-SSL'], ['netflow_app_telnet', 'Telnet'],
    ['netflow_app_smtp', 'SMTP'], ['netflow_app_smtp_submission', 'SMTP-Submission'], ['netflow_app_smtps', 'SMTPS'],
    ['netflow_app_pop3', 'POP3'], ['netflow_app_pop3s', 'POP3S'], ['netflow_app_imap', 'IMAP'], ['netflow_app_imaps', 'IMAPS'],
    ['netflow_app_mssql', 'MSSQL'], ['netflow_app_mysql', 'MySQL'], ['netflow_app_postgresql', 'PostgreSQL'],
    ['netflow_app_oracle', 'Oracle'], ['netflow_app_mongodb', 'MongoDB'], ['netflow_app_redis', 'Redis'],
    ['netflow_app_snmp', 'SNMP'], ['netflow_app_snmp_trap', 'SNMP-Trap'], ['netflow_app_syslog', 'Syslog'],
    ['netflow_app_ntp', 'NTP'], ['netflow_app_dhcp_server', 'DHCP-Server'], ['netflow_app_dhcp_client', 'DHCP-Client'],
    ['netflow_app_tftp', 'TFTP'], ['netflow_app_k8s_api', 'Kubernetes-API'],
    ['netflow_app_ipsec_ike', 'IPsec-IKE'], ['netflow_app_ipsec_natt', 'IPsec-NAT-T'],
    ['netflow_app_openvpn', 'OpenVPN'], ['netflow_app_wireguard', 'WireGuard'], ['netflow_app_sip', 'SIP'],
    ['netflow_app_other_tcp', 'Other/TCP'], ['netflow_app_other_udp', 'Other/UDP'],
    ['netflow_app_other_icmp', 'Other/ICMP'], ['netflow_app_other', 'Other'],
  ];

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE SCHEMA IF NOT EXISTS metrics;`);

    for (const name of Netflow1789200000000.DROP_OBJECTS) {
      await this.dropIfExists(queryRunner, name);
    }

    // createSchema() perf tables that gained rate columns (bits_per_sec /
    // packets_per_sec / flows_per_sec) — TableGenerator only creates missing tables, so drop
    // them and let it recreate them on backend startup
    for (const table of Netflow1789200000000.RECREATED_PERF_TABLES) {
      await DatabaseHelper.deletePerfTable(table, queryRunner);
    }

    for (const source of Netflow1789200000000.AGGREGATE_SOURCES) {
      await this.createAggregateSource(queryRunner, source);
    }

    // The aggregate sources get their retention from TableGenerator's
    // intervals (createAggregateSource()).

    // --- Protocol/Application/QoS: fixed synthetic object_items ---
    // (Flow Count/Bandwidth/Throughput's per-exporter items are created at
    // runtime — see the class comment above.)
    await queryRunner.query(`
      INSERT INTO classes (class, label, class_order)
      VALUES('lan', 'LAN', 4)
      ON CONFLICT (class) DO NOTHING;
      INSERT INTO hw_types (hw_type, label, class)
      VALUES ('netflow', 'NetFlow', 'lan')
      ON CONFLICT (hw_type) DO NOTHING;
    `);

    const protocolLabels: Record<string, string> = {
      netflow_fleet_tcp: 'TCP',
      netflow_fleet_udp: 'UDP',
      netflow_fleet_icmp: 'ICMP',
      netflow_fleet_other: 'Other',
    };
    for (const itemId of Netflow1789200000000.PROTOCOL_GROUP_IDS) {
      await queryRunner.query(
        `INSERT INTO object_items (item_id, label, object_id, hw_type, subsystem)
         VALUES ($1, $2, $1, 'netflow', 'protocol')
         ON CONFLICT (item_id) DO NOTHING`,
        [itemId, protocolLabels[itemId]]
      );
    }

    for (const [itemId, label] of Netflow1789200000000.APPLICATION_ITEMS) {
      await queryRunner.query(
        `INSERT INTO object_items (item_id, label, object_id, hw_type, subsystem)
         VALUES ($1, $2, $1, 'netflow', 'application')
         ON CONFLICT (item_id) DO NOTHING`,
        [itemId, label]
      );
    }

    for (const [itemId, label] of Netflow1789200000000.QOS_ITEMS) {
      await queryRunner.query(
        `INSERT INTO object_items (item_id, label, object_id, hw_type, subsystem)
         VALUES ($1, $2, $1, 'netflow', 'qos')
         ON CONFLICT (item_id) DO NOTHING`,
        [itemId, label]
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DELETE FROM object_items WHERE item_id = ANY ($1) OR item_id LIKE 'netflow\\_exp\\_%'`,
      [[
        ...Netflow1789200000000.PROTOCOL_GROUP_IDS,
        ...Netflow1789200000000.APPLICATION_ITEMS.map(([id]) => id),
        ...Netflow1789200000000.QOS_ITEMS.map(([id]) => id),
      ]]
    );
    await queryRunner.query(`DELETE FROM hw_types WHERE hw_type = 'netflow'`);

    for (const name of Netflow1789200000000.DROP_OBJECTS) {
      await this.dropIfExists(queryRunner, name);
    }
  }

  // Source table + continuous aggregates. Levels follow
  // TableGenerator.intervals (1m skipped — netflow is a min-5-minute
  // technology, so _5m is the first level and reads from `time`) plus
  // TableGenerator.separeteIntervals (_20m from _5m). Every metric is a
  // per-bucket total, hence SUM; no minValues rule, since a key missing from
  // some buckets is normal (no traffic), not incomplete data.
  private async createAggregateSource(queryRunner: QueryRunner, aggregateSource: typeof Netflow1789200000000.AGGREGATE_SOURCES[number]): Promise<void> {
    const { table, dimensions, columns } = aggregateSource;
    // retention override: whole chunks are dropped, so keep them small (1 day)
    // or data would outlive the retention by up to a chunk
    const override = (interval: Interval): Interval => aggregateSource.retention
      ? { ...interval, retention_policy: aggregateSource.retention, chunk_interval: "INTERVAL '1 day'" }
      : interval;
    const created = (label: string) => !aggregateSource.levels || aggregateSource.levels.includes(label);

    await queryRunner.query(
      `CREATE TABLE "metrics"."${table}" (
        "time"       TIMESTAMP WITH TIME ZONE NOT NULL,${columns}
        bytes        BIGINT NOT NULL DEFAULT 0,
        packets      BIGINT NOT NULL DEFAULT 0,
        flows        INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY ("time", ${dimensions})
      )`);

    await queryRunner.query(`
      SELECT create_hypertable('metrics.${table}', 'time', chunk_time_interval => ${TableGenerator.rawDataInterval.chunk_interval});
      SELECT add_retention_policy('metrics.${table}', ${TableGenerator.rawDataInterval.retention_policy});
    `);

    const levels = TableGenerator.intervals.filter(i => i.label !== '1m' && created(i.label));
    for (const [index, level] of levels.entries()) {
      const source = index === 0 ? table : `${table}_${levels[index - 1].label}`;
      await this.createAggregate(queryRunner, table, dimensions, override(level), source, index === 0, aggregateSource.indexes);

      for (const separate of TableGenerator.separeteIntervals.filter(i => i.sourceLabel === level.label && created(i.label))) {
        await this.createAggregate(queryRunner, table, dimensions, override(separate), `${table}_${level.label}`, false, aggregateSource.indexes);
      }
    }
  }

  private async createAggregate(queryRunner: QueryRunner, table: string, dimensions: string, interval: Interval, source: string, first: boolean, indexes: string[] = []): Promise<void> {
    const view = `${table}_${interval.label}`;

    await queryRunner.query(`
      CREATE MATERIALIZED VIEW metrics.${view}
      WITH (timescaledb.continuous) AS
      SELECT time_bucket(INTERVAL '${interval.interval}', "${first ? 'time' : 'bucket'}") AS bucket,
             ${dimensions},
             SUM(bytes) AS bytes, SUM(packets) AS packets, SUM(flows) AS flows,
             -- rate over the whole bucket, stored so graphs read it as is
             SUM(bytes) * 8 / extract(epoch FROM INTERVAL '${interval.interval}') AS bits_per_sec,
             SUM(packets) / extract(epoch FROM INTERVAL '${interval.interval}') AS packets_per_sec
      FROM metrics.${source}
      GROUP BY 1, ${dimensions}
      WITH NO DATA;
    `);

    const [aggregate] = await queryRunner.query(
      `SELECT materialization_hypertable_schema, materialization_hypertable_name FROM timescaledb_information.continuous_aggregates
       WHERE view_schema = 'metrics' AND view_name = $1`, [view]);
    if (aggregate) {
      await queryRunner.query(`SELECT set_chunk_time_interval('${aggregate.materialization_hypertable_schema}.${aggregate.materialization_hypertable_name}', ${interval.chunk_interval});`);
    }

    await queryRunner.query(`
      SELECT add_continuous_aggregate_policy('metrics.${view}',
        start_offset => INTERVAL '${interval.start_offset}',
        end_offset => ${interval.end_offset},
        schedule_interval => INTERVAL '${interval.schedule_interval}');

      SELECT add_retention_policy('metrics.${view}', INTERVAL '${interval.retention_policy}');
    `);

    if (interval.compress_after) {
      await queryRunner.query(`
        ALTER MATERIALIZED VIEW metrics.${view} SET (timescaledb.compress = true);
        SELECT add_compression_policy('metrics.${view}', compress_after => INTERVAL '${interval.compress_after}');
      `);
    }

    if (interval.materialized) {
      await queryRunner.query(`ALTER MATERIALIZED VIEW metrics.${view} SET (timescaledb.materialized_only = true);`);
    }

    for (const column of indexes) {
      await queryRunner.query(`CREATE INDEX ${view}_${column}_bucket ON metrics.${view} (${column}, bucket DESC);`);
    }
  }

  // The same name may be a plain table or a continuous aggregate depending on
  // which version of this migration created it, and DROP TABLE fails on a
  // view (and vice versa) even with IF EXISTS — so pick the DROP by relkind.
  // CASCADE also removes the object's refresh/retention/compression jobs.
  private async dropIfExists(queryRunner: QueryRunner, name: string): Promise<void> {
    const [row] = await queryRunner.query(
      `SELECT c.relkind FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'metrics' AND c.relname = $1`, [name]);
    if (!row) {
      return;
    }
    await queryRunner.query(row.relkind === 'v' || row.relkind === 'm'
      ? `DROP MATERIALIZED VIEW IF EXISTS metrics.${name} CASCADE`
      : `DROP TABLE IF EXISTS metrics.${name} CASCADE`);
  }
}
