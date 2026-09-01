import { Col, Row } from "antd";
import { FC, PropsWithChildren } from "react";

const SummaryFlexbox: FC<PropsWithChildren> = ({ children, ...props }) => {

  function getSpan(index: number) {
    if (!Array.isArray(children)) return;
    switch (children.length % 3) {
      case 1:
        if (index === children.length - 1)
          return 24;
        return 8;
      case 2:
        if (index > children.length - 3)
          return 12;
        return 8;
      default:
        return 8;
    }
  }

  return Array.isArray(children) ? <Row>
    {children.map((b, i) => <Col key={i} xl={getSpan(i)}>
      {children[i]}
    </Col>)}
  </Row>
    : children;
}

export default SummaryFlexbox;