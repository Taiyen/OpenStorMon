import { HtmlTextBox } from "@dto/pageResponse.dto";
import { FC } from "react";
import { BoxPart } from "./BoxPart";

const HtmlPart: FC<BoxPart<HtmlTextBox>> = props => {

  return <div style={{ padding: '1em' }} dangerouslySetInnerHTML={{ __html: props.box.html }} />;

}

export default HtmlPart;