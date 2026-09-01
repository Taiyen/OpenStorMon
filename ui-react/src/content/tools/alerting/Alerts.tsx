import XmTabsSticky from 'src/component/stickyTab/XmTabsSticky';
import AlertingActiveItems from "./AlertingActiveItems";
import { AlertingHistory } from './AlertingHistory';
import { getAlertGroups, getAnomalyGroups, getPingGroups, getPredictionGroups, postAlertGroup, postAnomalyAlertGroup, postPingAlertGroup, postPredictionAlertGroup, putAlertGroup, putAnomalyAlertGroup, putPingAlertGroup, putPredictionAlertGroup } from './alertingService';
import { AlertType } from './AlertingTypes';
import { AlertingCfgBase } from './cfg/AlertingCfgBase';
import { useAlertAnomalyStore, useAlertLimitStore, useAlertPingStore, useAlertPredictionStore } from './cfg/alertStore';

const Alerts = () => {
  return (
    <XmTabsSticky
      items={[
        {
          key: 'alerts',
          label: "Performance",
          children: <AlertingCfgBase type={AlertType.limit} useStore={useAlertLimitStore} getAlertGroups={getAlertGroups} postAlertGroups={postAlertGroup} putAlertGroup={putAlertGroup} />
        },
        {
          key: 'anomaly',
          label: "Anomaly",
          children: <AlertingCfgBase type={AlertType.anomaly} useStore={useAlertAnomalyStore} getAlertGroups={getAnomalyGroups} postAlertGroups={postAnomalyAlertGroup} putAlertGroup={putAnomalyAlertGroup} />
        },
        {
          key: 'ping',
          label: "Ping",
          children: <AlertingCfgBase type={AlertType.ping} useStore={useAlertPingStore} getAlertGroups={getPingGroups} postAlertGroups={postPingAlertGroup} putAlertGroup={putPingAlertGroup} />
        },
        {
          key: 'prediction',
          label: "Prediction",
          children: <AlertingCfgBase type={AlertType.prediction} useStore={useAlertPredictionStore} getAlertGroups={getPredictionGroups} postAlertGroups={postPredictionAlertGroup} putAlertGroup={putPredictionAlertGroup} />
        },
        {
          key: 'history',
          label: 'History',
          children: <AlertingHistory />
        },
        {
          key: 'active_items',
          label: 'Active Items',
          children: <AlertingActiveItems />
        }
      ]}
    />
  );
};

export default Alerts;