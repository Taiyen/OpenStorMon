import { PortHealthStatusLegend, PortHealthStatusLegendStatus } from '@dto/pageResponse.dto';
import { getColor } from '../SanHealthStatus';
import './DrawerLegend.less';

type LegendBase = Omit<PortHealthStatusLegend, 'type'> & Partial<Pick<PortHealthStatusLegend, 'type'>>;
interface Props extends LegendBase {
  allowed?: string[];
}

const LegendType = ({ label, text, statuses, allowed }: Props) => {
  const types: PortHealthStatusLegendStatus[][] = [];
  const colorExists: string[] = [];
  const allowedStatuses = allowed ? statuses.filter(({ label }) => allowed.includes(label)) : statuses;
  allowedStatuses.forEach(({ color }) => {
    const group: PortHealthStatusLegendStatus[] = [];
    if (colorExists.includes(color))
      return;

    colorExists.push(color);
    allowedStatuses.forEach(st => {
      if (st.color === color)
        group.push(st);
    });

    types.push(group);
  });

  return <div className='legend-type' key={label}>
    <div className='legend-type-header-container'>
      <div className='legend-type-header' key='legend-title'>{label}</div>
      {text ? <div className='legend-type-header-decs' key='legend-text'>{text}</div> : null}
    </div>
    <div className='state-wrapper'>
      {types.map((type, indx) => {
        const color = type[0].color;
        return <div className='state-container' key={color + type[0].label}>
          <div className='state-color' style={{ backgroundColor: getColor(color) }} />
          <div className='state-text'>
            {type.map((state, i) => {
              return <div key={i + "-" + state.label}>
                <span className='state-label'>{state.text ? state.label + ": " : state.label + " "}</span>
                {state.text ? <span>{state.text}</span> : null}
              </div>;
            })}
          </div>
        </div>;
      })}
    </div>
  </div>;
};

export default LegendType;