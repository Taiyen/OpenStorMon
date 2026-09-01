import { ClassKey } from "@const/class.constants";
import { FC } from "react";
import StorHostCfg from "./StorHostCfg";
;

const LanHostCfg: FC = () => <StorHostCfg deviceType={ClassKey.LAN} />;

export default LanHostCfg;