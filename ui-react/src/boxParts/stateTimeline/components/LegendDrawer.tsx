import { StateConfig } from "@parts/stateTimeline/components/stateConfig";
import { Divider, Drawer } from 'antd';
import './LegendDrawer.less';

interface Props<TState extends string | number> {
  stateConfig: StateConfig<TState>;
  open: boolean;
  setOpen: React.Dispatch<React.SetStateAction<boolean>>;
}

function renderState<TState extends string | number>(stateConfig: StateConfig<TState>, status: TState, key: React.Key) {
  return (
    <div className='drive-state-container' key={key}>
      <div
        className='drive-state-color'
        style={{ backgroundColor: stateConfig.info[status].color }}
      />
      <div className='drive-state-label'>
        {stateConfig.info[status].label}{stateConfig.info[status].text ? ':' : ''}
      </div>
      {stateConfig.info[status].text && <div className='drive-state-description'>
        {stateConfig.info[status].text}
      </div>}
    </div>
  );
}

const LegendDrawer = <TState extends string | number>({ stateConfig, open, setOpen }: Props<TState>) => {
  const onClose = () => setOpen(false);

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={`${stateConfig.legend.title}`}
      className="state-timeline-legend-drawer"
    >
      <div className='drive-legend-type' key={stateConfig.legend.title}>
        <div className='drive-legend-type-header-container'>
          {stateConfig.legend.description ? <div className='drive-legend-type-header-desc' key='legend-text'>{stateConfig.legend.description}</div> : null}
        </div>
        <div className='drive-state-wrapper'>
          {stateConfig.legendSections
            ? stateConfig.legendSections.map((section, sectionIndex) => (
              <>
                {sectionIndex > 0 && <Divider key={`divider-${sectionIndex}`} style={{ margin: '8px 0' }} />}
                <div className='drive-legend-section-title' key={`title-${sectionIndex}`}>{section.title}</div>
                {section.states.map((status, index) => renderState(stateConfig, status, `${sectionIndex}-${index}`))}
              </>
            ))
            : stateConfig.states.map((status, index) => renderState(stateConfig, status, index))}
        </div>
      </div>
    </Drawer>
  );
};

export default LegendDrawer;
