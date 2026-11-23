import { AlertLevel } from '@dto/alerting.dto';
import { FaChartLine } from "react-icons/fa6";
import { SingleTimeRangeGraphBox, StateTimelineBox } from '@dto/pageResponse.dto';
import SingleTimeRangeGraphPart from '@parts/graph/SingleTimeRangeGraphPart';
import StateTimelinePart from '@parts/stateTimeline/StateTimelinePart';
import { Modal, Spin } from 'antd';
import type { Range } from 'dnd-timeline';
import { FC, ReactNode, useCallback, useEffect, useState } from 'react';
import { XmButton } from 'src/component/button/XmButton';
import { GLOB } from 'src/util/Glob';
import { getAlertGroupItemGraph, getAlertGroupItemsTimeline, getAlertGroupTimeline } from '../alertingService';

const ALERTING_TIMELINE_HELP_URL = 'https://xormon.com/alerting.php#Timeline';

// Timeline content renders row links (react-router <Link>) for item URLs, so it needs
// Router context. GLOB.app.modal (from showPreviewModal) is mounted as a sibling of the
// Router in index.tsx and lacks that context — use a locally-scoped Modal.useModal()
// instance instead, whose contextHolder is rendered inside this routed component tree.
function openTimelineModal(modal: ReturnType<typeof Modal.useModal>[0], content: ReactNode) {
  modal.info({
    className: 'xm-preview',
    icon: null,
    okButtonProps: { hidden: true },
    okText: 'Close',
    mask: { closable: true },
    width: 'auto',
    centered: true,
    closable: true,
    content: <div onClick={e => e.stopPropagation()}>{content}</div>,
  });
}

interface ModalContentProps {
  alertingGroupId: string;
  label: string;
}

const AlertGroupTimelineModalContent: FC<ModalContentProps> = ({ alertingGroupId, label }) => {
  const [box, setBox] = useState<StateTimelineBox<string>>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    getAlertGroupTimeline(alertingGroupId).then(resp => {
      if (cancelled) return;
      setBox(resp.data.data);
    }).catch((e) => { console.error('Error fetching alert group timeline:', e); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [alertingGroupId]);

  return <div style={{ width: 'min(90vw, 1100px)' }}>
    <h2>{label}</h2>
    {loading
      ? <div style={{ textAlign: 'center', padding: '2em' }}><Spin /></div>
      : box && <StateTimelinePart box={box} helpUrl={ALERTING_TIMELINE_HELP_URL} />}
  </div>;
};

interface ButtonProps {
  record: { alerting_group_id: string; label: string; };
}

export const AlertGroupTimelineButton: FC<ButtonProps> = props => {
  const { readonly } = GLOB.userInfo;
  const [modal, contextHolder] = Modal.useModal();

  if (!props.record.alerting_group_id) return null;

  return <>
    <XmButton type="text" className={!readonly && 'hover-info'} icon={<FaChartLine />} title="View alert timeline"
      onClick={e => {
        e.preventDefault();
        e.stopPropagation();
        openTimelineModal(modal, <AlertGroupTimelineModalContent alertingGroupId={props.record.alerting_group_id} label={props.record.label} />);
      }} />
    <span onClick={e => e.stopPropagation()}>{contextHolder}</span>
  </>;
};

interface ItemGraphModalContentProps {
  alertingGroupId: string;
  metric: string;
  level?: AlertLevel;
  itemId: string;
  itemLabel: string;
  start: number;
  end: number;
}

const AlertItemGraphModalContent: FC<ItemGraphModalContentProps> = ({ alertingGroupId, metric, level, itemId, itemLabel, start, end }) => {
  const [box, setBox] = useState<SingleTimeRangeGraphBox>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    getAlertGroupItemGraph(alertingGroupId, itemId, metric, level, start, end).then(resp => {
      if (cancelled) return;
      setBox(resp.data.data);
    }).catch((e) => { console.error('Error fetching alert item graph:', e); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [alertingGroupId, itemId, metric, level, start, end]);

  return <div style={{ width: 'min(90vw, 1100px)' }}>
    <h2>{itemLabel}</h2>
    {loading
      ? <div style={{ textAlign: 'center', padding: '2em' }}><Spin /></div>
      : box && <SingleTimeRangeGraphPart box={box} url={undefined} tabName={undefined} subTabName={undefined} tabId={undefined} />}
  </div>;
};

interface ItemModalContentProps {
  alertingGroupId: string;
  metric: string;
  level?: AlertLevel;
  label: string;
  showGraph: boolean;
}

const AlertItemTimelineModalContent: FC<ItemModalContentProps> = ({ alertingGroupId, metric, level, label, showGraph }) => {
  const [itemsBox, setItemsBox] = useState<StateTimelineBox<string>>(null);
  const [loading, setLoading] = useState(true);
  const [graphModal, graphContextHolder] = Modal.useModal();

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    getAlertGroupItemsTimeline(alertingGroupId, metric, level).then(resp => {
      if (cancelled) return;
      setItemsBox(resp.data.data);
    }).catch((e) => { console.error('Error fetching alert group items timeline:', e); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [alertingGroupId, metric, level]);

  const handleRowAction = useCallback((itemId: string, range: Range, itemLabel: string) => {
    openTimelineModal(graphModal, <AlertItemGraphModalContent
      alertingGroupId={alertingGroupId}
      metric={metric}
      level={level}
      itemId={itemId}
      itemLabel={itemLabel}
      start={Math.floor(range.start / 1000)}
      end={Math.floor(range.end / 1000)}
    />);
  }, [alertingGroupId, metric, level, graphModal]);

  return <div style={{ width: 'min(90vw, 1100px)' }}>
    <h2>{label}</h2>
    {loading
      ? <div style={{ textAlign: 'center', padding: '2em' }}><Spin /></div>
      : itemsBox && <StateTimelinePart box={itemsBox} onRowAction={showGraph ? handleRowAction : undefined} rowActionTitle="View metric graph" helpUrl={ALERTING_TIMELINE_HELP_URL} />}
    {graphContextHolder}
  </div>;
};

interface ItemButtonProps {
  record: { alerting_group_id: string; metric?: { metric: string; label: string; }; level?: AlertLevel; };
  // Ping alerts have no real timeseries, and predictive ones aren't shown by this graph
  // pipeline — only performance/anomaly alerts get the per-item "view graph" row action.
  showGraph: boolean;
}

export const AlertItemTimelineButton: FC<ItemButtonProps> = props => {
  const { readonly } = GLOB.userInfo;
  const [modal, contextHolder] = Modal.useModal();

  if (!props.record.alerting_group_id || !props.record.metric?.metric) return null;

  return <>
    <XmButton type="text" className={!readonly && 'hover-info'} icon={<FaChartLine />} title="View item timeline"
      onClick={e => {
        e.preventDefault();
        e.stopPropagation();
        openTimelineModal(modal, <AlertItemTimelineModalContent alertingGroupId={props.record.alerting_group_id} metric={props.record.metric.metric} level={props.record.level} label={props.record.metric.label} showGraph={props.showGraph} />);
      }} />
    <span onClick={e => e.stopPropagation()}>{contextHolder}</span>
  </>;
};
