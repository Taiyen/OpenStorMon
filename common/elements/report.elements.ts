import type { MailFrequency } from '../constants/report.constants';

/**
 * @see Recurrence
 */
export class RecurrenceElement {
    rrule?: string
    freq: MailFrequency
    hour?: number[]
    weekday?: string[]
    month?: number[]
    setpos?: number
    month_day?: number
    year_day?: number
    week_number?: number
    tzid: string;
}
