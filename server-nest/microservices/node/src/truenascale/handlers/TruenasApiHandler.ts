import { TruenasWsClient } from '../TruenasWsClient';
import type { ITruenasApi } from './ITruenasApi';
import type {
  TnAlert,
  TnDisk,
  TnInterface,
  TnPool,
  TnReportingGraph,
  TnReportingResult,
  TnSystemInfo,
} from '../Types';

/** JSON-RPC query filter/options tuple used by TrueNAS `*.query` methods: [filters, options]. */
type QueryArgs = [unknown[]?, Record<string, unknown>?];

/**
 * WebSocket (JSON-RPC 2.0) implementation of ITruenasApi.
 * Method names map ~1:1 onto the old REST endpoints (REST v2.0 was auto-generated from these).
 */
export class TruenasApiHandler implements ITruenasApi {
  constructor(private readonly client: TruenasWsClient) {}

  systemInfo(): Promise<TnSystemInfo> {
    return this.client.call<TnSystemInfo>('system.info');
  }

  systemState(): Promise<string> {
    return this.client.call<string>('system.state');
  }

  poolQuery(...args: QueryArgs): Promise<TnPool[]> {
    return this.client.call<TnPool[]>('pool.query', args.filter(a => a !== undefined));
  }

  diskQuery(...args: QueryArgs): Promise<TnDisk[]> {
    return this.client.call<TnDisk[]>('disk.query', args.filter(a => a !== undefined));
  }

  interfaceQuery(...args: QueryArgs): Promise<TnInterface[]> {
    return this.client.call<TnInterface[]>('interface.query', args.filter(a => a !== undefined));
  }

  alertList(): Promise<TnAlert[]> {
    return this.client.call<TnAlert[]>('alert.list');
  }

  iscsiTargetQuery(): Promise<any[]> {
    return this.client.call<any[]>('iscsi.target.query');
  }

  iscsiExtentQuery(): Promise<any[]> {
    return this.client.call<any[]>('iscsi.extent.query');
  }

  iscsiTargetextentQuery(): Promise<any[]> {
    return this.client.call<any[]>('iscsi.targetextent.query');
  }

  iscsiPortalQuery(): Promise<any[]> {
    return this.client.call<any[]>('iscsi.portal.query');
  }

  iscsiGlobalSessions(): Promise<any[]> {
    return this.client.call<any[]>('iscsi.global.sessions');
  }

  diskTemperatures(): Promise<Record<string, number | null>> {
    return this.client.call<Record<string, number | null>>('disk.temperatures', [[]]);
  }

  datasetQuery(): Promise<any[]> {
    return this.client.call<any[]>('pool.dataset.query', [
      [],
      { extra: { properties: ['used', 'available', 'quota', 'compressratio', 'usedbysnapshots'] } },
    ]);
  }

  certificateQuery(): Promise<any[]> {
    return this.client.call<any[]>('certificate.query');
  }

  smbShares(): Promise<any[]> {
    return this.client.call<any[]>('sharing.smb.query');
  }

  nfsShares(): Promise<any[]> {
    return this.client.call<any[]>('sharing.nfs.query');
  }

  serviceQuery(): Promise<any[]> {
    return this.client.call<any[]>('service.query');
  }

  /** WebSocket reads virtual files via a core.download job (see TruenasWsClient.downloadFile). */
  readFile(path: string): Promise<string | null> {
    return this.client.downloadFile(path);
  }

  /**
   * List directory entries. sysfs has no ZFS attributes, so `filesystem.listdir` must be told to
   * `select` only name+type — otherwise it fails with "ZFS attributes are not supported".
   */
  async listDir(path: string): Promise<string[]> {
    try {
      const r = await this.client.call<Array<{ name?: string }>>('filesystem.listdir', [
        path,
        [],
        { select: ['name', 'type'] },
      ]);
      return Array.isArray(r) ? r.map(e => e.name ?? '').filter(Boolean) : [];
    } catch {
      return [];
    }
  }

  /** List available netdata reporting graphs (name + identifiers). */
  reportingGraphs(): Promise<TnReportingGraph[]> {
    return this.client.call<TnReportingGraph[]>('reporting.netdata_graphs');
  }

  /**
   * Fetch reporting (performance) data.
   * params: [ graphs[], query{ start, end, aggregate } ]
   * Unlike the Perl MS (one graph per call), multiple graphs can be batched here.
   */
  reportingGetData(
    graphs: Array<{ name: string; identifier?: string }>,
    query: { start: number; end: number; aggregate?: boolean }
  ): Promise<TnReportingResult[]> {
    return this.client.call<TnReportingResult[]>('reporting.netdata_get_data', [
      graphs,
      { aggregate: true, ...query },
    ]);
  }
}
