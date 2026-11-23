import { JOB_STATUS } from '@const/microserviceJob.constants';
import { JobStatus, MicroserviceJobDTO, MicroserviceJobsResponseDTO } from "@dto/microserviceJob.dto";
import { DateUtil } from "@dto/util/DateUtil";
import { useEffect, useState } from 'react';
import { XmTableScope } from 'src/component/table/XmTable';
import { ColProps, XmTableEntry } from "src/component/table/tableTypes";
import { API_URL } from 'src/data/Api';
import useGetApiData from 'src/hook/useGetApiData';

interface TableData extends Omit<MicroserviceJobDTO, 'pid'>, XmTableEntry {
  duration?: string;
  diff: number;
}

interface Props {
  microservice: string;
}

const REFRESH_INTERVAL_MS = 300000;

const JobsTable = ({ microservice }: Props) => {
  const [refresh, setRefresh] = useState(false);
  const [tableData, setTableData] = useState<TableData[]>([]);
  const [lastUpdated, setLastUpdated] = useState("");
  const [tscope] = useState(() => new XmTableScope<TableData>());
  const [jobs, , loading] = useGetApiData<MicroserviceJobDTO[], MicroserviceJobsResponseDTO>(
    `${API_URL.MICROSERVICES}/${microservice}/jobs/history`,
    `Get jobs for microservice ${microservice} failed`,
    [refresh],
  );
  const [lastJobs, setLastJobs] = useState<MicroserviceJobDTO[]>();

  const [divNode, setDivNode] = useState<HTMLDivElement>();

  useEffect(() => {
    const timer = window.setInterval(() => setRefresh(r => !r), REFRESH_INTERVAL_MS);
    return () => clearInterval(timer);
  }, []);

  if (jobs && jobs !== lastJobs) {
    setLastJobs(jobs);
    const tData: TableData[] = [];
    jobs.forEach(({ pid, ...job }, index) => {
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
        key: `${pid}-${job.start ?? index}`,
        duration: date.toISOString().substring(11, 19),
        diff
      });
    });

    setTableData(tData);
    setLastUpdated(DateUtil.getDateISO());
  }

  const columns: ColProps<TableData & XmTableEntry>[] = [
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
      minWidth: '2em',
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
    <div ref={r => {
      r && setDivNode(r);
    }} className='xm-cfg-tracker-table'>
      <tscope.XmTable
        dataSource={tableData}
        key={microservice}
        footer={() => <i>Last update: {lastUpdated}</i>}
        loading={loading}
        columns={columns}
        className="jobs-table"
        fillHeight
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