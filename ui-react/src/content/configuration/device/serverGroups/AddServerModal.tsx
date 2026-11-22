import { ClassKey } from "@const/class.constants";
import { HwTypeKey } from "@const/hwTypeKey.constants";
import { UniversalGroupHwInfo } from "@dto/universalGroupHwInfo.dto";
import { Form } from "antd";
import { useContext, useEffect } from "react";
import { XmModal } from "src/component/modal/XmModal";
import XmPreviewRuleForm from "src/component/previewRuleForm/XmPreviewRuleForm";
import XmRule, { defaultRule } from "src/component/selectItems/XmRule";
import { RuleGroup } from "src/component/selectItems/XmRuleList";
import { isClassGroupMode } from "src/data/Class";
import { ItemNode, SgroupFormData } from "./ServerGroupForm";
import { ServerGroupFormContext } from "./ServerGroupFormContext";

export interface SGroupItemsFormData {
  class: string,
  hw_type?: string;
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
  const subsystem = Form.useWatch<string>('subsystem', form);

  // A class-mode group (LAN, tape) spans every hw type of the class, so no hw type reaches the item APIs.
  // SAN is class-wide in the rule helpers, so its hw type must be forced through the payload.
  const useClass = isClassGroupMode(hwType.class);
  const isTape = hwType.class === ClassKey.TAPE;
  const additionalPayload = hwType.hwType === HwTypeKey.SANCISCO ? { hw_type: hwType.hwType } : isTape ? { hw_type: undefined } : undefined;
  const linuxExclude = hwType.hwType === HwTypeKey.LINUX;
  const defaultValues: SGroupItemsFormData = {
    class: hwType.class,
    hw_type: useClass ? undefined : hwType.hwType,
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
          hw_type={isTape ? hwType.hwType : defaultValues.hw_type}
          subsystem={subsystem}
          linuxExclude={linuxExclude}
          noTagMode
          withoutParents
          mountPoint={['rule']}
          additionalPayload={additionalPayload}
        />
        <XmPreviewRuleForm additionalPayload={additionalPayload} linuxExclude={linuxExclude} />
      </Form>
    </XmModal>
  );
};