import { TextResponseDTO } from '@dto/basicResponse.dto';
import { DateUtil } from '@dto/util/DateUtil';
import { LazyLog } from '@melloware/react-logviewer';
import { Form, InputNumber, Switch } from 'antd';
import { debounce } from 'lodash-es';
import React, { useCallback, useEffect, useState } from 'react';
import { Const } from 'src/data/Const';
import { getLogs } from './alertingService';

//TODO: remove, unused
export const AlertingLog = () => {

  const [alertLogs, setAlertLogs] = React.useState(" ");
  const [numberOfLinesLogs, setNumberOfLinesLogs] = React.useState(50);
  const [state] = useState({ intervalId: 0, numOfLines: numberOfLinesLogs });
  const [lastUpdate, setLastUpdate] = useState('');
  const updateDebounced = useCallback(debounce(updateLog, 400), []);

  useEffect(() => {
    startRefresh();
    return () => {
      clearInterval(state.intervalId)
    }
  }, []);

  useEffect(() => {
    state.numOfLines = numberOfLinesLogs;
    updateDebounced();
  }, [numberOfLinesLogs]);

  function startRefresh() {
    state.intervalId = (window.setInterval(() => {
      updateLog();
    }, Const.TIMEOUT_LOG));
  }


  function updateLog() {
    const isLogs = (logs: TextResponseDTO): logs is TextResponseDTO => (logs.data !== undefined);
    void getLogs(state.numOfLines).then(response => {
      const logs = response.data;
      if (isLogs(logs)) {
        setAlertLogs(logs.data);
      }
      setLastUpdate(DateUtil.getDateISO());
    });
  }

  return <div className='xm-alert-log'>
    <Form layout='inline'>
      <Form.Item label="Number of log lines displayed" >
        <InputNumber onChange={value => setNumberOfLinesLogs(value)} step={10} min={1} max={9999} value={numberOfLinesLogs} />
      </Form.Item>
      <Form.Item label="Autorefresh">
        <Switch defaultChecked={true} onChange={checked => {
          if (checked) {
            updateLog();
            startRefresh();
          } else { clearInterval(state.intervalId); }
        }} />
      </Form.Item>
      <Form.Item>Last updated: {lastUpdate}</Form.Item>
    </Form>
    <div className='xm-lazylog'>
      <LazyLog
        text={alertLogs}
        overscanRowCount={1}
        enableSearch={true}
        caseInsensitive={true}
        selectableLines={true}
      />
    </div>
  </div>;
};
