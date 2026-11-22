import { Button, Checkbox, Form, Tooltip } from 'antd';
import { CheckboxChangeEvent } from 'antd/es/checkbox';
import { CSSProperties, Dispatch, FC, SetStateAction } from 'react';
import { GLOB } from 'src/util/Glob';

const RULE_TEXT: CSSProperties = {
  display: 'inline-block',
  maxWidth: 260,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  verticalAlign: 'bottom',
};

interface Props {
  readonly isRecurrence: boolean;
  readonly intervalText: string;
  readonly handleRecurrence: (e: CheckboxChangeEvent) => void;
  readonly setIsFormEdited: Dispatch<SetStateAction<boolean>>;
  readonly setIsModalRecurrence: Dispatch<SetStateAction<boolean>>;
}

const ExporterRecurrenceForm: FC<Props> = ({
  isRecurrence,
  intervalText,
  handleRecurrence,
  setIsFormEdited,
  setIsModalRecurrence,
}) => {
  const { readonly } = GLOB.userInfo;
  return (
    <>
      <Form.Item label='Recurrence' style={{ marginBottom: 8 }}>
        <Checkbox
          checked={isRecurrence}
          onChange={handleRecurrence}
          disabled={readonly}
          data-testid="exporter-form-recurrence-checkbox"
        >
          {isRecurrence && (
            <Tooltip title={intervalText}>
              <span style={RULE_TEXT}>{intervalText}</span>
            </Tooltip>
          )}
        </Checkbox>
      </Form.Item>
      {isRecurrence && (
        <Form.Item wrapperCol={{ offset: 8, span: 16 }} style={{ marginBottom: 8 }}>
          <Button
            htmlType='button'
            disabled={readonly}
            onClick={() => {
              setIsFormEdited(true);
              setIsModalRecurrence(true);
            }}
          >
            Edit Recurrence
          </Button>
        </Form.Item>
      )}
    </>
  );
};

export default ExporterRecurrenceForm;
