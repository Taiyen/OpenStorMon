
const ConfImportDescription = () => {
  return (
    <>
      <h2>Import your XorMon Configuration from a different machine</h2>
      <p>Follow these steps to import your configuration:</p>
      <ol>
        <li>Upload the exported configuration file.</li>
        <li>Provide the password used to encrypt the exported file.</li>
      </ol>
      <p>Please note that the importing process may take a few minutes. Do not close the window during this time.</p>
      <p>Ensure that both the exporting and importing machines are upgraded to the same version of XorMon to avoid compatibility issues.</p>
      <h2 style={{ color: "red" }}>Importing a configuration will overwrite your existing one, so ensure you are on the correct instance.</h2>
    </>
  )
}

export default ConfImportDescription