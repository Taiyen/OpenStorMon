import { HwTypeKey } from "@const/hwTypeKey.constants";
import { AbstractDBProps } from '@hostcfgs/deviceProps';
import React from 'react';
import { HostCfgItem } from '../../ConfigurationTypes';
import { AbstractDB } from './AbstractDB';

class Db2Props extends AbstractDBProps {
  port = 25010;
}

export default class Db2 extends AbstractDB<Db2Props> {

  protected installUrl = "https://xormon.com/install-database.php#IBMDb2";

  constructor(props) {
    super(props, HwTypeKey.DB2, Db2Props);
  }

  protected getFormItems(cfg: HostCfgItem<Db2Props>): React.ReactNode {
    return <>
      {this.commonCard()}
      {this.getApiCard()}
    </>;
  }
}
