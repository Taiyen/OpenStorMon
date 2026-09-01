import { TextStyled } from "@dto/pageResponse.dto";
import { FC } from "react";
import { BoxPart } from "./BoxPart";
import { Typography } from "antd"
const { Text } = Typography;

const TextPart: FC<BoxPart<TextStyled>> = props => {

  switch (props.box.styleClass) {
    case 'h1':
      return <h1>{props.box.text}</h1>;
    case 'h2':
      return <h2>{props.box.text}</h2>;
    case 'h3':
      return <h3>{props.box.text}</h3>;
    case 'h4':
      return <h4>{props.box.text}</h4>;
    case 'st':
      return <div style={{ textAlign: 'center' }}>
              <Text type="secondary">{props.box.text}</Text>
              <br/>
             </div>;
    // case 'h5':
    //   return <h5>{props.box.text}</h5>;
    // case "h6":
    //   return <h6>{props.box.text}</h6>;
    default:
      return <div>{props.box.text}</div>;
  }
}

export default TextPart;