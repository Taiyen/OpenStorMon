import { HwTypeKey } from "@const/hwTypeKey.constants";
import { AbstractDBProps } from '@hostcfgs/deviceProps';
import React from 'react';
import { HostCfgItem } from '../../ConfigurationTypes';
import { AbstractDB } from './AbstractDB';

class SqlServerProps extends AbstractDBProps {
  port = 1433;
}

export default class SqlServer extends AbstractDB<SqlServerProps> {

  protected installUrl = "https://xormon.com/install-database.php#MSSQLServer";

  constructor(props) {
    super(props, HwTypeKey.SQLSERVER, SqlServerProps);
  }

  protected getFormItems(cfg: HostCfgItem<SqlServerProps>): React.ReactNode {
    return <>

      {this.commonCard()}

      {this.getApiCard()}

      {this.getWhitelistCard()}

    </>;
  }
}
