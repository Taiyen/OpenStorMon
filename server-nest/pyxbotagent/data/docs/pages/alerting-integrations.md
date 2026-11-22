---
title: Alerting Integrations
source: https://xormon.com/alerting-integrations.php
fetched: 2026-10-31
category: Features
---

# Alerting Integrations

Alerting

Tabs on this page: Integrations, ServiceNOW, Zabbix, Discord, Telegram, Integration builder.

## Integrations

So far available:

- Email
- SNMP Trap
- ServiceNow
- Zabbix
- Discord
- Telegram

Other integrations can be done easilly by using [Integration builder](https://xormon.com/alerting-integrations.php#builder).

#### Select prefered integration for each alert

|  |
| --- |
| [Alerting integration select](https://xormon.com/pics/alerting-integration.jpg) |

## Telegram

1. Create a new bot following this [core.telegram.org/bots/features#botfather](https://core.telegram.org/bots/features#botfather)
   After creation you receive API token e.g. "110201543:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw"

   |  |
   | --- |
   | [Telegram Alerting cfg 1](https://xormon.com/pics/telegram-alerting-1.jpg) |

   |  |
   | --- |
   | [Telegram Alerting cfg 2](https://xormon.com/pics/telegram-alerting-2.jpg) |
2. Open chat with your newly created bot and click "START" button, you can send /start alternatively and also send him some test message

   |  |
   | --- |
   | [Telegram Alerting cfg 3](https://xormon.com/pics/telegram-alerting-3.jpg) |
3. Open new window with URL https://api.telegram.org/bot<TOKEN>/getUpdates where you replace <TOKEN> from the step 1
4. In the result JSON you should find chat.id, like example "123456789"

   ```
   "chat":{
      "id":123456789,
      "first_name":"First",
      "last_name":"Second",
      "type":"private"
   },
   ```
5. Create new Custom integration in XorMon, using the <TOKEN> and <CHAT\_ID>:
   URL: https://api.telegram.org/bot<TOKEN>/sendMessage
   Headers: Content-Type: application/json

   Custom JSON body with "chat\_id" and "text" keys required, "chat\_id" is a value from step 4:

   |  |
   | --- |
   | [Telegram Alerting cfg 4](https://xormon.com/pics/telegram-alerting-4.jpg) |
6. If alert is triggered you get message:

   |  |
   | --- |
   | [Telegram Alerting cfg 5](https://xormon.com/pics/telegram-alerting-5.jpg) |

## Zabbix

XorMon uses [zabbix\_sender](https://www.zabbix.com/documentation/current/en/manual/concepts/sender) to send alerts to Zabbix.

1. Install Zabbix agent in any way like:
   RedHat:

   ```
   dnf install https://repo.zabbix.com/zabbix/6.4/rhel/8/x86_64/zabbix-release-6.4-1.el8.noarch.rpm
   sudo dnf clean all
   sudo dnf install zabbix-sender
   ```

   Debian:

   ```
   wget https://repo.zabbix.com/zabbix/7.0/debian/pool/main/z/zabbix-release/zabbix-release_latest_7.0+debian12_all.deb
   dpkg -i zabbix-release_latest_7.0+debian12_all.deb
   apt update
   apt install zabbix-sender
   ```
2. Install zabbix\_sender as per you OS platform:
   [www.zabbix.com/documentation/current/en/manual/installation/install\_from\_packages](https://www.zabbix.com/documentation/current/en/manual/installation/install_from_packages)
   [repo.zabbix.com/zabbix/](https://repo.zabbix.com/zabbix/)
3. Create a new host in Zabbix or use existing one

   |  |
   | --- |
   | [XorMon Zabbix alerting setup](https://xormon.com/pics/Zabbix-setup1.jpg) |
4. Create new item for that host with:
   Type: Zabbix trapper
   Type of information: Text

   |  |
   | --- |
   | [XorMon Zabbix alerting setup 2](https://xormon.com/pics/Zabbix-setup2.jpg) |
5. In the XoxMon fill in the Zabbix Server, Port, Host and Key as you have entered in Zabbix

   |  |
   | --- |
   | [XorMon Zabbix alerting setup 3](https://xormon.com/pics/Zabbix-setup3.jpg) |
6. Press the Test button to check test message in Zabbix

   |  |
   | --- |
   | [XorMon Zabbix alerting setup 4](https://xormon.com/pics/Zabbix-setup4.jpg) |

## ServiceNOW

|  |
| --- |
| [ServiceNOW integration](https://xormon.com/pics/ServiceNOW-integration.png) |

## Integration builder

The Integration builder allows you to send HW events and alerts from XorMon to any other tool that supports REST API or Webhooks.
With Integration builder you can compose the request:

- endpoint URL
- method (GET, POST, PUT, PATCH, DELETE)
- request headers
- request body in JSON format

Request body can contain several predefined variables with information from the alert.
**For example**

- {DEVICE} - device name
- {STATUS} - reported status
- {METRIC} - name of the metric being alerted
- {VALUES} - values that triggered the alert
- {ITEMS} - list of items crossing the threshold valaue
- And more

**Configuration**
XorMon UI → Settings → Alerting → tab: Integrations

|  |
| --- |
| [Alerting API - New integration](https://xormon.com/pics/alerting-api-integration0.jpg) |

|  |
| --- |
| [Alerting API - Request](https://xormon.com/pics/alerting-api-integration1.jpg) |

Performance alert request body examples:

```
{
  "name": "Custom Alert",
  "data": {
    "items": "{ITEMS}",
    "level": "{LEVEL}",
    "limit": "{LIMIT}",
    "metric": "{METRIC}",
    "values": "{VALUES}"
  }
}
```

Add newly created integration to Alert or HW event configuration

|  |
| --- |
| [Alerting API - Alert](https://xormon.com/pics/alerting-api-integration2.jpg) |

|  |
| --- |
| [Alerting API - HW event](https://xormon.com/pics/alerting-api-integration4.jpg) |

## Discord

How to use [Integration builder](https://xormon.com/alerting.php#builder) to send alerts from XorMon to Discord using webhook.

- **Create new webhook in Discord**
  Go to server settings -> Integrations -> Webhooks
  Enter the name and channel where you want to receive messages.

  |  |
  | --- |
  | [Discord Webhooks](https://xormon.com/pics/integration-discord-1.png) |
- **Copy webhook URL**
- **Create new Integration in XorMon**
  - Go to Settings -> Alerting -> Integrations
  - Click "New Integration"
  - Select POST method
  - Paste Discord webhook URL
  - Add header "Content-Type: application/json"
  - Add JSON message
  - The message has to contain:
  - "username" - the name used when creating the webhook
  - "content" - the content of the message that will be sent to the Discord channel
  Message example for HW Event:

  ```
  {
    "content": "HW Event: {DEVICE} ({CLASS}/{HW_TYPE}) changed to {STATUS} ({REASON})",
    "username": "XorMon"
  }
  ```

  |  |
  | --- |
  | [Create new integration](https://xormon.com/pics/integration-discord-2.png) |
- **Test the integration**
  You should get test message in the Doscord channel

  |  |
  | --- |
  | [Discord Webhooks](https://xormon.com/pics/integration-discord-3.png) |
- **Use the new integration in a HW Event configuration**

  |  |
  | --- |
  | [Discord Webhooks](https://xormon.com/pics/integration-discord-4.png) |
