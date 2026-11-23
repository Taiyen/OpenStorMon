import { UploadOutlined, UserOutlined } from "@ant-design/icons";
import { DeviceClass, DeviceHwType, Devices, DevicesResponseDTO, Limit, LimitsResponseDTO } from "@dto/backendResponse.dto";
import { DateUtil } from "@dto/util/DateUtil";
import { Button, Typography } from "antd";
import { AxiosError } from "axios";
import dayjs from "dayjs";
import { FC, useState } from "react";
import { useAppGlobStore } from "src/appGlobalStore";
import XmFileDropZone from "src/component/fileDropZone/XmFileDropZone";
import { XmSpinner } from "src/component/spinner/XmSpinner";
import { XmTableScope } from "src/component/table/XmTable";
import { ColProps } from "src/component/table/tableTypes";
import useGetApiData from "src/hook/useGetApiData";
import { Log } from "src/service/log.service";
import { GLOB } from "src/util/Glob";
import "./License.less";
import { getQuoteMailLink, uploadLicense } from "./LicenseFunctions";
import LicenseModal from "./LicenseModal";
import LimitsTable from './LicenseTable';

const License: FC = () => {
  const info = useAppGlobStore(s => s.info);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [isUploadingLicense, setIsUploadingLicense] = useState(false);
  const { backend } = info;
  const { expirationDate, isTrial, subject, edition, officialSupport } = backend?.premium ?? {};
  const openStorMon = edition === 'openstormon';
  const free = backend?.free;
  const [limits, , isLoadingLimits] = useGetApiData<Limit[], LimitsResponseDTO>(
    `/api/info/limits`,
    `Failed to get limits!`,
    [info, refreshKey],
    [],
    !(openStorMon || isTrial || free)
  );

  const [devices, , loadingDevices] = useGetApiData<Devices, DevicesResponseDTO>(
    "/api/info/devices",
    "Failed to get app devices!",
    [refreshKey],

  );

  const handleLicenseUploaded = () => setRefreshKey(prev => prev + 1);

  const handleLicenseDrop = (file: File) => {
    setIsUploadingLicense(true);
    uploadLicense(file).then(
      () => {
        Log.success(`${file.name} license file uploaded successfully.`);
        handleLicenseUploaded();
      },
      (reason: AxiosError) => Log.error('Failed to update license!', reason)
    ).finally(() => setIsUploadingLicense(false));
  };

  if (isLoadingLimits || loadingDevices)
    return <XmSpinner />;

  const classes: DeviceTableProps[] = Object.values(devices)
    .filter((dev) => !!Object.keys(dev.hw_types).length)
    .map(getClass);

  const titleText = isTrial ? "Trial" : "Premium";
  const timeNow = Date.now();
  const expirationTime = new Date(expirationDate).getTime();
  const expCls = expirationTime < timeNow ? 'text-danger' : '';
  const showModal = () => setIsModalOpen(true);

  const quoteMailLink = getQuoteMailLink(classes);

  return (
    <div className='xm-single-page xm-devices'>
      <LicenseModal
        isModalOpen={isModalOpen}
        setIsModalOpen={setIsModalOpen}
        onLicenseUploaded={handleLicenseUploaded}
      />
      {openStorMon ? <section>
        <h3>OpenStorMon</h3>
        <p>Independent GPL-3.0-or-later derivative of XorMon 2.4.30. Official Xorux support: {officialSupport ? 'Yes' : 'No'}.</p>
      </section> : <XmFileDropZone
        extensions={['.lic']}
        onFile={handleLicenseDrop}
        disabled={isUploadingLicense}
        ignoreReadonly
        title="Drop the license file here"
        hint="A single *.lic file, it is applied right away"
      >
        <span>
          <h3>
            <UserOutlined style={{ fontSize: "20px" }} />
            {free ? 'Free license'
              : <span>{titleText} Expiration date: <strong className={expCls}>{DateUtil.getShortDate(expirationDate)}</strong></span>
            }
          </h3>
        </span>

        {!isTrial && !free && <LimitsTable data={limits} />}
        <div className="xm-license-upload">
          <Button icon={<UploadOutlined />} onClick={showModal} loading={isUploadingLicense}>
            Upload license file
          </Button>
          <Typography.Text type="secondary">Drag and drop a *.lic file anywhere in this section to upload it.</Typography.Text>
        </div>
        <p>
          {!isTrial && <>License for: {subject}<br /></>}
          {free ? 'Free edition ' : 'Unlicensed technologies '} <a href="https://xormon.com/support-ng.php" target="_blank">restrictions</a>
        </p>
        <p>
          {(isTrial || free) && <>
            Request to prolong <a href="https://xormon.com/trial-form.php" target="_blank">trial period</a>
          </>}
        </p>
        <p>
          Get a quote via <a href={quoteMailLink} target="_blank">email</a>
        </p>
      </XmFileDropZone>}

      <h2>Monitored Devices</h2>
      <Classes data={classes} loading={loadingDevices} />

    </div>
  );
};

function Classes({ loading, data }: Readonly<{ loading: boolean; data: DeviceTableProps[]; }>) {
  if (loading) return <XmSpinner />;

  return (
    <>
      {data.map((cls) => (
        <DeviceTable key={cls.title} {...cls} />
      ))}
      <p>
        OpenStorMon modifications Copyright &#169; {dayjs(import.meta.env.VITE_BUILD_DATE).year()} Taiyen H
        <br />
        Original XorMon work Copyright &#169; 2026 Xorux, s.r.o.; original notices retained.
        <br />
        OpenStorMon is distributed under GNU GPL version 3 or later and is not an official XorMon release.
      </p>
    </>
  );
}

export interface DeviceTableProps {
  title: string;
  columnsLabels: Record<string, string>;
  hwTypes: DeviceHwType[];
  clazz: DeviceClass;
}

function DeviceTable({ title, columnsLabels, hwTypes, clazz }: Readonly<DeviceTableProps>) {
  const [tscope] = useState(() => new XmTableScope<DeviceHwType>());

  const columns: DeviceTableColumn[] = [
    {
      title,
      className: clazz.exceeded && 'text-danger',
      children: [
        {
          title: "Technology",
          dataIndex: "label",
          key: "label",
          minWidth: "18em",
          sorter: (a, b) => GLOB.naturalSort(a.label, b.label),
          onCell: (data) => ({
            className: //clazz.exceeded ||
              data.exceeded ? 'text-danger' : null
          })
        },
        ...Object.entries(columnsLabels).map(
          ([key, label]): DeviceTableColumn => ({
            title: label,
            dataIndex: ['subsystems', key, 'quantity'],
            align: "right",
            minWidth: `${calcColumnWidth(Object.keys(columnsLabels).length)}em`,
            sorter: (a, b) => +a.label - +b.label, // all except label key are numbers
          })
        ),
      ],
    },
  ];

  return (
    <tscope.XmTable
      key={title}
      columns={columns}
      className='xm-class-table'
      dataSource={hwTypes}
      rowKey={(row) => row.label}
      noScrollY
    />
  );
}

const MAX_NUMBER_OF_SUBS = 3; // based of type Devices
const MIN_COL_WIDTH = 7; // no particular reason for this value
function calcColumnWidth(numOfSubs: number) {
  const width = (MIN_COL_WIDTH * MAX_NUMBER_OF_SUBS) / numOfSubs;
  return width || MIN_COL_WIDTH;
}

type DeviceTableColumn = ColProps<DeviceHwType>;

const getClass = (device: DeviceClass): DeviceTableProps => {
  const hwTypes = Object.values(device.hw_types);
  const cols: Record<string, string> = {};
  for (const ht of hwTypes) {
    Object.entries(ht.subsystems).forEach(([key, s]) => cols[key] = s.label);
  }
  return {
    title: device.label,
    columnsLabels: cols,
    hwTypes: hwTypes,
    clazz: device
  };
};

export default License;
