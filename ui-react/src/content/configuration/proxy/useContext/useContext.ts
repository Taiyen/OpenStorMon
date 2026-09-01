import { SaveTargetDestination, TargetDestinationDTO } from "@dto/targetDestination.dto";
import { FormInstance } from "antd";
import { Dispatch, SetStateAction, createContext } from "react";

export interface ProxyTargetDestination extends TargetDestinationDTO {
  label: string
}

class SaveTargetDestinationForm extends SaveTargetDestination {
  username?: string;
  password?: string;
}

interface IProxyAgentContext {
  formProxyAgent: FormInstance<SaveTargetDestinationForm>
  dataProxy: ProxyTargetDestination[]
  isLoadingData: boolean
  setIsLoadingData: Dispatch<SetStateAction<boolean>>
  currentDataProxyId: string
  setCurrentDataProxyId: Dispatch<SetStateAction<string>>
  isModal: boolean
  setIsModal: Dispatch<SetStateAction<boolean>>
  isNewItem: boolean
  setIsNewItem: Dispatch<SetStateAction<boolean>>
  getDataProxy: () => Promise<void>
}

export const ProxyAgentContext = createContext<IProxyAgentContext>(null)
