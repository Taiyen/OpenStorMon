import { Form, FormInstance, Radio } from 'antd';
import { DefaultOptionType } from 'antd/es/select';
import { FC, useEffect } from 'react';
import { XmSelect } from 'src/component/select/XmSelect';
import { NAMEPATH_ITEMS_FORM } from '../interface/constants';
import { IUpdateReportItem } from '../interface/iReporterItemsModal';

interface Props {
  formItems: FormInstance<IUpdateReportItem>;
  options: DefaultOptionType[];
  isLoading: boolean;
  disabled: boolean;
  placeholder: string;
  fieldNames?: { label?: string; value?: string; options?: string; };
  optionFilterProp?: string;
  requiredMessage: string;
}

const ReporterItemsSortForm: FC<Props> = ({
  formItems,
  options,
  isLoading,
  disabled,
  placeholder,
  fieldNames,
  optionFilterProp,
  requiredMessage,
}) => {
  const sortByMetricValue = Form.useWatch(NAMEPATH_ITEMS_FORM.metricsSortByMetric, formItems);

  useEffect(() => {
    const getSortByMetricValue = formItems.getFieldValue(NAMEPATH_ITEMS_FORM.metricsSortByMetric);
    if (!sortByMetricValue?.length && !getSortByMetricValue?.length) {
      formItems.setFieldValue(NAMEPATH_ITEMS_FORM.metricsSortByOrder, undefined);
    }
  }, [sortByMetricValue, formItems]);

  return (
    <>
      <Form.Item
        label='Sort by'
        name={NAMEPATH_ITEMS_FORM.metricsSortByMetric}
        rules={[{ message: requiredMessage }]}
      >
        <XmSelect
          placeholder={placeholder}
          loading={isLoading}
          options={options}
          disabled={disabled}
          allowClear
          showSearch={optionFilterProp ? { optionFilterProp } : true}
          ignoreReadonly
          fieldNames={fieldNames}
        />
      </Form.Item>
      <Form.Item
        label='Sort order'
        name={NAMEPATH_ITEMS_FORM.metricsSortByOrder}
        initialValue='DESC'
        rules={[
          {
            required: !!sortByMetricValue?.length,
            message: 'Please select sort order',
          },
        ]}
      >
        <Radio.Group
          options={[
            { label: 'DESC', value: 'DESC' },
            { label: 'ASC', value: 'ASC' },
          ]}
          optionType='button'
          buttonStyle='solid'
          disabled={!sortByMetricValue?.length}
        />
      </Form.Item>
    </>
  );
};

export default ReporterItemsSortForm;
