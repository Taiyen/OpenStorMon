export const CONTENT_FREQUENCY = (
  <div>
    <p style={{ marginBottom: 0 }}>
      YEARLY, MONTHLY, WEEKLY, DAILY – type of recurrence to use:
    </p>
    <p style={{ marginBottom: 0 }}>
      (i.e. is the event every year, every month, weekly, or daily)
    </p>
  </div>
)

export const CONTENT_WEEK = (
  <div>
    <p style={{ marginBottom: 0 }}>
      When given, these variables will define the weekdays
    </p>
    <p style={{ marginBottom: 0 }}>where the recurrence will be applied.</p>
  </div>
)

export const CONTENT_MONTH = (
  <div>
    <p style={{ marginBottom: 0 }}>
      Meaning the months to apply the recurrence to.
    </p>
  </div>
)

export const CONTENT_SET_POS = (
  <div>
    <p style={{ marginBottom: 0 }}>
      Comma-separated list of values. Valid values are 1 to 366 or -366 to -1.
    </p>
    <p style={{ marginBottom: 0 }}>
      Each BYSETPOS value corresponds to the nth occurrence within the
    </p>
    <p style={{ marginBottom: 0 }}>set of events specified by the rule.</p>
    <p style={{ marginBottom: 0 }}>
      It MUST only be used in conjunction with another BYxxx rule part.
    </p>
    <p style={{ marginBottom: 0 }}>
      For example the last work day of the month could be represented as:
    </p>
    <p style={{ marginBottom: 0 }}>
      RRULE:FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1
    </p>
  </div>
)

export const CONTENT_MONTH_DAY = (
  <div>
    <p style={{ marginBottom: 0 }}>
      Comma-separated list of days of the month.
    </p>
    <p style={{ marginBottom: 0 }}>Valid values are 1 to 31 or -31 to -1.</p>
    <p style={{ marginBottom: 0 }}>
      For example, -10 represents the tenth to the last day of the month.
    </p>
  </div>
)

export const CONTENT_YEAR_DAY = (
  <div>
    <p style={{ marginBottom: 0 }}>Comma-separated list of days of the year.</p>
    <p style={{ marginBottom: 0 }}>Valid values are 1 to 366 or -366 to -1.</p>
    <p style={{ marginBottom: 0 }}>
      For example, -1 represents the last day of the year (December 31st)
    </p>
    <p style={{ marginBottom: 0 }}>
      and -306 represents the 306th to the last day of the year (March 1st).
    </p>
  </div>
)

export const CONTENT_WEEK_DAY = (
  <div>
    <p style={{ marginBottom: 0 }}>
      Comma-separated list of ordinals specifying weeks of the year.
    </p>
    <p style={{ marginBottom: 0 }}>Valid values are 1 to 53 or -53 to -1.</p>
    <p style={{ marginBottom: 0 }}>
      This corresponds to weeks according to week numbering
    </p>
    <p style={{ marginBottom: 0 }}>as defined in [ISO.8601.2004].</p>
  </div>
)

export const CONTENT_BY_HOUR = (
  <div>
    <p style={{ marginBottom: 0 }}>Sets the reccurence hour value for the day.</p>
    <p style={{ marginBottom: 0 }}>Valid values are 0 to 23.</p>
    <p style={{ marginBottom: 0 }}>
      For example, an hourly recurrence at 9 AM can be represented as:
    </p>
    <p style={{ marginBottom: 0 }}>RRULE:FREQ=DAILY;BYHOUR=9</p>
    <p style={{ marginBottom: 0 }}>
      This defines the specific hour when the recurrence rule applies.
    </p>
  </div>
)

export const CONTENT_BY_TIMEZONE = (
  <div>
    <p style={{ marginBottom: 0 }}>
      Time zone to apply the recurrence rule in.
    </p>
    <p style={{ marginBottom: 0 }}>
      For example an hourly recurrence at 9 AM, will mean 9 AM in the specified time zone.
    </p>
  </div>
)
