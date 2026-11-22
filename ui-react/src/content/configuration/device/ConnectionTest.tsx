import { HostCfgDTO } from "@dto/hostCfgResponse.dto";
import { ITestSection } from "@dto/microserviceResponse.dto";
import { WS_NS_MSTEST, WS_TOKEN_PARAM, WsConTestEventsFromClient, WsConTestEventsFromServer } from "@dto/websocketMessage.dto";
import { FC, useEffect, useRef, useState } from "react";
import { IconType } from "react-icons";
import { FaCheck, FaExclamationTriangle, FaQuestion, FaTimes } from "react-icons/fa";
import { io, Socket } from "socket.io-client";
import { XmModal } from "src/component/modal/XmModal";
import { XmSpinner } from "src/component/spinner/XmSpinner";
import { Log } from "src/service/log.service";
import { ColorUtil } from "src/util/ColorUtil";
import { GLOB } from "src/util/Glob";

/** `danger` paints an acceptable section's text in the error color: the test passes, but the user must act */
type Section = ITestSection & { danger?: boolean };

const { STATUS_COLOR } = ColorUtil;

export const StatusIcon: FC<{ icon: IconType, color: string }> = ({ icon: Icon, color }) =>
  <Icon className="xm-connection-status" color={color} />;

export function sectionIcon(ts: Section) {
  if (ts.success) return <StatusIcon icon={FaCheck} color={STATUS_COLOR.pass} />;
  if (ts.acceptable) return <StatusIcon icon={FaExclamationTriangle} color={STATUS_COLOR.warn} />;
  return <StatusIcon icon={FaTimes} color={STATUS_COLOR.fail} />;
}

export const ConnectionTestModal: FC<{ timestamp: number; cfg: HostCfgDTO }> = props => {
  const [visible, setVisible] = useState(false);
  const [loading, setLoading] = useState(true);
  const [sections, setSections] = useState<Section[]>([]);
  // socket handlers read this synchronously; `sections` lags behind until React renders
  const state = useRef({ sections: [] as Section[], error: false, canceled: false }).current;
  const socket = useRef<Socket<WsConTestEventsFromServer, WsConTestEventsFromClient>>(undefined);

  useEffect(() => {
    if (props.timestamp) {
      state.canceled = state.error = false;
      setLoading(true);
      setVisible(true);
      setSections(state.sections = []);
      // the test still runs for a disabled device; the user just needs to know nothing is collected
      if (props.cfg.disabled) {
        addSection({ label: 'Device status', success: false, acceptable: true, danger: true, text: 'Device is disabled, data is not collected until it is enabled' });
      }
      socket.current = io(GLOB.SOCKET_IO.url + WS_NS_MSTEST, {
        addTrailingSlash: false,
        path: GLOB.SOCKET_IO.path,
        auth: { hostcfg_id: props.cfg.hostcfg_id, [WS_TOKEN_PARAM]: GLOB.userInfo?.wsToken },
        withCredentials: true,
      });
      const s = socket.current;
      // a test is one shot: unclosed, socket.io retries it and appends into a concluded modal
      s.on('connect_error', err => {
        state.error = true;
        s.close();
        Log.error(`Connection test ${props.cfg.label} failed!`, err);
        setLoading(false);
      });
      s.on('disconnect', reason => {
        s.close();
        if (state.error || state.canceled) return;
        // only the server ends a finished test; any other drop cuts it short
        if (reason !== 'io server disconnect') {
          addSection({ label: 'Connection test', success: false, text: `Connection to the server was lost (${reason})` });
        }
        setLoading(false);
        if (isSectionsPass())
          Log.success('Connection test passed for ' + props.cfg.label);
        else
          Log.warn('Connection test failed for ' + props.cfg.label);
      });
      s.on('replySection', msg => {
        if (Array.isArray(msg.text)) msg.text = msg.text.join('');
        addSection(msg);
      });
    }

    return () => {
      // silent teardown: the disconnect handler must not report a test that was never concluded
      socket.current?.off();
      socket.current?.close();
    };
  }, [props.timestamp]);

  const closeDialog = () => {
    if (loading) {
      state.canceled = true;
      socket.current?.close();
      setLoading(false);
      Log.info('Connection test canceled for ' + props.cfg.label);
    } else {
      setVisible(false);
    }
  };

  /** Appends synchronously so the disconnect handler sees every section React has not rendered yet */
  function addSection(section: Section) {
    state.sections = [...state.sections, section];
    setSections(state.sections);
  }

  function isSectionsPass() {
    return state.sections.length > 0 && state.sections.every(ts => ts.success || ts.acceptable);
  }

  const label = props.cfg?.label;
  const title: { text: string; icon?: IconType; color?: string } = loading ? { text: `Trying connection to ${label}...` }
    : state.canceled ? { text: `Connection test for ${label} canceled`, icon: FaQuestion, color: STATUS_COLOR.canceled }
      : !state.error && isSectionsPass() ? { text: `Connected to ${label}`, icon: FaCheck, color: STATUS_COLOR.pass }
        : { text: `Connection failed for ${label}`, icon: FaTimes, color: STATUS_COLOR.fail };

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
            <div className={ts.danger ? 'xm-connection-danger' : undefined} dangerouslySetInnerHTML={{ __html: ts.text }} />
          </td>
          <td>{sectionIcon(ts)}</td>
        </tr>)}
      </tbody>
    </table>
    {loading && <XmSpinner />}
  </XmModal>;
};
