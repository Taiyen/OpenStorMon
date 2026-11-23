import { ItemGroupPreview, ItemsResponseDTO } from "@dto/architecture.dto";
import { Form, FormInstance, Switch } from "antd";
import { AxiosError } from "axios";
import { FC, useEffect, useRef } from "react";
import XmRule, { invalidHwProps, ruleHwType } from "src/component/selectItems/XmRule";
import { RuleGroup } from "src/component/selectItems/XmRuleList";
import { API_URL } from "src/data/Api";
import { Log } from "src/service/log.service";
import { postApi } from "src/util/apiCalls";
import XmPreviewRuleForm from "../../../../component/previewRuleForm/XmPreviewRuleForm";
import { NAMEPATH_ITEMS_FORM } from "../interface/constants";
import { IUpdateReportItem } from "../interface/iReporterItemsModal";

interface Props {
  formItems: FormInstance<IUpdateReportItem>;
  classValue: string;
}

interface AliveQuery {
  cls: string;
  hwType: string;
  subsystem: string;
  signal: AbortSignal;
}

const getAliveItemIds = async ({ cls, hwType, subsystem, signal }: AliveQuery): Promise<ReadonlySet<string>> => {
  const { data } = await postApi<ItemsResponseDTO, ItemGroupPreview>(
    API_URL.ARCHITECTURE + '/preview',
    { class: cls, hw_type: ruleHwType(cls, hwType), subsystem, regex: ['.*'] },
    { signal }
  );
  return new Set(data.data.map(item => item.item_id));
};

const countItems = (rule: RuleGroup): number => (rule.items?.length ?? 0) + (rule.exclude?.items?.length ?? 0);

const keepOnlyAlive = (rule: RuleGroup, alive: ReadonlySet<string>): RuleGroup => ({
  ...rule,
  items: rule.items?.filter(item => alive.has(item.item_id)),
  exclude: rule.exclude && { ...rule.exclude, items: rule.exclude.items?.filter(item => alive.has(item.item_id)) },
});

const ReporterItemsRuleForm: FC<Props> = ({ formItems, classValue }) => {
  // xmRule resets form data on change
  'use no memo';
  const watch = { form: formItems, preserve: true };
  const hwType = Form.useWatch(NAMEPATH_ITEMS_FORM.hw_type, watch);
  const subsystem = Form.useWatch(NAMEPATH_ITEMS_FORM.subsystem, watch);
  const withDeleted = Form.useWatch(NAMEPATH_ITEMS_FORM.withDeleted, watch);
  const dropRequest = useRef<AbortController | null>(null);
  const isRuleVisible = classValue?.length > 0 && subsystem?.length > 0;

  useEffect(() => () => dropRequest.current?.abort(), []);

  const dropDeletedItems = (rule: RuleGroup) => {
    dropRequest.current = new AbortController();
    getAliveItemIds({ cls: classValue, hwType, subsystem, signal: dropRequest.current.signal }).then(
      alive => {
        const cleaned = keepOnlyAlive(rule, alive);
        if (countItems(cleaned) === countItems(rule))
          return;
        formItems.setFieldValue(NAMEPATH_ITEMS_FORM.rule, cleaned);
        void formItems.validateFields([NAMEPATH_ITEMS_FORM.ruleItems]);
      },
      (reason: AxiosError) => Log.error('Failed to drop deleted items!', reason)
    );
  };

  const handleWithDeletedChange = (checked: boolean) => {
    dropRequest.current?.abort();
    const rule: RuleGroup = formItems.getFieldValue(NAMEPATH_ITEMS_FORM.rule);
    const hasItems = !!rule?.items?.length || !!rule?.exclude?.items?.length;
    if (checked || !hasItems || invalidHwProps({ cls: classValue, hw_type: hwType, subsystem }))
      return;
    dropDeletedItems(rule);
  };

  return (
    <div
      className='xm-reporter-form-rule'
    >
      {isRuleVisible && (
        <>
          <Form.Item label='Include deleted items' name={NAMEPATH_ITEMS_FORM.withDeleted} valuePropName='checked'>
            <Switch onChange={handleWithDeletedChange} />
          </Form.Item>
          <XmRule
            cls={classValue}
            hw_type={hwType}
            subsystem={subsystem}
            mountPoint={['rule']}
            additionalPayload={{ withDeleted }}
          />
          <XmPreviewRuleForm style={{ marginRight: 18 }} additionalPayload={{ withDeleted }} />
        </>
      )}
    </div>
  );
};

export default ReporterItemsRuleForm;
