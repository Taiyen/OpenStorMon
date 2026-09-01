import { Tooltip } from 'antd';
import { Link } from "react-router-dom";
import { GLOB } from 'src/util/Glob';
import { getColor } from '../SanHealthStatus';

interface Props {
  color: string;
  label: string;
  link: string;
}

const StateIndicater = ({ color, label, link }: Props) => {
  return <Tooltip title={label}>
    <Link to={link && GLOB.menuService.getRouteLink(link)}>
      <div className='state-indicateter' style={{ backgroundColor: getColor(color) }} />
    </Link>
  </Tooltip>
};

export default StateIndicater;
