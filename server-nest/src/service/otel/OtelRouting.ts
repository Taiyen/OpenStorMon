import { Logger } from '@nestjs/common';
import { ItemGroup as ItemGroupData } from '@xormon/common/customGroup.dto';
import { OtelExportSource, OtelResourceRoute } from '@xormon/common/otel.dto';
import { getDataSource } from '@xormon/config/dataSource';
import { OtelDestination } from '@xormon/entity/otelDestination.entity';
import { OtelExportSelection } from '@xormon/entity/otelExportSelection.entity';
import { CustomGroupWrapper } from '@xormon/service/custom_group/CustomGroupWrapper';
import { ItemGroupWrapper } from '@xormon/service/custom_group/ItemGroupWrapper';

type ConfiguredSelection = OtelExportSelection & { otel_destination_id: string; };

interface CachedSelection {
  route: OtelResourceRoute;
  items: Set<string>;
  sources: Map<string, OtelExportSource[]>;
  resolvedAt: number;
}

export class OtelRouting {
  private static readonly logger = new Logger(OtelRouting.name);

  private static readonly SELECTION_TTL_MS = 10 * 60_000;

  private static readonly CONFIG_CHECK_MS = 30_000;

  private static readonly selections = new Map<string, CachedSelection>();
  private static configured: ConfiguredSelection[] = [];
  private static signature = '';
  private static checkedAt = 0;

  static invalidate(): void {
    this.selections.clear();
    this.checkedAt = 0;
    this.signature = '';
  }

  static async get(now: number): Promise<Map<string, OtelResourceRoute[]>> {
    await this.refreshConfig(now);

    for (const selection of this.configured) {
      const cached = this.selections.get(selection.otel_selection_id);
      if (cached && now - cached.resolvedAt < this.SELECTION_TTL_MS) {
        continue;
      }

      const items = await this.itemsOf(selection);

      this.selections.set(selection.otel_selection_id, {
        route: {
          otel_destination_id: selection.otel_destination_id,
          granularity: selection.granularity,
          metrics: selection.metrics ?? [],
          configuration: selection.configuration?.length ? selection.configuration : undefined,
        },
        items: new Set(items),
        sources: await this.sourcesOf(items),
        resolvedAt: now,
      });
    }

    const routes = new Map<string, OtelResourceRoute[]>();
    for (const cached of this.selections.values()) {
      for (const itemId of cached.items) {
        routes.set(itemId, [...(routes.get(itemId) ?? []), cached.route]);
      }
    }

    return routes;
  }

  private static async refreshConfig(now: number): Promise<void> {
    if (this.configured.length && now - this.checkedAt < this.CONFIG_CHECK_MS) {
      return;
    }

    const [row] = await getDataSource().query(
      `SELECT count(*)::text AS n, max(updated) AS u FROM otel_export_selections`
    );
    const signature = `${row?.n ?? '0'}|${row?.u ?? ''}`;
    this.checkedAt = now;

    if (signature === this.signature) {
      return;
    }

    this.signature = signature;
    this.configured = await this.loadConfig();

    const live = new Set(this.configured.map((selection) => selection.otel_selection_id));
    for (const id of [...this.selections.keys()]) {
      if (!live.has(id)) {
        this.selections.delete(id);
      }
    }

    this.logger.log(`Routing: config reloaded, ${this.configured.length} enabled selections`);
  }

  private static async loadConfig(): Promise<ConfiguredSelection[]> {
    const destinations = await getDataSource()
      .getRepository(OtelDestination)
      .find({
        where: { enabled: true },
        relations: {
          selections: {
            groups: {
              items: true,
              parents: true,
              regex_parents: true,
              tags: true,
              parent_tags: true,
            },
          },
        },
      });

    return destinations.flatMap((destination) =>
      (destination.selections ?? [])
        .filter((selection) => selection.enabled)
        .map((selection) => ({ ...selection, otel_destination_id: destination.otel_destination_id }))
    );
  }

  /** Keyed by the hw_type of the items, so a class-wide selection knows which technologies it really covers */
  static async sourcesFor(selectionId: string): Promise<Map<string, OtelExportSource[]>> {
    return this.selections.get(selectionId)?.sources ?? new Map();
  }

  private static async sourcesOf(itemIds: string[]): Promise<Map<string, OtelExportSource[]>> {
    const byHwType = new Map<string, OtelExportSource[]>();
    if (!itemIds.length) {
      return byHwType;
    }

    const rows: { hw_type: string; hostcfg_id: string; item_id: string; }[] = await getDataSource().query(
      // ORDER BY is required: the exporter's fetch is conditional on a hash of this
      `SELECT oi.hw_type, hr.hostcfg_id, hr.item_id FROM hostcfg_relations hr
       JOIN object_items oi ON oi.item_id = hr.item_id
       WHERE hr.item_id = ANY($1) ORDER BY oi.hw_type, hr.hostcfg_id, hr.item_id`,
      [itemIds]
    );

    for (const row of rows) {
      const sources = byHwType.get(row.hw_type) ?? [];
      const last = sources.at(-1);
      if (last?.hostcfg_id === row.hostcfg_id) {
        last.item_ids.push(row.item_id);
      } else {
        sources.push({ hostcfg_id: row.hostcfg_id, item_ids: [row.item_id] });
      }
      byHwType.set(row.hw_type, sources);
    }

    const assigned = new Set(rows.map((row) => row.item_id));
    const orphans = itemIds.filter((itemId) => !assigned.has(itemId));
    if (orphans.length) {
      this.logger.warn(`Routing: ${orphans.length} items have no hostcfg relation and will not export`);
    }

    return byHwType;
  }

  private static async itemsOf(selection: ConfiguredSelection): Promise<string[]> {
    try {
      if (selection.custom_group_id) {
        return (await CustomGroupWrapper.getItems(selection.custom_group_id)).map((item) => item.item_id);
      }

      const itemIds = new Set<string>();
      for (const group of selection.groups ?? []) {
        const items = await ItemGroupWrapper.getItemsByData(
          ItemGroupWrapper.transformItemGroupEntity(group) as ItemGroupData,
          selection.subsystem,
          selection.hw_type,
          selection.class
        );
        items.forEach((item) => itemIds.add(item.item_id));
      }
      return [...itemIds];
    } catch (e) {
      this.logger.error(`Routing: selection ${selection.otel_selection_id} failed to resolve: ${(e as Error).message}`);
      return [];
    }
  }
}
