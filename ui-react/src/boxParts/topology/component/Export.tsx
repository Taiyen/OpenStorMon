import { Button } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { XmModal } from 'src/component/modal/XmModal';
import { XmSelect } from 'src/component/select/XmSelect';
import { Log } from 'src/service/log.service';
import { ThemeUtil } from 'src/util/ThemeUtil';
import { NodeSize } from '../store/types';
import { TOPOLOGY_CONTENT_CLASS } from '../svg/RootSvg';
import { TEXT_URL_CLASS } from '../svg/component/EdgeLabel';

export interface Props {
  svgId: string; //  Id of the <svg> element to export
  fileName: string;
  disabled: boolean;
  size: NodeSize;
  /** The dialog is fully controlled: it is also opened from the topology context menu. */
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const MAX_SCALE = 5 as const;
const MAX_EXPORT_WIDTH = 2500;
const MAX_CANVAS_SIZE = 16384; // canvas limit WebGL

type Format = 'png' | 'svg';
type ExportedArea = 'full' | 'viewBox';
export const getTopologyHtmlId = (ref: string) => `xm-topology-${ref.toLowerCase().replaceAll(' ', '-')}`;

const Export = ({ svgId, fileName, disabled: disabledProp, size, open, onOpenChange }: Props) => {
  const [loading, setLoading] = useState(false);
  const downloadTimer = useRef<number>(undefined);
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
    onOpenChange(false);

    const element: SVGSVGElement = document.querySelector(`#${svgId}`);
    if (!element) {
      Log.info('No topology to be exported');
      setLoading(false);
      return;
    }

    const elementClone = element.cloneNode(true) as SVGSVGElement;

    // Links make no sense in an image: export them as plain text
    const textColor = getComputedStyle(document.body).getPropertyValue('--svg-text').trim();
    elementClone.querySelectorAll<SVGElement>(`.${TEXT_URL_CLASS}`).forEach(link => {
      link.classList.remove(TEXT_URL_CLASS);
      link.style.fill ||= textColor;
    });

    const contentClone = elementClone.querySelector<SVGGElement>(`.${TOPOLOGY_CONTENT_CLASS}`);
    let exportWidth: number, exportHeight: number;

    if (area === 'full') {
      const EXPORT_PADDING = 10;
      const content = element.querySelector<SVGGElement>(`.${TOPOLOGY_CONTENT_CLASS}`);
      const contentBox = content?.getBBox() ?? new DOMRect();
      contentClone?.removeAttribute('transform');
      exportWidth = (contentBox.width || size.width) + EXPORT_PADDING * 2;
      exportHeight = (contentBox.height || size.height) + EXPORT_PADDING * 2;
      elementClone.setAttribute("viewBox", `${contentBox.x - EXPORT_PADDING} ${contentBox.y - EXPORT_PADDING} ${exportWidth} ${exportHeight}`);
    } else {
      [exportWidth, exportHeight] = [element.clientWidth, element.clientHeight];
      elementClone.setAttribute("viewBox", `0 0 ${exportWidth} ${exportHeight}`);
    }

    elementClone.setAttribute("width", `${exportWidth}`);
    elementClone.setAttribute("height", `${exportHeight}`);

    const SVGforSerializer = elementClone;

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
      let scale = Math.min(MAX_SCALE, MAX_EXPORT_WIDTH / exportWidth);
      if (scale < 1)
        scale = 1;

      canvas.width = exportWidth * scale;
      canvas.height = exportHeight * scale;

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
    <Button className='download-btn' disabled={disabledProp || loading} loading={loading} onClick={() => onOpenChange(true)}>Export Topology</Button>
    <XmModal
      title={'Export configuration'}
      open={open}
      onCancel={() => onOpenChange(false)}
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
