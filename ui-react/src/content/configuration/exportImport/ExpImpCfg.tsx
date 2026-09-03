import XmTabsSticky from "src/component/stickyTab/XmTabsSticky"
import ConfExport from "./cfgExport/ConfExport"
import ConfImport from "./cfgImport/ConfImport"
import Import from "./importRRD/Import"

const ExpImpCfg = () => {
  return (
    <XmTabsSticky
      className='xm-app-cfg'
      items={[
        {
          key: "old-import",
          label: "LPAR2RRD/STOR2RRD Import",
          children: <Import />,
        },
        {
          key: "import",
          label: "Import OpenStorMon Conf.",
          children: <ConfImport />,
        },
        {
          key: "export",
          label: "Export OpenStorMon Conf.",
          children: <ConfExport />,
        },
      ]}
    />
  )
}

export default ExpImpCfg
