import { Input, InputProps } from "antd";
import "./InputWithMsg.less";

interface XmInputWithMsgProps extends InputProps {
  errMsg: string;
}

const XmInputWithMsg = (props: XmInputWithMsgProps) => {
  const { errMsg, className, ...inputProps } = props;

  return (
    <div className="flex-modal-container">
      <Input className={errMsg ? `err-input ${className}` : className} {...inputProps} />
      {errMsg ? <div className="err-msg">{errMsg}</div> : <div className="err-msg" />}
    </div>
  );
}

export default XmInputWithMsg;