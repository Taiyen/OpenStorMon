import { CreateUserApiKey, UserApiKeyResponseDTO } from "@dto/usersResponse.dto";
import { DateUtil } from "@dto/util/DateUtil";
import { DatePicker, Input, ModalProps } from "antd";
import { AxiosError } from "axios";
import dayjs, { Dayjs } from "dayjs";
import { useRef, useState } from "react";
import { XmModal } from "src/component/modal/XmModal";
import { Log } from "src/service/log.service";
import { postApi } from "src/util/apiCalls";

interface Props extends ModalProps {
  onOkCallback: () => void;
  tokensLabels: string[];
}

const AddApiKeyModal = ({ onOkCallback, tokensLabels, ...rest }: Props) => {
  const [newToken, setNewToken] = useState<NewKey>({ label: '', expiration: DateUtil.now().add(1, 'month').toDate() });
  const [isError, setIsError] = useState('');
  const controller = useRef<AbortController>(undefined);

  const processPost = () => {
    if (controller.current)
      controller.current.abort();

    if (!newToken.label) {
      setIsError('Label is required!');
      return;
    }

    if (tokensLabels.some(label => label === newToken.label)) {
      setIsError('API Key with this Label already exists!');
      return;
    }

    controller.current = new AbortController();
    postApi<UserApiKeyResponseDTO, CreateUserApiKey>('/api/users/v1/user/key', { ...newToken, expiration: newToken.expiration.getTime() / 1000 }, { signal: controller.current.signal }).then(
      onOkCallback,
      (reason: AxiosError) => Log.error('Failed to create API key', reason)
    );
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => { setNewToken(prev => ({ ...prev, label: e.target.value })); setIsError(''); };
  const handleChangeDate = (date: Dayjs | null) => date && setNewToken(prev => ({ ...prev, expiration: DateUtil.fromDisplayTz(date).toDate() }));
  const runAfterModalClose = () => {
    setNewToken({ label: '', expiration: DateUtil.now().add(1, 'month').toDate() });
    setIsError('');
  };

  const disabledDate = (current: Dayjs) => current && current < DateUtil.now().startOf('day');

  const disabledTime = (current: Dayjs | null) => {
    const isToday = current?.isSame(DateUtil.now(), 'day');
    if (!isToday) return {};

    const now = DateUtil.now();
    return {
      disabledHours: () => Array.from({ length: now.hour() }, (_, i) => i),
      disabledMinutes: (selectedHour: number) =>
        selectedHour === now.hour() ? Array.from({ length: now.minute() }, (_, i) => i) : [],
    };
  };

  return (
    <XmModal {...rest} onOk={processPost} title='New API Key' afterClose={runAfterModalClose}>
      <div className='add-key-content-container'>
        <div className="item">
          <span className="item-label">Label: </span>
          <div className="input-wrapper">
            <Input className={isError ? 'error-input' : null} placeholder="Label" value={newToken.label} onChange={handleChange} />
            {isError && <div className="input-error-msg">{`* ${isError}`}</div>}
          </div>
        </div>
        <div className="item"><span className="item-label">Expiration: </span><DatePicker
          showTime
          showNow={false}
          format={DateUtil.DATETIME_FORMAT}
          value={DateUtil.toDisplayTz(dayjs(newToken.expiration))}
          onChange={handleChangeDate}
          disabledDate={disabledDate}
          disabledTime={disabledTime}
          classNames={{ popup: { root: "add-api-key-picker-dropdown" } }}
          renderExtraFooter={() => (
            <div className="picker-presets">
              <span className="ant-tag" onClick={() => handleChangeDate(DateUtil.now().add(1, 'month'))}>1 Month</span>
              <span className="ant-tag" onClick={() => handleChangeDate(DateUtil.now().add(6, 'months'))}>6 Months</span>
              <span className="ant-tag" onClick={() => handleChangeDate(DateUtil.now().add(1, 'year'))}>1 Year</span>
            </div>
          )}
        /></div>
      </div>
    </XmModal>
  );
};

interface NewKey {
  label: string;
  expiration: Date;
}

export default AddApiKeyModal;