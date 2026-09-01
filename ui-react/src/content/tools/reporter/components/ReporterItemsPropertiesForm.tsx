import { REPORT_ITEM_TYPE } from '@const/reportItem.constants';
import { Property } from "@dto/architecture.dto";
import { Form } from 'antd';
import { FormInstance } from 'antd/lib';
import { FC } from 'react';
import { XmSelectProperties } from "src/component/selectProperties/XmSelectProperties";
import { UnitOption } from "src/util/UnitHelper";
import { NAMEPATH_ITEMS_FORM } from '../interface/constants';
import { IUpdateReportItem } from '../interface/iReporterItemsModal';


interface Props {
  formItems: FormInstance<IUpdateReportItem>;
  optionsProperties: UnitOption<Property>[];
  isLoadingProperties: boolean;
  isPropertiesDisabled: boolean;
}

const ReporterItemsPropertiesForm: FC<Props> = ({
  formItems,
  optionsProperties,
  isLoadingProperties,
  isPropertiesDisabled,
}) => {
  const typeValue: string = Form.useWatch(NAMEPATH_ITEMS_FORM.type, formItems);
  const metricValue = Form.useWatch(NAMEPATH_ITEMS_FORM.metricsSortByMetric, formItems);
  const isProperDisabled = isLoadingProperties || !isPropertiesDisabled;

  const handlePropertiesChange = (values: string[]) => {
    if (
      typeValue === REPORT_ITEM_TYPE.configuration &&
      metricValue?.length > 0 &&
      !values?.find((value) => metricValue?.includes(value))
    ) {
      formItems.setFieldValue(NAMEPATH_ITEMS_FORM.sortBy, undefined);
    }
  };
  return (
    <Form.Item
      label='Properties'
      name={NAMEPATH_ITEMS_FORM.propertiesKey}
      rules={[{ required: true, message: 'Please select Properties!' }]}
    >
      <XmSelectProperties
        loading={isLoadingProperties}
        disabled={isProperDisabled}
        onChange={handlePropertiesChange}
        propertyOptions={optionsProperties}
      />
    </Form.Item>
  );
};

export default ReporterItemsPropertiesForm;
