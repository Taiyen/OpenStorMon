import { Color } from '@const/color.constants';
import { hsl } from 'culori';
import XmColorPicker from 'src/component/colorPicker/XmColorPicker';

// achromatic colors have no hue in culori; sort them first
const hue = (color: string) => hsl(color)?.h ?? 0;
const PALETTE = Color.colors.slice(0, 24).sort((a, b) => hue(a) - hue(b));

interface Props {
  value: string;
  onChange: (hex: string) => void;
  disabled?: boolean;
  multi?: boolean;
}

export default function GraphBuilderColorPicker({ value, disabled, multi, onChange }: Readonly<Props>) {
  const swatch = (
    <span className={`xm-mv-color${disabled ? ' xm-mv-color-disabled' : ''}${multi ? ' xm-mv-color-multi' : ''}`}
      style={multi ? undefined : { backgroundColor: value }} />
  );

  if (disabled) return swatch;

  return (
    <XmColorPicker value={value} colors={PALETTE} onChange={onChange}>
      {swatch}
    </XmColorPicker>
  );
}
