import { Button, Form, Space } from 'antd'
import { FC } from 'react'
import { XmButton } from 'src/component/button/XmButton'

interface Props {
  isEditForm: boolean
  onReset: () => void
  handleBtnBack: () => void
}

const ExporterButtonsForm: FC<Props> = ({ isEditForm, onReset, handleBtnBack }) => {
  return (
    <Form.Item
      wrapperCol={{
        offset: 6,
      }}
      style={{ textAlign: 'right' }}
    >
      <Space>
        <Button htmlType='button' onClick={handleBtnBack}>
          Back
        </Button>
        {!isEditForm && (
          <Button htmlType='button' onClick={onReset}>
            Reset
          </Button>
        )}
        <XmButton htmlType='submit' type='primary' className='xm-exporter-btn-prim'>
          {isEditForm ? 'Save' : 'Create'}
        </XmButton>
      </Space>
    </Form.Item>
  )
}

export default ExporterButtonsForm
