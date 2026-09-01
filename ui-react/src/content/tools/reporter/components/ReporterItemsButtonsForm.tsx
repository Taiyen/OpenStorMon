import { Button, Form, Space } from 'antd'
import { FC } from 'react'

interface Props {
  handleOk: () => void
}

const ReporterItemsButtonsForm: FC<Props> = ({ handleOk }) => {
  return (
    <Form.Item wrapperCol={{ offset: 8 }} style={{ textAlign: 'right', marginRight: 18 }}>
      <Space>
        <Button onClick={handleOk} htmlType='button'>
          Cancel
        </Button>
        <Button type='primary' htmlType='submit'>
          Use this definition
        </Button>
      </Space>
    </Form.Item>
  )
}

export default ReporterItemsButtonsForm
