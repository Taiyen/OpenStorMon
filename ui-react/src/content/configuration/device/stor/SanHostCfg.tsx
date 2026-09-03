import { ClassKey } from "@const/class.constants";
import { FC } from "react";
import StorHostCfg from "./StorHostCfg";
;

const SanHostCfg: FC = () => <>
  <StorHostCfg deviceType={ClassKey.SAN} />
  <div className="xm-host-cfg-unsupported">
    {`Brocade BNA monitoring is not yet supported in OpenStorMon.
    The upstream project supports it in older products: XorMon Original and STOR2RRD.

  `}
    Would you like to tell us your priorities? <a href="https://xormon.com/voting.php" target="_blank">Vote</a> for missing features and device support. More votes, higher priority.
  </div>
</>;

export default SanHostCfg;
