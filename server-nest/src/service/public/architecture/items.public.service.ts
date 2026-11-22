import { HttpStatus, Injectable } from '@nestjs/common';
import type { Item } from '@dto/architecture.dto';
import type {
  PublicItemRowDTO,
  PublicItemsContainerEchoDTO,
  PublicItemsDataDTO,
  PublicItemsRequestDTO,
} from './architecture.public.dto';
import type { PropertyCondition } from '../../../common/util/PropertyCoerce';
import { XormonException } from '../../../exception/xormon.exception';
import { ACLCheck } from '../../acl/ACLCheck';
import { ArchitectureService } from '../../architecture/architecture.service';
import { addRootParent, ObjectItemToArchItem } from '../../metrics/Definitions';
import { sortItemsLikeUi } from '../common/item.public.resolve';
import { rootParentOf, withVisibleRootParents } from '../exporter/root-parent';
import { PropertyConditionFilter } from '../common/property-filter';
import type { PublicCaller } from '../common/public-caller';
import { PublicItemResolver } from '../common/public-item.resolver';
import { deviceLevelItems } from './device-level.public';

@Injectable()
export class ItemsPublicService {
  constructor(
    private readonly itemResolver: PublicItemResolver,
    private readonly architectureService: ArchitectureService,
    private readonly propertyFilter: PropertyConditionFilter,
  ) {}

  async query(caller: PublicCaller, body: PublicItemsRequestDTO): Promise<PublicItemsDataDTO> {
    if (!body?.subject) {
      throw new XormonException('subject is required', HttpStatus.BAD_REQUEST);
    }
    const subject = body.subject;
    const devices = subject.devices === true;
    const hasKind = Boolean(subject.hw_type || subject.subsystem || devices);
    const hasNames = Array.isArray(subject.names) && subject.names.length > 0;
    const hasContainer = Boolean(subject.container?.label || subject.container?.item_id);
    if (!hasKind && !hasNames && !hasContainer) {
      throw new XormonException('subject needs hw_type, subsystem, devices, names or a container', HttpStatus.BAD_REQUEST);
    }
    if (devices && (hasNames || hasContainer)) {
      throw new XormonException('subject.devices takes no names or container', HttpStatus.BAD_REQUEST);
    }

    const kind = subject.class || subject.hw_type || subject.subsystem
      ? await this.itemResolver.validateSubject({
        class: subject.class,
        hw_type: subject.hw_type,
        subsystem: subject.subsystem,
      })
      : undefined;

    const container = hasContainer ? await this.resolveContainer(caller, subject.container) : undefined;
    let items: Item[] = [];
    let notInContainer = 0;

    if (hasNames) {
      items = await this.itemResolver.resolveNames(caller, subject.names, kind);
      if (container) {
        const kept = items.filter((item) => isDirectChild(item, container.item_id));
        notInContainer = items.length - kept.length;
        items = kept;
      }
    } else if (devices) {
      items = await deviceLevelItems(this.architectureService, {
        class: kind?.class,
        hw_type: kind?.hw_type,
        subsystem: kind?.subsystem,
      });
    } else {
      const rows = await this.architectureService.getItems({
        subsystem: kind?.subsystem,
        hw_type: kind?.hw_type,
        _class: kind?.class,
        parents: container ? [container.item_id] : undefined,
        withParents: true,
      });
      items = addRootParent(ObjectItemToArchItem(rows.filter(Boolean)));
    }

    const allowed = new Set(items.length ? await ACLCheck.filterItems(caller.group_ids, items.map((item) => item.item_id)) : []);
    items = items.filter((item) => allowed.has(item.item_id));

    const filtered = await this.propertyFilter.filter(items, body.conditions as PropertyCondition[] | undefined);
    items = sortItemsLikeUi(filtered.items);

    const echo = container ? toContainerEcho(container) : undefined;
    if (body.count) {
      return {
        count: items.length,
        ...(echo ? { container: echo } : {}),
        ...(notInContainer ? { items_dropped: { not_in_container: notInContainer } } : {}),
      };
    }

    const page = body.page ?? 1;
    const limit = body.limit ?? 100;
    const start = (page - 1) * limit;
    return {
      count: items.length,
      page,
      limit,
      items: await withVisibleRootParents(caller, items.slice(start, start + limit).map((item): PublicItemRowDTO => ({
        item_id: item.item_id,
        label: item.label,
        hw_type: item.hw_type,
        subsystem: item.subsystem,
        root_parent: rootParentOf(item),
      }))),
      ...(echo ? { container: echo } : {}),
      ...(notInContainer ? { items_dropped: { not_in_container: notInContainer } } : {}),
    };
  }

  private async resolveContainer(caller: PublicCaller, container: { label?: string; item_id?: string; hw_type?: string; subsystem?: string }): Promise<Item> {
    if (container.item_id) {
      const [item] = await this.itemResolver.requireVisibleByIds(caller, [container.item_id]);
      return item;
    }
    const subject = container.hw_type || container.subsystem
      ? await this.itemResolver.validateSubject({ hw_type: container.hw_type, subsystem: container.subsystem })
      : undefined;
    const [item] = await this.itemResolver.resolveNames(caller, [container.label], subject);
    return item;
  }
}

function isDirectChild(item: Item, containerId: string): boolean {
  return (item.parents ?? []).some((parent) => parent.item_id === containerId);
}

function toContainerEcho(item: Item): PublicItemsContainerEchoDTO {
  return {
    item_id: item.item_id,
    label: item.label,
    hw_type: item.hw_type,
    subsystem: item.subsystem,
  };
}
