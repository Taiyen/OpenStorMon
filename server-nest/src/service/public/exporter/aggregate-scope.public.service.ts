import { HttpStatus, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import type { Item } from '@dto/architecture.dto';
import type { ExportTimeseriesRequestDTO, MetricFilter } from '@dto/exporter.dto';
import type {
  PublicAggregateCoverageDTO,
  PublicAggregateFilterDTO,
  PublicAggregateRequestDTO,
  PublicAggregateResponseDTO,
  PublicAggregateRowDTO,
  PublicAggregateScopeDTO,
  PublicAggregateSetDTO,
  PublicAggregateWindowDTO,
  PublicNumberDisplayDTO,
} from './exporter.public.dto';
import { ExporterValuesIntervalMap } from '@const/exporter.constants';
import type { Unit } from '@dto/subsystemMetricsResponse.dto';
import { getDataSource } from '../../../config/dataSource';
import { License } from '../../../config/License';
import { ItemRelation } from '../../../entity/itemRelation.entity';
import { XormonException } from '../../../exception/xormon.exception';
import { formatDisplay, parseUnitToken, type PropertyDefinition } from '../../../common/util/PropertyCoerce';
import { UnitUtil } from '../../../common/util/UnitUtil';
import { ACLCheck } from '../../acl/ACLCheck';
import { Architecture } from '../../architecture/Architecture';
import { ItemGroupWrapper } from '../../custom_group/ItemGroupWrapper';
import { Exporter, ExporterFilterJudged } from '../../exporter/Exporter';
import { MetricFamilies, MetricFamilyMetric } from '../../metrics/MetricFamilies';
import { conversionFor, convertValue, outputUnitOf, unitRefusal, type OutputUnit, type UnitConversion } from '../../metrics/UnitConversion';
import { MetricsWrapper } from '../../metrics/MetricsWrapper';
import type { PublicCaller } from '../common/public-caller';
import { PublicItemResolver } from '../common/public-item.resolver';
import { STATISTIC_WITH_WINDOWS } from './aggregate-body.schema';
import { rootParentOf, withVisibleRootParents } from './root-parent';
import { withObjectPages } from '../common/object-pages';
import { aggregateSet, assertTimeZone, assertWindowPair, delta, windowBounds } from './set-aggregate';
import { ApiKey } from "../ApiKey";

type Platform = { hw_type: string; class: string };

type MeasureOnPlatform = Omit<MetricFamilyMetric, 'reason'> & {
  reason?: MetricFamilyMetric['reason'] | 'no_metric';
  metric_label?: string;
  defaultPrefix?: PropertyDefinition['defaultPrefix'];
  decimal?: number;
  available?: string[];
  /** How to read this measure in the unit the caller asked for; absent when no unit was asked for. */
  conversion?: UnitConversion;
  /** Why the requested unit was not applied to this measure (it belongs to another family); the values stay in the base unit. */
  unit_message?: string;
};

/** A print definition plus, for a converted row, the unit the value is already in (no second scaling). */
type RowPrint = PropertyDefinition & { printed_unit?: string };

type PlatformWork = { platform: Platform; metrics: MeasureOnPlatform[]; itemIds: string[] };

type AddressedSet = { ids: Map<string, string[]>; aclDropped: number; container: Item | null };

/** What the filter by a statistic judged, summed over the platforms read. */
type JudgedTally = { evaluated: number; passed: number; no_data: number; resolutions: number[] };

const NO_WINDOW = 'specify either start/end or valuesInterval';

@Injectable()
export class AggregateScopePublicService {
  constructor(private readonly itemResolver: PublicItemResolver) {}

  static isFamilyRequest(body: PublicAggregateRequestDTO): boolean {
    return body.scope != null || body.metric_family != null || body.unit != null;
  }

  async aggregate(
    caller: PublicCaller,
    body: PublicAggregateRequestDTO,
    request: Request,
  ): Promise<PublicAggregateResponseDTO> {
    const scope = body.scope;
    if (!scope?.kind) {
      throw new XormonException('scope.kind is required (the subsystem of the addressed items)', HttpStatus.BAD_REQUEST);
    }
    const kind = scope.kind.toLowerCase();
    const keys = Array.isArray(body.metric) ? body.metric.filter((key) => !!key) : [];
    const referenced = [...Object.keys(body.metric_values ?? {}), ...(body.ordering?.by ? [body.ordering.by] : [])];
    if (referenced.some(key => !keys.includes(key))) {
      throw new XormonException('ordering.by and metric_values must refer to requested metric keys', HttpStatus.BAD_REQUEST);
    }
    if (body.metricFilter && Object.values(body.metric_values ?? {}).some(value => value !== body.values)) {
      throw new XormonException('metricFilter with differing temporal aggregations is not supported', HttpStatus.BAD_REQUEST);
    }
    if (body.metricFilter?.statistic && body.windows) {
      throw new XormonException(STATISTIC_WITH_WINDOWS, HttpStatus.BAD_REQUEST);
    }
    const family = keys.length ? null : body.metric_family;
    let unit: Unit | null = null;

    if (family) {
      if (!MetricFamilies.knows(family)) {
        throw new XormonException(`metric_family '${family}' is not a family the product knows`, HttpStatus.BAD_REQUEST);
      }
      unit = MetricFamilies.unitOf(body.unit);
      if (!unit) {
        throw new XormonException(`unit '${body.unit}' is not a unit the product knows`, HttpStatus.BAD_REQUEST);
      }
      this.assertFilterUnit(body.metricFilter, body.unit, unit);
    } else if (body.metricFilter?.unit) {
      throw new XormonException(
        "metricFilter.unit belongs to the metric_family body; with named metric keys the value is in the metric's base unit",
        HttpStatus.BAD_REQUEST,
      );
    }

    // The unit the caller wants to read the answer in. It never selects a metric; `unit` above does that.
    const output = AggregateScopePublicService.outputOf(body);

    const windows = AggregateScopePublicService.windowsOf(body);
    const platforms = await this.platformsOf(scope);
    const addressed = await this.itemIdsByPlatform(caller, scope, platforms);

    const user = await ApiKey.getUserByRequest(request, true);
    const work: PlatformWork[] = [];
    for (const platform of platforms) {
      work.push({
        platform,
        metrics: await this.metricsOf(platform, kind, family, keys, body.unit, output),
        itemIds: await ACLCheck.filter(user.groups.map(group => group.group_id), addressed.ids.get(platform.hw_type) ?? []),
      });
    }

    this.assertKnownFilterMetric(body.metricFilter, keys, work);

    await this.assertLicences(work);

    const perWindow: PublicAggregateRowDTO[][] = windows.map(() => []);
    const coverage: PublicAggregateCoverageDTO[] = [];
    const prints = new Map<string, RowPrint>();
    const readIntervals: number[] = [];
    const judged: JudgedTally | null = body.metricFilter?.statistic ? { evaluated: 0, passed: 0, no_data: 0, resolutions: [] } : null;
    for (const one of work) {
      for (const metric of one.metrics) {
        coverage.push({
          platform: one.platform.hw_type,
          key: metric.key,
          // A measure the output unit cannot reach is refused by name; it keeps its key and answers in its base unit.
          ...(metric.reason ? { reason: metric.reason } : metric.unit_message ? { reason: 'unit' as const } : {}),
          ...(metric.keys ? { keys: metric.keys } : {}),
          ...(metric.available ? { available: metric.available } : {}),
          ...(metric.unit_message ? { message: metric.unit_message } : {}),
          items_count: one.itemIds.length,
        });
      }
      const asked = one.metrics.filter((metric) => !!metric.key);
      if (asked.length === 0 || one.itemIds.length === 0) {
        continue;
      }
      for (let index = 0; index < windows.length; index++) {
        // Groups only when the caller asks for different temporal operators per key.
        const groups = new Map<typeof body.values, MeasureOnPlatform[]>();
        for (const metric of asked) {
          const values = body.metric_values?.[metric.key] ?? body.values;
          groups.set(values, [...(groups.get(values) ?? []), metric]);
        }
        for (const [values, metrics] of groups) {
          perWindow[index].push(...await this.rowsOfPlatform(one, metrics, { ...body, values }, kind, family, windows[index], request, prints, judged, readIntervals));
        }
      }
    }

    let rows = windows.length === 1 ? perWindow[0] : mergeWindows(perWindow[0], perWindow[1]);
    rows = rows.map((row) => stampRow(row, prints.get(printKey(row))));
    let set = body.set_aggregate
      ? this.setRow(rows, body.set_aggregate, windows.length, scope, kind, addressed)
      : undefined;
    if (set) {
      const sample = rows.find((row) => prints.has(printKey(row)));
      set = stampSet(set, sample ? prints.get(printKey(sample)) : undefined);
    }

    const total = rows.length;
    if (body.ordering) {
      const compare = byValue(body.ordering.direction === 'asc' ? 1 : -1);
      if (body.ordering.by) {
        const ranked = rows.filter(row => row.contributed_key === body.ordering.by).sort(compare);
        const positions = new Map(ranked.slice(0, body.ordering.limit).map((row, index) => [row.item_id, index]));
        rows = rows.filter(row => positions.has(row.item_id))
          .sort((a, b) => positions.get(a.item_id) - positions.get(b.item_id));
      } else {
        // Backwards compatibility: a request without by retains row ordering/row limit.
        rows.sort(compare);
        rows = rows.slice(0, body.ordering.limit);
      }
    }
    rows = await withObjectPages(await withVisibleRootParents(caller, rows));

    return {
      metadata: {
        total,
        returned: rows.length,
        // the coarsest aggregate any platform was read from; nothing read → the one the export would pick
        interval: readIntervals.length ? Math.max(...readIntervals) : Exporter.finestInterval(windows[0].start, windows[0].end),
        ...(family ? { metric_family: family, unit } : { metric: keys }),
        ...(output ? { output_unit: output.shortcut } : {}),
        coverage,
        windows,
        ...(body.windows || body.set_aggregate
          ? { aggregation: { per_item: body.values, set: body.set_aggregate ?? null } }
          : {}),
        ...(judged ? { filter: filterSaid(body, judged) } : {}),
      },
      items: rows,
      ...(body.set_aggregate ? { set } : {}),
    };
  }

  private setRow(
    rows: PublicAggregateRowDTO[],
    kindOfSet: 'sum' | 'avg' | 'max' | 'min',
    windowCount: number,
    scope: PublicAggregateScopeDTO,
    kind: string,
    addressed: AddressedSet,
  ): PublicAggregateSetDTO | null {
    if (rows.length === 0) {
      return null;
    }
    const contributing = rows.filter((row) => valuesOf(row, windowCount).every((value) => value !== null));
    const units = new Set(contributing.map((row) => row.unit ?? null));
    if (units.size > 1) {
      throw new XormonException(
        `set_aggregate needs one unit: the addressed set is measured in ${Array.from(units).join(', ')}`,
        HttpStatus.BAD_REQUEST,
      );
    }

    const columns: (number | null)[] = [];
    for (let index = 0; index < windowCount; index++) {
      columns.push(aggregateSet(contributing.map((row) => valuesOf(row, windowCount)[index]), kindOfSet));
    }

    return {
      label: addressed.container ? addressed.container.label : (scope.class ? `${scope.class.toLowerCase()}/${kind}` : kind),
      ...(windowCount === 1
        ? { value: columns[0] }
        : { values: columns, delta: delta(columns[0], columns[1]) }),
      unit: contributing[0]?.unit ?? rows[0].unit ?? null,
      unit_shortcut: contributing[0]?.unit_shortcut ?? rows[0].unit_shortcut ?? null,
      items_count: contributing.length,
      items_dropped: { acl: addressed.aclDropped, no_data: rows.length - contributing.length },
    };
  }

  private async metricsOf(
    platform: Platform,
    kind: string,
    family: string | null,
    keys: string[],
    unitWord: string | undefined,
    output: OutputUnit | null,
  ): Promise<MeasureOnPlatform[]> {
    if (family) {
      const picked = await MetricFamilies.metricFor(platform.hw_type, kind, family, unitWord);
      return [picked.key ? await this.withPrint(platform, kind, picked) : picked].map((metric) => readAs(metric, output));
    }
    const metrics: MeasureOnPlatform[] = [];
    let available: string[] | null = null;
    for (const key of keys) {
      // A grain that does not record the key answers with an empty definition (MetricsWrapper.getMetric), never a throw.
      const definition = await MetricsWrapper.getMetricFindClass(platform.hw_type, kind, key);
      if (definition && Object.keys(definition).length) {
        metrics.push(printOf({ key, unit: definition.unit ?? null, shortcut: definition.shortcut ?? null }, definition));
        continue;
      }
      available ??= await this.availableKeys(platform, kind);
      metrics.push({ key: null, reason: 'no_metric', keys: [key], unit: null, shortcut: null, available });
    }
    return metrics.map((metric) => readAs(metric, output));
  }

  /** The body's `output_unit` as a dictionary unit; a word the product does not know is a 400, never a guess. */
  private static outputOf(body: PublicAggregateRequestDTO): OutputUnit | null {
    if (!body.output_unit) {
      return null;
    }
    const output = outputUnitOf(body.output_unit);
    if (!output) {
      throw new XormonException(`output_unit '${body.output_unit}' is not a unit the product knows`, HttpStatus.BAD_REQUEST);
    }
    return output;
  }

  private async availableKeys(platform: Platform, kind: string): Promise<string[]> {
    const defined = await MetricsWrapper.getMetrics(platform.hw_type, kind);
    return (defined ?? [])
      .map((metric) => metric?.metric)
      .filter((key): key is string => typeof key === 'string' && key.length > 0)
      .sort();
  }

  private async withPrint(platform: Platform, kind: string, picked: MeasureOnPlatform): Promise<MeasureOnPlatform> {
    if (!picked.key) {
      return picked;
    }
    return printOf(picked, await MetricsWrapper.getMetricFindClass(platform.hw_type, kind, picked.key));
  }

  private async rowsOfPlatform(
    one: PlatformWork,
    asked: MeasureOnPlatform[],
    body: PublicAggregateRequestDTO,
    kind: string,
    family: string | null,
    window: PublicAggregateWindowDTO,
    request: Request,
    prints: Map<string, RowPrint>,
    judged: JudgedTally | null = null,
    readIntervals: number[] = [],
  ): Promise<PublicAggregateRowDTO[]> {
    const exportRequest: ExportTimeseriesRequestDTO = {
      uuids: one.itemIds,
      metric: asked.map((metric) => metric.key),
      values: body.values,
      start: window.start,
      end: window.end,
      metricFilter: family ? this.filterOf(body.metricFilter, asked[0]) : this.filterAsWritten(body.metricFilter),
    };
    const data = await Exporter.timeseries(exportRequest, request);
    if (data?.interval) {
      readIntervals.push(data.interval);
    }
    if (judged) {
      tally(judged, data?.judged, one.itemIds.length);
    }

    const rows: PublicAggregateRowDTO[] = [];
    for (const item of data?.items ?? []) {
      for (const metric of asked) {
        const value = aggregateValue(data.metricsItems?.[item.item_id]?.[metric.key]);
        const row: PublicAggregateRowDTO = {
          item_id: item.item_id,
          label: item.label,
          hw_type: one.platform.hw_type,
          subsystem: kind,
          root_parent: rootParentOf(item),
          ...(family ? { metric_family: family } : {}),
          contributed_key: metric.key,
          // Converted rows say the unit they are read in; a refused one keeps the unit the metric is recorded in.
          unit: metric.conversion ? metric.conversion.unit : metric.unit,
          unit_shortcut: metric.conversion ? metric.conversion.shortcut : metric.shortcut,
          value: metric.conversion ? convertValue(value, metric.conversion) : value,
        };
        prints.set(printKey(row), printDefinition(metric));
        rows.push(row);
      }
    }
    return rows;
  }

  private async platformsOf(scope: PublicAggregateScopeDTO): Promise<Platform[]> {
    const kind = scope.kind.toLowerCase();
    const wanted = Array.isArray(scope.platforms) ? scope.platforms.map((platform) => platform.toLowerCase()) : null;

    if (wanted) {
      const platforms: Platform[] = [];
      for (const hwType of wanted) {
        await this.itemResolver.validateSubject({ ...(scope.class ? { class: scope.class } : {}), hw_type: hwType, subsystem: kind });
        platforms.push({ hw_type: hwType, class: (scope.class ?? '').toLowerCase() });
      }
      return dedupePlatforms(await this.withClasses(platforms));
    }

    await this.itemResolver.validateSubject({ ...(scope.class ? { class: scope.class } : {}), subsystem: kind });
    const subsystems = await Architecture.getSubsystems();
    const platforms = (subsystems ?? [])
      .filter((row) => row.subsystem === kind && (!scope.class || String(row.class).toLowerCase() === scope.class.toLowerCase()))
      .map((row) => ({ hw_type: row.hw_type, class: String(row.class ?? '').toLowerCase() }));

    if (platforms.length === 0) {
      throw new XormonException(
        `scope.kind '${kind}' is on no platform${scope.class ? ` of class '${scope.class}'` : ''} of this installation`,
        HttpStatus.BAD_REQUEST,
      );
    }
    return dedupePlatforms(platforms);
  }

  private async withClasses(platforms: Platform[]): Promise<Platform[]> {
    if (platforms.every((platform) => platform.class)) {
      return platforms;
    }
    const hwTypes = await Architecture.getHwTypes();
    return platforms.map((platform) => ({
      ...platform,
      class: platform.class
        || String((hwTypes ?? []).find((row) => row.hw_type === platform.hw_type)?.class ?? '').toLowerCase(),
    }));
  }

  private async itemIdsByPlatform(
    caller: PublicCaller,
    scope: PublicAggregateScopeDTO,
    platforms: Platform[],
  ): Promise<AddressedSet> {
    const kind = scope.kind.toLowerCase();
    const known = new Map(platforms.map((platform) => [platform.hw_type, [] as string[]]));

    if (Array.isArray(scope.item_ids)) {
      if (!scope.item_ids.length) return { ids: known, aclDropped: 0, container: null };
      const selected = await this.itemResolver.requireVisibleByIds(caller, scope.item_ids);
      for (const item of selected) pushItem(known, item, scope, 'scope.item_ids');
      if (scope.container || scope.names?.length) {
        const { item_ids: _ids, ...rest } = scope;
        const restricted = await this.itemIdsByPlatform(caller, rest, platforms);
        for (const [platform, ids] of known) {
          const allowed = new Set(restricted.ids.get(platform) ?? []);
          known.set(platform, ids.filter(id => allowed.has(id)));
        }
        return { ...restricted, ids: known };
      }
      return this.restrictAddressedTags(caller, scope, { ids: known, aclDropped: 0, container: null });
    }

    if (scope.container) {
      const container = await this.resolveContainer(caller, scope);
      const children = await this.visibleChildren(caller, container.item_id, kind);
      // Names are resolved inside the visible holder first, so duplicate labels elsewhere can't leak in.
      const selected = scope.names?.length
        ? await this.itemResolver.resolveNames(caller, scope.names, { subsystem: kind }, children.items.map(item => item.item_id))
        : children.items;
      for (const item of selected) {
        pushItem(known, item, scope, 'scope.container');
      }
      return this.restrictAddressedTags(caller, scope, { ids: known, aclDropped: children.dropped, container });
    }

    if (Array.isArray(scope.names) && scope.names.length) {
      const subject = { ...(scope.class ? { class: scope.class } : {}), subsystem: kind };
      for (const item of await this.itemResolver.resolveNames(caller, scope.names, subject)) {
        pushItem(known, item, scope, 'scope.names');
      }
      return this.restrictAddressedTags(caller, scope, { ids: known, aclDropped: 0, container: null });
    }

    let aclDropped = 0;
    for (const platform of platforms) {
      if (Array.isArray(scope.tags) && scope.tags.length) {
        const tagged = await this.taggedItems(caller, platform.hw_type, kind, scope.tags);
        aclDropped += tagged.dropped;
        known.set(platform.hw_type, tagged.items.map((item) => item.item_id));
        continue;
      }
      const items = await this.itemResolver.itemsOfSubject(caller, { hw_type: platform.hw_type, subsystem: kind });
      known.set(platform.hw_type, items.map((item) => item.item_id));
    }
    return { ids: known, aclDropped, container: null };
  }

  /** Names/holder and tags are a conjunction, never competing ways to name a set. */
  private async restrictAddressedTags(caller: PublicCaller, scope: PublicAggregateScopeDTO, addressed: AddressedSet): Promise<AddressedSet> {
    if (!scope.tags?.length) return addressed;
    for (const [platform, ids] of addressed.ids) {
      if (!ids.length) continue;
      const tagged = await this.taggedItems(caller, platform, scope.kind.toLowerCase(), scope.tags);
      const allowed = new Set(tagged.items.map(item => item.item_id));
      addressed.ids.set(platform, ids.filter(id => allowed.has(id)));
    }
    return addressed;
  }

  private async resolveContainer(caller: PublicCaller, scope: PublicAggregateScopeDTO): Promise<Item> {
    if (scope.container.item_id) {
      const [container] = await this.itemResolver.requireVisibleByIds(caller, [scope.container.item_id]);
      return container;
    }
    if (!scope.container.label) {
      throw new XormonException('scope.container needs a label or an item_id', HttpStatus.BAD_REQUEST);
    }
    const [container] = await this.itemResolver.resolveNames(caller, [scope.container.label]);
    return container;
  }

  private async visibleChildren(caller: PublicCaller, containerId: string, kind: string): Promise<{ items: Item[]; dropped: number }> {
    const relations = await getDataSource().getRepository(ItemRelation).find({
      where: { parent: containerId },
      relations: { _child: { hw_type_entity: true } },
    });
    const children = (relations ?? [])
      .map((relation) => relation._child)
      .filter((child) => child && child.subsystem === kind);
    if (children.length === 0) {
      return { items: [], dropped: 0 };
    }
    const allowed = new Set(await ACLCheck.filterItems(caller.group_ids, children.map((child) => child.item_id)));
    const visible = children.filter((child) => allowed.has(child.item_id));
    return {
      items: visible.map((child) => ({
        item_id: child.item_id,
        label: child.label,
        hw_type: child.hw_type,
        subsystem: child.subsystem,
        class: child.hw_type_entity?.class,
      })),
      dropped: children.length - visible.length,
    };
  }

  private async taggedItems(caller: PublicCaller, hwType: string, kind: string, tags: string[]): Promise<{ items: Item[]; dropped: number }> {
    const items = await ItemGroupWrapper.getItemsByData({ tags }, kind, hwType);
    if (!items?.length) {
      return { items: [], dropped: 0 };
    }
    const allowed = new Set(await ACLCheck.filterItems(caller.group_ids, items.map((item) => item.item_id)));
    const visible = items.filter((item) => allowed.has(item.item_id));
    return { items: visible, dropped: items.length - visible.length };
  }

  private async assertLicences(work: PlatformWork[]): Promise<void> {
    const technologies: string[] = [];
    for (const one of work) {
      if (!one.metrics.some((metric) => metric.key) || one.itemIds.length === 0) {
        continue;
      }
      const technology = ['san', 'storage'].includes(one.platform.class) ? one.platform.class : one.platform.hw_type;
      if (!technologies.includes(technology)) {
        technologies.push(technology);
      }
    }
    for (const technology of technologies) {
      if (!(await License.checkTechnology(technology, true))) {
        throw new XormonException('You do not have an active API license for the given technology', HttpStatus.PAYMENT_REQUIRED);
      }
    }
  }

  private assertKnownFilterMetric(filter: MetricFilter | undefined, keys: string[], work: PlatformWork[]): void {
    const named = filter?.metric;
    if (!named) {
      return;
    }
    const asked = new Set(keys.filter((key) => !!key));
    for (const one of work) {
      for (const metric of one.metrics) {
        if (metric.key) {
          asked.add(metric.key);
        }
      }
    }
    if (asked.size > 0 && !asked.has(named)) {
      throw new XormonException(`Unknown metricFilter.metric '${named}'`, HttpStatus.BAD_REQUEST);
    }
  }

  private assertFilterUnit(filter: MetricFilter | undefined, word: string | undefined, unit: Unit): void {
    if (!filter?.unit) {
      return;
    }
    if (!MetricFamilies.unitMatches(filter.unit, unit)) {
      throw new XormonException(
        `metricFilter.unit '${filter.unit}' is not the requested unit '${word}' (${unit})`,
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  private filterOf(filter: MetricFilter | undefined, metric: MeasureOnPlatform): MetricFilter | undefined {
    if (!filter) {
      return undefined;
    }
    const prefix = filter.unit ? parseUnitToken(filter.unit)?.prefix : null;
    return {
      metric: metric.key,
      operator: filter.operator,
      value: prefix ? filter.value * UnitUtil.getMagnitude(metric.unit, prefix) : filter.value,
      ...sampleOrStatistic(filter),
    };
  }

  private filterAsWritten(filter: MetricFilter | undefined): MetricFilter | undefined {
    if (!filter) {
      return undefined;
    }
    return {
      ...(filter.metric ? { metric: filter.metric } : {}),
      operator: filter.operator,
      value: filter.value,
      ...sampleOrStatistic(filter),
    };
  }

  static windowsOf(body: PublicAggregateRequestDTO): PublicAggregateWindowDTO[] {
    if (!body.windows) {
      return [{ label: body.valuesInterval ?? 'custom', ...AggregateScopePublicService.window(body) }];
    }
    if (body.windows.length !== 2) {
      throw new XormonException('windows compares exactly two periods', HttpStatus.BAD_REQUEST);
    }
    const tz = body.tz ?? 'UTC';
    assertTimeZone(tz);
    const now = Date.now();
    const windows = body.windows.map((window) => windowBounds(window, now, tz));
    assertWindowPair(windows);
    return windows;
  }

  static window(body: PublicAggregateRequestDTO): { start: number; end: number } {
    if (body.valuesInterval) {
      const end = Date.now();
      return { start: Math.floor((end - ExporterValuesIntervalMap[body.valuesInterval]) / 1000), end: Math.floor(end / 1000) };
    }
    if (!body.start || !body.end) {
      throw new XormonException(NO_WINDOW, HttpStatus.BAD_REQUEST);
    }
    return { start: Math.floor(body.start / 1000), end: Math.floor(body.end / 1000) };
  }
}

function sampleOrStatistic(filter: MetricFilter): Pick<MetricFilter, 'any' | 'statistic'> {
  return filter.statistic ? { statistic: filter.statistic } : { any: filter.any ?? false };
}

function tally(judged: JudgedTally, read: ExporterFilterJudged | undefined, addressed: number): void {
  const evaluated = read?.evaluated ?? 0;
  judged.evaluated += evaluated;
  judged.passed += read?.passed ?? 0;
  // an addressed item the read did not reach has no value either
  judged.no_data += Math.max(0, addressed - evaluated);
  if (read?.resolution_minutes) {
    judged.resolutions.push(read.resolution_minutes);
  }
}

function filterSaid(body: PublicAggregateRequestDTO, judged: JudgedTally): PublicAggregateFilterDTO {
  const filter = body.metricFilter;
  const unit = filter.unit ?? (body.metric_family ? body.unit : undefined);
  return {
    statistic: filter.statistic,
    operator: filter.operator,
    value: filter.value,
    ...(unit ? { unit } : {}),
    evaluated: judged.evaluated,
    passed: judged.passed,
    no_data: judged.no_data,
    // the coarsest points any platform was read at
    resolution_minutes: judged.resolutions.length ? Math.max(...judged.resolutions) : null,
  };
}

function printOf(measure: MeasureOnPlatform, definition: { label?: string; defaultPrefix?: PropertyDefinition['defaultPrefix']; decimal?: number; defaultPrecision?: number } | undefined): MeasureOnPlatform {
  return {
    ...measure,
    metric_label: definition?.label || undefined,
    defaultPrefix: definition?.defaultPrefix,
    decimal: definition?.decimal ?? definition?.defaultPrecision,
  };
}

function printDefinition(measure: MeasureOnPlatform): RowPrint {
  if (measure.conversion) {
    // `value` stays exact for filters/set_aggregate; only this print is rounded and re-labeled.
    return {
      label: measure.metric_label,
      unit: measure.conversion.unit,
      decimal: measure.decimal,
      printed_unit: measure.conversion.shortcut,
    };
  }
  return {
    label: measure.metric_label,
    unit: measure.unit ?? undefined,
    defaultPrefix: measure.defaultPrefix,
    decimal: measure.decimal,
  };
}

// Decided once per platform+metric from the measure's base unit, never per row.
function readAs(measure: MeasureOnPlatform, output: OutputUnit | null): MeasureOnPlatform {
  if (!output || !measure.key) {
    return measure;
  }
  const conversion = conversionFor(measure.unit, output);
  if (!conversion) {
    return { ...measure, unit_message: unitRefusal(measure.key, measure.unit, output) };
  }
  return { ...measure, conversion };
}

function printKey(row: PublicAggregateRowDTO): string {
  return `${row.hw_type}\u0000${row.contributed_key}`;
}

/** The graph print of one value: the caller's unit when the row was converted, else the dictionary's own print. */
function printOne(definition: RowPrint | undefined, value: number): PublicNumberDisplayDTO | undefined {
  if (definition?.printed_unit) {
    // Falls back to UnitUtil.getUnitFractionDigits (same as the UI) when the definition has no decimal count.
    const decimals = typeof definition.decimal === 'number'
      ? definition.decimal
      : (definition.unit ? UnitUtil.getUnitFractionDigits(definition.unit) : 0);
    return { value: roundTo(value, decimals), unit: definition.printed_unit };
  }
  return formatDisplay(definition, value);
}

function roundTo(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  const rounded = Math.round(value * factor) / factor;
  return Number.isFinite(rounded) ? rounded : value;
}

function stampRow(row: PublicAggregateRowDTO, definition: RowPrint | undefined): PublicAggregateRowDTO {
  if (definition?.label) {
    row.metric_label = definition.label;
  }
  if (row.value != null) {
    const display = printOne(definition, row.value);
    if (display) {
      row.display = display;
    }
  }
  if (row.values) {
    const displays = row.values.map((value) => (value == null ? null : printOne(definition, value) ?? null));
    if (displays.some((display) => display)) {
      row.displays = displays;
    }
  }
  return row;
}

function stampSet(set: PublicAggregateSetDTO, definition: RowPrint | undefined): PublicAggregateSetDTO {
  if (definition?.label) {
    set.metric_label = definition.label;
  }
  if (set.value != null) {
    const display = printOne(definition, set.value);
    if (display) {
      set.display = display;
    }
  }
  if (set.values) {
    const displays = set.values.map((value) => (value == null ? null : printOne(definition, value) ?? null));
    if (displays.some((display) => display)) {
      set.displays = displays;
    }
  }
  return set;
}

function mergeWindows(first: PublicAggregateRowDTO[], second: PublicAggregateRowDTO[]): PublicAggregateRowDTO[] {
  const rowKey = (row: PublicAggregateRowDTO): string => `${row.item_id}\u0000${row.contributed_key}`;
  const later = new Map(second.map((row) => [rowKey(row), row]));
  const rows: PublicAggregateRowDTO[] = [];

  for (const row of first) {
    const match = later.get(rowKey(row));
    later.delete(rowKey(row));
    rows.push(pairedRow(row, row.value ?? null, match ? match.value ?? null : null));
  }
  for (const row of later.values()) {
    rows.push(pairedRow(row, null, row.value ?? null));
  }
  return rows;
}

function pairedRow(source: PublicAggregateRowDTO, first: number | null, second: number | null): PublicAggregateRowDTO {
  const { value: _single, ...identity } = source;
  return { ...identity, values: [first, second], delta: delta(first, second) };
}

function valuesOf(row: PublicAggregateRowDTO, windowCount: number): (number | null)[] {
  if (windowCount === 1) {
    return [row.value ?? null];
  }
  return row.values ?? new Array(windowCount).fill(null);
}

function pushItem(known: Map<string, string[]>, item: Item, scope: PublicAggregateScopeDTO, field: string): void {
  if (item.subsystem && item.subsystem !== scope.kind.toLowerCase()) {
    throw new XormonException(
      `${field}: '${item.label}' is a '${item.subsystem}', not a '${scope.kind}'`,
      HttpStatus.BAD_REQUEST,
    );
  }
  const ids = known.get(item.hw_type);
  if (!ids) {
    throw new XormonException(
      `${field}: '${item.label}' is on platform '${item.hw_type}', which is outside scope.platforms`,
      HttpStatus.BAD_REQUEST,
    );
  }
  ids.push(item.item_id);
}

function dedupePlatforms(platforms: Platform[]): Platform[] {
  const seen = new Set<string>();
  return platforms.filter((platform) => {
    if (seen.has(platform.hw_type)) {
      return false;
    }
    seen.add(platform.hw_type);
    return true;
  });
}

export function aggregateValue(series: { [time: string]: number | string } | number | string | undefined): number | null {
  if (series === null || series === undefined) {
    return null;
  }
  if (typeof series !== 'object') {
    return numberOf(series);
  }
  const points = Object.entries(series)
    .map(([time, value]) => [time, numberOf(value)] as [string, number | null])
    .filter(([, value]) => value !== null);
  if (points.length === 0) {
    return null;
  }
  points.sort((left, right) => new Date(left[0]).getTime() - new Date(right[0]).getTime());
  return points[points.length - 1][1];
}

function numberOf(value: number | string): number | null {
  const asNumber = typeof value === 'number' ? value : Number(value);
  return typeof value !== 'boolean' && value !== null && value !== '' && Number.isFinite(asNumber) ? asNumber : null;
}

function byValue(direction: number) {
  const sortValue = (row: PublicAggregateRowDTO): number | null => (row.values ? row.values[0] ?? null : row.value ?? null);
  return (left: PublicAggregateRowDTO, right: PublicAggregateRowDTO): number => {
    const first = sortValue(left);
    const second = sortValue(right);
    if (first === null || second === null) {
      return first === second ? 0 : (first === null ? 1 : -1);
    }
    return direction * (first - second);
  };
}
