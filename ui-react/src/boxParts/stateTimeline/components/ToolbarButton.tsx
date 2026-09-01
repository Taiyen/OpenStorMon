import { Tooltip } from "antd";
import React, { FC } from "react";

interface ToolbarButtonProps {
  icon?: React.ReactNode;
  tooltip?: string;
  disabled?: boolean;
  onClick?: () => void;
}

export const ToolbarButton: FC<ToolbarButtonProps> = ({ icon, tooltip, disabled, onClick }) => {
  const handleClick: React.MouseEventHandler<HTMLAnchorElement> = (e) => {
    e.preventDefault();
    if (disabled) return;
    onClick();
  };

  return (
    <Tooltip title={tooltip}>
      <a
        onClick={handleClick}
        className={disabled ? "disabled" : ""}
      >
        {icon}
      </a>
    </Tooltip>
  );
};

export default ToolbarButton;

