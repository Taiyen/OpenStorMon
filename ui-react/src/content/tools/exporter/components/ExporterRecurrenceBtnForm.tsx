import { Button, Form, Input, Tooltip } from 'antd'
import { Dispatch, FC, SetStateAction } from 'react'

interface Props {
  isRecurrence: boolean
  intervalText: string
  setIsFormEdited: Dispatch<SetStateAction<boolean>>
  setIsModalRecurrence: Dispatch<SetStateAction<boolean>>
}

const ExporterRecurrenceBtnForm: FC<Props> = ({
  isRecurrence,
  intervalText,
  setIsFormEdited,
  setIsModalRecurrence,
}) => {
  return (
    <Form.Item label='Frequency' name={['recurrence', 'freq']} style={{ marginBottom: 8 }} rules={[{ required: isRecurrence ? true : false, message: 'Please select Frequency!' }]}>
      <Input.Group compact>
        <Tooltip title={intervalText}>
          <Input
            value={
              intervalText?.length > 23 ? intervalText.substring(0, 20) + ' ... ' : intervalText
            }
            style={{ width: 'calc(100% - 113px)', cursor: 'help' }}
            disabled={!isRecurrence}
          />
        </Tooltip>
        <Button
          htmlType='button'
          onClick={() => {
            setIsFormEdited(true)
            setIsModalRecurrence(true)
          }}
          disabled={!isRecurrence}
        >
          Edit Recurrence
        </Button>
      </Input.Group>
    </Form.Item>
  )
}

export default ExporterRecurrenceBtnForm
