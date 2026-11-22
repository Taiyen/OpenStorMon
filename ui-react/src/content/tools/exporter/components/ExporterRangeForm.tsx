import { Form, InputNumber } from 'antd';
import { Dispatch, FC, SetStateAction } from 'react';
import XmRangeDatePicker from 'src/component/dataTimePicker/XmRangeDatePicker';
import { RANGE_DATE_PICKER_EXPORT_REPORT_PRESETS } from 'src/component/dataTimePicker/rangePickerPresets';
import { GLOB } from 'src/util/Glob';

interface Props {
  setIsFormEdited: Dispatch<SetStateAction<boolean>>;
}

const ExporterRangeForm: FC<Props> = ({ setIsFormEdited }) => {
  const { readonly } = GLOB.userInfo;
  return (
    <>
      <Form.Item
        label='Range Start/End'
        name={['data', 'start']}
        rules={[{ required: true, message: 'Please select Date Range!' }]}
        style={{ marginBottom: 0 }}
      >
        <XmRangeDatePicker
          onChange={() => setIsFormEdited(true)}
          disabled={readonly}
          presets={RANGE_DATE_PICKER_EXPORT_REPORT_PRESETS}
        />
      </Form.Item>
      <Form.Item
        name={['data', 'end']}
        style={{
          position: 'absolute',
          opacity: 0,
          width: 0,
          height: 0,
          overflow: 'hidden',
          pointerEvents: 'none',
        }}
      >
        <InputNumber />
      </Form.Item>
    </>
  );
};

export default ExporterRangeForm;
