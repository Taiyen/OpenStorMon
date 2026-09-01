import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import { Button, Col, Form, Input, InputRef, Row } from 'antd';
import { FC, useRef } from 'react';

const IntegrationsHeaderTable: FC = () => {
  const form = Form.useFormInstance();
  const lastKeyRef = useRef<InputRef>(null);

  const makePairedRule = (name: number, siblingField: 'key' | 'value') => ({
    validator: (_: unknown, val: string) => {
      const sibling = form.getFieldValue(['headersList', name, siblingField]);
      if (sibling?.trim() && !val?.trim()) {
        return Promise.reject(new Error(`${siblingField === 'key' ? 'Value' : 'Key'} is required`));
      }
      return Promise.resolve();
    },
  });

  return (
    <Form.List name="headersList">
      {(fields, { add, remove }) => (
        <div style={{ marginTop: 4 }}>
          {fields.length > 0 && (
            <Row gutter={8} style={{ marginRight: -16, fontSize: 12, color: 'rgba(0,0,0,0.45)' }}>
              <Col flex="auto">Key</Col>
              <Col flex="auto">Value</Col>
              <Col flex="24px" />
            </Row>
          )}
          {fields.map(({ key, name, ...field }, index) => (
            <Row key={key} gutter={8} align="top" style={{ marginBottom: 4 }}>
              <Col flex="auto">
                <Form.Item
                  {...field}
                  name={[name, 'key']}
                  dependencies={[['headersList', name, 'value']]}
                  rules={[makePairedRule(name, 'value')]}
                  style={{ marginBottom: 0 }}
                >
                  <Input
                    ref={index === fields.length - 1 ? lastKeyRef : undefined}
                    placeholder="Key"
                    size="small"
                  />
                </Form.Item>
              </Col>
              <Col flex="auto">
                <Form.Item
                  {...field}
                  name={[name, 'value']}
                  dependencies={[['headersList', name, 'key']]}
                  rules={[makePairedRule(name, 'key')]}
                  style={{ marginBottom: 0 }}
                >
                  <Input placeholder="Value" size="small" />
                </Form.Item>
              </Col>
              <Col flex="24px" style={{ textAlign: 'center', paddingTop: 4 }}>
                <DeleteOutlined
                  className='hover-danger'
                  onClick={() => remove(name)}
                />
              </Col>
            </Row>
          ))}
          <Button
            type="dashed"
            onClick={() => {
              add();
              setTimeout(() => lastKeyRef.current?.focus());
            }}
            block
            icon={<PlusOutlined />}
            size="small"
          >
            Add Header
          </Button>
        </div>
      )}
    </Form.List>
  );
};

export default IntegrationsHeaderTable;
