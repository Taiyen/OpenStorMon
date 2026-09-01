import { StateConfig } from "@parts/stateTimeline/components/stateConfig";
import { Drawer } from 'antd';
import './LegendDrawer.less';

interface Props<TState extends string | number> {
  stateConfig: StateConfig<TState>;
  open: boolean;
  setOpen: React.Dispatch<React.SetStateAction<boolean>>;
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
          {stateConfig.states.map((status, index) => {
            return (
              <div className='drive-state-container' key={index}>
                <div
                  className='drive-state-color'
                  style={{ backgroundColor: stateConfig.info[status].color }}
                />
                <div className='drive-state-label'>
                  {stateConfig.info[status].label}:
                </div>
                <div className='drive-state-description'>
                  {stateConfig.info[status].text || ''}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </Drawer>
  );
};

export default LegendDrawer;
