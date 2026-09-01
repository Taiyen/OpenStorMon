import { CloseOutlined, EyeOutlined } from "@ant-design/icons";
import {
  Class,
  HwTypesResponseDTO,
  IHwTypeBase,
} from "@dto/architecture.dto";
import { BasicResponseDTO } from "@dto/basicResponse.dto";
import { CreateDeviceGroupHwAlertingBody, DeviceGroupObjectItems, DeviceGroupObjectItemsDTO, DeviceGroupResponseDTO, UpdateDeviceGroupHwAlertingBody } from "@dto/deviceGroupHwAlerting.dto";
import { Button, Checkbox, Col, Form, Input, Row, Space } from "antd";
import axios, { AxiosError } from "axios";
import { FC, useContext, useEffect, useMemo, useState } from "react";
import { XmModal } from "src/component/modal/XmModal";
import { XmSelect } from "src/component/select/XmSelect";
import { isValidateWhiteSpace } from "src/content/configuration/userManagement/groups/helpers/functions";
import { getClasses } from "src/content/tools/alerting/alertingService";
import { API_URL } from "src/data/Api";
import { Log } from "src/service/log.service";
import { GLOB } from "src/util/Glob";
import { postApi, putApi } from "src/util/apiCalls";
import { IntegrationTarget, IntegrationTargets } from "../../../AlertingTypes";
import { ExpressionHwAlertingDTO } from "../../interface/typesAPI";
import { AlertingHWContext } from "../AlertingHW";
import "./AlertingHWForm.less";

const formLayout = {
  labelCol: { span: 7 },
  wrapperCol: { span: 17 },
};

export interface DeviceGroupHwAlertingFormBody {
  class: string;
  hw_type: string;
  label: string;
  enabled: boolean;
  regex?: string[] | string;
  items?: string[];
  exclude_items?: string[];
  exclude_regex?: string[] | string;
  targets: IntegrationTargets;
  include_mirrors?: boolean;
  isUserGroup?: boolean;
  group?: { group_id: number; name: string; };
}

const AlertingHWForm: FC = () => {
  const {
    form,
    isModalOpen,
    isEdit,
    editedValues,
    setEditedValues,
    setIsModalOpen,
    getDataDevice,
    emailOpts,
    intgOpts,
    userInfo,
    groupOptions,
    setModalTableOpen,
    setExpressionData,
    setIsLoadingData

  } = useContext(AlertingHWContext);

  const { user_id } = userInfo;
  const regexValue = editedValues?.regex;
  const excludeRegexValue = editedValues?.exclude_regex;
  const excludeItemsValue = editedValues?.exclude_items;

  const targetOpts = useMemo(() => IntegrationTarget.toOptionGroups(emailOpts, editedValues?.mailGroups, intgOpts, editedValues?.integrations)
    , [emailOpts, intgOpts, editedValues]);

  const [classOptions, setClassOptions] = useState<Class[]>([]);
  const [hwTypeOptions, setHwTypeOptions] = useState<IHwTypeBase[]>([]);
  const [itemOptions, setItemOptions] = useState<DeviceGroupObjectItems[]>([]);
  const [isLoadingClass, setIsLoadingClass] = useState(true);
  const [isLoadingHwType, setIsLoadingHwType] = useState(false);
  const [isLoadingForm, setIsLoadingForm] = useState(false);

  const [exclude, setExclude] = useState(false);
  const [regexCheckBox, setRegexCheckBox] = useState(false);
  const [excludeRegex, setExcludeRegex] = useState(false);

  const classValue = Form.useWatch("class", form);
  const hwTypeValue = Form.useWatch("hw_type", form);
  const regexVal = Form.useWatch("regex", form);
  const excludeRegexVal = Form.useWatch("exclude_regex", form);
  const selectedItems: string[] = Form.useWatch("items", form) ?? [];
  const isUserGroupValue = Form.useWatch("isUserGroup", form);

  const isHwVisible = classValue !== "all";
  const isItemModuleVisible = !!hwTypeValue && hwTypeValue !== "all";

  useEffect(() => {
    const getClassOptions = async () => {
      try {
        const response = await getClasses();
        const { data } = response.data;
        setClassOptions(data);
      } catch (error) {
        const axiosError = error as AxiosError<BasicResponseDTO>;
        Log.error(axiosError.response.data.message, axiosError);
      } finally {
        setIsLoadingClass(false);
      }
    };
    void getClassOptions();
  }, []);

  useEffect(() => {
    const getHwTypeOptions = async () => {
      setIsLoadingHwType(true);
      try {
        const response = await axios.get<HwTypesResponseDTO>(
          `/api/architecture/v1/hw_types?active=true&class=${classValue}`
        );
        const { data } = response.data;
        setHwTypeOptions(data);
      } catch (error) {
        const axiosError = error as AxiosError<BasicResponseDTO>;
        Log.error(axiosError.response.data.message, axiosError);
      } finally {
        setIsLoadingHwType(false);
      }
    };
    if (classValue && classValue !== 'all') {
      void getHwTypeOptions();
    }
  }, [classValue]);

  useEffect(() => {
    const getItemOptions = async () => {
      try {
        const response = await axios.get<DeviceGroupObjectItemsDTO>(
          `/api/architecture/device_group_items?class=${classValue}&hw_type=${hwTypeValue ? hwTypeValue : classValue === 'all' ? 'all' : hwTypeValue}`
        );
        const { data } = response.data;
        setItemOptions(data);
        const validIds = new Set(data.map(d => d.item_id));
        const currentItems: string[] = form.getFieldValue('items') ?? [];
        const currentExcludeItems: string[] = form.getFieldValue('exclude_items') ?? [];
        form.setFieldValue('items', currentItems.filter(id => validIds.has(id)));
        form.setFieldValue('exclude_items', currentExcludeItems.filter(id => validIds.has(id)));
      } catch (error) {
        const axiosError = error as AxiosError<BasicResponseDTO>;
        Log.error(axiosError.response.data.message, axiosError);
      } finally {
        setIsLoadingHwType(false);
      }
    };
    void getItemOptions();
  }, [classValue, hwTypeValue]);

  useEffect(() => {
    if (regexValue?.length) {
      setRegexCheckBox(true);
    }
    if (excludeRegexValue?.length) {
      setExclude(true);
      setExcludeRegex(true);
    }
    if (excludeItemsValue?.length) {
      setExclude(true);
    }
  }, [regexValue, excludeRegexValue, excludeItemsValue]);

  const closeModal = () => {
    setIsModalOpen(false);
    setEditedValues(null);
    setRegexCheckBox(false);
    setExclude(false);
    setExcludeRegex(false);
    form.resetFields();
  };

  const onFinish = async (values: DeviceGroupHwAlertingFormBody) => {
    const { isUserGroup, group, ...rest } = values;
    let regex = rest?.regex;
    regex = regex && !Array.isArray(regex) ? [regex] : regex;
    let exclude_regex = rest?.exclude_regex;
    exclude_regex = exclude_regex && !Array.isArray(exclude_regex) ? [exclude_regex] : exclude_regex;
    const tmpValues: UpdateDeviceGroupHwAlertingBody | CreateDeviceGroupHwAlertingBody = {
      ...rest,
      items: !regexCheckBox && rest?.items ? rest.items : null,
      user_id,
      device_group_id: editedValues?.device_group_id ? editedValues.device_group_id : null,
      enabled: editedValues?.enabled,
      regex: regex ? Array.isArray(regex) ? regex : [regex] : null,
      mail_groups: IntegrationTarget.getEmails(rest?.targets, emailOpts, editedValues?.mailGroups),
      integrations: IntegrationTarget.toIntegrations(rest?.targets, intgOpts.filter(o => o.type === 'integration'), intgOpts.filter(o => o.type === 'zabbix')),
      exclude_items: exclude && !excludeRegex && rest?.exclude_items ? rest.exclude_items : null,
      exclude_regex: exclude && exclude_regex ? Array.isArray(exclude_regex) ? exclude_regex : [exclude_regex] : null,
      group_id: isUserGroup ? group?.group_id : undefined,
    };
    setIsLoadingForm(true);
    try {
      const url = API_URL.ALERTING + '/hw/deviceGroups';
      isEdit
        ? await putApi<DeviceGroupResponseDTO, UpdateDeviceGroupHwAlertingBody>(url, tmpValues)
        : await postApi<DeviceGroupResponseDTO, CreateDeviceGroupHwAlertingBody>(url, tmpValues);
      await getDataDevice();
    } catch (error) {
      const axiosError = error as AxiosError<BasicResponseDTO>;
      Log.error(axiosError.response.data.message, axiosError);
    } finally {
      setIsLoadingForm(false);
      closeModal();
    }
  };
  const onRegexBtn = async (exclude: boolean) => {
    setModalTableOpen(true);
    const payload = {
      class: classValue,
      hw_type: hwTypeValue,
      regex: [
        exclude ? excludeRegexVal : regexVal
      ]
    };
    setIsLoadingData(true);
    try {
      const response = await postApi<ExpressionHwAlertingDTO>('/api/architecture/device_group_items/regex', payload);
      const { data } = response.data;
      setExpressionData(data);
    } catch (error) {
      const axiosError = error as AxiosError<BasicResponseDTO>;
      Log.error(axiosError.response.data.message, axiosError);
    } finally {
      setIsLoadingData(false);
    }
  };

  return (
    <XmModal
      title={isEdit ? "Edit HW Alert" : "Create HW Alert"}
      open={isModalOpen}
      onOk={() => form.submit()}
      onCancel={closeModal}
      footer={null}
      mask={XmModal.MASK_NOT_CLOSABLE}
      width={500}
    >
      <Form
        {...formLayout}
        form={form}
        onFinish={onFinish}
        autoComplete='off'
      >
        <Form.Item
          label='Name'
          name='label'
          rules={[
            { required: true, message: "Name is required!" },
            {
              validator: (_, value: string) => {
                if (isValidateWhiteSpace(value)) {
                  return Promise.reject(new Error("No white spaces"));
                }
                return Promise.resolve();
              },
            },
            GLOB.TitleCharactersValidatorRule,
            { type: "string", min: 0, max: 39 },
          ]}
        >
          <Input placeholder='Name of Alert HW' maxLength={70} allowClear />
        </Form.Item>
        <Form.Item label='Group alert'>
          <Row gutter={8} align='middle' wrap={false}>
            <Col flex='none'>
              <Form.Item name='isUserGroup' valuePropName='checked' noStyle>
                <Checkbox
                  onChange={e => {
                    if (!e.target.checked) form.setFieldValue(['group'], null);
                  }}
                />
              </Form.Item>
            </Col>
            <Col flex='auto'>
              <Form.Item
                name={['group', 'group_id']}
                dependencies={['isUserGroup']}
                noStyle
                rules={[
                  ({ getFieldValue }) => ({
                    required: !!getFieldValue('isUserGroup'),
                    message: 'User group is required',
                  }),
                ]}
              >
                <XmSelect
                  className='w-100'
                  options={groupOptions}
                  disabled={!isUserGroupValue}
                  allowClear
                  ignoreReadonly
                  placeholder='Select one of your user groups'
                  onSelect={(_value, option) =>
                    form.setFieldValue(['group', 'name'], (option as { label: string; }).label)
                  }
                />
              </Form.Item>
            </Col>
          </Row>
        </Form.Item>
        <Form.Item
          label='Class'
          name='class'
          rules={[{ required: true, message: "Please select Class!" }]}
        >
          <XmSelect
            placeholder='Select Class'
            options={[{ class: "all", label: "All" }, ...classOptions]}
            fieldNames={{ value: "class" }}
            loading={isLoadingClass}
            disabled={isLoadingClass}
            allowClear
            onChange={() => form.setFieldValue("hw_type", 'all')}
            showSearch
            ignoreReadonly
          />
        </Form.Item>
        {isHwVisible && (
          <Form.Item
            label='HW type'
            name='hw_type'
            rules={[{ required: true, message: "Please select HW type!" }]}
          >
            <XmSelect
              placeholder='Select HW Type'
              options={[{ hw_type: "all", label: "All" }, ...hwTypeOptions]}
              fieldNames={{ value: "hw_type" }}
              loading={isLoadingHwType}
              onChange={() => form.setFieldValue("items", undefined)}
              disabled={!classValue || isLoadingHwType}
              allowClear
              ignoreReadonly
            />
          </Form.Item>
        )}
        {(classValue === "all" || classValue === "storage") && (
          <>
            <Form.Item
              label='Include Mirrors'
              name='include_mirrors'
              valuePropName='checked'
            >
              <Checkbox />
            </Form.Item>
            <Form.Item
              label='Include Snapshots'
              name='include_snapshots'
              valuePropName='checked'
            >
              <Checkbox />
            </Form.Item>
          </>
        )}
        {isItemModuleVisible && (
          <>
            {regexCheckBox ? (
              <Form.Item
                label="Expression"
                required
              >
                <div style={{ display: 'flex', alignItems: 'center' }}>
                  <Form.Item
                    name="regex"
                    noStyle
                    rules={[{ required: true, message: 'Please enter Expression!' }]}
                  >
                    <Input
                      placeholder="Enter RegEx"
                      className="xm-form-regex-btn"
                      disabled={!regexCheckBox}
                      addonAfter={
                        <Button
                          onClick={() => onRegexBtn(false)}
                          type="primary"
                          icon={<EyeOutlined />}
                          size="middle"
                          style={{ height: 26, padding: 0 }}
                        />
                      }
                      style={{ width: '100%', minWidth: 0 }}
                    />
                  </Form.Item>
                  <div style={{ marginLeft: 12, whiteSpace: 'nowrap', display: 'flex', alignItems: 'center' }}>
                    <Form.Item valuePropName="checked" noStyle>
                      <Checkbox
                        checked={regexCheckBox}
                        onChange={(e) => {
                          if (e.target.checked && !form.getFieldValue('regex')) {
                            form.setFieldValue('regex', '.*');
                          }
                          setRegexCheckBox(e.target.checked);
                        }}
                      />
                    </Form.Item>
                    <span style={{ marginLeft: 6 }}>Regex</span>
                  </div>
                </div>
              </Form.Item>
            )
              : (
                <Form.Item label="Devices" required>
                  <div style={{ display: 'flex', alignItems: 'center' }}>
                    <Form.Item name="items" noStyle rules={[{ required: true, message: 'Please select Devices!' }]}>
                      <XmSelect
                        placeholder="Select Devices"
                        options={itemOptions.map(i => ({
                          value: i.item_id,
                          label: <span style={{ display: 'flex', justifyContent: 'space-between' }}>{i.label + " "}<span style={{ color: '#999', marginLeft: 4 }}>{i.className}/{i.hw_type}</span></span>,
                          textLabel: `${i.label} (${i.className}/${i.hw_type})`,
                        }))}
                        optionFilterProp="textLabel"
                        mode="multiple"
                        disabled={regexCheckBox}
                        ignoreReadonly
                        style={{ width: '100%', minWidth: 0 }}
                      />
                    </Form.Item>
                    <div style={{ marginLeft: 12, whiteSpace: 'nowrap', display: 'flex', alignItems: 'center' }}>
                      <Form.Item valuePropName="checked" noStyle>
                        <Checkbox
                          checked={regexCheckBox}
                          onChange={(e) => {
                            if (e.target.checked && !form.getFieldValue('regex')) {
                              form.setFieldValue('regex', '.*');
                            }
                            setRegexCheckBox(e.target.checked);
                          }}
                        />
                      </Form.Item>
                      <span style={{ marginLeft: 6 }}>Regex</span>
                    </div>
                  </div>
                </Form.Item>
              )}
          </>

        )
        }
        <>
          <Form.Item label="Exclude" valuePropName="checked">
            <Checkbox
              checked={exclude}
              onChange={(e) => {
                setExclude(e.target.checked);
              }}
            />
          </Form.Item>
          {exclude &&
            (excludeRegex ? (
              <Form.Item
                label="Exclude Expression"
                required
              >
                <div style={{ display: 'flex', alignItems: 'center' }}>
                  <Form.Item
                    name="exclude_regex"
                    noStyle
                    rules={[{ required: true, message: 'Please enter Expression!' }]}
                  >
                    <Input
                      placeholder="Enter RegEx"
                      className="xm-form-regex-btn"
                      disabled={!excludeRegex}
                      addonAfter={
                        <Button
                          onClick={() => onRegexBtn(true)}
                          type="primary"
                          icon={<EyeOutlined />}
                          size="middle"
                          style={{ height: 26, padding: 0 }}
                        />
                      }
                      style={{ width: '100%', minWidth: 0 }}
                    />
                  </Form.Item>
                  <div style={{ marginLeft: 12, whiteSpace: 'nowrap', display: 'flex', alignItems: 'center' }}>
                    <Form.Item valuePropName="checked" noStyle>
                      <Checkbox
                        checked={excludeRegex}
                        onChange={(e) => {
                          if (e.target.checked && !form.getFieldValue('exclude_regex')) {
                            form.setFieldValue('exclude_regex', '.*');
                          }
                          setExcludeRegex(e.target.checked);
                        }}
                      />
                    </Form.Item>
                    <span style={{ marginLeft: 6 }}>Regex</span>
                  </div>
                </div>
              </Form.Item>
            )
              : (
                <Form.Item label="Exclude Devices">
                  <div style={{ display: 'flex', alignItems: 'center' }}>
                    <Form.Item name="exclude_items" noStyle rules={[{ required: true, message: 'Please select Devices!' }]}>
                      <XmSelect
                        placeholder="Select Devices"
                        options={itemOptions.filter(i => !selectedItems.includes(i.item_id)).map(i => ({
                          value: i.item_id,
                          label: <span style={{ display: 'flex', justifyContent: 'space-between' }}>{i.label}<span style={{ color: '#999', marginLeft: 4 }}>{i.className}/{i.hw_type}</span></span>,
                          textLabel: `${i.label} (${i.className}/${i.hw_type})`,
                        }))}
                        optionFilterProp="textLabel"
                        mode="multiple"
                        disabled={excludeRegex}
                        ignoreReadonly
                        style={{ width: '100%', minWidth: 0 }}
                      />
                    </Form.Item>
                    <div style={{ marginLeft: 12, whiteSpace: 'nowrap', display: 'flex', alignItems: 'center' }}>
                      <Form.Item valuePropName="checked" noStyle>
                        <Checkbox
                          checked={excludeRegex}
                          onChange={(e) => {
                            if (e.target.checked && !form.getFieldValue('exclude_regex')) {
                              form.setFieldValue('exclude_regex', '.*');
                            }
                            setExcludeRegex(e.target.checked);
                          }}
                        />
                      </Form.Item>
                      <span style={{ marginLeft: 6 }}>Regex</span>
                    </div>
                  </div>
                </Form.Item>
              ))
          }
        </>
        <Form.Item
          label='Targets'
          name='targets'
          rules={[{ required: true, message: "Please select target!" }]}
        >
          <XmSelect
            placeholder='Select target destinations'
            options={targetOpts}
            showSearch={{ optionFilterProp: 'textLabel' }}
            allowClear
            mode='multiple'
            ignoreReadonly
            popupMatchSelectWidth={true}
            tagRender={({ label, onClose, disabled: optionDisabled, isMaxTag }) => {
              if (isMaxTag)
                return <span className="ant-select-selection-item">{label}</span>;
              return (
                <span
                  className="ant-select-selection-item"
                  style={{ maxWidth: '30ch', ...(optionDisabled ? { opacity: 0.5 } : undefined) }}
                >
                  <span className="ant-select-selection-item-content">{label}</span>
                  <span
                    className="ant-select-selection-item-remove"
                    unselectable="on"
                    aria-hidden="true"
                    onClick={onClose}
                  >
                    <CloseOutlined />
                  </span>
                </span>
              );
            }}
          />
        </Form.Item>
        <Form.Item wrapperCol={{ span: 24 }} style={{ marginBottom: 0 }}>
          <Space size={10} style={{ float: "right" }}>
            <Button htmlType='button' onClick={closeModal}>
              Cancel
            </Button>
            <Button
              type='primary'
              htmlType='submit'
              title='Changes will be persisted after save'
              loading={isLoadingForm}
            >
              {isEdit ? "Update" : "Add"}
            </Button>
          </Space>
        </Form.Item>
      </Form >
    </XmModal >
  );
};

export default AlertingHWForm;
