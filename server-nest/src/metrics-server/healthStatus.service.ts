import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { HealthStatus, Status, StatusType } from '@xormon/entity/healthStatus.entity';
import { HealthStatusHistory } from '@xormon/entity/healthStatusHistory.entity';
import { HostcfgStatus } from '@xormon/entity/hostcfgStatus.entity';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { SanPortAlertMode } from '@xormon/common/settings.dto';
import { Settings } from '@xormon/service/configuration/Settings';
import { SAN_PORT_STATUS_REGEX, deriveSanPortAlertStatus, buildSanPortOsrColorMapping } from '@xormon/service/menu/menu/San';

export interface IHostcfgStatus {
  hostcfg_id: string;
  connection?: number | boolean;
  data?: number | boolean;
  message?: string;
  updatedAt?: Date;
  lastData?: Date;
  perfTriggered?: boolean;
  hwType?: HwTypeKey;
}

@Injectable()
export class HealthStatusService {
  constructor(
    @InjectRepository(HealthStatus) private healthStatusRepository: Repository<HealthStatus>,
    @InjectRepository(HealthStatusHistory) private healthStatusHistoryRepository: Repository<HealthStatusHistory>,
    @InjectRepository(HostcfgStatus) private hostcfgStatusRepository: Repository<HostcfgStatus>,
    @InjectRepository(ObjectItem) private objectItemrepository: Repository<ObjectItem>,
  ) { }

  async saveHealthStatus(healthStatus: HealthStatus[]): Promise<number> {
    await this.upsertHealthStatus(healthStatus);
    return healthStatus.length;
  }

  async upsertHealthStatus(healthStatus: HealthStatus[]): Promise<Array<{ item_id: string; type: StatusType; }>> {
    if (!healthStatus.length) {
      return [];
    }

    const byKey = new Map<string, HealthStatus>();
    for (const hs of healthStatus) {
      byKey.set(hs.item_id + (hs.type ?? StatusType.HEALTH), hs);
    }
    const rows = [...byKey.values()];

    const chunkSize = 250;
    const inserted: Array<{ item_id: string; type: StatusType; }> = [];
    for (let i = 0; i < rows.length; i += chunkSize) {
      const chunk = rows.slice(i, i + chunkSize);
      const result = await this.healthStatusRepository
        .createQueryBuilder()
        .insert()
        .into(HealthStatus)
        .values(chunk)
        .orUpdate(['status', 'data', 'updated_at'], ['item_id', 'type'])
        .returning('item_id, type, (xmax = 0) AS inserted')
        .execute();
      for (const row of result.raw) {
        if (row.inserted) {
          inserted.push({ item_id: row.item_id, type: row.type });
        }
      }
    }
    return inserted;
  }

  async baselineFirstSeenSanPorts(
    insertedKeys: Array<{ item_id: string; type: StatusType; }>,
    healthStatus: HealthStatus[]
  ): Promise<Set<string>> {
    const silenced = new Set<string>();

    const newHealthItemIds = new Set(
      insertedKeys.filter(k => k.type === StatusType.HEALTH).map(k => k.item_id)
    );
    if (!newHealthItemIds.size) {
      return silenced;
    }

    const candidates = healthStatus.filter(hs =>
      (hs.type ?? StatusType.HEALTH) === StatusType.HEALTH
      && newHealthItemIds.has(hs.item_id)
      && hs.data
      && SAN_PORT_STATUS_REGEX.test(hs.data)
    );
    if (!candidates.length) {
      return silenced;
    }

    const settings = await Settings.get({ keys: ['ALERTING_SAN_PORT_ALERT_MODE'] });
    const mode = (settings['ALERTING_SAN_PORT_ALERT_MODE'] as SanPortAlertMode) || SanPortAlertMode.DEFAULT;
    if (mode !== SanPortAlertMode.OFFLINE && mode !== SanPortAlertMode.ANY_CHANGE) {
      return silenced;
    }

    const osrColorMapping = mode === SanPortAlertMode.ANY_CHANGE ? await buildSanPortOsrColorMapping() : {};

    const toCreate: Partial<HealthStatusHistory>[] = [];
    for (const hs of candidates) {
      const status = deriveSanPortAlertStatus(hs.data, mode, osrColorMapping);
      if (status === Status.ERROR || status === Status.WARNING) {
        toCreate.push({
          item_id: hs.item_id,
          status,
          reason: hs.data,
          type: StatusType.HEALTH,
          alerted: true,
          silent: true,
        });
        silenced.add(hs.item_id + StatusType.HEALTH);
      }
    }

    if (toCreate.length) {
      await this.healthStatusHistoryRepository.save(toCreate);
    }
    return silenced;
  }

  async saveDataOrConntest(data: IHostcfgStatus) {
    if (data.connection !== undefined) {
      data.connection = data.connection === 1 ? true : false;
    }
    if (data.data !== undefined) {
      data.data = data.data === 1 ? true : false;
      if (data.data === true) {
        data.perfTriggered = false;
        data.lastData = new Date();
      }
    }
    if (!data.message) {
      data.message = null;
    }
    data.updatedAt = new Date();

    return (await this.hostcfgStatusRepository.save(data as HostcfgStatus)).hostcfg_id !== undefined;
  }

  async propagateParents(hostcfgStatus: IHostcfgStatus, receivedStatusType: StatusType) {
    // NOTE: only for connection and data
    // TODO (?): propagate per subsystem -> modify later
    const items: ObjectItem[] = await this.objectItemrepository.find({
      where: {
        hw_type: hostcfgStatus.hwType,
        parents: hostcfgStatus.hwType === "power" ? undefined
          :
          {
            parent: IsNull()
          },
        subsystem: hostcfgStatus.hwType === "power" ? "server" : undefined,
        hostcfg_relations:{
          hostcfg_id: hostcfgStatus.hostcfg_id
        }
      }
    });

    if (!items.length) {
      console.log("HS: propagateParents: no data!");
      return;
    }

    let receivedStatus: Status = hostcfgStatus.connection ? Status.OK : Status.ERROR;
    if (hostcfgStatus.connection == 1) {
      receivedStatus = Status.OK;
    }
    else if (hostcfgStatus.connection == 2) {
      receivedStatus = Status.WARNING;
    }

    if (receivedStatusType == StatusType.DATA) {
      receivedStatus = hostcfgStatus.data === -1 ? Status.UNKNOWN : (hostcfgStatus.data ? Status.OK : Status.ERROR);
    }

    const partiaHs: HealthStatus = {
      status: receivedStatus,
      type: receivedStatusType,
      data: hostcfgStatus.message,
      updatedAt: new Date(),
      item_id: null
    };

    const hs: HealthStatus[] = items.map(it => ({
      ...partiaHs,
      item_id: it.item_id,
    }));

    await this.saveHealthStatus(hs);
  }
}
