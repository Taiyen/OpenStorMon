import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  OTEL_GRANULARITY,
  OTEL_GRANULARITY_ORDER,
  OTEL_GRANULARITY_SECONDS,
  OTEL_SUBSYSTEM_FIRST_CLASSES,
} from '@xormon/common/constants/otel.constants';
import { CustomGroupItemGroup, ItemGroup as ItemGroupData } from '@xormon/common/customGroup.dto';
import {
  CreateOtelDestinationDTO,
  OtelDestinationDetail,
  OtelExportSelection,
  OtelExporterDestination,
  OtelExporterSelection,
  OtelExportSelectionDetail,
  OtelChanges,
  OtelGranularity,
  OtelPlan,
  OtelPlatformPreset,
  OtelResources,
  OtelTestDestinationDTO,
  OtelVolumeEstimate,
  UpdateOtelDestinationDTO,
} from '@xormon/common/otel.dto';
import { ITestSection } from '@xormon/common/microserviceResponse.dto';
import { OtelDestination } from '@xormon/entity/otelDestination.entity';
import { OtelExportSelection as OtelExportSelectionEntity } from '@xormon/entity/otelExportSelection.entity';
import { License } from '@xormon/config/License';
import { XormonException } from '@xormon/exception/xormon.exception';
import { App } from '@xormon/service/configuration/App';
import { Crypto } from '@xormon/service/configuration/Crypto';
import { ItemGroupWrapper } from '@xormon/service/custom_group/ItemGroupWrapper';
import { EntityManager, Repository } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';
import { OtelConnectionTest } from './OtelConnectionTest';
import { OtelPlanBuilder } from './OtelPlanBuilder';
import { OtelPlatforms } from './OtelPlatforms';
import { OtelResourceResolver } from './OtelResourceResolver';
import { OtelRouting } from './OtelRouting';

@Injectable()
export class OtelService {
  private static readonly MAX_RESOURCE_BATCH = 1000;

  private static plan: OtelPlan;

  constructor(
    @InjectRepository(OtelDestination)
    private destinationRepository: Repository<OtelDestination>
  ) {}

  getPlatforms(): OtelPlatformPreset[] {
    return OtelPlatforms.all();
  }

  async getPlan(): Promise<OtelPlan> {
    if (!OtelService.plan) {
      OtelService.plan = await OtelPlanBuilder.build(App.getVersion());
    }
    return OtelService.plan;
  }

  async getGranularities(_class: string, hwType: string, subsystem: string): Promise<OtelGranularity[]> {
    const plan = await this.getPlan();
    const order = OTEL_GRANULARITY_ORDER as readonly OtelGranularity[];

    const matching = plan.tables.filter(
      (table) =>
        table.subsystem === subsystem && (hwType ? table.hw_type === hwType : table.class === _class)
    );

    if (!matching.length) {
      return [...order];
    }

    const coarsest = matching.reduce(
      (worst, table) => Math.max(worst, order.indexOf(table.minGranularity)),
      0
    );

    return [...order].slice(coarsest);
  }

  async getResources(itemIds: string[]): Promise<OtelResources> {
    if (itemIds?.length > OtelService.MAX_RESOURCE_BATCH) {
      throw new XormonException(
        `At most ${OtelService.MAX_RESOURCE_BATCH} item ids per request`,
        HttpStatus.BAD_REQUEST
      );
    }

    const routes = await OtelRouting.get(Date.now());
    const { resources, unknown } = await OtelResourceResolver.resolve(itemIds ?? [], routes);

    return { resources, unknown: unknown.length ? unknown : undefined };
  }

  async getAllResources(after?: string, limit = OtelService.MAX_RESOURCE_BATCH): Promise<OtelResources> {
    const routes = await OtelRouting.get(Date.now());
    const page = await OtelResourceResolver.resolveAll(
      after,
      Math.min(limit, OtelService.MAX_RESOURCE_BATCH),
      routes
    );

    return { resources: page.resources, next: page.next };
  }

  async getResourceChanges(since?: string): Promise<OtelChanges> {
    const parsed = since ? new Date(since) : undefined;
    if (since && Number.isNaN(parsed.getTime())) {
      throw new XormonException(`'${since}' is not a valid timestamp`, HttpStatus.BAD_REQUEST);
    }

    return OtelResourceResolver.changedSince(parsed);
  }

  async getLicensedTechnologies(): Promise<string[]> {
    return License.getTechnologies(false, false);
  }

  async getExporterDestinations(): Promise<OtelExporterDestination[]> {
    await OtelRouting.get(Date.now());

    const destinations = await this.destinationRepository.find({
      where: { enabled: true },
      relations: { selections: true },
      order: { label: 'ASC' },
    });

    const licensed = new Set(await License.getTechnologies(false, false));
    const isLicensed = (selection: OtelExportSelectionEntity) =>
      licensed.has(selection.hw_type || selection.class);

    const out: OtelExporterDestination[] = [];

    for (const destination of destinations) {
      const quirks = OtelPlatforms.quirks(destination.platform);
      const token = destination.api_token ? await Crypto.decrypt(destination.api_token) : undefined;
      const headers = OtelPlatforms.headers(destination.platform, destination.headers, token);

      out.push({
        otel_destination_id: destination.otel_destination_id,
        label: destination.label,
        platform: destination.platform,
        endpoint: OtelPlatforms.resolveEndpoint(destination.platform, destination.endpoint),
        interval_minutes: destination.interval_minutes,
        headers,
        quirks,
        selections: (await Promise.all(
          (destination.selections ?? [])
            .filter((selection) => selection.enabled && isLicensed(selection))
            .map((selection) => this.exporterSelections(selection))
        )).flat(),
      });
    }

    return out;
  }

  /**
   * The exporter reads one table per selection, and for a class-wide one it would pick the first table of the
   * class (e.g. 3par for storage). Split it into one selection per hw_type its resolved items actually cover.
   */
  private async exporterSelections(selection: OtelExportSelectionEntity): Promise<OtelExporterSelection[]> {
    const base = {
      otel_selection_id: selection.otel_selection_id,
      class: selection.class,
      subsystem: selection.subsystem,
      granularity: selection.granularity,
      metrics: selection.metrics ?? [],
      configuration: selection.configuration ?? undefined,
      enabled: selection.enabled,
    };
    const byHwType = await OtelRouting.sourcesFor(selection.otel_selection_id);

    // keeps the exporter's "no sources resolved" log; a class-wide one has no table to name, so it is left out
    if (!byHwType.size) {
      return selection.hw_type ? [{ ...base, hw_type: selection.hw_type, sources: [] }] : [];
    }
    return [...byHwType].map(([hw_type, sources]) => ({ ...base, hw_type, sources }));
  }

  async getDestinations(): Promise<OtelDestinationDetail[]> {
    const destinations = await this.destinationRepository.find({
      relations: this.destinationRelations(),
      order: { label: 'ASC' },
    });

    return destinations.map((destination) => this.formatDestination(destination));
  }

  async getDestination(otel_destination_id: string): Promise<OtelDestinationDetail> {
    const destination = await this.destinationRepository.findOne({
      where: { otel_destination_id },
      relations: this.destinationRelations(),
    });

    if (!destination) {
      throw new XormonException('OTel destination not found', HttpStatus.NOT_FOUND);
    }

    return this.formatDestination(destination);
  }

  async createDestination(dto: CreateOtelDestinationDTO, user_id?: number): Promise<OtelDestinationDetail> {
    await this.validate(dto);

    const otel_destination_id = uuidv4();

    await this.destinationRepository.manager.transaction(async (manager) => {
      await manager.getRepository(OtelDestination).save({
        otel_destination_id,
        label: dto.label,
        platform: dto.platform,
        endpoint: OtelPlatforms.resolveEndpoint(dto.platform, dto.endpoint),
        api_token: dto.api_token ? await Crypto.encrypt(dto.api_token) : null,
        headers: dto.headers ?? null,
        enabled: dto.enabled ?? true,
        interval_minutes: dto.interval_minutes ?? 5,
        user_id: user_id ?? null,
      });

      await this.saveSelections(manager, otel_destination_id, dto.selections ?? []);
    });

    OtelRouting.invalidate();
    return this.getDestination(otel_destination_id);
  }

  async updateDestination(
    otel_destination_id: string,
    dto: UpdateOtelDestinationDTO,
    user_id?: number
  ): Promise<OtelDestinationDetail> {
    const existing = await this.destinationRepository.findOneBy({ otel_destination_id });
    if (!existing) {
      throw new XormonException('OTel destination not found', HttpStatus.NOT_FOUND);
    }

    await this.validate(dto);

    await this.destinationRepository.manager.transaction(async (manager) => {
      await manager.getRepository(OtelDestination).save({
        otel_destination_id,
        label: dto.label,
        platform: dto.platform,
        endpoint: OtelPlatforms.resolveEndpoint(dto.platform, dto.endpoint),
        api_token:
          dto.api_token === undefined
            ? existing.api_token
            : dto.api_token === ''
              ? null
              : await Crypto.encrypt(dto.api_token),
        headers: dto.headers ?? null,
        enabled: dto.enabled ?? true,
        interval_minutes: dto.interval_minutes ?? 5,
        user_id: user_id ?? existing.user_id ?? null,
      });

      await manager.getRepository(OtelExportSelectionEntity).delete({ otel_destination_id });
      await this.saveSelections(manager, otel_destination_id, dto.selections ?? []);
    });

    OtelRouting.invalidate();
    return this.getDestination(otel_destination_id);
  }

  async setEnabled(otel_destination_id: string, enabled: boolean): Promise<OtelDestinationDetail> {
    const existing = await this.destinationRepository.findOneBy({ otel_destination_id });
    if (!existing) {
      throw new XormonException('OTel destination not found', HttpStatus.NOT_FOUND);
    }

    await this.destinationRepository.update({ otel_destination_id }, { enabled });

    OtelRouting.invalidate();
    return this.getDestination(otel_destination_id);
  }

  async deleteDestination(otel_destination_id: string): Promise<boolean> {
    const result = await this.destinationRepository.delete({ otel_destination_id });
    if (!result.affected) {
      throw new XormonException('OTel destination not found', HttpStatus.NOT_FOUND);
    }
    OtelRouting.invalidate();
    return true;
  }

  async testDestination(dto: OtelTestDestinationDTO): Promise<ITestSection[]> {
    const existing = dto.otel_destination_id
      ? await this.destinationRepository.findOneBy({ otel_destination_id: dto.otel_destination_id })
      : null;
    if (dto.otel_destination_id && !existing) {
      throw new XormonException('OTel destination not found', HttpStatus.NOT_FOUND);
    }

    const platform = dto.platform ?? existing?.platform;
    if (!platform || !OtelPlatforms.exists(platform)) {
      throw new XormonException(`Unknown platform '${platform}'`, HttpStatus.BAD_REQUEST);
    }
    const endpoint = dto.endpoint?.trim() || existing?.endpoint;
    if (!endpoint) {
      throw new XormonException('Endpoint is required', HttpStatus.BAD_REQUEST);
    }

    // same semantics as update: undefined keeps the stored token, '' tests without one
    const token = dto.api_token === undefined
      ? existing?.api_token ? await Crypto.decrypt(existing.api_token) : undefined
      : dto.api_token;

    return OtelConnectionTest.run(platform, endpoint, OtelPlatforms.headers(platform, dto.headers ?? existing?.headers, token), !!token);
  }

  async estimateVolume(selection: OtelExportSelection): Promise<OtelVolumeEstimate> {
    const itemIds = new Set<string>();

    for (const group of selection.groups ?? []) {
      const items = await ItemGroupWrapper.getItemsByData(
        group as ItemGroupData,
        selection.subsystem,
        selection.hw_type,
        selection.class
      );
      items.forEach((item) => itemIds.add(item.item_id));
    }

    const metrics = selection.metrics?.length ?? 0;
    const seconds = OTEL_GRANULARITY_SECONDS[selection.granularity] ?? 60;
    const perMinute = (itemIds.size * metrics * 60) / seconds;

    return {
      items: itemIds.size,
      metrics,
      granularity: selection.granularity,
      dataPointsPerMinute: Math.round(perMinute),
      dataPointsPerDay: Math.round(perMinute * 60 * 24),
    };
  }

  private destinationRelations() {
    return {
      selections: {
        groups: {
          items: { _item: true },
          parents: { _item: true },
          regex_parents: true,
          tags: { _tag: true },
          parent_tags: { _tag: true },
        },
      },
    };
  }

  private formatDestination(destination: OtelDestination): OtelDestinationDetail {
    return {
      otel_destination_id: destination.otel_destination_id,
      label: destination.label,
      platform: destination.platform,
      endpoint: OtelPlatforms.resolveEndpoint(destination.platform, destination.endpoint),
      enabled: destination.enabled,
      interval_minutes: destination.interval_minutes,
      headers: destination.headers ?? undefined,
      has_token: !!destination.api_token,
      created: destination.created,
      updated: destination.updated,
      selections: (destination.selections ?? []).map((selection) => this.formatSelection(selection)),
    };
  }

  private formatSelection(selection: OtelExportSelectionEntity): OtelExportSelectionDetail {
    return {
      otel_selection_id: selection.otel_selection_id,
      class: selection.class,
      hw_type: selection.hw_type ?? undefined,
      subsystem: selection.subsystem,
      granularity: selection.granularity,
      metrics: selection.metrics ?? [],
      configuration: selection.configuration ?? undefined,
      enabled: selection.enabled,
      custom_group_id: selection.custom_group_id ?? undefined,
      groups: ItemGroupWrapper.formatItemGroups<CustomGroupItemGroup>(selection.groups ?? []),
    };
  }

  private async saveSelections(
    manager: EntityManager,
    otel_destination_id: string,
    selections: OtelExportSelection[]
  ): Promise<void> {
    for (const selection of selections) {
      const otel_selection_id = uuidv4();

      await manager.getRepository(OtelExportSelectionEntity).save({
        otel_selection_id,
        otel_destination_id,
        class: selection.class,
        hw_type: selection.hw_type ?? null,
        subsystem: selection.subsystem,
        granularity: selection.granularity,
        metrics: selection.metrics,
        configuration: selection.configuration?.length ? selection.configuration : null,
        enabled: selection.enabled ?? true,
        custom_group_id: selection.custom_group_id ?? null,
      });

      if (selection.custom_group_id) {
        continue;
      }

      for (const group of selection.groups ?? []) {
        await ItemGroupWrapper.saveItemGroup(
          group as ItemGroupData,
          undefined,
          undefined,
          manager as never,
          otel_selection_id
        );
      }
    }
  }

  private async validate(dto: CreateOtelDestinationDTO): Promise<void> {
    if (!dto.label?.trim()) {
      throw new XormonException('Label is required', HttpStatus.BAD_REQUEST);
    }

    if (!OtelPlatforms.exists(dto.platform)) {
      throw new XormonException(`Unknown platform '${dto.platform}'`, HttpStatus.BAD_REQUEST);
    }

    if (!dto.endpoint?.trim()) {
      throw new XormonException('Endpoint is required', HttpStatus.BAD_REQUEST);
    }

    let parsed: URL;
    try {
      parsed = new URL(dto.endpoint);
    } catch {
      throw new XormonException(`Endpoint '${dto.endpoint}' is not a valid URL`, HttpStatus.BAD_REQUEST);
    }
    if (!['http:', 'https:'].includes(parsed.protocol) || !parsed.hostname) {
      throw new XormonException(
        `Endpoint '${dto.endpoint}' must start with http:// or https://`,
        HttpStatus.BAD_REQUEST
      );
    }

    if (dto.interval_minutes !== undefined) {
      const interval = dto.interval_minutes;
      if (interval < 5 || interval > 60 || interval % 5 !== 0) {
        throw new XormonException(
          'Interval must be between 5 and 60 minutes, in steps of 5',
          HttpStatus.BAD_REQUEST
        );
      }
    }

    if (!dto.selections?.length) {
      throw new XormonException('At least one selection is required', HttpStatus.BAD_REQUEST);
    }

    for (const selection of dto.selections) {
      await this.validateSelection(selection);
    }
  }

  private isMeaningfulRule(group: ItemGroupData): boolean {
    return !!(
      group?.item_ids?.length ||
      group?.regex?.some((regex) => regex?.length) ||
      group?.tags?.length ||
      group?.parents?.item_ids?.length ||
      group?.parents?.regex?.some((entry) => entry?.regex?.length) ||
      group?.parents?.tags?.length
    );
  }

  private validateGranularity(granularity: OtelGranularity): void {
    if (!Object.keys(OTEL_GRANULARITY).includes(granularity)) {
      throw new XormonException(`Unknown granularity '${granularity}'`, HttpStatus.BAD_REQUEST);
    }
  }

  private async validateSelection(selection: OtelExportSelection): Promise<void> {
    if (!selection.class || !selection.subsystem) {
      throw new XormonException('Selection needs a class and a subsystem', HttpStatus.BAD_REQUEST);
    }

    if (!OTEL_SUBSYSTEM_FIRST_CLASSES.includes(selection.class) && !selection.hw_type) {
      throw new XormonException(
        `Selection ${selection.class}/${selection.subsystem} needs a HW type`,
        HttpStatus.BAD_REQUEST
      );
    }

    // storage / san are licensed per class, everything else per hw_type;
    // getTechnologies() returns both, so one lookup covers both cases
    if (selection.enabled !== false && !(await this.getLicensedTechnologies()).includes(selection.hw_type || selection.class)) {
      throw new XormonException(
        `No valid license for '${selection.hw_type || selection.class}'`,
        HttpStatus.PAYMENT_REQUIRED
      );
    }

    this.validateGranularity(selection.granularity);

    const allowed = await this.getGranularities(selection.class, selection.hw_type, selection.subsystem);
    if (!allowed.includes(selection.granularity)) {
      throw new XormonException(
        `Granularity '${selection.granularity}' is not available for ${selection.class}/${selection.subsystem}` +
        ` - the finest is '${allowed[0]}'`,
        HttpStatus.BAD_REQUEST
      );
    }

    if (!selection.metrics?.length && !selection.configuration?.length) {
      throw new XormonException(
        `Selection ${selection.class}/${selection.subsystem} has no metrics or configuration keys selected`,
        HttpStatus.BAD_REQUEST
      );
    }

    if (!selection.custom_group_id && !(selection.groups ?? []).some((group) => this.isMeaningfulRule(group))) {
      throw new XormonException(
        `Selection ${selection.class}/${selection.subsystem} needs at least one item rule`,
        HttpStatus.BAD_REQUEST
      );
    }

    const knownMetrics = new Set<string>();
    const knownConfiguration = new Set<string>();

    for (const group of selection.groups ?? []) {
      for (const metric of await ItemGroupWrapper.getMetricsByData(
        group as ItemGroupData, selection.subsystem, selection.hw_type, selection.class, 'exporter'
      )) {
        knownMetrics.add(metric.metric);
      }

      for (const property of await ItemGroupWrapper.getPropertiesByData(
        group as ItemGroupData, selection.subsystem, selection.hw_type, selection.class, 'exporter'
      )) {
        knownConfiguration.add(property.property_name);
      }
    }

    const unknownMetrics = (selection.metrics ?? []).filter((metric) => !knownMetrics.has(metric));
    if (unknownMetrics.length) {
      throw new XormonException(
        `Unknown metrics for ${selection.class}/${selection.subsystem}: ${unknownMetrics.join(', ')}`,
        HttpStatus.BAD_REQUEST
      );
    }

    const unknownConfiguration = (selection.configuration ?? []).filter((key) => !knownConfiguration.has(key));
    if (unknownConfiguration.length) {
      throw new XormonException(
        `Unknown configuration keys for ${selection.class}/${selection.subsystem}: ${unknownConfiguration.join(', ')}`,
        HttpStatus.BAD_REQUEST
      );
    }
  }
}
