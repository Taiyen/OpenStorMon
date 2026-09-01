import { EyeOutlined } from "@ant-design/icons";
import { Button, Input } from "antd";
import { GroupProps } from "antd/es/input";
import { FC } from "react";

interface XmInputButtonProps extends GroupProps {
  disabled?: boolean;

  value?: string;
  onChange?: React.ChangeEventHandler<HTMLInputElement>;

  icon?: React.ReactNode;
  onBtnClick?: React.MouseEventHandler<HTMLElement>;
}

/**
 * Can be used in Form.Item
 * @param props
 * @returns
 */
export const XmInputButton: FC<XmInputButtonProps> = props => {
  return <Input.Group compact {...props}>
    <Input value={props.value} style={{ width: 'calc(100% - 28px)' }} disabled={props.disabled} onChange={props.onChange} />
    <Button
      type='primary'
      disabled={props.disabled}
      icon={props.icon || <EyeOutlined />}
      onClick={props.onBtnClick}
      size={props.size === 'default' ? 'middle' : props.size}
    />
  </Input.Group>;
};