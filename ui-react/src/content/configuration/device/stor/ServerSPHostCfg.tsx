import { ClassKey } from "@const/class.constants";
import { FC } from "react";
import StorHostCfg from "./StorHostCfg";

const ServerSPHostCfg: FC = () => {
  return <StorHostCfg deviceType={ClassKey.SERVERSP} />;
};

export default ServerSPHostCfg;
