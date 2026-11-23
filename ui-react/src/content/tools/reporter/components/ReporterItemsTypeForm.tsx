import { REPORT_ITEM_FORMAT, REPORT_ITEM_TYPE, ReportItemFormat, ReportItemType } from "@const/reportItem.constants";
import { Form, FormInstance } from "antd";
import { DefaultOptionType } from "antd/es/select";
import { FC } from "react";
import { XmSelect } from "src/component/select/XmSelect";
import { defaultRule } from "src/component/selectItems/XmRule";
import { NAMEPATH_ITEMS_FORM, OPTIONS_CLASS, TYPE_ITEMS_LABEL } from "../interface/constants";
import { IUpdateReportItem } from "../interface/iReporterItemsModal";

interface Props {
  formatValue: ReportItemFormat;
  formItems: FormInstance<IUpdateReportItem>;
}

const ReporterItemsTypeForm: FC<Props> = ({ formatValue, formItems }) => {
  const handleType = (value: ReportItemType) => {
    if (value === REPORT_ITEM_TYPE.mapping) {
      formItems.setFieldValue(NAMEPATH_ITEMS_FORM.class, OPTIONS_CLASS.storage);
    } else {
      formItems.setFieldValue(NAMEPATH_ITEMS_FORM.class, undefined);
    }
    formItems.setFieldsValue({
      hw_type: undefined,
      subsystem: undefined,
      rule: defaultRule,
      data: {
        metrics: undefined,
        item_ids: undefined,
        interval: undefined,
        stacked: undefined,
        ignore_reason: undefined,
        statuses: undefined,
        properties_key: undefined,
        tablename: undefined,
        custom_table: undefined,
        sort_by: undefined,
      }
    });
  };

  const options = [
    formatValue === REPORT_ITEM_FORMAT.table &&
      { value: REPORT_ITEM_TYPE.configuration, label: TYPE_ITEMS_LABEL[REPORT_ITEM_TYPE.configuration] },
    (formatValue === REPORT_ITEM_FORMAT.table || formatValue === REPORT_ITEM_FORMAT.graph) &&
      { value: REPORT_ITEM_TYPE.metric, label: formatValue === REPORT_ITEM_FORMAT.graph ? TYPE_ITEMS_LABEL[REPORT_ITEM_TYPE.metric] : 'Metric' },
    formatValue === REPORT_ITEM_FORMAT.graph &&
      { value: REPORT_ITEM_TYPE.multi_metric, label: TYPE_ITEMS_LABEL[REPORT_ITEM_TYPE.multi_metric] },
    formatValue === REPORT_ITEM_FORMAT.table &&
      { value: REPORT_ITEM_TYPE.top, label: TYPE_ITEMS_LABEL[REPORT_ITEM_TYPE.top] },
    formatValue === REPORT_ITEM_FORMAT.table &&
      { value: REPORT_ITEM_TYPE.mapping, label: TYPE_ITEMS_LABEL[REPORT_ITEM_TYPE.mapping] },
    formatValue === REPORT_ITEM_FORMAT.table &&
      { value: REPORT_ITEM_TYPE.health_status, label: TYPE_ITEMS_LABEL[REPORT_ITEM_TYPE.health_status] },
    formatValue === REPORT_ITEM_FORMAT.predefined &&
      { value: REPORT_ITEM_TYPE.overview, label: TYPE_ITEMS_LABEL[REPORT_ITEM_TYPE.overview] },
    formatValue === REPORT_ITEM_FORMAT.predefined &&
      { value: REPORT_ITEM_TYPE.health_status, label: TYPE_ITEMS_LABEL[REPORT_ITEM_TYPE.health_status] },
    formatValue === REPORT_ITEM_FORMAT.table &&
      { value: REPORT_ITEM_TYPE.custom_table, label: TYPE_ITEMS_LABEL[REPORT_ITEM_TYPE.custom_table] },
  ].filter(Boolean) as DefaultOptionType[];

  return (
    <Form.Item
      label='Type'
      name={NAMEPATH_ITEMS_FORM.type}
      rules={[{ required: true, message: "Please select Type!" }]}
    >
      <XmSelect
        onChange={handleType}
        ignoreReadonly
        disabled={!formatValue}
        placeholder='Select type'
        allowClear
        options={options}
      />
    </Form.Item>
  );
};

export default ReporterItemsTypeForm;
