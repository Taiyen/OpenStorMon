import { Form, Skeleton } from 'antd'
import { FC } from 'react'

const ReporterFormSkeleton: FC = () => (
  <>
    <Form.Item label='Report label'>
      <Skeleton.Input active size='small' style={{ width: '340px' }} />
    </Form.Item>
    <Form.Item label='Recurrence'>
      <Skeleton.Input active size='small' />
    </Form.Item>
    <Form.Item
      wrapperCol={{
        offset: 8,
        span: 16,
      }}
    >
      <Skeleton.Button active size='small' style={{ width: '110px' }} />
    </Form.Item>
    <Form.Item label='Mail'>
      <Skeleton.Input active size='small' style={{ width: '340px' }} />
    </Form.Item>
    <Form.Item label='Save to history'>
      <Skeleton.Input active size='small' style={{ width: '20px' }} />
    </Form.Item>
    <Form.Item label='Disabled'>
      <Skeleton.Input active size='small' style={{ width: '20px' }} />
    </Form.Item>
    <Form.Item
      wrapperCol={{
        offset: 8,
        span: 16,
      }}
    >
      <Skeleton.Button active size='small' style={{ width: '60px' }} />
      <Skeleton.Button active size='small' style={{ marginLeft: 10, width: '60px' }} />
    </Form.Item>
  </>
)

export default ReporterFormSkeleton
