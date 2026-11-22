import { In } from 'typeorm';
import type { Item } from '@dto/architecture.dto';
import { getDataSource } from '../../../config/dataSource';
import { ObjectItem } from '../../../entity/objectItem.entity';
import type { ArchitectureService } from '../../architecture/architecture.service';
import { addRootParent, isRootSubsystem, ObjectItemToArchItem, rootSubsystems } from '../../metrics/Definitions';

export type DeviceLevelFilter = { class?: string; hw_type?: string; subsystem?: string };

const WITH_PARENTS = { parents: { _parent: true }, hw_type_entity: true } as const;

/** NG's own root rule: a root kind of its platform with no parent of a root kind (a group or manager above it is no root). */
export function isDeviceLevel(item: ObjectItem): boolean {
  if (!isRootSubsystem(item.hw_type, item.subsystem)) {
    return false;
  }
  return !(item.parents ?? []).some((relation) => relation._parent && isRootSubsystem(relation._parent.hw_type, relation._parent.subsystem));
}

/** The device-level objects NG's screens list: every getRootItems row, plus every object NG's root rule keeps. */
export async function deviceLevelItems(architecture: Pick<ArchitectureService, 'getRootItems'>, filter: DeviceLevelFilter = {}): Promise<Item[]> {
  const repository = getDataSource().getRepository(ObjectItem);
  const rootKinds = [...new Set(['device', ...Object.values(rootSubsystems)])];
  const [roots, candidates] = await Promise.all([
    architecture.getRootItems(),
    repository.find({
      relations: WITH_PARENTS,
      where: {
        subsystem: In(rootKinds),
        ...(filter.hw_type ? { hw_type: filter.hw_type } : {}),
        ...(filter.class ? { hw_type_entity: { class: filter.class } } : {}),
      },
    }),
  ]);

  const byId = new Map<string, ObjectItem>();
  for (const item of candidates) {
    if (isDeviceLevel(item)) {
      byId.set(item.item_id, item);
    }
  }
  // the legacy roots stay listed; read again with their parents so each row names its root parent
  const missing = [...new Set(roots.map((item) => item.item_id))].filter((id) => !byId.has(id));
  if (missing.length) {
    for (const item of await repository.find({ relations: WITH_PARENTS, where: { item_id: In(missing) } })) {
      byId.set(item.item_id, item);
    }
  }

  const kept = [...byId.values()].filter((item) =>
    (!filter.class || item.hw_type_entity?.class === filter.class)
    && (!filter.hw_type || item.hw_type === filter.hw_type)
    && (!filter.subsystem || item.subsystem === filter.subsystem));
  return addRootParent(ObjectItemToArchItem(kept));
}
