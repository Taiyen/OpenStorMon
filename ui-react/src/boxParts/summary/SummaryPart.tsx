import { SummaryBox, SummaryBoxConfigurationSectionData } from "@dto/pageResponse.dto";
import { UnitUtil } from "@dto/util/UnitUtil";
import { BoxPart } from "@parts/BoxPart";
import { FormatResult, hsDot, linkedValue } from "@parts/table/BoxTable";
import { Collapse, Modal, Tooltip } from "antd";
import { FC, Fragment, useMemo, useState } from "react";
import { RiInformation2Line } from "react-icons/ri";
import { useLocation } from "react-router";
import { XmBreadcrumb } from "src/component/breadcrumb/XmBreadcrumb";
import { CollapsedGraphMenuContext } from "src/component/graph/GraphTypes";
import XmGraphControls from "src/component/graph/XmGraphControls";
import { resolveBoxComponents } from "src/content/basePage/BoxPage";
import { useUiPrefsStore } from "src/store/useUiPrefsStore";
import { TextUtil } from "src/util/TextUtil";
import { useAppGlobStore } from "../../appGlobalStore";
import { XmButton } from "../../component/button/XmButton";
import "./summary.less";

const MAX_VALUE_LENGTH = 40;

function formatValues(data: SummaryBoxConfigurationSectionData) {
  return data.value.map((value, i) => {
    let val: FormatResult = value;
    if (typeof val === 'number' && data.unit) {
      val = UnitUtil.formatSI(val, data.decimal ?? UnitUtil.getUnitFractionDigits(data.unit), UnitUtil.isBiUnit(data.unit), { shortcut: data.shortcut, unit: data.unit });
    } else if (typeof val === 'string' && val.length > MAX_VALUE_LENGTH) {
      val = <Tooltip title={val}>{TextUtil.trimMiddle(val, MAX_VALUE_LENGTH)}</Tooltip>;
    }
    return <Fragment key={i}>{linkedValue(val, data.url?.[i])}</Fragment>;
  });
}

export const SummaryConfigurationSectionData: FC<SummaryBoxConfigurationSectionData> = props => {
  return <div className={`xm-summary-data ${props.inline ? 'xm-inline' : 'xm-default'}`}>
    <h4>{props.label}</h4>
    {props.bgStatus ? <div title={props.value.join(' ')}>{hsDot(props.bgStatus)}</div>
      : <div>{formatValues(props)}</div>}
  </div>;
};

const SummaryPart: FC<BoxPart<SummaryBox>> = ({ box: { content, sections }, tabName }) => {
  const isMobile = useAppGlobStore(s => s.isMobile);
  const [isInfoModalOpen, setIsInfoModalOpen] = useState(false);

  const { pathname } = useLocation();
  const persistedKeys = useUiPrefsStore(s => s.summaryActiveSections[pathname]);
  const setSummaryActiveSections = useUiPrefsStore(s => s.setSummaryActiveSections);

  const defaultActiveKeys = useMemo(() => sections.filter(s => !s.collapse).map(s => s.section), [sections]);

  const sectionItems = useMemo(() => sections.map(s => ({
    key: s.section,
    label: s.section,
    children: (
      // keeps summary.less styles working
      <div className="xm-summary-section">
        {s.data.map(item => <SummaryConfigurationSectionData key={item.label} {...item} />)}
      </div>
    ),
  })), [sections]);

  const boxes = useMemo(() => resolveBoxComponents(content, tabName, null), [content, tabName]);

  const handleSectionsChange = (keys: string | string[]) =>
    setSummaryActiveSections(pathname, Array.isArray(keys) ? keys : [keys]);

  const sectionsCollapse = <Collapse className="xm-side-collapse" activeKey={persistedKeys ?? defaultActiveKeys} onChange={handleSectionsChange} items={sectionItems} />;

  return (
    <div className="xm-summary">
      <XmBreadcrumb isSummary />
      <div className="xm-summary-content-wrapper">
        {!isMobile && <div className="xm-summary-side">{sectionsCollapse}</div>}
        <div className="xm-summary-content">
          <div className="xm-summary-controls-wrapper">
            {isMobile ? <XmButton type="text" title="Show information" onClick={() => setIsInfoModalOpen(true)}>
              <RiInformation2Line />
            </XmButton>
              : <div />}
            <XmGraphControls />
          </div>
          <CollapsedGraphMenuContext.Provider value={true}>{boxes}</CollapsedGraphMenuContext.Provider>
        </div>
      </div>
      <Modal open={isInfoModalOpen} onCancel={() => setIsInfoModalOpen(false)} footer={null} title="Info" className="summary-side-mobile-modal">
        {sectionsCollapse}
      </Modal>
    </div>
  );
};

export default SummaryPart;
