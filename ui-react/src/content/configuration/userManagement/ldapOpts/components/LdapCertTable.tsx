import { DeleteOutlined, QuestionCircleOutlined } from "@ant-design/icons";
import { BasicResponseDTO } from "@dto/basicResponse.dto";
import { LdapCertificate } from "@dto/ldap.dto";
import { Popconfirm } from "antd";
import axios, { AxiosError } from "axios";
import { FC, useEffect, useState } from "react";
import { GridScope } from "src/component/grid/Grid";
import { Log } from "src/service/log.service";

interface Props {
  getData: () => Promise<void>;
  dataCrt: LdapCertificate[];
  loading: boolean;
}

const LdapCertTable: FC<Props> = (props) => {
  const { dataCrt, loading, getData } = props;

  const [gs] = useState(() => new GridScope<LdapCertificate>());

  useEffect(() => {
    void getData();
  }, []);

  const handleDelete = async (record: LdapCertificate) => {
    const { ldap_certificate_id, path } = record;
    try {
      await axios.delete<BasicResponseDTO>(`/api/ldap/v2/certificate/${ldap_certificate_id}`);
      await getData();
      Log.success("Deleted certificate " + path.split("/").pop());
    } catch (error) {
      const axiosError = error as AxiosError<BasicResponseDTO>;
      console.error(axiosError);
    }
  };

  return (
    <gs.Grid
      dataSource={dataCrt}
      loading={loading}
      pagination={false}
      rowKey={(record) => record.ldap_certificate_id}
    >
      {/* <gs.Col
        title='LDAP Name'
        dataIndex='ldap_label'
        sorter={(a, b) => GLOB.naturalSort(a.ldap_label, b.ldap_label)}
        filter={{ field: ["ldap_label"] }}
      /> */}
      <gs.Col title='Certificate file' dataIndex='path' filter={{ field: ["path"] }} />
      <gs.Col
        title='Delete'
        align='center'
        minWidth={50}
        render={(_, record) =>
          dataCrt.length >= 1 ? (
            <Popconfirm
              title={
                <>
                  Delete{" "}
                  <span style={{ fontWeight: "bold" }}>
                    {record.path.split("/").pop().length > 10
                      ? `${record.path.split("/").pop().slice(0, 3)}...${record.path
                        .split("/")
                        .pop()
                        .slice(
                          record.path.split("/").pop().length - 6,
                          record.path.split("/").pop().length
                        )}`
                      : record.ldap_certificate_id}
                  </span>
                  ?
                </>
              }
              icon={<QuestionCircleOutlined style={{ color: "#c00" }} />}
              onConfirm={() => handleDelete(record)}
            >
              <a>
                <DeleteOutlined style={{ fontSize: "14px" }} className='hover-danger' />
              </a>
            </Popconfirm>
          ) : null
        }
      />
    </gs.Grid>
  );
};

export default LdapCertTable;
