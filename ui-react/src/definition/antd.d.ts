import 'antd';
import 'rc-cascader';

// interface ColumnPropsEx extends ColumnProps {
//   editable: boolean;
// }
// function Column<RecordType>(_: ColumnPropsEx<RecordType>): null

declare module 'antd' {

  // interface TableInterface<RecordType> {
  //   Column: typeof Column;
  // }
  // interface ColumnProps<RecordType> {
  //   editable: boolean;
  // }
}

declare module 'rc-cascader' {
  // interface DataNode extends IMenuItem {
  //   loading?: boolean;
  // }
}