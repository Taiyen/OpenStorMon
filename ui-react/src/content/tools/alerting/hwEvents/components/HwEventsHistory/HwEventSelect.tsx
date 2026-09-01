import { SelectProps } from "antd";
import { XmSelect } from "src/component/select/XmSelect";

const HwEventSelect = (props: SelectProps) => {
  return (
    <XmSelect
      classNames={{ popup: { root: "xm-select-readonly" } }}
      mode="multiple"
      popupMatchSelectWidth={true}
      maxTagCount="responsive"
      style={{ width: '100%' }}
      menuItemSelectedIcon={null} removeIcon={null}
      getPopupContainer={() => document.body}
      showSearch={{ optionFilterProp: 'value' }}
      tagRender={(props) => {
        return <span className="ant-select-selection-item">{props.value}</span>;
      }}
      {...props}
      ignoreReadonly
    />
  );
};

export default HwEventSelect;