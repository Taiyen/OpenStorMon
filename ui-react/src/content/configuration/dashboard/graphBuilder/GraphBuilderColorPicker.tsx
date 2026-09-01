import { Color } from '@const/color.constants';
import { Popover } from 'antd';
import { useState } from 'react';
import { CompactPicker } from 'react-color';

const PALETTE = Color.colors.slice(0, 24);

interface Props {
  value?: string;
  disabled?: boolean;
  multi?: boolean;
  onChange?: (hex: string) => void;
}

export default function GraphBuilderColorPicker({ value, disabled, multi, onChange }: Readonly<Props>) {
  const [open, setOpen] = useState(false);

  const swatch = (
    <span className={`xm-mv-color${disabled ? ' xm-mv-color-disabled' : ''}${multi ? ' xm-mv-color-multi' : ''}`}
      style={multi ? undefined : { backgroundColor: value }} />
  );

  if (disabled) return swatch;

  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      trigger="click"
      styles={{ content: { padding: 0 } }}
      getPopupContainer={() => document.body}
      content={
        <CompactPicker
          color={value}
          colors={PALETTE}
          onChange={(color: { hex: string; }) => {
            onChange?.(color.hex);
            if (PALETTE.some(c => c.toLowerCase() === color.hex.toLowerCase())) setOpen(false);
          }}
        />
      }
    >
      {swatch}
    </Popover>
  );
}
