import { Recurrence } from '@dto/exporter.dto'
import { createContext } from 'react'

export interface ExporterRecurrenceStateContext {
  dataRecurrence: Recurrence
  setDataRecurrence: React.Dispatch<React.SetStateAction<Recurrence>>
}

export const ContextRecurrenceModalExporter = createContext<ExporterRecurrenceStateContext>(null)
