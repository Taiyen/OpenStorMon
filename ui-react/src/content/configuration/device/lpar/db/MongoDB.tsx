import { HwTypeKey } from "@const/hwTypeKey.constants";
import { MongodbProps } from "@hostcfgs/mongodb.data";
import React from 'react';
import { HostCfgItem } from '../../ConfigurationTypes';
import { AbstractDB } from './AbstractDB';

export default class MongoDB extends AbstractDB<MongodbProps> {

  protected installUrl = "https://xormon.com/install-database.php#MongoDB";

  constructor(props) {
    super(props, HwTypeKey.MONGODB, MongodbProps);
  }

  protected getFormItems(cfg: HostCfgItem<MongodbProps>): React.ReactNode {
    return <>

      {this.commonCard()}

      {this.getApiCard()}

    </>;
  }
}
