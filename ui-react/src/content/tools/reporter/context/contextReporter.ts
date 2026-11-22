import { Class, IHwTypeBase, Subsystem } from '@dto/architecture.dto'
import { CustomGroup } from '@dto/customGroup.dto'
import { UpdateReport } from '@dto/report.dto'
import { Device } from '@dto/storageGroups.dto'
import { FormInstance } from 'antd'
import { Dispatch, SetStateAction, createContext } from 'react'
import { RecurrenceValues } from 'src/component/recurrence/types'
import { ISavedReport, IUpdateReportItem } from '../interface/iReporterItemsModal'

interface iReporterContext {
  isOpenForm: boolean
  setIsOpenForm: Dispatch<SetStateAction<boolean>>
  isEditForm: boolean
  setIsEditForm: Dispatch<SetStateAction<boolean>>
  dataReports: ISavedReport[]
  setDataReports: Dispatch<SetStateAction<ISavedReport[]>>
  dataReport: ISavedReport
  setDataReport: Dispatch<SetStateAction<ISavedReport>>
  isSkeleton: boolean
  setIsSkeleton: Dispatch<SetStateAction<boolean>>
  isGenerate: boolean
  setIsGenerate: Dispatch<SetStateAction<boolean>>
  isLoadingReporterData: boolean
  setIsLoadingReporterData: Dispatch<SetStateAction<boolean>>
  isLoadingEditReport: boolean
  setIsLoadingEditReport: Dispatch<SetStateAction<boolean>>
}

export interface iFormContext {
  formReporter: FormInstance<ISavedReport>
  formRecurrence: FormInstance<RecurrenceValues>
  dataSaveReport: UpdateReport
  setDataSaveReport: Dispatch<SetStateAction<UpdateReport>>
  isFormValidate: boolean
  setIsFormValidate: Dispatch<SetStateAction<boolean>>
  dataItems: IUpdateReportItem[]
  setDataItems: Dispatch<SetStateAction<IUpdateReportItem[]>>
  deletedItemsId: string[]
  setDeletedItemsId: Dispatch<SetStateAction<string[]>>
  optionsClass: Class[]
  optionsDevice: Device[]
  optionsHWType: IHwTypeBase[]
  optionsSubsystem: Subsystem[]
  optionsCustomGroup: CustomGroup[]
  handleChangeDataItemsSaveReport: (dataItems: IUpdateReportItem[]) => void
  isNewItem: boolean
  setIsNewItem: Dispatch<SetStateAction<boolean>>
  fetchSubsystems: (classValue: string, hw_type: string, type: string) => Promise<Subsystem[]>;
}

export const ReporterContext = createContext<iReporterContext>(null)

export const FormContext = createContext<iFormContext>(null)
