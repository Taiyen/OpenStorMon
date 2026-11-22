import { CustomGroup } from "@dto/customGroup.dto";
import { Form, FormInstance } from "antd";
import { FC, useContext, useMemo } from "react";
import { XmSelect } from "src/component/select/XmSelect";
import { ReporterContext } from "src/content/tools/reporter/context/contextReporter";
import { NAMEPATH_ITEMS_FORM } from "../interface/constants";
import { IUpdateReportItem } from "../interface/iReporterItemsModal";

interface Props {
  formItems: FormInstance<IUpdateReportItem>;
  optionsCustomGroup: CustomGroup[];
}

const ReporterItemsCustomGroupForm: FC<Props> = ({ formItems, optionsCustomGroup }) => {
  const { dataReport } = useContext(ReporterContext);
  const cgOptions = useMemo(() => {
    return optionsCustomGroup.filter(cg => !dataReport?.group_id || cg.group_id === dataReport.group_id);
  }, [optionsCustomGroup, dataReport?.group_id]);

  return (
    <Form.Item
      label='Custom group'
      name={NAMEPATH_ITEMS_FORM.custom_group_id}
      rules={[{ required: true, message: "Please select Custom group!" }]}
    >
      <XmSelect
        placeholder='Select Custom group'
        allowClear
        ignoreReadonly
        fieldNames={{ value: NAMEPATH_ITEMS_FORM.custom_group_id }}
        options={cgOptions}
        onChange={() => formItems.setFieldValue(NAMEPATH_ITEMS_FORM.metrics, undefined)}
      />
    </Form.Item>
  );
};

export default ReporterItemsCustomGroupForm;
