import { FC } from "react";
import { useAppGlobStore } from "src/appGlobalStore";

const UpgradeAppDescription: FC = () => {
  const version = useAppGlobStore(s => s.info.backend.version);
  const subjectId = useAppGlobStore(s => s.info.backend.premium.subjectId);

  // TODO: test using useAppSelector instead of new API call
  // const [appVersion, setAppVersion] = useState("")

  // const getDataApi = async () => {
  //   try {
  //     const response = await axios.get<BackendResponseDTO>("/api/info")
  //     const { version } = response.data.data.backend
  //     setAppVersion(version)
  //   } catch (error) {
  //     if (axios.isAxiosError(error)) {
  //       const axiosError = error as AxiosError<BasicResponseDTO>
  //       Log.error(axiosError.response.data.message, axiosError)
  //     } else {
  //       Log.error("API Error", error)
  //     }
  //     console.error(error)
  //   }
  // }

  // useEffect(() => {
  //   void getDataApi()
  // }, [])

  const downloadLink = subjectId && subjectId !== '0'
    ? `https://xormon.com/download_reg_customer.php?id=${subjectId}`
    : 'https://xormon.com/download.php';

  return (
    <>
      <h2>Application Upgrade</h2>
      <p data-testid="upgrade-current-version" style={{ fontWeight: "normal" }}>
        Current version:{" "}
        <strong>
          {/* {appVersion.length ? appVersion : <LoadingOutlined />} */}
          {version}
        </strong>
      </p>
      <h3>Download</h3>
      <p>
        <a href={downloadLink} target='_blank'><strong>Link to the latest version</strong></a>
        <br />
        Download the file to your computer and then apply it.
      </p>
      <p>
        File: xormon-ng-X.Y.Z.tar.gz
        <br />
        (Ungzipped .tar file is also supported)
      </p>
    </>
  )
}

export default UpgradeAppDescription
