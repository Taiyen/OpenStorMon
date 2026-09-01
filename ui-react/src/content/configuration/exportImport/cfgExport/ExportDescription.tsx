import { FC } from "react"

const ExportDescription: FC = () => {
  return (
    <>
      <h2>Export your XorMon Configuration for import on a different machine</h2>
      <p>Follow these steps to export your configuration:</p>
      <ol>
        <li>Select the items you want to export by checking the corresponding boxes or select export all option.</li>
        <li>Note that some items depend on other items. These dependencies will be automatically checked to ensure a complete export.</li>
        <li>Provide a password to encrypt the exported file. This password will be required when importing the configuration on another machine.</li>
        <li>Ensure that both the exporting and importing machines are upgraded to the same version of XorMon to avoid compatibility issues.</li>
      </ol>
      <p>Once you have completed these steps, you can proceed with the export process. Keep the password safe as it will be necessary for the import process.</p>
    </>
  )
}

export default ExportDescription