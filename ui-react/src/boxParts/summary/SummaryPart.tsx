import { GRAPH_INTERVAL } from "@const/pageResponse.constants";
import { SummaryBox, SummaryBoxConfigurationSection, SummaryBoxConfigurationSectionData } from "@dto/pageResponse.dto";
import { DateUtil } from "@dto/util/DateUtil";
import { UnitUtil } from "@dto/util/UnitUtil";
import { BoxPart } from "@parts/BoxPart";
import { FormatResult, hsDot, linkedValue } from "@parts/table/Table";
import { Collapse, List, Modal, Segmented, Tooltip } from "antd";
import { RangePickerProps } from "antd/es/date-picker";
import dayjs from "dayjs";
import { capitalize } from "lodash-es";
import React, { FC, useEffect, useMemo, useRef, useState } from "react";
import { MdLegendToggle } from "react-icons/md";
import { RiInformation2Line } from "react-icons/ri";
import { useLocation } from "react-router-dom";
import { XmBreadcrumb } from "src/component/breadcrumb/XmBreadcrumb";
import XmRangeDatePicker, { XmRangeDatePickerRef } from "src/component/dataTimePicker/XmRangeDatePicker";
import { resolveBoxComponents } from "src/content/basePage/BoxPage";
import { useUiPrefsStore } from "src/store/useUiPrefsStore";
import { DomUtil } from "src/util/DomUtil";
import { TextUtil } from "src/util/TextUtil";
import { CustomGraphInterval, useAppGlobStore } from "../../appGlobalStore";
import { XmButton } from "../../component/button/XmButton";
import './summary.less';

const DEFAULT_CUSTOM_RANGE_HOURS = 48;

function formatValues(data: SummaryBoxConfigurationSectionData) {
  const result: React.ReactNode[] = [];
  for (let i = 0; i < data.value.length; i++) {
    let val: FormatResult = data.value[i];
    const url = data.url?.[i];
    if (typeof val === 'number' && data.unit) {
      val = UnitUtil.formatSI(val, data.decimal ?? UnitUtil.getUnitFractionDigits(data.unit), UnitUtil.isBiUnit(data.unit), { shortcut: data.shortcut, unit: data.unit });
    }
    else if (typeof val === 'string' && val.length > 40) {
      val = <Tooltip title={val}>{TextUtil.trimMiddle(val, 40)}</Tooltip>;
    }
    result.push(linkedValue(val, url));
  }
  return result;
}

const SummaryConfigurationSectionData: FC<SummaryBoxConfigurationSectionData> = props => {
  return <div className={`xm-summary-data ${props.inline ? 'xm-inline' : 'xm-default'}`}>
    <h4 >{props.label}</h4>
    {props.bgStatus ? <div title={props.value.join(' ')}>{hsDot(props.bgStatus)}</div>
      : <div>{formatValues(props)}</div>}
  </div>;
};

export const SummaryConfigurationSection: FC<SummaryBoxConfigurationSection> = ({ section, data, ...props }) => {
  return <Collapse.Panel key={section} header={section}>
    <List dataSource={data} rowKey={r => r.label} renderItem={SummaryConfigurationSectionData} />
  </Collapse.Panel>;
};

interface CustomRangeProps {
  onConfirm: (start: number, end: number) => void;
  open: boolean;
  setOpen: (open: boolean) => void;
  range: [number, number] | null;
}

const CustomRange: FC<CustomRangeProps> =
  ({ onConfirm, open, setOpen, range }) => {

    const pickerRef = useRef<XmRangeDatePickerRef>(null);
    const defaultValue: RangePickerProps['defaultValue'] = range
      ? [dayjs(range[0] + DateUtil.OFFSET), dayjs(range[1] + DateUtil.OFFSET)]
      : undefined;

    useEffect(() => {
      if (open) pickerRef.current?.focus();
    }, [open]);

    const confirmRange = (vals: Parameters<NonNullable<RangePickerProps['onChange']>>[0]) => {
      if (!vals?.[0] || !vals[1]) return;
      onConfirm(vals[0].valueOf() - DateUtil.OFFSET, vals[1].valueOf() - DateUtil.OFFSET);
    };

    return <div onMouseDown={e => { e.preventDefault(); setOpen(!open); }} onClick={e => e.preventDefault()}>
      <div>Custom</div>
      {open && <div className="xm-summary-range" onClick={e => e.stopPropagation()} onMouseDown={e => e.stopPropagation()}>
        <XmRangeDatePicker allowClear={false} onChange={confirmRange}
          ref={pickerRef} defaultOpen defaultValue={defaultValue}
          showTime={{ defaultOpenValue: [dayjs().startOf('day'), dayjs().endOf('day')] }}
          classNames={{ popup: { root: "xm-summary-range-dropdown" } }}
          getPopupContainer={triggerNode => DomUtil.closestScrollable(triggerNode) || document.body}
          onOpenChange={nextOpen => { if (!nextOpen) setOpen(false); }} />
      </div>}
    </div>;
  };

const SummaryPart: FC<BoxPart<SummaryBox>> = ({ box: { content, sections }, tabName, ...props }) => {
  const [interval, setInterval] = useState<CustomGraphInterval>(GRAPH_INTERVAL.day);
  const [showLegend, setShowLegend] = useState(false);
  const [start, setStart] = useState(0);
  const [end, setEnd] = useState(0);
  const [rangeOpen, setRangeOpen] = useState(false);
  const isMobile = useAppGlobStore(s => s.isMobile);
  const [isInfoModalOpen, setIsInfoModalOpen] = useState(false);

  const { pathname } = useLocation();
  const persistedKeys = useUiPrefsStore((s) => s.summaryActiveSections[pathname]);
  const setSummaryActiveSections = useUiPrefsStore((s) => s.setSummaryActiveSections);

  const defaultActiveKeys = useMemo(
    () => sections.filter((s) => !s.collapse).map((s) => s.section),
    [sections]
  );

  const boxes = useMemo(() => resolveBoxComponents(content, tabName, null), [content, tabName]);

  const activeSections = persistedKeys ?? defaultActiveKeys;

  const handleSectionsChange = (keys: string | string[]) =>
    setSummaryActiveSections(pathname, Array.isArray(keys) ? keys : [keys]);

  useEffect(() => {
    useAppGlobStore.setState({ syncBoxCtx: { interval, showLegend, start: start / 1000, end: end / 1000 } });
  }, [interval, showLegend, start, end]);

  const onIntervalChanged = (interval: CustomGraphInterval) => {
    if (interval === 'custom') return;
    setInterval(interval);
  };

  const applyCustomRange = (startTs: number, endTs: number) => {
    setStart(startTs);
    setEnd(endTs);
    setInterval('custom');
  };

  const onCustomRangeConfirmed = (startTs: number, endTs: number) => {
    applyCustomRange(startTs, endTs);
    setRangeOpen(false);
  };

  const handleRangeOpenChange = (next: boolean) => {
    setRangeOpen(next);
    if (next && !(start || end)) {
      const now = dayjs();
      applyCustomRange(
        now.subtract(DEFAULT_CUSTOM_RANGE_HOURS, 'hour').valueOf() - DateUtil.OFFSET,
        now.valueOf() - DateUtil.OFFSET,
      );
    }
  };

  const onLegendSwitch = () => {
    setShowLegend(prev => !prev);
  };

  return (
    <div className="xm-summary">
      <XmBreadcrumb isSummary />
      <div className="xm-summary-content-wrapper">
        {!isMobile && <div className="xm-summary-side">
          <Collapse activeKey={activeSections} onChange={handleSectionsChange}>{sections.map(SummaryConfigurationSection)}</Collapse>
        </div>}
        <div className="xm-summary-content">
          <div className="xm-summary-controls-wrapper">
            {isMobile ? <XmButton
              type="text"
              title="Show information"
              onClick={() => setIsInfoModalOpen(!isInfoModalOpen)}
            >
              <RiInformation2Line />
            </XmButton>
              : <div />
            }
            <div className="xm-summary-controls">
              <XmButton type="text" title="Switch graphs legend visibility" onClick={onLegendSwitch}>
                <MdLegendToggle />
              </XmButton>
              <Segmented
                title="Interval for page"
                value={rangeOpen ? 'custom' : interval}
                options={[
                  {
                    title: "Custom range",
                    label: (
                      <CustomRange
                        open={rangeOpen}
                        setOpen={handleRangeOpenChange}
                        onConfirm={onCustomRangeConfirmed}
                        range={start && end ? [start, end] : null}
                      />
                    ),
                    value: "custom" as CustomGraphInterval,
                  },
                  ...Object.values(GRAPH_INTERVAL).map(i => ({ label: capitalize(i), value: i })),
                ]}
                onChange={onIntervalChanged}
              />
            </div>
          </div>
          {boxes}
        </div>
      </div>
      <Modal open={isInfoModalOpen} onCancel={() => setIsInfoModalOpen(false)} footer={null} title="Info" className="summary-side-mobile-modal">
        <Collapse activeKey={activeSections} onChange={handleSectionsChange}>{sections.map(SummaryConfigurationSection)}</Collapse>
      </Modal>
    </div>
  );
};

export default SummaryPart;
