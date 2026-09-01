import { Form, Switch, Typography } from 'antd';
import { Dispatch, FC, SetStateAction } from 'react';
import { GLOB } from 'src/util/Glob';

interface Props {
  isFilter: boolean;
  isMetricAnyValue: boolean;
  setIsFormEdited: Dispatch<SetStateAction<boolean>>;
}

const ExporterFilterAllValue: FC<Props> = ({ isFilter, isMetricAnyValue, setIsFormEdited }) => {
  const { readonly } = GLOB.userInfo;
  return (
    <>
      <Form.Item
        valuePropName='checked'
        label={`Any value`}
        name={['data', 'metricFilter', 'any']}
        style={{ marginBottom: 0 }}
      >
        <Switch
          size='small'
          onChange={() => {
            setIsFormEdited(true);
          }}
          disabled={readonly || !isFilter}
        />
      </Form.Item>
      <Form.Item label=' ' colon={false} style={{ marginBottom: 0 }}>
        <Typography.Paragraph style={{ marginBottom: 0 }}>
          {!isMetricAnyValue
            ? 'The filter is applied if all values in the given interval match the expression.'
            : 'The filter is applied if any value in the given interval matches the expression.'}
        </Typography.Paragraph>
      </Form.Item>
    </>
  );
};

export default ExporterFilterAllValue;
