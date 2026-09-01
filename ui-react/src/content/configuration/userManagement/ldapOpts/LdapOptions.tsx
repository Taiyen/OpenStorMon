import { BasicResponseDTO } from "@dto/basicResponse.dto";
import { LdapCertificate, LdapCertificatesResponseDTO } from "@dto/ldap.dto";
import { AxiosError } from "axios";
import { FC, useState } from "react";
import { useAbortController } from "src/hook/useAbortController";
import { getApi } from "src/util/apiCalls";
import LdapCertTable from "./components/LdapCertTable";
import LdapCertUpload from "./components/LdapCertUpload";
import LdapSettings from "./components/LdapSettings";

const LdapOptions: FC = () => {
  const [dataCrt, setDataCrt] = useState<LdapCertificate[]>([]);
  const [loading, setLoading] = useState(false);
  const { signal } = useAbortController();

  const getData = async () => {
    try {
      setLoading(true);
      const response = await getApi<LdapCertificatesResponseDTO>("/api/ldap/v2/certificates", signal);
      const { data } = response.data;
      setDataCrt(data);
    } catch (error) {
      const axiosError = error as AxiosError<BasicResponseDTO>;
      console.error(axiosError);
    } finally {
      setLoading(false);
    }
  };
  return (
    <>
      <LdapCertTable dataCrt={dataCrt} loading={loading} getData={getData} />
      <LdapCertUpload getData={getData} />
      <LdapSettings />
    </>
  );
};

export default LdapOptions;
