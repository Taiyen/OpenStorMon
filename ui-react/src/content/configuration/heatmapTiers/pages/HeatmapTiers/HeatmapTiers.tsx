import { Device, DevicesResponseDTO, Pool, TiersResponseDTO } from "@dto/heatmap.dto";
import { Button, Col, Row, Typography } from "antd";
import { DefaultOptionType } from "antd/es/select";
import axios, { AxiosError } from "axios";
import { FC, useContext, useEffect, useMemo, useState } from "react";
import { GridScope } from "src/component/grid/Grid";
import { IGridEntry } from "src/component/grid/gridTypes";
import { XmHelp } from "src/component/help/XmHelp";
import { XmSelect } from "src/component/select/XmSelect";
import { API_URL } from "src/data/Api";
import { Log } from "src/service/log.service";
import { GLOB } from "src/util/Glob";
import { postApi } from "src/util/apiCalls";
import { DataTiers } from "../../HeatmapTierHome";
import "./HeatmapTiers.less";

export const HeatmapTiers: FC = props => {
  const { dataTiers } = useContext(DataTiers);
  const [gs] = useState(() => new GridScope<Device>());
  const [state, setState] = useState<(Device & IGridEntry)[]>([]);
  //const [tiers, setTiers] = useState<Tier[]>([]);
  const [tierOptions, setTierOptions] = useState<DefaultOptionType[]>();

  useEffect(() => {
    const tierPromise = axios.get<TiersResponseDTO>(API_URL.HEATMAP + '/tiers');
    const devicePromise = axios.get<DevicesResponseDTO>(API_URL.HEATMAP + '/devices');
    Promise.all([tierPromise, devicePromise]).then(responses => {
      setTierOptions([{ label: 'Without Tier', value: null }, ...responses[0].data.data.map(t => ({ label: t.label, value: t.heatmap_tier_id }))]);
      setState(responses[1].data.data.map(d => ({ ...d, pools: d.pools.map(p => ({ ...p, key: p.item_id })), key: d.label }))
        .sort((l, r) => (GLOB.naturalSort(l.label, r.label))));
    }, (reason: AxiosError) => Log.error('Failed to get heatmap configuration!', reason));
  }, [dataTiers]);

  const tableData = useMemo(() => state?.filter(obj => obj.pools && obj.pools.length > 0).map(obj => ({
    ...obj,
    children: obj.pools
  })) || [], [state]);

  function saveCfg() {
    postApi<DevicesResponseDTO, Device[]>(API_URL.HEATMAP + '/devices', state).then(response => {
      Log.info('Heatmap configuration saved');
    }, (reason: AxiosError) => Log.error('Failed to save heatmap configuration!', reason));
  }

  return <div className="xm-heatmap-tiers">
    <XmHelp title="Heatmap documentation" style={{ float: 'right', fontSize: '1.5em' }} href="https://xormon.com/heatmap.php" />
    <Row>
      <Col lg={12}>
        <gs.Grid className='xm-table-fill' pagination={false}
          dataSource={tableData}
          expandable={{
            expandRowByClick: true,
            // childrenColumnName: "pools",
            //expandedRowRender: expandedRowRender,
            // expandedRowKeys: this.state.expandedRowKeys, onExpand: (expanded, record) => {
            //   if (expanded) this.state.expandedRowKeys.push(record.key);
            //   else this.state.expandedRowKeys.splice(this.state.expandedRowKeys.indexOf(record.key), 1);
            // }
          }}
          topOffset={190}
        // components={{
        //   body: {
        //     //wrapper: BodyForm,
        //     row: EditableRow,
        //   },
        // }}
        //onRow={(record) => ({ record, "aria-disabled": true })}
        >
          <gs.Col title="Pool" dataIndex="label" sorter={(l, r) => (GLOB.naturalSort(l.label, r.label))} />
          <gs.Col title="Tier" dataIndex="heatmap_tier_id" render={(val, record, index) => {
            return isChild(record) ? <XmSelect ignoreReadonly size="small" value={val} options={tierOptions} onChange={val => {
              (record as unknown as Pool).heatmap_tier_id = val;
              setState([...state]);
            }} /> : null;
          }} />
        </gs.Grid>
        <br />
        <Button type="primary" onClick={() => saveCfg()}>Save Heatmap Configuration</Button>
        <br /><br />
      </Col>
      <Col lg={12}>
        <ul>
          <li>You can manually assign pools to tiers</li>
          <li>Default is tier1</li>
          <li>Volumes inherit tier of their pool</li>
          <li>When your pools or volumes are not listed there then assure that their utilization is above minimal limits</li>
          <li>More heatmap details <Typography.Link href="https://xormon.com/heatmap.php" target="_blank">here</Typography.Link></li>
        </ul>
      </Col>
    </Row>
  </div>;
};

const isChild = (obj: Device | Pool): obj is Device => ((obj as Device).pools === undefined);