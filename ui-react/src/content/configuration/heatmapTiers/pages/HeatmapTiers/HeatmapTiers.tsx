import { Device, DevicesResponseDTO, Pool, TiersResponseDTO } from "@dto/heatmap.dto";
import { Button, Col, Row, Typography } from "antd";
import { DefaultOptionType } from "antd/es/select";
import { AxiosError, AxiosResponse } from "axios";
import { FC, useContext, useEffect, useMemo, useState } from "react";
import { XmHelp } from "src/component/help/XmHelp";
import { XmSelect } from "src/component/select/XmSelect";
import { XmTableScope } from "src/component/table/XmTable";
import { XmTableEntry } from "src/component/table/tableTypes";
import { API_URL } from "src/data/Api";
import { useLatestRequest } from "src/hook/useLatestRequest";
import { Log } from "src/service/log.service";
import { GLOB } from "src/util/Glob";
import { getApi, postApi } from "src/util/apiCalls";
import { DataTiers } from "../../HeatmapTierHome";
import "./HeatmapTiers.less";

export const HeatmapTiers: FC = props => {
  const { dataTiers } = useContext(DataTiers);
  const [tscope] = useState(() => new XmTableScope<Device>());
  const [state, setState] = useState<(Device & XmTableEntry)[]>([]);
  //const [tiers, setTiers] = useState<Tier[]>([]);
  const [tierOptions, setTierOptions] = useState<DefaultOptionType[]>();
  const [requestConfig, isLoadingConfig] = useLatestRequest<[AxiosResponse<TiersResponseDTO>, AxiosResponse<DevicesResponseDTO>]>();

  useEffect(() => {
    void requestConfig(signal => Promise.all([
      getApi<TiersResponseDTO>(API_URL.HEATMAP + '/tiers', signal),
      getApi<DevicesResponseDTO>(API_URL.HEATMAP + '/devices', signal)
    ]), { errorMessage: 'Failed to get heatmap configuration!' }).then(responses => {
      if (!responses) return;
      setTierOptions([{ label: 'Without Tier', value: null }, ...responses[0].data.data.map(t => ({ label: t.label, value: t.heatmap_tier_id }))]);
      setState(responses[1].data.data.map(d => ({ ...d, pools: d.pools.map(p => ({ ...p, key: p.item_id })), key: d.label }))
        .sort((l, r) => (GLOB.naturalSort(l.label, r.label))));
    });
  }, [dataTiers, requestConfig]);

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
        <tscope.XmTable stretch pagination={false} loading={isLoadingConfig}
          dataSource={tableData}
          expandable={{
            expandRowByClick: true,
            // childrenColumnName: "pools",
          }}
          fillHeight
        >
          <tscope.Col title="Pool" dataIndex="label" sorter={(l, r) => (GLOB.naturalSort(l.label, r.label))} />
          <tscope.Col title="Tier" dataIndex="heatmap_tier_id" render={(val, record, index) => {
            return isChild(record) ? <XmSelect ignoreReadonly size="small" value={val} options={tierOptions} onChange={val => {
              (record as unknown as Pool).heatmap_tier_id = val;
              setState([...state]);
            }} /> : null;
          }} />
        </tscope.XmTable>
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