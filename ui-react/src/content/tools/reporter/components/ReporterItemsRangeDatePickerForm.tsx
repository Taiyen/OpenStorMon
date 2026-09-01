import { Form } from "antd";
import { FC } from "react";
import XmRangeDatePicker, { RANGE_DATE_PICKER_EXPORT_REPORT_PRESETS } from "src/component/dataTimePicker/XmRangeDatePicker";
import { NAMEPATH_ITEMS_FORM } from "../interface/constants";

interface Props {
  isRangeDisabled: boolean;
}


const ReporterItemsRangeDatePickerForm: FC<Props> = ({ isRangeDisabled }) => {
  return (
    <>
      <Form.Item
        label='Range Start/End'
        name={NAMEPATH_ITEMS_FORM.timeRange}
        rules={[{ required: true, message: "Please select Date Range!" }]}
      >
        <XmRangeDatePicker disabled={isRangeDisabled} style={{ width: "100%" }} presets={RANGE_DATE_PICKER_EXPORT_REPORT_PRESETS} />
      </Form.Item>
    </>
  );
};

export default ReporterItemsRangeDatePickerForm;
