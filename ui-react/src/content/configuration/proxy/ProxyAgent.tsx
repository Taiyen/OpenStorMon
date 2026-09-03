import { BasicResponseDTO } from "@dto/basicResponse.dto"
import { SaveTargetDestination } from "@dto/targetDestination.dto"
import { Button, Form, Typography } from "antd"
import { AxiosError } from "axios"
import { FC, useEffect, useMemo, useState } from "react"
import { useAppGlobStore } from "src/appGlobalStore"
import { XmEmailGroups } from "src/component/emailGroups/XmEmailGroups"
import XmTabsSticky from "src/component/stickyTab/XmTabsSticky"
import { GLOB } from 'src/util/Glob'
import { getDataDestinationsAPI } from "./api/ProxyAgentAPI"
import ProxyAgentForm from "./components/ProxyAgentForm"
import ProxyAgentTable from "./components/ProxyAgentTable"
import ProxySyncAlert from "./ProxySyncAlert"
import ProxySyncTable from "./ProxySyncTable"
import { ProxyAgentContext, ProxyTargetDestination } from "./useContext/useContext"

const { Text } = Typography

const ProxyAgent: FC = () => {
  const [formProxyAgent] = Form.useForm<SaveTargetDestination>()

  const [dataProxy, setDataProxy] = useState<ProxyTargetDestination[]>([])
  const [isLoadingData, setIsLoadingData] = useState(false)
  const [currentDataProxyId, setCurrentDataProxyId] = useState("")
  const [isModal, setIsModal] = useState(false)
  const [isNewItem, setIsNewItem] = useState(false)

  const info = useAppGlobStore(s => s.info);
  const isPremium = info?.backend?.premium?.valid ? true : false

  useEffect(() => {
    void getDataProxy()
  }, [])

  useEffect(() => {
    if (!isModal) {
      formProxyAgent.resetFields()
      setCurrentDataProxyId("")
    }
  }, [formProxyAgent, isModal])

  const getDataProxy = async () => {
    setIsLoadingData(true)
    await getDataDestinationsAPI()
      .then((response) => {
        const { data } = response.data

        setDataProxy(
          data.map((obj) => ({
            ...obj,
            label: obj.hostcfgs === null ? "All" : obj.hostcfgs.map((el) => el.label).join(", "),
          }))
        )
      })
      .catch((error) => {
        console.error(error)
        const axiosError = error as AxiosError<BasicResponseDTO>
        console.error(axiosError)
      })
      .finally(() => setIsLoadingData(false))
  }

  const contextValue = useMemo(
    () => ({
      formProxyAgent,
      dataProxy,
      isLoadingData,
      setIsLoadingData,
      currentDataProxyId,
      setCurrentDataProxyId,
      isModal,
      setIsModal,
      isNewItem,
      setIsNewItem,
      getDataProxy,
    }),
    [formProxyAgent, dataProxy, isLoadingData, currentDataProxyId, isModal, isNewItem]
  )

  const { readonly } = GLOB.userInfo;

  return isPremium ? (
    <div className='xm-single-page'>
      <XmTabsSticky
        items={[
          {
            key: 'proxy',
            label: 'Proxy Configuration',
            children: (
              <ProxyAgentContext.Provider value={contextValue}>
                <h2>Data Forwarding</h2>
                <p>Configure data forwarding from the local appliance to a central OpenStorMon appliance.</p>
                <Button
                  onClick={() => {
                    setIsNewItem(true)
                    setIsModal(true)
                  }}
                  disabled={readonly}
                  style={{ display: "block", marginBottom: 4 }}
                >
                  Add Central Site
                </Button>
                <ProxyAgentTable />
                <ProxyAgentForm />
              </ProxyAgentContext.Provider>
            )
          },
          {
            key: 'sync',
            label: 'Remote Proxy Status',
            children: <ProxySyncTable />
          },
          {
            key: 'proxy_alerting',
            label: 'Proxy Status Alerting',
            children: <ProxySyncAlert />
          },
          {
            key: "email",
            label: "Email",
            children: <XmEmailGroups />
          }

        ]}
      />
    </div>
  ) : (
    <Text style={{ fontSize: 14 }}>
      It is not available in the Free Edition, check here{" "}
      <a href='https://xormon.com/proxy-agent.php' target='_blank' rel="noopener noreferrer">
        Proxy agent docu
      </a>
    </Text>
  )
}

export default ProxyAgent
