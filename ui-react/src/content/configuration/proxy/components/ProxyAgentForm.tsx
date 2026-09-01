import { UploadOutlined } from "@ant-design/icons";
import { BasicResponseDTO } from "@dto/basicResponse.dto";
import { HostCfgDTO } from "@dto/hostCfgResponse.dto";
import { SaveTargetDestination } from "@dto/targetDestination.dto";
import { Button, Card, Form, Input, Space } from "antd";
import { AxiosError } from "axios";
import { FC, useContext, useEffect, useState } from "react";
import { FaCheck } from "react-icons/fa";
import { XmModal } from "src/component/modal/XmModal";
import { XmSelect } from "src/component/select/XmSelect";
import { XmSpinner } from "src/component/spinner/XmSpinner";
import { HostCfgCardProps } from "src/data/props";
import { Log } from "src/service/log.service";
import {
  getHostCfgAPI,
  postDataDestinationsAPI,
  postProxyToken,
  putDataDestinationsAPI
} from "../api/ProxyAgentAPI";
import { ProxyAgentContext } from "../useContext/useContext";

const itemsToOptionProxyAgent = (item: HostCfgDTO) => ({
  ...item,
  label: (
    <div>
      {item.label}
      {getParentLabel(item.hw_type_label)}
    </div>
  ),
  labelSearch: item.label
});
const getParentLabel = (parent: string) => <span className='xm-item-option-detail'>{parent}</span>;

const WRONG_URL = "Wrong URL address or host not responding. Use format https://192.168.1.1:8443/dashboard/default";
const WRONG_CREDENTIALS = "Wrong UI admin credentials.";

const ProxyAgentForm: FC = () => {
  const {
    isModal,
    setIsModal,
    isNewItem,
    formProxyAgent,
    currentDataProxyId,
    getDataProxy,
    isLoadingData,
    setIsLoadingData,
  } = useContext(ProxyAgentContext);

  interface FieldData {
    name: string | number | (string | number)[];
    value?: unknown;
    touched?: boolean;
    validating?: boolean;
    errors?: string[];
  }

  const fields: FieldData[] = [
    { name: "destination" },
    { name: "username" },
    { name: "password" },
    { name: "token" },
  ];

  const [deviseOptions, setDeviseOptions] = useState([]);
  const [metricsPort, setMetricsPort] = useState(3030);
  const destinationURL = Form.useWatch("destination", formProxyAgent);
  const username = Form.useWatch("username", formProxyAgent);
  const password = Form.useWatch("password", formProxyAgent);
  const token = Form.useWatch("token", formProxyAgent);
  const [isTokenFetched, setIsTokenFetched] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [firstUrl, setFirstUrl] = useState(destinationURL);

  useEffect(() => {
    const getDataApi = async () => {
      try {
        const response = await getHostCfgAPI();
        setDeviseOptions(
          [
            { label: "All", hostcfg_id: "all" },
            ...response.data.data.filter((value) => !value.target),
          ].map(itemsToOptionProxyAgent)
        );
      } catch (error) {
        const axiosError = error as AxiosError<BasicResponseDTO>;
        console.error(axiosError);
        Log.error(axiosError.response.data.message, axiosError);
      }
    };
    void getDataApi();
  }, []);

  useEffect(() => {
    if (!firstUrl) {
      setFirstUrl(destinationURL);
    }
  }, [destinationURL]);

  // const validateServer = (_, value: string) => {
  //     const urlRegex =
  //         /[-a-zA-Z0-9@:%._\+~#=]{1,256}\.[a-zA-Z0-9()]{1,6}\b([-a-zA-Z0-9()@:%_\+.~#?&//=]*)?/gi
  //     if (value && !urlRegex.test(value)) {
  //         return Promise.reject(new Error("Please input Server Address!"))
  //     }
  //     return Promise.resolve()
  // }

  const updateAcessToken = async () => {
    setIsLoading(true);
    try {
      const { data: response } = await postProxyToken(
        {
          username: username,
          password: password,
        },
        destinationURL
      );
      if (response.statusCode !== 201 && response.statusCode !== 200) {
        console.error(response);
        throw new Error(`Error occurred: ${response?.message}`);
      }
      formProxyAgent.setFieldValue("token", response.data.token);
      setMetricsPort(response.data.port);
      setIsTokenFetched(true);
      setIsLoading(false);
    } catch (error) {
      console.error(error);
      if (error.statusCode) {
        if (error.statusCode === 418) {
          formProxyAgent.setFields([
            { name: "username", errors: [WRONG_CREDENTIALS] },
            { name: "password", errors: [WRONG_CREDENTIALS] },
          ]);
        } else if (error.statusCode === 404) {
          formProxyAgent.setFields([{ name: "destination", errors: [WRONG_URL] }]);
        } else if (error.statusCode === 503) {
          formProxyAgent.setFields([{ name: "destination", errors: [WRONG_URL] }]);
        }
      }
      else if (error.response) {
        const { data } = error.response;
        if (data.statusCode === 418) {
          formProxyAgent.setFields([
            { name: "username", errors: [WRONG_CREDENTIALS] },
            { name: "password", errors: [WRONG_CREDENTIALS] },
          ]);
        } else if (data.statusCode === 404) {
          formProxyAgent.setFields([{ name: "destination", errors: [WRONG_URL] }]);
        } else if (data.statusCode === 503) {
          formProxyAgent.setFields([{ name: "destination", errors: [WRONG_URL] }]);
        }
      } else {
        const axiosError = error as AxiosError<BasicResponseDTO>;
        Log.error(axiosError.response?.data?.message, axiosError);
        formProxyAgent.setFields([
          { name: "token", errors: ["Failed to fetch token. Check your url."] },
        ]);
      }
      setIsTokenFetched(false);
      setIsLoading(false);
    } finally {
      setIsLoading(false);
    }
  };

  const onChangeDevice = (values: string[]) => {
    if (values[0] === "all") {
      formProxyAgent.setFieldValue(
        "hostcfg_ids",
        values.filter((el) => el !== "all")
      );
    }
    if (values[values.length - 1] === "all") {
      formProxyAgent.setFieldValue(
        "hostcfg_ids",
        values.filter((el) => el === "all")
      );
    }
  };

  const onFinish = async (values: SaveTargetDestination) => {
    if (!isNewItem && firstUrl !== destinationURL && !isTokenFetched) {
      formProxyAgent.setFields([
        { name: "token", errors: ["After setting new URL please fetch a new token!"] },
      ]);
      return;
    }
    setIsLoadingData(true);
    const tmpValues: SaveTargetDestination = {
      ...values,
      url: values.destination,
      destination: values.destination.split("/dashboard")[0].split("//")[1],
      hostcfg_ids: values?.hostcfg_ids?.includes("all") ? null : values.hostcfg_ids,
      port: metricsPort,
    };
    try {
      const apiCall = isNewItem
        ? postDataDestinationsAPI(tmpValues)
        : putDataDestinationsAPI(currentDataProxyId, tmpValues);
      await apiCall;
      Log.success(
        isNewItem
          ? "New Destination to central site was created successfully"
          : "The Destination to central site was edited successfully"
      );
    } catch (error) {
      const axiosError = error as AxiosError<BasicResponseDTO>;
      Log.error(axiosError.response.data.message, axiosError);
    } finally {
      await getDataProxy();
      setIsModal(false);
      setIsTokenFetched(false);
      setFirstUrl(null);
    }
  };
  return (
    <XmModal
      title={isNewItem ? "New Central Site" : "Edit Central Site"}
      open={isModal}
      onCancel={() => {
        setIsModal(false);
        setIsTokenFetched(false);
      }}
      onOk={() => formProxyAgent.submit()}
      width={600}
      mask={XmModal.MASK_NOT_CLOSABLE}
      footer={null}
      getContainer={false}
    >
      <Form
        form={formProxyAgent}
        labelCol={{ span: 9 }}
        wrapperCol={{ span: 14 }}
        onFinish={onFinish}
        disabled={isLoadingData}
        initialValues={{ port: "3030" }}
        fields={fields}
      >
        {isLoading && <XmSpinner />}
        <Form.Item
          name='hostcfg_ids'
          label='Devices'
          rules={[{ required: true, message: "Please choose Devices!" }]}
        >
          <XmSelect
            mode='multiple'
            options={deviseOptions}
            onChange={onChangeDevice}
            allowClear
            fieldNames={{ value: "hostcfg_id" }}
            showSearch={{ optionFilterProp: 'labelSearch' }}
            placeholder='Name of Device'
            ignoreReadonly
          />
        </Form.Item>
        <Form.Item
          label='Central Site GUI URL'
          rules={[{ required: true, message: "Please enter Central Site URL!" }]}
          extra={
            <span>
              Open web UI of your central site dashboard in a new window, copy and paste the URL.{" "}
              <br></br>
              Examples: <br></br> https://192.168.0.1/dashboard/default <br></br>{" "}
              https://192.168.0.1:8443/dashboard/default
            </span>
          }
        >
          <Form.Item
            name='destination'
            rules={[{ required: true, message: "Please enter Destination!" }]}
          >
            <Input allowClear maxLength={255} placeholder='https://192.168.0.1/dashboard/default' />
          </Form.Item>
        </Form.Item>
        {!isTokenFetched ? (
          <Card
            title={`Destination Token`}
            {...HostCfgCardProps}
            bodyStyle={{
              paddingLeft: "1em",
            }}
            style={{
              marginBottom: "8px",
            }}
          >
            <Form.Item
              name='username'
              rules={[{ required: isNewItem || firstUrl !== destinationURL, message: "Please enter GUI username!" }]}
              label='Central Site Username GUI'
            >
              <Input allowClear maxLength={255} type='text' placeholder={isNewItem ? "" : "Token exists. Use only for token change."} />
            </Form.Item>
            <Form.Item
              name='password'
              label='Central Site Password GUI'
              rules={[{ required: isNewItem || firstUrl !== destinationURL, message: "Please enter GUI password!" }]}
            >
              <Input allowClear maxLength={255} type='password' placeholder={isNewItem ? "" : "Token exists. Use only for token change."} />
            </Form.Item>
            <Form.Item
              name='token'
              label='Central Site Token'
              rules={[{ required: isNewItem || (firstUrl !== destinationURL && !isTokenFetched), message: "Please fetch token!" }]}
            >
              <Button
                className='xm-vmware-container'
                icon={<UploadOutlined />}
                disabled={!(destinationURL && username && password)}
                onClick={updateAcessToken}
              >
                Fetch Token
              </Button>
            </Form.Item>
          </Card>
        ) : (
          <Form.Item
            name='token'
            label='Central Site Token'
            rules={[{ required: false, message: "Please fetch token!" }]}
          >
            <span>
              Successfuly fetched central site token.{" "}
              <FaCheck className='xm-connection-status' color='darkgreen' />
            </span>
          </Form.Item>
        )}
        <Form.Item wrapperCol={{ span: 24 }} style={{ marginBottom: 0 }}>
          <Space size={10} style={{ float: 'right' }}>
            <Button
              htmlType='button'
              onClick={() => {
                setIsModal(false);
                setIsTokenFetched(false);
              }}
            >
              Cancel
            </Button>
            <Button
              loading={isLoadingData}
              type='primary'
              htmlType='submit'
            >
              {isNewItem ? "Save" : "Ok"}
            </Button>
          </Space>
        </Form.Item>
      </Form>
    </XmModal>
  );
};

export default ProxyAgentForm;
