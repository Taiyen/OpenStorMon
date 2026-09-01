import { REPORT_ITEM_FORMAT, REPORT_ITEM_TYPE, ReportItemFormat, ReportItemType } from "@const/reportItem.constants";
import { Form, FormInstance, Select } from "antd";
import { FC } from "react";
import { XmSelect } from "src/component/select/XmSelect";
import { defaultRule } from "src/component/selectItems/XmRule";
import { NAMEPATH_ITEMS_FORM, OPTIONS_CLASS, TYPE_ITEMS_LABEL } from "../interface/constants";
import { IUpdateReportItem } from "../interface/iReporterItemsModal";
const { Option } = Select;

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
      >
        {formatValue === REPORT_ITEM_FORMAT.table && (
          <Option value={REPORT_ITEM_TYPE.configuration}>{TYPE_ITEMS_LABEL[REPORT_ITEM_TYPE.configuration]}</Option>
        )}
        {(formatValue === REPORT_ITEM_FORMAT.table ||
          formatValue === REPORT_ITEM_FORMAT.graph) && (
            <Option value={REPORT_ITEM_TYPE.metric}>{formatValue === REPORT_ITEM_FORMAT.graph ? TYPE_ITEMS_LABEL[REPORT_ITEM_TYPE.metric] : 'Metric'}</Option>
          )}
        {(formatValue === REPORT_ITEM_FORMAT.graph) && (
          <Option value={REPORT_ITEM_TYPE.multi_metric}>{TYPE_ITEMS_LABEL[REPORT_ITEM_TYPE.multi_metric]}</Option>
        )}
        {formatValue === REPORT_ITEM_FORMAT.table && (
          <Option value={REPORT_ITEM_TYPE.top}>{TYPE_ITEMS_LABEL[REPORT_ITEM_TYPE.top]}</Option>
        )}
        {formatValue === REPORT_ITEM_FORMAT.table && (
          <Option value={REPORT_ITEM_TYPE.mapping}>{TYPE_ITEMS_LABEL[REPORT_ITEM_TYPE.mapping]}</Option>
        )}
        {formatValue === REPORT_ITEM_FORMAT.table && (
          <Option value={REPORT_ITEM_TYPE.health_status}>{TYPE_ITEMS_LABEL[REPORT_ITEM_TYPE.health_status]}</Option>
        )}
        {formatValue === REPORT_ITEM_FORMAT.predefined && (
          <Option value={REPORT_ITEM_TYPE.overview}>{TYPE_ITEMS_LABEL[REPORT_ITEM_TYPE.overview]}</Option>
        )}
        {formatValue === REPORT_ITEM_FORMAT.predefined && (
          <Option value={REPORT_ITEM_TYPE.health_status}>{TYPE_ITEMS_LABEL[REPORT_ITEM_TYPE.health_status]}</Option>
        )}
        {formatValue === REPORT_ITEM_FORMAT.table && (
          <Option value={REPORT_ITEM_TYPE.custom_table}>{TYPE_ITEMS_LABEL[REPORT_ITEM_TYPE.custom_table]}</Option>
        )}
      </XmSelect>
    </Form.Item>
  );
};

export default ReporterItemsTypeForm;
