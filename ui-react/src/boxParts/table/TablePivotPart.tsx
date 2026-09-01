import { UNIT } from '@const/subsystemMetricsResponse.constants';
import { TableBase } from "@dto/pageResponse.dto";
import { UnitUtil } from '@dto/util/UnitUtil';
import { FC } from "react";
import { BoxPart } from "../BoxPart";
import Table, { getColName } from "./Table";
import { GridColumn, KTC, getAddColProps } from './utils';

const TablePivotPart: FC<BoxPart<TableBase>> = ({ box }) => {
  const [columns, data] = pivotTable(box);
  return <Table export={box.export} columns={columns} data={data} pivot={true} orientation={box.orientation} />;
}

const pivotTable = ({ rows, header }: TableBase): [GridColumn[], KTC[]] => {
  const data: KTC[] = [];
  const gridColumns: GridColumn[] = [];
  rows.forEach((tca, index) => data.push({ key: index, data: tca, rendered: {} }));
  header.sort((a, b) => a.order - b.order);
  for (const col of header) {
    const { shortcut, order, value, unit, number, prefix, multiplier } = col;
    const name = getColName(col);
    if (!number || !unit || unit === UNIT.timestamp) {
      gridColumns.push({ items: [{ ...col, label: value, magnitude: null, name }] });
      data.forEach(ktc => { ktc.rendered[name] = { value: ktc.data[order].value.join() } });
      continue;
    }

    const itemBase = { value, shortcut, unit };
    const { magnitude, label, labelForExport } = getAddColProps(prefix ? { ...itemBase, prefix, multiplier } : { ...itemBase, rows, order });
    gridColumns.push({ items: [{ ...col, label, labelForExport, magnitude, name }] });
    // It isn`t excepted number value to has more then one value in array. For that reason there is used 0 index => ktc.data[col.order].value[0].
    // Report any case where number value length is greater then 1.
    data.forEach(ktc => { ktc.rendered[name] = { value: UnitUtil.roundValue(ktc.data[col.order].value[0], magnitude, col.unit) } });
  }

  const newRows: KTC[] = [];
  gridColumns.forEach(({ items }, index) => {
    items.forEach(thm => {
      const rendered = Object.assign({ 'property': { value: thm.label } }, ...data.map(ktc => ({ 'value': ktc.rendered[thm.value] })));
      const { value, ...restThm } = thm;

      newRows.push({ key: thm.value, data: [{ value: [value], ...restThm }, ...data.map(ktc => ktc.data[index])], rendered });
    });
  });

  // TODO something wrong, header is blank
  // box.header.forEach((thm, index) => {
  //   const rendered = Object.assign({ 'Property': { value: thm.value } }, ...data.map(ktc => ({ 'Value': ktc.rendered[thm.value] })));
  //   rows.push({ key: thm.value, data: [thm, ...data.map(ktc => ktc.data[index])], rendered });
  // });

  gridColumns.length = 0;
  gridColumns.push({ items: [{ order: 0, value: 'Property', styleClass: "bold", magnitude: null, label: 'Property', trim: false, name: 'property' }] });
  data.forEach((ktc, index) => gridColumns.push({ items: [{ order: index + 1, value: 'Value', label: 'Value', magnitude: null, trim: false, name: 'value' }] }));

  return [gridColumns, newRows];
};

export default TablePivotPart;