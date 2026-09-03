import { FC } from "react"

export const ImportDescription: FC = () => {
  return (
    <>
      <h2>Import your existing LPAR2RRD and STOR2RRD device configuration into OpenStorMon</h2>
      <p>1. Export device configuration from your current LPAR2RRD or STOR2RRD appliance</p>
      <strong style={{ marginLeft: '30px' }}>Encrypted file transfer</strong>
      <ul>
        <li>
          Log into the command line of your LPAR2RRD/STOR2RRD Appliance using SSH as user
          &quot;lpar2rrd&quot; or &quot;stor2rrd&quot; (depending on your installation).
        </li>
        <li>
          Do not use &quot;su - lpar2rrd&quot;, you will get a permission error, log directly as the user
        </li>
        <li>
          Go to LPAR2RRD/STOR2RRD installation directory - usually
          &quot;/home/lpar2rrd/lpar2rrd/bin&quot; or &quot;/home/stor2rrd/stor2rrd/bin&quot;
          (depending on your installation)
        </li>
        <li>
          Run the export script ./devices_to_ng.sh - separately for LPAR2RRD and STOR2RRD<br></br>
        </li>
        <li>
          If you get en error &quot;gpg: problem with the agent: No pinentry&quot;, you have to install gpg and its dependencies (&apos;dnf install gpg&apos;, &apos;apt install gpg&apos;)
        </li>
        <li>
          If you are using LPAR2RRD or STOR2RRD older than v7.85, you have to download the script
          manually from{" "}
          <a target='_blank' href='https://xormon.com/devices_export.php'>
            https://xormon.com
          </a>
        </li>
        <li>
          You will be prompted for a passphrase to encrypt the configuration file (if encryption is
          possible)
        </li>
        <li>
          Make a note of the file name provided by the script<br></br>
          Example: devex_XXXXXX.gpg (or devex_XXXXXX.json if encryption is missing)
        </li>
      </ul>
      <div style={{ marginBottom: '1em', marginLeft: '30px' }}>
        <strong style={{ display: 'block' }}>Non encrypted file transfer</strong>
        <a href="https://xormon.com/devices_export.php" target="_blank">Refer here</a>
      </div>
      <p>
        2. Import device configuration to OpenStorMon by clicking on the button below and following
        the import form
      </p>
    </>
  )
}
