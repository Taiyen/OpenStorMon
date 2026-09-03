import { Space } from "antd";
import { FC } from "react";

const Docker: FC = props => {
  return <div style={{ margin: '1em' }}>
    <Space orientation="vertical">
      This is an agent-based solution; no configuration is necessary on the OpenStorMon server

      <a href="https://xormon.com/Docker-performance-monitoring.php" target="_blank">Solution overview</a>
      <a href="https://xormon.com/install-container.php#Docker" target="_blank">Docker Configuration documentation</a>
    </Space>
  </div>;
};

export default Docker;
