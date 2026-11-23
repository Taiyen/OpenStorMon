import { ITestSection } from '@dto/microserviceResponse.dto';
import { OtelTestDestinationDTO } from '@dto/otel.dto';
import { escapeHtml } from '@dto/util/util';
import { AxiosError } from 'axios';
import { FC, useEffect, useRef, useState } from 'react';
import { IconType } from 'react-icons';
import { FaCheck, FaQuestion, FaTimes } from 'react-icons/fa';
import { XmModal } from 'src/component/modal/XmModal';
import { XmSpinner } from 'src/component/spinner/XmSpinner';
import { sectionIcon, StatusIcon } from 'src/content/configuration/device/ConnectionTest';
import 'src/content/configuration/device/HostCfg.less';
import { Log } from 'src/service/log.service';
import { ColorUtil } from 'src/util/ColorUtil';
import { testOtelDestination } from '../helpers/OtelAPI';

const { STATUS_COLOR } = ColorUtil;

/** Same look as the device connection test; the backend runs every step in one request instead of a socket */
export const OtelConnectionTestModal: FC<{ timestamp: number; label: string; destination: OtelTestDestinationDTO }> = props => {
  const [visible, setVisible] = useState(false);
  const [loading, setLoading] = useState(true);
  const [sections, setSections] = useState<ITestSection[]>([]);
  const [error, setError] = useState(false);
  const [canceled, setCanceled] = useState(false);
  const controller = useRef<AbortController>(undefined);

  useEffect(() => {
    if (!props.timestamp) return;
    setVisible(true);
    setLoading(true);
    setError(false);
    setCanceled(false);
    setSections([]);

    const ctrl = controller.current = new AbortController();
    testOtelDestination(props.destination, ctrl.signal)
      .then(result => {
        setSections(result);
        if (result.length > 0 && result.every(ts => ts.success || ts.acceptable))
          Log.success('Connection test passed for ' + props.label);
        else
          Log.warn('Connection test failed for ' + props.label);
      })
      .catch((err: AxiosError<{ message?: string; }>) => {
        if (ctrl.signal.aborted) return;
        setError(true);
        setSections([{ label: 'Connection test', success: false, text: escapeHtml(err.response?.data?.message ?? err.message) }]);
        Log.error(`Connection test ${props.label} failed!`, err);
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLoading(false);
      });

    return () => ctrl.abort();
  }, [props.timestamp]);

  const closeDialog = () => {
    if (loading) {
      controller.current?.abort();
      setCanceled(true);
      setLoading(false);
      Log.info('Connection test canceled for ' + props.label);
    } else {
      setVisible(false);
    }
  };

  const passed = !error && sections.length > 0 && sections.every(ts => ts.success || ts.acceptable);
  const title: { text: string; icon?: IconType; color?: string } = loading ? { text: `Trying connection to ${props.label}...` }
    : canceled ? { text: `Connection test for ${props.label} canceled`, icon: FaQuestion, color: STATUS_COLOR.canceled }
      : passed ? { text: `Connected to ${props.label}`, icon: FaCheck, color: STATUS_COLOR.pass }
        : { text: `Connection failed for ${props.label}`, icon: FaTimes, color: STATUS_COLOR.fail };

  return <XmModal className="xm-connection-test-modal" style={{ top: '1em' }} width="60em" open={visible}
    title={<span>{title.text}{title.icon && <StatusIcon icon={title.icon} color={title.color} />}</span>}
    destroyOnHidden closable={false} mask={XmModal.MASK_NOT_CLOSABLE} okText={loading ? 'Cancel' : 'Close'}
    footer={(_, { OkBtn }) => <OkBtn />}
    onCancel={closeDialog}
    onOk={closeDialog}>
    Connection test results:
    <table className="xm-connection-table">
      <tbody>
        {sections.map(ts => <tr key={ts.label}>
          <td>
            <strong>{ts.label}</strong>
            <div dangerouslySetInnerHTML={{ __html: ts.text }} />
          </td>
          <td>{sectionIcon(ts)}</td>
        </tr>)}
      </tbody>
    </table>
    {loading && <XmSpinner />}
  </XmModal>;
};
