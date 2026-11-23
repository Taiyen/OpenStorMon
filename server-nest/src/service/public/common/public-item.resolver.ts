import { HttpStatus, Injectable } from '@nestjs/common';
import { In, Raw } from 'typeorm';
import type { FindOptionsWhere } from 'typeorm';
import type { Item } from '@dto/architecture.dto';
import { getDataSource } from '../../../config/dataSource';
import { HwType } from '../../../entity/hwType.entity';
import { ObjectItem } from '../../../entity/objectItem.entity';
import { Subsystem } from '../../../entity/subsystem.entity';
import { XormonException } from '../../../exception/xormon.exception';
import { ACLCheck } from '../../acl/ACLCheck';
import { addRootParent, ObjectItemToArchItem } from '../../metrics/Definitions';
import { pickUniqueVisibleByName, toPublicItemCandidate } from './item.public.resolve';
import { PublicObjectDisplay } from '../architecture/object-display.public';
import type { PublicCaller } from './public-caller';

// Narrows names when combined with them, or alone selects every visible item of that kind.
export type PublicSubject = {
  class?: string;
  hw_type?: string;
  subsystem?: string;
};

const NOT_VISIBLE = 'Item not visible';

// Item addressing shared by all public doors; the ACL is always the caller's.
@Injectable()
export class PublicItemResolver {
  // 403 for unknown and invisible ids alike, so a foreign id can't be probed for existence.
  async requireVisibleByIds(caller: PublicCaller, ids: (string | number)[]): Promise<Item[]> {
    const unique = Array.from(new Set(ids.map((id) => String(id))));
    if (unique.length === 0) {
      return [];
    }
    const items = await this.loadItems({ item_id: In(unique) });
    const visible = await this.visibleOnly(caller, items);
    if (visible.length !== unique.length) {
      throw new XormonException(NOT_VISIBLE, HttpStatus.FORBIDDEN);
    }
    return visible;
  }

  // Resolved against the caller-visible set only: 0 matches -> 404, 1 -> item, 2+ -> 409.
  async resolveNames(caller: PublicCaller, names: string[], subject?: PublicSubject, withinIds?: string[]): Promise<Item[]> {
    const resolved: Item[] = [];
    for (const name of names) {
      const kind = { ...this.subjectWhere(subject), ...(withinIds ? { item_id: In(withinIds) } : {}) };
      const candidates = await this.loadItems([{ ...kind, label: name }, { ...kind, alias: name }]);
      const visible = await this.visibleOnly(caller, candidates);
      // Only build display candidates when there's an actual 409 choice to show.
      const display = visible.length > 1 ? await PublicObjectDisplay.for(visible) : null;
      resolved.push(pickUniqueVisibleByName(
        visible,
        name,
        display ? (item) => ({ ...toPublicItemCandidate(item), ...candidateDisplay(display, item) }) : undefined,
      ));
    }
    return resolved;
  }

  async itemsOfSubject(caller: PublicCaller, subject: PublicSubject): Promise<Item[]> {
    const items = await this.loadItems(this.subjectWhere(subject));
    return this.visibleOnly(caller, items);
  }

  // Accepts case variants while keeping the subsystem key stored by NG.
  async validateSubject(subject: PublicSubject): Promise<PublicSubject> {
    const normalized: PublicSubject = {
      ...(subject.class ? { class: subject.class.toLowerCase() } : {}),
      ...(subject.hw_type ? { hw_type: subject.hw_type.toLowerCase() } : {}),
      ...(subject.subsystem ? { subsystem: subject.subsystem.toLowerCase() } : {}),
    };
    const hwTypes = getDataSource().getRepository(HwType);
    if (normalized.hw_type) {
      const hwType = await hwTypes.findOneBy({ hw_type: normalized.hw_type });
      if (!hwType) {
        throw new XormonException(`subject.hw_type '${normalized.hw_type}' is unknown`, HttpStatus.BAD_REQUEST);
      }
      if (normalized.class && hwType.class !== normalized.class) {
        throw new XormonException(`subject.hw_type '${normalized.hw_type}' is not in class '${normalized.class}'`, HttpStatus.BAD_REQUEST);
      }
    } else if (normalized.class) {
      if (!(await hwTypes.findOneBy({ class: normalized.class }))) {
        throw new XormonException(`subject.class '${normalized.class}' is unknown`, HttpStatus.BAD_REQUEST);
      }
    }
    if (normalized.subsystem) {
      const where: FindOptionsWhere<Subsystem> = {
        subsystem: Raw(alias => `LOWER(${alias}) = :subsystem`, { subsystem: normalized.subsystem }),
        ...(normalized.hw_type ? { hw_type: normalized.hw_type } : {}),
        ...(normalized.class ? { hw_type_entity: { class: normalized.class } } : {}),
      };
      const matches = await getDataSource().getRepository(Subsystem).find({ where });
      const keys = [...new Set(matches.map(match => match.subsystem))];
      if (keys.length === 0) {
        throw new XormonException(
          `subject.subsystem '${normalized.subsystem}' is unknown${normalized.hw_type ? ` for hw_type '${normalized.hw_type}'` : ''}`,
          HttpStatus.BAD_REQUEST,
        );
      }
      if (keys.length > 1) {
        throw new XormonException(
          `subject.subsystem '${normalized.subsystem}' is ambiguous; narrow subject.hw_type`, HttpStatus.BAD_REQUEST,
        );
      }
      normalized.subsystem = keys[0];
    }
    return normalized;
  }

  private subjectWhere(subject?: PublicSubject): FindOptionsWhere<ObjectItem> {
    const where: FindOptionsWhere<ObjectItem> = {};
    if (subject?.hw_type) {
      where.hw_type = subject.hw_type;
    }
    if (subject?.subsystem) {
      where.subsystem = subject.subsystem;
    }
    if (subject?.class) {
      where.hw_type_entity = { class: subject.class };
    }
    return where;
  }

  // TypeORM already excludes soft-deleted rows here.
  private async loadItems(where: FindOptionsWhere<ObjectItem> | FindOptionsWhere<ObjectItem>[]): Promise<Item[]> {
    const rows = await getDataSource().getRepository(ObjectItem).find({
      where,
      relations: {
        hw_type_entity: true,
        parents: { _parent: true },
      },
    });
    return addRootParent(ObjectItemToArchItem(rows));
  }

  // Same ACL rating as ACLCheck.filterItemsWithRequest, just without a Request.
  private async visibleOnly(caller: PublicCaller, items: Item[]): Promise<Item[]> {
    if (items.length === 0) {
      return [];
    }
    const allowed = new Set(await ACLCheck.filterItems(caller.group_ids, items.map((item) => item.item_id)));
    return items.filter((item) => allowed.has(item.item_id));
  }
}

// Keeps the item's own class if it already has one.
function candidateDisplay(display: PublicObjectDisplay, item: Item) {
  const shown = display.displayOf({ item_id: item.item_id, hw_type: item.hw_type, subsystem: item.subsystem, class: item.class ?? null });
  return {
    class_label: shown.class_label,
    hw_type_label: shown.hw_type_label,
    subsystem_label: shown.subsystem_label,
    ui_path: shown.ui_path,
  };
}
