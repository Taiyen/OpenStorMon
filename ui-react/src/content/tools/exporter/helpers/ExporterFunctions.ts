import { ISavedReport } from "../../reporter/interface/iReporterItemsModal"
import { InterfaceDataExport } from "../interfaces/interfacesForm"

export const normalizeExporterLabel = (label: string | null | undefined): string => {
  if (typeof label !== 'string') {
    return ''
  }
  return label.trim().toLowerCase()
}


export const isValidateLabel = (
  value: string,
  state: InterfaceDataExport[] | ISavedReport[]
): boolean => {
  const normalizedValue: string = normalizeExporterLabel(value)
  if (!normalizedValue) {
    return false
  }
  return state.some((element) => normalizeExporterLabel(element.label) === normalizedValue)
}
