import { ClassKey } from "@const/class.constants";
import { FC } from "react";
import StorHostCfg from "./StorHostCfg";
;

const StorageHostCfg: FC = () => {
  return (
    <>
      <StorHostCfg deviceType={ClassKey.STORAGE} />
      <div className='xm-host-cfg-unsupported'>
        Storage devices listed below are not yet supported in OpenStorMon.
        <br />
        They are, however, supported in our older products:{' '}
        <a href='https://original.xormon.com/' target='_blank'>
          upstream XorMon Original
        </a>{' '}
        and{' '}
        <a href='https://stor2rrd.com' target='_blank'>
          STOR2RRD
        </a>
        .<br />
        Would you like to tell us your priorities?{' '}
        <a href='https://xormon.com/voting.php' target='_blank'>
          Vote
        </a>{' '}
        for missing features and device support. More votes, higher priority.
        <br />
        {`
      Amazon FSx
      Dell EMC² Celerra
      Dell EMC² CLARiiON CX4
      Dell EMC² EqualLogic
      Dell EMC² VNX
      Dell EMC² VNXe
      Dell EMC² VNX file
      FalconStor FreeStor
      Hitachi Data Systems AMS
      HPE LeftHand
      HPE StoreVirtual
      IBM System Storage N series
      Infinidat InfiniGuard
      Infortrend EonStor
      MacroSAN
      NetApp FAS (OnTAP 7-mode)
      NetApp SolidFire
      Promise VTrak
      `}
      </div>
    </>
  );
};

export default StorageHostCfg;
