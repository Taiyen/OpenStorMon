import { CopyOutlined, DeleteOutlined } from "@ant-design/icons";
import { BasicResponseDTO } from "@dto/basicResponse.dto";
import { UserApiKey, UserApiKeysResponseDTO } from "@dto/usersResponse.dto";
import { DateUtil } from "@dto/util/DateUtil";
import { Button } from "antd";
import axios, { AxiosError, AxiosResponse } from "axios";
import moment from "moment";
import { useRef, useState } from "react";
import { GridScope } from "src/component/grid/Grid";
import { ColProps, IGridEntry } from "src/component/grid/gridTypes";
import useGetApiData from "src/hook/useGetApiData";
import { Log } from "src/service/log.service";
import { GLOB } from 'src/util/Glob';
import AddApiKeyModal from "./AddApiKeyModal";
import './ApiKeys.less';
import DeleteApiKeyModal from "./DeleteApiKeyModal";

const ApiKeysDescription = () => {
  return (
    <>
      <h2>API Keys</h2>
      <p>
        Use the button below to create API keys that can be used to authenticate to the OpenStorMon public API.
        <br />
        <a href="/openapi.html" rel="noopener noreferrer" target="_blank">Public API</a>&#32;
        is only available to customers with <a href="https://xormon.com/support-ng.php" rel="noopener noreferrer" target="_blank">Premium Support</a>.
      </p>
    </>
  );
};

const ApiKeys = () => {
  const [reload, setReload] = useState(false);
  const [keys, , loading] = useGetApiData<UserApiKey[], UserApiKeysResponseDTO>('/api/users/v1/user/keys', 'Failed to get list of API keys', [reload], []);
  const [gs] = useState(() => new GridScope<TableData>());
  const [showModalAdd, setShowModalAdd] = useState(false);
  const [showModalDelete, setShowModalDelete] = useState(false);
  const keyForDeletion = useRef<TableData>({ apiKey: '', key: '', label: '', expiration: '' });

  const toggleModalAdd = () => setShowModalAdd(prev => !prev);
  const toggleModalDelete = () => setShowModalDelete(prev => !prev);

  const deleteCall = async (apiKey: string) => {
    return await axios.delete<AxiosResponse<BasicResponseDTO>>(`/api/users/v1/user/key/${apiKey}`).then(
      () => {
        Log.success('API Key successfully deleted');
        toggleModalDelete();
        setReload(prev => !prev);
      },
      (reason: AxiosError) => Log.error('Failed to delete API Key', reason)
    );
  };

  const { readonly } = GLOB.userInfo;

  const handleDelete = (key: TableData) => () => {
    if (readonly) {
      return;
    }
    keyForDeletion.current = key;
    toggleModalDelete();
  };

  const handleReload = () => {
    setReload(prev => !prev);
    toggleModalAdd();
  };

  return (
    <>
      <ApiKeysDescription />
      <div className='api-keys-tab-container'>
        <Button
          className="add-key-btn"
          onClick={toggleModalAdd}
          disabled={readonly}
          value="Add Key"
        >
          Add Key
        </Button>
        <gs.Grid
          dataSource={keys.map(key => ({ ...key, 'apiKey': key.api_key, key: key.api_key }))}
          key={'api-keys-table'}
          loading={loading}
          columns={columns(handleDelete)}
          size="small"
        />
      </div>
      <AddApiKeyModal open={showModalAdd} onCancel={toggleModalAdd} onOkCallback={handleReload} tokensLabels={keys.map(key => key.label)} />
      <DeleteApiKeyModal
        open={showModalDelete}
        onCancel={toggleModalDelete}
        onOkCallback={() => deleteCall(keyForDeletion.current.apiKey)}
        msg={<div>Are you sure you want to delete API key <b>{keyForDeletion.current.label}</b>?</div>}
      />
    </>
  );
};

const handleCopy = (apiKey: string) => () => {
  Log.success('API key copied');
  void navigator.clipboard.writeText(apiKey);
};

const columns = (clickDelete: (key: TableData) => () => void): ColProps<TableData & IGridEntry>[] => ([
  {
    title: 'Label',
    dataIndex: 'label',
    key: 'label',
    minWidth: '5em',
  },
  {
    title: 'Expiration',
    dataIndex: 'expiration',
    key: 'expiration',
    width: '9em',
    render: (val: never, key: TableData) => moment(key.expiration).format(DateUtil.DATETIME_FORMAT)
  },
  {
    title: 'API key',
    dataIndex: 'apiKey',
    key: 'api-key',
    minWidth: '18em',
  },
  { /// Actions
    key: "actions",
    className: "column-actions",
    width: "70px",
    render: (val: never, key: TableData) => {
      return (
        <>
          <Button
            type="link"
            icon={<CopyOutlined />}
            onClick={handleCopy(key.apiKey)}
          />
          <Button
            type="link"
            className="hover-danger"
            icon={<DeleteOutlined />}
            disabled={GLOB.userInfo.readonly}
            onClick={clickDelete(key)}
          />
        </>
      );
    }
  }
]);

type TableData = Omit<UserApiKey, 'api_key'> & { apiKey: UserApiKey['api_key'], key: string; };

export default ApiKeys;
