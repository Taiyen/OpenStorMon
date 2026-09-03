import { FC } from "react";

const MissingTech: FC<{ technoName: string, stor?: boolean }> = props => {
  return <div style={{ margin: '1em' }}>
    {props.technoName} monitoring is not yet supported in OpenStorMon.<br />
    The upstream project documents support in older products: <a href='https://xormon.com/XorMon_Original.php' target="_blank">XorMon Original</a> and&nbsp;
    {props.stor ? <a href='https://stor2rrd.com/' target="_blank">STOR2RRD</a> : <a href='https://lpar2rrd.com/' target="_blank">LPAR2RRD</a>}.<br />
  </div>
}

export default MissingTech;
