import { ClassKey } from "@const/class.constants";
import { FC } from "react";
import StorHostCfg from "./StorHostCfg";

const BackupHostCfg: FC = () => <StorHostCfg deviceType={ClassKey.BACKUP} />;

export default BackupHostCfg;