import { PlayCircleOutlined } from '@ant-design/icons';
import { OTEL_PLATFORM } from '@const/otel.constants';
import { OtelDestinationDetail, OtelPlatformPreset, OtelTestDestinationDTO } from '@dto/otel.dto';
import { Button, Form, ModalProps } from 'antd';
import { FC, Fragment, useEffect, useState } from 'react';
import { XmButton } from 'src/component/button/XmButton';
import { XmModal } from 'src/component/modal/XmModal';
import { defaultRule } from 'src/component/selectItems/XmRule';
import { RuleGroup } from 'src/component/selectItems/XmRuleList';
import { GLOB } from 'src/util/Glob';
import { OtelArchitecture } from '../hook/useOtelArchitecture';
import { ClassOption, OtelDestinationFormValues } from '../interface/iOtel';
import { OtelConnectionTestModal } from './OtelConnectionTest';
import OtelDestinationForm from './OtelDestinationForm';

interface Props extends ModalProps {
  destination?: OtelDestinationDetail;
  platforms: OtelPlatformPreset[];
  isLoadingPlatforms: boolean;
  classes: ClassOption[];
  isLoadingClasses: boolean;
  architecture: OtelArchitecture;
  licensed: string[];
  isLoadingLicensed: boolean;
  onSaved: (values: OtelDestinationFormValues) => Promise<void>;
  onClose: () => void;
}

const emptyValues = (): OtelDestinationFormValues => ({
  label: '',
  platform: OTEL_PLATFORM.collector,
  endpoint: '',
  enabled: true,
  interval_minutes: 5,
  selections: [],
});

const toFormValues = (destination: OtelDestinationDetail): OtelDestinationFormValues => ({
  otel_destination_id: destination.otel_destination_id,
  label: destination.label,
  platform: destination.platform,
  endpoint: destination.endpoint,
  api_token: undefined,
  enabled: destination.enabled ?? true,
  interval_minutes: destination.interval_minutes ?? 5,
  selections: (destination.selections ?? []).map((selection) => ({
    otel_selection_id: selection.otel_selection_id,
    class: selection.class,
    hw_type: selection.hw_type,
    subsystem: selection.subsystem,
    granularity: selection.granularity,
    metrics: selection.metrics ?? [],
    configuration: selection.configuration ?? [],
    enabled: selection.enabled ?? true,
    custom_group_id: selection.custom_group_id,
    groups: (selection.groups?.length ? selection.groups : [{ ...defaultRule }]) as unknown as RuleGroup[],
  })),
});

const OtelDestinationModal: FC<Props> = ({
  destination,
  platforms,
  isLoadingPlatforms,
  classes,
  isLoadingClasses,
  architecture,
  licensed,
  isLoadingLicensed,
  onSaved,
  onClose,
  ...modalProps
}) => {
  const [form] = Form.useForm<OtelDestinationFormValues>();
  const [isSaving, setIsSaving] = useState(false);
  const [tested, setTested] = useState<{ label: string; destination: OtelTestDestinationDTO; }>(undefined);
  const [testTimestamp, setTestTimestamp] = useState(0);
  const { readonly } = GLOB.userInfo;

  useEffect(() => {
    if (!modalProps.open) return;
    form.setFieldsValue(destination ? toFormValues(destination) : emptyValues());
  }, [destination, form, modalProps.open]);

  const handleOk = () => {
    setIsSaving(true);
    void form
      .validateFields()
      .then(async () => {
        await onSaved(form.getFieldsValue(true));
        onClose();
      })
      .catch(() => {
        // validation errors render inline; save errors are surfaced by the caller
      })
      .finally(() => setIsSaving(false));
  };

  const handleTest = () => {
    void form
      .validateFields(['platform', 'endpoint'])
      .then(() => {
        const values: OtelDestinationFormValues = form.getFieldsValue(true);
        setTested({
          label: values.label || values.endpoint,
          destination: {
            otel_destination_id: values.otel_destination_id,
            platform: values.platform,
            endpoint: values.endpoint,
            api_token: values.api_token || undefined,
          },
        });
        setTestTimestamp(Date.now());
      })
      .catch(() => {
        // validation errors render inline
      });
  };

  const handleCancel = () => {
    form.resetFields();
    onClose();
  };

  return (
    <XmModal
      {...modalProps}
      className="xm-otel-modal"
      width="70em"
      title={readonly ? 'View OTel destination' : destination ? 'Edit OTel destination' : 'Create OTel destination'}
      mask={XmModal.MASK_NOT_CLOSABLE}
      confirmLoading={isSaving}
      onOk={handleOk}
      onCancel={handleCancel}
      footer={
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <Button icon={<PlayCircleOutlined />} style={{ marginRight: 'auto' }} disabled={readonly} onClick={handleTest}>
            Test connection
          </Button>
          <Button onClick={handleCancel}>Cancel</Button>
          <XmButton type="primary" loading={isSaving} onClick={handleOk} disabled={readonly}>
            Save
          </XmButton>
        </div>
      }
    >
      <Form
        form={form}
        layout="vertical"
        initialValues={destination ? toFormValues(destination) : emptyValues()}
        disabled={readonly}
      >
        <OtelDestinationForm
          form={form}
          platforms={platforms}
          isLoadingPlatforms={isLoadingPlatforms}
          classes={classes}
          isLoadingClasses={isLoadingClasses}
          architecture={architecture}
          licensed={licensed}
          isLoadingLicensed={isLoadingLicensed}
          hasToken={!!destination?.has_token}
        />
      </Form>
      <OtelConnectionTestModal timestamp={testTimestamp} label={tested?.label} destination={tested?.destination} />
    </XmModal>
  );
};

const OtelDestinationModalWrapper: FC<Props> = (props) => (
  <Fragment key={`${props.destination?.otel_destination_id ?? 'new'}-${props.open}`}>
    <OtelDestinationModal {...props} />
  </Fragment>
);

export default OtelDestinationModalWrapper;
