import { MinusCircleOutlined, PlusOutlined } from "@ant-design/icons";
import { BasicResponseDTO } from "@dto/basicResponse.dto";
import { MicroserviceVariablesResponse } from "@dto/microserviceVariables.dto";
import { Button, Form, Input, InputRef, Space, Spin, Typography } from "antd";
import axios, { AxiosError } from "axios";
import { FC, useCallback, useContext, useEffect, useRef, useState } from "react";
import { Log } from "src/service/log.service";
import { GLOB } from "src/util/Glob";
import { deleteApi, postApi, putApi } from "src/util/apiCalls";
import { IFormService } from "../../ApplicationCfg";
import { API_URL_MICROS } from "../../Services/components/ServicesTable";
import { ApplicationContext } from "../../context/ApplicationContext";
const { Text } = Typography;

const AdvancedForm: FC = () => {
  const {
    tabValue,
    openAdvancedModal,
    formAdvanced,
    isLoadingVariables,
    setIsLoadingVariables,
    microservice,
    keysOfValues,
    setKeysOfValues,
    setOpenAdvancedModal,
    services,
    setServices,
    originalItemsRef
  } = useContext(ApplicationContext);

  const [deletedKeys, setDeletedKeys] = useState<string[]>([]);
  const lastKeyRef = useRef<InputRef>(null);

  const isTabAdvanced = tabValue == "advanced";

  const getData = useCallback(async () => {
    setIsLoadingVariables(true);
    try {
      const response = await axios.get<MicroserviceVariablesResponse>(API_URL_MICROS.VARIABLES);
      const { microserviceVariables } = response.data.data;
      const filtered = microserviceVariables.filter((v) => v.microservice_variables_id != null);
      originalItemsRef.current = new Map(filtered.map((v) => [v.microservice_variables_id, { key: v.key, value: v.value }]));
      formAdvanced.setFieldsValue({ items: filtered });
    } catch (error) {
      const axiosError = error as AxiosError<BasicResponseDTO>;
      Log.error(axiosError.response?.data?.message ?? axiosError.message ?? "Failed to load variables");
    } finally {
      setIsLoadingVariables(false);
    }
  }, [formAdvanced, setIsLoadingVariables]);

  useEffect(() => {
    setKeysOfValues([]);
    setDeletedKeys([]);
    formAdvanced.resetFields();
    formAdvanced.setFieldsValue({ items: [] });
    if (isTabAdvanced) {
      void getData();
    }
  }, [openAdvancedModal, tabValue, formAdvanced, getData, isTabAdvanced, setKeysOfValues]);

  const onAddVariables = (add: () => void) => {
    add();
    setTimeout(() => lastKeyRef.current?.focus());
  };

  const onDeleteValue = (func: (index: number) => void, index: number) => {
    const id = formAdvanced.getFieldValue(["items", index, "microservice_variables_id"]);
    const key = formAdvanced.getFieldValue(["items", index, "key"]);
    func(index);
    if (id != null) {
      setKeysOfValues((prevData) => [...prevData, id]);
      setDeletedKeys((prevData) => [...prevData, key]);
    }
  };

  const onFinish = async (values: IFormService) => {
    const { items } = values;

    const existingItems = items.filter((o) => o?.microservice_variables_id != null);
    const existingKeys = new Set(existingItems.map((o) => o.key?.trim()));

    const newItems = items.filter(
      (o) => o && o.microservice_variables_id == null && o.key?.trim() && o.value?.trim() && !existingKeys.has(o.key.trim())
    );

    const newObj = {
      microserviceVariables: isTabAdvanced
        ? newItems
        : newItems.map((obj) => ({ ...obj, hw_type: microservice })),
    };

    setIsLoadingVariables(true);
    const errors: string[] = [];

    if (keysOfValues.length) {
      try {
        await deleteApi(API_URL_MICROS.VARIABLES, { data: { ids: keysOfValues } });
      } catch (e) {
        const err = e as AxiosError<BasicResponseDTO>;
        errors.push(err.response?.data?.message ?? err.message ?? "Failed to delete variables");
      }
    }

    const changedItems = existingItems.filter((it) => {
      const orig = originalItemsRef.current.get(it.microservice_variables_id);
      return orig?.key !== it.key || orig?.value !== it.value;
    });

    if (changedItems.length) {
      const results = await Promise.allSettled(
        changedItems.map((element) =>
          putApi(`${API_URL_MICROS.VARIABLES}/${element.microservice_variables_id}`, element)
        )
      );
      results.forEach((r) => {
        if (r.status === "rejected") {
          const err = r.reason as AxiosError<BasicResponseDTO>;
          errors.push(err.response?.data?.message ?? err.message ?? "Failed to update variable");
        }
      });
    }

    if (newObj.microserviceVariables.length) {
      try {
        await postApi(API_URL_MICROS.VARIABLES, newObj);
      } catch (e) {
        const err = e as AxiosError<BasicResponseDTO>;
        errors.push(err.response?.data?.message ?? err.message ?? "Failed to create variables");
      }
    }

    setIsLoadingVariables(false);

    if (errors.length) {
      Log.error(errors.join("; "));
      if (isTabAdvanced) void getData();
      return;
    }

    if (!isTabAdvanced) {
      const ms = services.find((s) => s.microservice === microservice);
      const debug = items.find((msVar) => msVar.key === "debug");
      if (ms && debug && ((ms.debug && debug.value === "0") || (!ms.debug && debug.value !== "0"))) {
        setServices((old) => old.map((o) => o.microservice === microservice ? { ...o, debug: debug.value !== "0" } : o));
      } else if (ms && deletedKeys.length && deletedKeys.find((s) => s === "debug")) {
        setServices((old) => old.map((o) => o.microservice === microservice ? { ...o, debug: false } : o));
      }
    }

    Log.success("Changes successfully implemented");
    setKeysOfValues([]);
    setDeletedKeys([]);
    if (isTabAdvanced) void getData();
    setOpenAdvancedModal(false);
  };

  return (
    <Spin spinning={isLoadingVariables}>
      <div>
        <div style={{ display: "flex", gap: 8, marginBottom: 10, paddingRight: 22 }}>
          <Text strong style={{ flex: 1 }}>Key</Text>
          <Text strong style={{ flex: 1 }}>Value</Text>
        </div>
        <Form form={formAdvanced} onFinish={onFinish} autoComplete='off'>
          <Form.List name='items'>
            {(fields, { add, remove }) => (
              <>
                {fields.map(({ key, name, ...restField }, index) => (
                  <div key={key}>
                    <Form.Item {...restField} name={[name, "microservice_variables_id"]} hidden>
                      <Input />
                    </Form.Item>
                    <div style={{ display: "flex", gap: 8, alignItems: "baseline" }}>
                      <Form.Item
                        {...restField}
                        style={{ flex: 1 }}
                        name={[name, "key"]}
                        rules={[
                          { required: true, message: "Missing key" },
                          GLOB.TitleCharactersValidatorRule,
                          ({ getFieldValue }) => ({
                            validator(_, value) {
                              if (!value?.trim()) return Promise.resolve();
                              const items = getFieldValue("items") || [];
                              const dup = items.some((it, i) => i !== name && it?.key?.trim() === value.trim());
                              return dup ? Promise.reject(new Error("Duplicate key")) : Promise.resolve();
                            },
                          }),
                        ]}
                      >
                        <Input
                          ref={index === fields.length - 1 ? lastKeyRef : undefined}
                          placeholder='key'
                        />
                      </Form.Item>
                      <Form.Item
                        {...restField}
                        style={{ flex: 1 }}
                        name={[name, "value"]}
                        rules={[{ required: true, message: "Missing value" }]}
                      >
                        <Input placeholder='value' />
                      </Form.Item>
                      <MinusCircleOutlined onClick={() => onDeleteValue(remove, name)} />
                    </div>
                  </div>
                ))}
                <Form.Item>
                  <Button
                    style={{ width: "calc(100% - 22px)" }}
                    type='dashed'
                    onClick={() => onAddVariables(add)}
                    icon={<PlusOutlined />}
                  />
                </Form.Item>
              </>
            )}
          </Form.List>
          <span style={{ color: "red", fontSize: 11, textAlign: "center", display: "block" }}>
            Advanced settings. Set only if instructed by support team.
          </span>
          <Form.Item style={{ marginBottom: 0, marginTop: "1em" }} wrapperCol={{ span: 24 }}>
            <Space size={10} style={{ float: 'right' }}>
              {openAdvancedModal && <Button htmlType='button' onClick={() => setOpenAdvancedModal(false)}>
                Cancel
              </Button>}
              <Button key='submit' type='primary' htmlType='submit' loading={isLoadingVariables}>
                Save
              </Button>
            </Space>
          </Form.Item>
        </Form>
      </div>
    </Spin>
  );
};

export default AdvancedForm;
