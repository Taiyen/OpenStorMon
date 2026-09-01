export class TableBase {
    label?: string;
    visibleRows?: number;
    fixedCols = 0

    setFixedCols(fixedCols: number) {
      this.fixedCols = fixedCols;
    }

    setVisibleRows(visibleRows: number) {
        this.visibleRows = visibleRows;
    }

    setLabel(label: string) {
        this.label = label;
    }
}