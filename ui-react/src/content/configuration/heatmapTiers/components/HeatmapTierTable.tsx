import { CopyOutlined, DeleteOutlined, EditOutlined, QuestionCircleOutlined } from '@ant-design/icons';
import { Tier } from '@dto/heatmap.dto';
import { Button, Popconfirm } from 'antd';
import { FC, useState } from 'react';
import { GridScope } from 'src/component/grid/Grid';
import { GLOB } from 'src/util/Glob';
import HeatmapTableChildren from './HeatmapTierTableChildren/HeatmapTierTableChildren';

interface Props {
  dataTiers: Tier[];
  isLoading: boolean;
  getEditTier: (id: string) => void;
  deleteTier: (id: string) => void;
  cloneTier: (obj: Tier) => void;
}

const HeatmapTierTable: FC<Props> = (props) => {
  const { dataTiers, isLoading, getEditTier, deleteTier, cloneTier } = props;

  const [gs] = useState(() => new GridScope<Tier>());
  return (
    <gs.Grid
      loading={isLoading}
      dataSource={dataTiers}
      rowKey={(record: Tier) => record.heatmap_tier_id}
      pagination={false}
      expandable={{
        expandedRowRender: (record) => <HeatmapTableChildren record={record} />
      }}
      topOffset={150}
    >
      <gs.Col
        title='Label'
        dataIndex='label'
        filter={{ field: ['label'] }}
        sorter={(a, b) => GLOB.naturalSort(a.label, b.label)}
        minWidth={130}
      />
      <gs.Col
        title='Limit pool'
        dataIndex='limit_pool'
        align='center'
        filter={{ field: ['limit_pool'] }}
        sorter={{ compare: (a, b) => a.limit_pool - b.limit_pool }}
        minWidth={100}
      />
      <gs.Col
        title='Limit volume'
        dataIndex='limit_volume'
        align='center'
        filter={{ field: ['limit_volume'] }}
        sorter={{ compare: (a, b) => a.limit_volume - b.limit_volume }}
        minWidth={120}
      />
      <gs.Col
        title='Duplicate'
        dataIndex='duplicate'
        align='center'
        minWidth={70}
        render={(_, record) => (
          <Button type="link" onClick={() => {
            cloneTier(record);
          }}>
            <CopyOutlined
              style={{ fontSize: '15px' }}
            />
          </Button>
        )}
      />
      <gs.Col
        title='Edit'
        dataIndex='edit'
        align='center'
        minWidth={50}
        render={(_, record) => (
          <Button type="link" onClick={() => {
            getEditTier(record.heatmap_tier_id);
          }}>
            <EditOutlined
              style={{ fontSize: '15px' }}
            />
          </Button>
        )}
      />
      <gs.Col
        title='Delete'
        dataIndex='delete'
        align='center'
        minWidth={50}
        render={(_, record) =>
          dataTiers.length >= 1 ? (
            <Popconfirm
              title={<>
                Delete <span style={{ fontWeight: 'bold' }}>
                  {record.label.length > 10 ? `${record.label.slice(0, 3)}...${record.label.slice(record.label.length - 6, record.label.length)}` : record.label}
                </span>?
              </>}
              icon={<QuestionCircleOutlined style={{ color: 'red' }} />}
              onConfirm={() => deleteTier(record.heatmap_tier_id)}>
              <Button type="link">
                <DeleteOutlined style={{ fontSize: '14px' }} className='hover-danger' />
              </Button>
            </Popconfirm>
          ) : null
        }
      />
    </gs.Grid>
  );
};

export default HeatmapTierTable;
