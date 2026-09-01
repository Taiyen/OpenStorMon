import { LegendBox } from "@dto/pageResponse.dto";
import DrawerLegend from "@parts/sanHealthStatus/drawer/DrawerLegend";
import { Button } from "antd";
import { useState } from "react";

interface Props {
  box: LegendBox;
  tabName: string;
}
const LegendPart = ({ box: { sections, description } }: Props) => {
  const [open, setOpen] = useState(false);
  const toggleOpen = () => setOpen(prev => !prev);

  return <>
    <Button onClick={toggleOpen}>Legend</Button>
    <DrawerLegend
      description={description ? <div style={{ padding: '0 0 1em 1em' }} dangerouslySetInnerHTML={{ __html: description.html }} /> : undefined}
      open={open}
      setOpen={toggleOpen}
      title={'Legend'}
      data={sections.map(({ label, items }) => ({
        label,
        statuses: items,
      }))}
    />
  </>
};

export default LegendPart;