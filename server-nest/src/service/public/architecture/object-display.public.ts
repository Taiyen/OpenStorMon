import { In } from 'typeorm';
import type { PublicObjectDisplayDTO } from './architecture.public.dto';
import { getDataSource } from '../../../config/dataSource';
import { Class } from '../../../entity/class.entity';
import { HwType } from '../../../entity/hwType.entity';
import { Subsystem } from '../../../entity/subsystem.entity';
import { URL } from '../../menu/menu/URL';

export type PublicObjectKeys = {
  item_id?: string;
  hw_type?: string;
  subsystem?: string;
  class?: string | null;
};

export type WithDisplay<T> = T & { class: string | null } & Required<PublicObjectDisplayDTO>;

type HwTypeInfo = { class: string | null; label: string | null };

/** Reads class/hw_type/subsystem display names and UI page once per answer; unknown names or pages come back null instead of guessed. */
export class PublicObjectDisplay {
  private constructor(
    private readonly classLabels: Map<string, string | null>,
    private readonly hwTypes: Map<string, HwTypeInfo>,
    private readonly subsystemLabels: Map<string, Map<string, string | null>>,
  ) {}

  /** Reads the names for every object given, in one go. An answer without objects reads nothing. */
  static async for(objects: readonly (PublicObjectKeys | null | undefined)[]): Promise<PublicObjectDisplay> {
    const hwTypes = [...new Set(objects.map((object) => object?.hw_type).filter((hwType): hwType is string => typeof hwType === 'string' && hwType !== ''))];
    if (hwTypes.length === 0) {
      return new PublicObjectDisplay(new Map(), new Map(), new Map());
    }

    const dataSource = getDataSource();
    // fetch all hw_types, not just the rows' own: an item's page can live under another platform's hw_type
    const [classRows, hwTypeRows, subsystemRows] = await Promise.all([
      dataSource.getRepository(Class).find({ select: { _class: true, label: true } }),
      dataSource.getRepository(HwType).find({ select: { hw_type: true, label: true, class: true } }),
      dataSource.getRepository(Subsystem).find({ select: { hw_type: true, subsystem: true, label: true }, where: { hw_type: In(hwTypes) } }),
    ]);

    const classLabels = new Map<string, string | null>();
    for (const row of classRows ?? []) {
      classLabels.set(row._class, named(row.label));
    }
    const hwTypeInfo = new Map<string, HwTypeInfo>();
    for (const row of hwTypeRows ?? []) {
      hwTypeInfo.set(row.hw_type, { class: row.class || null, label: named(row.label) });
    }
    const subsystemLabels = new Map<string, Map<string, string | null>>();
    for (const row of subsystemRows ?? []) {
      if (!subsystemLabels.has(row.hw_type)) {
        subsystemLabels.set(row.hw_type, new Map());
      }
      subsystemLabels.get(row.hw_type).set(row.subsystem, named(row.label));
    }
    return new PublicObjectDisplay(classLabels, hwTypeInfo, subsystemLabels);
  }

  /** Adds class/labels/ui_path; keeps a class the row already has. */
  decorate<T extends PublicObjectKeys>(row: T): WithDisplay<T> {
    return { ...row, ...this.displayOf(row) } as WithDisplay<T>;
  }

  /** Same fields as decorate, without spreading — for legacy rows whose own hw_type must stay put. */
  displayOf(keys: PublicObjectKeys): { class: string | null } & Required<PublicObjectDisplayDTO> {
    const hwType = keys.hw_type ? this.hwTypes.get(keys.hw_type) : undefined;
    const cls = keys.class || hwType?.class || null;
    const link = keys.item_id && keys.hw_type && keys.subsystem
      ? URL.uiLinkOf(
        { class: cls, hw_type: keys.hw_type, subsystem: keys.subsystem, item_id: keys.item_id },
        (pageHwType) => this.hwTypes.get(pageHwType)?.class,
      )
      : null;
    return {
      class: cls,
      class_label: cls ? this.classLabels.get(cls) ?? null : null,
      hw_type_label: hwType?.label ?? null,
      subsystem_label: keys.hw_type && keys.subsystem ? this.subsystemLabels.get(keys.hw_type)?.get(keys.subsystem) ?? null : null,
      ui_path: link?.ui_path ?? null,
    };
  }
}

/** A blank name is no name: the client falls back to the key instead of showing nothing. */
function named(label: string | null | undefined): string | null {
  return typeof label === 'string' && label.trim() !== '' ? label : null;
}
