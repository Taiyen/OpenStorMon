
import { TableCell, TableHeader, UnitPrefix } from "@dto/pageResponse.dto";
import { Unit } from "@dto/subsystemMetricsResponse.dto";
import { UnitUtil } from "@dto/util/UnitUtil";
import { XmTableEntry } from "src/component/table/tableTypes";
import { UnitHelper } from "src/util/UnitHelper";

interface ColForExport {
  magnitude: number;
  label: string;
  labelForExport?: string;
}

export class TableHeaderMagnitude extends TableHeader implements ColForExport {
  magnitude: number;
  label: string;
  labelForExport?: string;
  name: string;
}

export interface BoxColumn {
  items: TableHeaderMagnitude[];
  groupTitle?: string;
  groupId?: string;
}

export class KTC implements XmTableEntry {
  key: string | number;
  data: TableCell[];
  rendered?: Record<string, Record<string, string | number>>;
}

interface AddColPropsBase {
  value: string;
  shortcut: string;
  unit: Unit;
  wrappedValue?: string;
}

interface AddColPropsPrefix extends AddColPropsBase {
  prefix: UnitPrefix;
  multiplier: 1000 | 1024;
}

interface AddColPropsMaxPrefix extends AddColPropsBase {
  order: number;
  rows: TableCell[][];
}

export const getAddColProps = (parm: AddColPropsPrefix | AddColPropsMaxPrefix): ColForExport => {
  const { shortcut, unit, value, wrappedValue } = parm;
  const getProps = (unitSizedShortcut: string, magnitude: number) => {
    const label = UnitHelper.formatUnitColHeader(wrappedValue ?? value, unitSizedShortcut);
    const labelForExport = UnitHelper.formatUnitColHeader(value, unitSizedShortcut);
    return { magnitude, label, labelForExport };
  };

  if (haveObjPrefix(parm)) {
    const { multiplier, prefix } = parm;
    const unitSizedShortcut = prefix + shortcut;
    const magnitude = UnitUtil.getMagnitude(unit, prefix, multiplier);

    return getProps(unitSizedShortcut, magnitude);
  }

  const { order, rows } = parm;
  const max = Math.max(...rows.map(({ [order]: { value } }) => +value.join()));
  const { magnitude, unitSizedShortcut } = UnitUtil.sizeUnit(max, shortcut, unit);

  return getProps(unitSizedShortcut, magnitude);
};

const haveObjPrefix = (obj: AddColPropsPrefix | AddColPropsMaxPrefix): obj is AddColPropsPrefix => (obj as AddColPropsPrefix).prefix !== undefined;