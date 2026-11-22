import { FC } from 'react'


const LogExporterDescription: FC = () => {
  return (
    <>
      <h2>Support Logs</h2>
      <p>Use this feature when requested by the OpenStorMon maintainer or internal support team.</p>
      <p>Use form below to export all logs. Paste SQL command  to the form below only if instructed by support team.</p>
      <p>The export also runs a short connection check from this browser and stores the result with the logs.<br />
        Tick the long tests only when asked; they add about a minute of streaming and transfer probes.</p>
      <p>Export might take a few minutes.<br />
        It only exports logs in tar.gz format and saves it into your local Download folder.<br />
        Review the archive before transferring it through your approved support channel.<br /></p>
    </>
  )
}

export default LogExporterDescription
