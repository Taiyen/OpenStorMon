---
title: Alerting
source: https://xormon.com/alerting.php
fetched: 2026-10-31
category: Features
---

# Alerting

Tabs on this page: Performance, Event, Event SAN, Prediction, Anomaly, Ping, Exclude / Quiet, Timeline.

## Timeline

### Timeline View

The [Timeline view](https://xormon.com/timeline.php) shows when your alerts were active.
You don't have to scroll through individual alert notifications; instead you can see at a glance when problems occurred and how serious they were.

**Alert Group level**
Navigate to Alerting and click the timeline icon next to the Alert group.

|  |
| --- |
| [Alerting timeline 1](https://xormon.com/pics/alerting-timeline-1.jpg) |

At the Alert Group level, the Timeline view shows:

- One aggregated timeline for the whole Alert Group, combining all its metrics.
- A separate timeline for each metric below it, so you can see which metric caused the alerts.
- Where alerts of different severities overlap, the segment uses the color of the highest severity.

**Alert level**
Click the timeline icon next to the Alert.

|  |
| --- |
| [Alerting timeline 2](https://xormon.com/pics/alerting-timeline-2.jpg) |
| [Alerting timeline 3](https://xormon.com/pics/alerting-timeline-3.jpg) |

At the individual alert level within an alert group, the timeline view shows a separate timeline for each item below it,
so you can see exactly which items, for example which VMs, triggered the alert.

**Metric graph for an item**

|  |
| --- |
| [Alerting timeline 4](https://xormon.com/pics/alerting-timeline-4.jpg) |

Next to each item in the metric-level view, there is a graph icon.
Click the icon next to the item to open a graph of the metric's values over time for that item.
The graph shows:

- The threshold as a reference line
- The periods when the alert was active, highlighted

**Severity legend**

|  |
| --- |
| [Alerting timeline 5](https://xormon.com/pics/alerting-timeline-5.jpg) |

## Exclude / Quiet

### Quiet vrs Exclude hours

|  |
| --- |
| [Alerting quiet vrs exclude hours](https://xormon.com/pics/alerting-quiet-exclude-hours.jpg) |

Quiet hours, in short it works the same way old Exclude used to work and upon end of the quiet interval alerting will look back for the repeat duration.

#### Exclude hours

Defines a time window during which performance thresholds are not evaluated.
Metric values collected during this period are ignored for alert evaluation. They do not contribute to threshold duration, alert generation, or any alert state.
This option is useful when predictable workload is expected, such as backup jobs, maintenance windows, batch processing, or scheduled system activities that should not affect alerting.

**Example**
A database backup runs every night between 01:00 and 03:00 and causes storage latency to exceed the configured threshold.
By configuring a Monitoring Exclusion for this period, XorMon ignores these measurements entirely. Threshold duration does not accumulate, and no alert is generated based on the excluded interval.

#### Quiet hours

Defines a time window during which alert notifications are not sent.
Unlike Exclude hours, threshold evaluation continues normally. Metric values are processed, threshold duration continues to accumulate, and alert state is maintained.
If an alert condition is active when the suppression period ends, XorMon sends the alert according to the configured Repeat policy.
This option is useful when administrators want to avoid receiving notifications during certain hours, while still preserving complete monitoring history and alert evaluation.

**Example**
Notifications are suppressed between 22:00 and 06:00.
A CPU utilization threshold is exceeded at 23:30 and remains above the threshold until 08:00.
XorMon continues monitoring throughout the night but does not send any notifications during the suppression window.
After 06:00, if the threshold is still exceeded, an alert is sent and includes the full alert context, including the time during which the notification was suppressed.

## Anomaly

[Follow this](https://xormon.com/Anomaly-alerting.php) to read about Anomaly alerting.

## Event SAN

SAN Ports event alerting is capable to work in 3 modes:

- Default ➡ It raises an alert when any SAN port goes to the "red" status.
- Offline ➡ It raises an alert when any SAN port changes from the "green" state to the Offline/Down state.
- Any change ➡ It raises an alert when any SAN port changes from the "green" state to the other color state.

|  |
| --- |
| [SAN port alerting](https://xormon.com/pics/SAN-monitoring/SAN-port-alerting.jpg) |

## Prediction

#### Prediction alerting

Use alerts based on predicted resource utilization to strengthen proactive monitoring capabilities.

#### Configuration

- Settings ➡ Alerting ➡ Prediction tab ➡ New Alert Group
- Select metrics for which you want to be notified of their predicted behavior
- Days to Threshold: Alert if prediction reaches threshold within specified number of days
- Model: Prediciton model, 'Auto' selects reactive prediction model, otherwise you can use specific trend predictions
- Similar to performance alerting, predictive alerting can send information about events via email or other configured integrations

Alert setup:

|  |
| --- |
| [Predictive alerting 1](https://xormon.com/pics/predictive_alerting_1.png) |

Alert message example

|  |
| --- |
| [Predictive alerting 2](https://xormon.com/pics/predictive_alerting_2.png) |

## Ping

[Follow this](https://xormon.com/ping-test.php) to read about Ping alerting.

## Performance

You can create alerts based on performance data metrics for all configured devices.
Any metric that is collected by the tool can be selected for alerting.
Configure it via the UI ➡ Settings ➡ Alerting ➡ Performance
Define email groups under "Email" tab at first.

#### How to create a new alert

**Storage-based alert: select "Storage" ➡ New Alert Group**

|  |
| --- |
| [Alerting cfg 1](https://xormon.com/pics/alerting-cfg1-new.jpg) |

**Put a name, select a class, subsystem (volume) and volumes here via regex ('.\*' means all volumes on all storage devices) ➡ Add**

|  |
| --- |
| [Alerting cfg 2](https://xormon.com/pics/alerting-cfg2-new.jpg) |

**Select a metric (Latency)**

|  |
| --- |
| [Alerting cfg 3](https://xormon.com/pics/alerting-cfg3-new.jpg) |

**Put threshold and email targed groups defined in advance ➡ Save**

|  |
| --- |
| [Alerting cfg 4](https://xormon.com/pics/alerting-cfg4-new.jpg) |

Then via a "+" sign in the alert line on the right you can add more metrics to be alerted for the same alert group.

#### Video

- Alerting

  [Video: XorMon Alerting](https://www.youtube.com/watch?v=whAwdlet3Qw)
- Filter items by parent device

  [Video: Filter items by parent device](https://www.youtube.com/watch?v=zD8fpD_iYMU)

#### Examples

Email alerts have included graphs by default, you can set your own time range of that graph in the Alerting Options tab

**Storage email alert**

|  |
| --- |
| [Alerting example 1](https://xormon.com/pics/alerting-example1.jpg) |

|  |
| --- |
| [Alerting example 1 attachement](https://xormon.com/pics/alerting-graph-100a148b-c635-4a3c-826d-6d30e83690df-1713995700.png) |

**Server email alert**

|  |
| --- |
| [Alerting example 2](https://xormon.com/pics/alerting-example2.jpg) |

|  |
| --- |
| [Alerting example 2 attachement](https://xormon.com/pics/alerting-graph-19a11057-dac8-44fd-84ee-a1870c512294-1713995700.png) |

## Event

It raises an alert when any critical HW or SW error is detected for any devices.
Basically, the alert is sent when any device goes to the "red" status in the global health status dashboard.
Once a device goes back to "green", clear alert is sent.
You can configure via the UI ➡ Settings ➡ Alerting ➡ HW Events
Define email groups under "Email" tab at first.

|  |
| --- |
| [Alerting event](https://xormon.com/pics/alerting-event-new.jpg) |
