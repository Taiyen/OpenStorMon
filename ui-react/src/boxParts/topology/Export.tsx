import { Button } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { XmModal } from 'src/component/modal/XmModal';
import { XmSelect } from 'src/component/select/XmSelect';
import { Log } from 'src/service/log.service';
import { ThemeUtil } from 'src/util/ThemeUtil';
import { NodeSize } from './svg/component/Basic';
export interface Props {
  reference: string;
  fileName: string;
  disabled: boolean;
  size: NodeSize;
}

const MAX_SCALE = 5 as const;
const MAX_EXPORT_WIDTH = 2500;
const MAX_CANVAS_SIZE = 16384; // canvas limit WebGL

type Format = 'png' | 'svg';
type ExportedArea = 'full' | 'viewBox';
export const getTopologyHtmlId = (ref: string) => `xm-topology-${ref.toLowerCase().replaceAll(' ', '-')}`;

const Export = ({ reference, fileName, disabled: disabledProp, size }: Props) => {
  const [loading, setLoading] = useState(false);
  const [modalIsOpen, setModalIsOpen] = useState(false);
  const downloadTimer = useRef<number>();
  const [configuration, setConfiguration] = useState<{
    format: Format,
    area: ExportedArea,
  }>({ format: 'png', area: 'full' });

  useEffect(() => {
    return () => {
      if (downloadTimer.current)
        clearTimeout(downloadTimer.current);
    };
  }, []);

  const handleOnClick = (format: Format, area: ExportedArea) => {
    setLoading(true);
    setModalIsOpen(false);

    const element: SVGSVGElement = document.querySelector(`#${getTopologyHtmlId(reference)}`);
    if (!element) {
      Log.info('No topology to be exported');
      setLoading(false);
      return;
    }

    const elementClone = element.cloneNode(true) as SVGSVGElement;
    elementClone.setAttribute("viewBox", `-5 -5 ${size.width + 10} ${size.height + 10}`);
    elementClone.setAttribute("height", `${size.height + 10}`);
    elementClone.setAttribute("width", `${size.width + 10}`);

    const SVGforSerializer = area === 'full' ? elementClone : element;

    let svgString = new XMLSerializer().serializeToString(SVGforSerializer);
    if (format === 'svg') {
      if (!svgString.startsWith('<?xml'))
        svgString = '<?xml version="1.0" encoding="UTF-8"?>\n' + svgString;

      const blob = new Blob([svgString], { type: "image/svg+xml;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.download = `${fileName}.svg`;
      link.href = url;
      link.click();
      URL.revokeObjectURL(url);
      setLoading(false);

      return;
    };

    const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);

    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      const { width, height } = (area == 'viewBox') ? element.getBBox() : size;
      let scale = Math.min(MAX_SCALE, MAX_EXPORT_WIDTH / width);
      if (scale < 1)
        scale = 1;

      if (area == 'viewBox') {
        canvas.width = width * scale;
        canvas.height = height * scale;
      } else {
        canvas.width = (width + 10) * scale;
        canvas.height = (height + 10) * scale;
      }

      img.width = canvas.width;
      img.height = canvas.height;

      // stop size limit
      if (MAX_CANVAS_SIZE < canvas.width) {
        const diff = canvas.width - MAX_CANVAS_SIZE;
        canvas.width = MAX_CANVAS_SIZE;
        canvas.height -= diff;
      }

      // Let UI render loading btn first, then download png.
      downloadTimer.current = window.setTimeout(() => {
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = ThemeUtil.isDarkMode() ? '#222' : '#fafafa';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(url);

        const pngUrl = canvas.toDataURL('image/png');
        const link = document.createElement('a');
        link.download = `${fileName}.png`;
        link.href = pngUrl;
        link.click();
        setLoading(false);
      }, 500);
    };

    img.onerror = (e) => {
      console.error('Download failed!', e);
      setLoading(false);
    };

    img.src = url;
  };

  return <>
    <Button className='download-btn' disabled={disabledProp || loading} loading={loading} onClick={() => setModalIsOpen(true)}>Export Topology</Button>
    <XmModal
      title={'Export configuration'}
      open={modalIsOpen}
      onCancel={() => setModalIsOpen(false)}
      onOk={() => handleOnClick(configuration.format, configuration.area)}
      okText='Export'
      mask={XmModal.MASK_NOT_CLOSABLE}
      width={250}
      destroyOnHidden
    >
      <XmSelect<ExportedArea> key='area'
        style={{ width: 140, marginRight: '.5em' }}
        disabled={loading}
        value={configuration.area}
        onChange={area => setConfiguration(prev => ({ ...prev, area }))}
        options={[{ label: 'Full topology', value: 'full' },
        { label: 'Visible topology', value: 'viewBox' }]}
      />
      <XmSelect<Format> key='format'
        style={{ width: 70 }}
        disabled={loading}
        value={configuration.format}
        onChange={format => setConfiguration(prev => ({ ...prev, format }))}
        options={[{ label: 'PNG', value: 'png' }, { label: 'SVG', value: 'svg' }]}
      />
    </XmModal>
  </>;
};

export default Export;
