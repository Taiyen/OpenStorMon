import XmTabsSticky from "src/component/stickyTab/XmTabsSticky"
import AlertingHW from "./AlertingHW"
import HwEventsHistoryComp from "./HwEventsHistory/HwEventsHistoryComp"

const HwEvents = () => {
  return (
    <XmTabsSticky
      items={[
        {
          key: 'hw-events',
          label: "HW Events",
          children: <AlertingHW />
        },
        {
          key: "hw-events-history",
          label: "HW Events History",
          children: <HwEventsHistoryComp />
        }
      ]}
    />
  )
}

export default HwEvents
