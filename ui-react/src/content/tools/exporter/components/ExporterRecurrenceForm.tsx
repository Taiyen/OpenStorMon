import { Checkbox, Form } from 'antd';
import { CheckboxChangeEvent } from 'antd/es/checkbox';
import { FC } from 'react';
import { GLOB } from 'src/util/Glob';


interface Props {
  isRecurrence: boolean;
  handleRecurrence: (e: CheckboxChangeEvent) => void;
}

const ExporterRecurrenceForm: FC<Props> = ({ isRecurrence, handleRecurrence }) => {
  const { readonly } = GLOB.userInfo;
  return (
    <Form.Item
      label='Recurrence:'
      style={{ display: 'contents' }}
      className='xm-exporter-form-label_checkbox xm-exporter-form-label_checkbox-recurrence'
    >
      <Checkbox
        checked={isRecurrence}
        onChange={handleRecurrence}
        disabled={readonly}
        data-testid="exporter-form-recurrence-checkbox"
      />
    </Form.Item>
  );
};

export default ExporterRecurrenceForm;
