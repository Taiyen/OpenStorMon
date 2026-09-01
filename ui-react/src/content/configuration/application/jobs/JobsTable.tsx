import { JOB_STATUS } from '@const/microserviceJob.constants';
import { JobStatus, MicroserviceJobDTO, MicroserviceJobsResponseDTO } from "@dto/microserviceJob.dto";
import { DateUtil } from "@dto/util/DateUtil";
import { useState } from 'react';
import { GridScope } from 'src/component/grid/Grid';
import { ColProps, IGridEntry } from "src/component/grid/gridTypes";
import { API_URL } from 'src/data/Api';
import useGetApiData from 'src/hook/useGetApiData';

interface TableData extends Omit<MicroserviceJobDTO, 'pid'> {
  duration?: string;
  diff: number;
}

interface Props {
  active: boolean;
  microservice: string;
  refresh: boolean;
}

const JobsTable = ({ microservice, refresh, active }: Props) => {
  const [tableData, setTableData] = useState<TableData[]>([]);
  const [lastUpdated, setLastUpdated] = useState("");
  const [gs] = useState(() => new GridScope<TableData>());
  const [jobs, , loading, controller] = useGetApiData<MicroserviceJobDTO[], MicroserviceJobsResponseDTO>(
    `${API_URL.MICROSERVICES}/${microservice}/jobs/history`,
    `Get jobs for microservice ${microservice} failed`,
    [refresh],
  );
  const [lastJobs, setLastJobs] = useState<MicroserviceJobDTO[]>();

  const [divNode, setDivNode] = useState<HTMLDivElement>();

  if (!active && controller && !controller.signal.aborted)
    controller.abort('Tab change');

  if (jobs && jobs !== lastJobs) {
    setLastJobs(jobs);
    const tData: TableData[] = [];
    jobs.forEach(({ pid, ...job }) => {
      let diff: number;
      const date = new Date(0);

      if (job.end) {
        diff = job.end - job.start;
        date.setSeconds(job.end - job.start); // specify value for SECONDS here
      } else {
        const start = new Date(job.start * 1000);
        date.setSeconds((Date.now() - start.getTime()) / 1000);
        diff = (Date.now() - start.getTime()) / 1000;
      }

      tData.push({
        ...job,
        duration: date.toISOString().substr(11, 8),
        diff
      });
    });

    setTableData(tData);
    setLastUpdated(DateUtil.getDateISO());
  }

  const columns: ColProps<TableData & IGridEntry>[] = [
    { /// Start
      title: "Start",
      dataIndex: "start",
      key: "start",
      minWidth: '11em',
      sorter: (a, b) => a.start - b.start,
      render: (_, { start }) => <>{start ? DateUtil.convertUnixToHuman(start) : ''}</>
    },
    { /// End
      title: "End",
      dataIndex: "end",
      key: "end",
      minWidth: '11em',
      sorter: (a, b) => a.end - b.end,
      render: (_, { end }) => <>{end ? DateUtil.convertUnixToHuman(end) : ''}</>,
    },
    { /// Duration
      title: "Duration",
      dataIndex: "duration",
      key: "duration",
      minWidth: '8em',
      sorter: (a, b) => a.diff - b.diff,
    },
    { /// Identification
      title: "Identification",
      dataIndex: "identification",
      key: "identification",
      minWidth: '9em',
      onCell: (_ => ({ style: { minWidth: '11em' } })),
      filter: { field: ['identification'] }
    },
    { /// Job
      title: "Job",
      dataIndex: "job",
      key: "job",
      minWidth: '5em',
      filter: { field: ['job'] }
    },
    { /// Status
      title: "Status",
      dataIndex: "status",
      key: "status",
      minWidth: '6em',
      filters: (Object.keys(JOB_STATUS) as (keyof typeof JOB_STATUS)[]).map(state => ({ text: state, value: state })),
      onFilter: (value: string, { status }) => status.startsWith(value),
      render: (_, { status }) => <JobStatusText status={status} />
    }
  ];

  return (
    <div ref={r => r ? setDivNode(r) : null} className='xm-cfg-tracker-table'>
      <gs.Grid
        dataSource={tableData}
        key={microservice}
        footer={() => <i>Last update: {lastUpdated}</i>}
        loading={loading}
        columns={columns}
        className="jobs-table"
        // scroll={{ x: true, y: DomUtil.closestScrollable(divNode).clientHeight - 170 }}
        topOffset={170}
      />
    </div>
  );
};

function JobStatusText({ status }: { status: JobStatus; }) {
  if (status === JOB_STATUS.error)
    return <div style={{ color: "red" }}>{status}</div>;

  if (status === JOB_STATUS.unauthorized)
    return <div style={{ color: "blue" }}>{status}</div>;

  return <div>{status}</div>;
}
export default JobsTable;