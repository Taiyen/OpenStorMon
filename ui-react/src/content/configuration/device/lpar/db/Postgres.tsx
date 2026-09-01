import { HwTypeKey } from "@const/hwTypeKey.constants";
import { AbstractDBProps } from '@hostcfgs/deviceProps';
import React from 'react';
import { HostCfgItem } from '../../ConfigurationTypes';
import { AbstractDB } from './AbstractDB';

class PostgresProps extends AbstractDBProps {
  port = 5432;
}

export default class Postgres extends AbstractDB<PostgresProps> {

  protected installUrl = "https://xormon.com/install-database.php#PostgreSQL";

  constructor(props) {
    super(props, HwTypeKey.POSTGRES, PostgresProps);
  }

  protected getFormItems(cfg: HostCfgItem<PostgresProps>): React.ReactNode {
    return <>

      {this.commonCard()}

      {this.getApiCard()}

      {this.getWhitelistCard()}

    </>;
  }
}
