import { ClassKey } from "@const/class.constants";
import { UniversalGroupHwInfo } from "@dto/universalGroupHwInfo.dto";
import { Form } from "antd";
import { useContext, useEffect } from "react";
import { XmModal } from "src/component/modal/XmModal";
import XmPreviewRuleForm from "src/component/previewRuleForm/XmPreviewRuleForm";
import XmRule, { defaultRule } from "src/component/selectItems/XmRule";
import { RuleGroup } from "src/component/selectItems/XmRuleList";
import { ItemNode, SgroupFormData } from "./ServerGroupForm";
import { ServerGroupFormContext } from "./ServerGroupFormContext";

export interface SGroupItemsFormData {
  class: string,
  hw_type: string;
  subsystem: string;
  rule: RuleGroup;
}

interface AddModalProps {
  hwType: UniversalGroupHwInfo,
  items: ItemNode[];
}

export const AddServerModal = ({ hwType, items }: AddModalProps) => {

  const {
    isModalOpen,
    setIsModalOpen,
    setRuleGroup
  } = useContext(ServerGroupFormContext);

  const [form] = Form.useForm<SgroupFormData>();
  const ruleValues = Form.useWatch<RuleGroup>("rule", form);

  const defaultValues: SGroupItemsFormData = {
    class: hwType.class,
    hw_type: hwType.hwType,
    subsystem: hwType.subsystem,
    rule: {
      ...defaultRule, items: items ? items.filter(i => !i.previewDeleted).map(item => ({
        item_id: item.item_id,
        disabled: false
      })) : []
    }
  };

  const addServers = () => {
    setRuleGroup(ruleValues);
    setIsModalOpen(false);
  };

  useEffect(() => {
    form.setFieldsValue({
      ...defaultValues
    });
  }, []);

  return (
    <XmModal
      title="Add Items"
      okText="Confirm"
      closable={false}
      open={isModalOpen}
      onCancel={() => {
        setIsModalOpen(false);
      }}
      onOk={() => { addServers(); }}
    >
      <Form
        form={form}
      >
        <div style={{ display: "none" }}>
          <Form.Item name={"class"}></Form.Item>
          <Form.Item name={"hw_type"}></Form.Item>
          <Form.Item name={"subsystem"}></Form.Item>
        </div>
        <XmRule
          cls={hwType.class}
          hw_type={defaultValues.hw_type}
          subsystem={form.getFieldValue('subsystem')}
          linuxExclude={hwType.hwType === "linux"}
          noTagMode
          withoutParents
          mountPoint={['rule']}
          additionalPayload={{ hw_type: hwType.class === ClassKey.TAPE ? undefined : hwType.hwType }}
        />
        <XmPreviewRuleForm additionalPayload={hwType.hwType === "sancisco" ? { hw_type: hwType.hwType } : hwType.class === ClassKey.TAPE ? { hw_type: undefined } : undefined} linuxExclude={hwType.hwType === "linux"} />
      </Form>
    </XmModal>
  );
};