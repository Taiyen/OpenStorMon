---
title: Install Cloud
source: https://xormon.com/install-cloud.php
fetched: 2026-10-31
category: Install / Getting started
---

# Install Cloud

Cloud

Tabs on this page: AWS, Google Cloud, MS Azure, IBM Cloud, KCU (Skytap), CloudStack.

## KCU (Skytap)

Kyndryl Cloud Uplift (KCU) former Skytap.
Our solution uses 2 data sources to get complete picture of Skytap configuration and its resource utilization.

- Skytap REST API (for configuration and mapping purposes)
- OS agent (for performance data)

|  |
| --- |
| [Skytap monitoring](https://xormon.com/pics/monitoring/Skytap-monitoring-install.jpg) |

**Supported operating systems**:

- AIX
- Linux on Power - not yet, it will be supported in future releases
- IBMi - not yet, it will be supported in future releases

#### OS agent

Use our AIX / Linux OS agent, [refer here](https://xormon.com/install-agent.php) for its installation on all AIX based LPARs.

The agent version must be 8.10-0 and newer.

#### Skytap REST API

1. API privileges: read (GET) on /v2/configurations and /v2/configurations/{id}/vms
   Account permissions: read-only visibility of the target environments; no admin.
   Network: outbound HTTPS to cloud.skytap.com.
2. Log in to Skytap
   Go to [cloud.skytap.com](https://cloud.skytap.com/) and log in with your user credentials.
3. Access Account Settings
   In the top-right corner, click on your username/avatar
   Select "My Account" from the dropdown menu
4. Generate API Token
   Scroll down to the Account information section
   There will be API security token part
   Click "Add token"
   Copy and store the token somewhere safe. This is your API key equivalent
5. Use the API Token for Authentication
   Skytap uses your username and the API token for API authorization

#### XorMon configuration

- Add device into configuration from the UI:
  XorMon UI ➡ Settings icon ➡ Device ➡ Cloud ➡ Skytap ➡ New

  |  |
  | --- |
  | Skytap monitoring |

  API Username: your Skytap username
  API Key: the generated API token
- Run "Test" for configured storage device, it must show "OK"
- Wait about 1 hour, then reload the web browser, you should see it in XorMon UI

## CloudStack

Apache CloudStack monitoring is not implemented yet in XorMon.
So far you might use [LPAR2RRD](https://www.lpar2rrd.com/Apache-CloudStack-performance-monitoring.php) for its monitoring.

Do you want to let us know your priorities? [Vote](https://xormon.com/voting.php) for your missing features and device support. More votes, bigger priority for us.

## IBM Cloud

Our solution uses 2 data sources to get complete picture of IBM Cloud configuration and its resource utilization:

- IBM Cloud REST API (for configuration and mapping purposes)
- OS agent (for performance data)

|  |
| --- |
| [IBM Cloud monitoring installation](https://xormon.com/pics/IBM-Cloud-performance-monitoring/IBM-Cloud-monitoring-install.jpg) |

**Supported operating systems**:

- AIX
- Linux
- Linux on Power
- IBMi - not yet, it will be supported in future releases

#### OS agent

Use our AIX / Linux OS agent, [refer here](https://xormon.com/install-agent.php) for its installation on all AIX based LPARs.
The agent version must be 7.90-3 and newer.

[Firewall needs](https://xormon.com/IBM-Cloud-performance-monitoring-firewall.php)

#### IBM Cloud REST API

- It requires Viewer and Reader user rights on the IBM Cloud:

  |  |
  | --- |
  | [IBM Cloud monitoring configuration 17](https://xormon.com/pics/IBM-Cloud-performance-monitoring/IBM-Cloud-monitoring-cfg17.jpg) |
- Create user access in the IBM Cloud
  Go to IAM settings:

  |  |
  | --- |
  | [IBM Cloud monitoring configuration 1](https://xormon.com/pics/IBM-Cloud-performance-monitoring/IBM-Cloud-monitoring-cfg1.jpg) |
- Invite User:

  |  |
  | --- |
  | [IBM Cloud monitoring configuration 2](https://xormon.com/pics/IBM-Cloud-performance-monitoring/IBM-Cloud-monitoring-cfg2.jpg) |

  |  |
  | --- |
  | [IBM Cloud monitoring configuration 3](https://xormon.com/pics/IBM-Cloud-performance-monitoring/IBM-Cloud-monitoring-cfg3.jpg) |
- Create access Group:

  |  |
  | --- |
  | [IBM Cloud monitoring configuration 4](https://xormon.com/pics/IBM-Cloud-performance-monitoring/IBM-Cloud-monitoring-cfg4.jpg) |

  |  |
  | --- |
  | [IBM Cloud monitoring configuration 5](https://xormon.com/pics/IBM-Cloud-performance-monitoring/IBM-Cloud-monitoring-cfg5.jpg) |
- Add inivited user to access group:

  |  |
  | --- |
  | [IBM Cloud monitoring configuration 6](https://xormon.com/pics/IBM-Cloud-performance-monitoring/IBM-Cloud-monitoring-cfg6.jpg) |
- Assign access rules:

  |  |
  | --- |
  | [IBM Cloud monitoring configuration 7](https://xormon.com/pics/IBM-Cloud-performance-monitoring/IBM-Cloud-monitoring-cfg7.jpg) |
- Assign specific policies:
  1. Wokrspace for Power Virtual Server

     |  |
     | --- |
     | [IBM Cloud monitoring configuration 8](https://xormon.com/pics/IBM-Cloud-performance-monitoring/IBM-Cloud-monitoring-cfg8.jpg) |
  Assing the policy to resources you want:

  |  |
  | --- |
  | [IBM Cloud monitoring configuration 9](https://xormon.com/pics/IBM-Cloud-performance-monitoring/IBM-Cloud-monitoring-cfg9.jpg) |

  Set reader viewer roles and actions and add the access rule:

  |  |
  | --- |
  | [IBM Cloud monitoring configuration 10](https://xormon.com/pics/IBM-Cloud-performance-monitoring/IBM-Cloud-monitoring-cfg10.jpg) |
- VPC infrastructure for vpc monitoring

  |  |
  | --- |
  | [IBM Cloud monitoring configuration 11](https://xormon.com/pics/IBM-Cloud-performance-monitoring/IBM-Cloud-monitoring-cfg11.jpg) |

  - Reader and viewer roles and actions:

    |  |
    | --- |
    | [IBM Cloud monitoring configuration 12](https://xormon.com/pics/IBM-Cloud-performance-monitoring/IBM-Cloud-monitoring-cfg12.jpg) |

    - Finally assign access:

      |  |
      | --- |
      | [IBM Cloud monitoring configuration 13](https://xormon.com/pics/IBM-Cloud-performance-monitoring/IBM-Cloud-monitoring-cfg13.jpg) |
  - Create an API Key that is used for xormon monitoring:

    |  |
    | --- |
    | [IBM Cloud monitoring configuration 14](https://xormon.com/pics/IBM-Cloud-performance-monitoring/IBM-Cloud-monitoring-cfg14.jpg) |
  - Create it with your prefered privacy options:

    |  |
    | --- |
    | [IBM Cloud monitoring configuration 15](https://xormon.com/pics/IBM-Cloud-performance-monitoring/IBM-Cloud-monitoring-cfg15.jpg) |
  - Copy key to xormon device configuration:

    |  |
    | --- |
    | [IBM Cloud monitoring configuration 16](https://xormon.com/pics/IBM-Cloud-performance-monitoring/IBM-Cloud-monitoring-cfg16.jpg) |

#### Configure IBM Cloud

- XorMon UI ➡ Settings icon ➡ Device ➡ Cloud ➡ IBM ➡ New

  |  |
  | --- |
  | [IBM Cloud monitoring configuration](https://xormon.com/pics/IBM-Cloud-performance-monitoring/IBM-Cloud-monitoring-cfg.jpg) |
- Run "Test" for configured IBM Cloud host, it must show "OK"
- Wait about 1 hour, then refresh the web browser cache by Ctrl-F5

## MS Azure

Data is obtained from Azure Monitor API.

#### Create application under Azure Active Directory

- Log in to Microsoft Azure Portal
  Switch to Azure Active Directory service
  Note down your Tennant ID

  |  |
  | --- |
  | [Azure configuration](https://xormon.com/pics/Azure-performance-monitoring/Azure-performance-monitoring-active_directory.jpg) |
- Register a new application

  |  |
  | --- |
  | [Azure configuration](https://xormon.com/pics/Azure-performance-monitoring/Azure-performance-monitoring-register.jpg) |
- Note down "Application (client) ID"
  Go to "Certificates & secretes"

  |  |
  | --- |
  | [Azure configuration](https://xormon.com/pics/Azure-performance-monitoring/Azure-performance-monitoring-certificates_and_secrets.jpg) |
- Add "New client secret"
  Note: you will have to repeat this process if you select expiration date

  |  |
  | --- |
  | [Azure configuration](https://xormon.com/pics/Azure-performance-monitoring/Azure-performance-monitoring-new_client_secret.jpg) |
- Note down the Client secret

  |  |
  | --- |
  | [Azure configuration](https://xormon.com/pics/Azure-performance-monitoring/Azure-performance-monitoring-client_secret.jpg) |

#### Add resources to application

- Switch to Resource groups
  Select your resource group
  Note down resource group name and "Subscription ID" in the overview
  Go to "Access control (IAM)"
  Add role to the resource group

  |  |
  | --- |
  | [Azure configuration](https://xormon.com/pics/Azure-performance-monitoring/Azure-performance-monitoring-iam.jpg) |
- Select "Monitoring Reader" role for the newly registered application and save

  |  |
  | --- |
  | [Azure configuration](https://xormon.com/pics/Azure-performance-monitoring/Azure-performance-monitoring-assign_role.jpg) |
- [Azure Data Collection Rule (DCR) Setup for Memory Metrics](https://xormon.com/Azure-memory-monitoring.php)

#### Configure Microsoft Azure

- XorMon UI ➡ Settings icon ➡ Device ➡ Cloud ➡ Azure ➡ New
  Enter Host Alias, Tenant ID, Client ID, Client Secret, Resource name, Subscription ID
  Save and run Connection Test

  |  |
  | --- |
  | [Microsoft Azure configuration](https://xormon.com/pics/Azure-performance-monitoring/Microsoft-Azure-monitoring-cfg.jpg) |
- Run "Test" for configured Azure host, it must show "OK"
- Wait about 1 hour, then refresh the web browser cache by Ctrl-F5

## Google Cloud

Data is obtained from Google Cloud API with Authorization token from Google SDK.

#### Install Google Cloud SDK

- Install as root
  Note that [XorMon Virtual Appliance](https://xormon.com/install-appliance.php) is shipped with pre-installed Google Cloud SDK.
  Follow installation [guide](https://cloud.google.com/sdk/install), [RHEL 7 / CentOS 7](https://cloud.google.com/sdk/docs/downloads-yum) packages
- Initialize after installation

  ```
  # gcloud init
  ```
- Login to cloud account with provided link
  You must log in to continue. Would you like to log in (Y/n)? Y
  Go to the following link in your browser: https://accounts.google.com/o/oauth1/auth?code\_challenge=...

  ```
  Enter verification code:

  Select the project to be monitored

  Pick cloud project to use:
   [1] ...
   [2] ...
   [3] Create a new project
  Please enter numeric choice or text value (must exactly match list item):

  Default zone is not required

  Do you want to configure a default Compute Region and Zone? (Y/n)?  n
  ```

#### Create Service account and download credentials file

Note: you need propper priviledges to create a new service account in the project.

- Login to google cloud console
  Select the project to be monitored
  Go to APIs & Services -> Credentials

  |  |
  | --- |
  | [Google Cloud configuration](https://xormon.com/pics/GoogleCloud-performance-monitoring/GoogleCloud-performance-monitoring-01.jpg) |
- Click on "Create Credentials" and select "Service Account"

  |  |
  | --- |
  | [Google Cloud configuration](https://xormon.com/pics/GoogleCloud-performance-monitoring/GoogleCloud-performance-monitoring-02.jpg) |
- Enter service account name and description, Create

  |  |
  | --- |
  | [Google Cloud configuration](https://xormon.com/pics/GoogleCloud-performance-monitoring/GoogleCloud-performance-monitoring-03.jpg) |
- Add "Monitoring Viewer" and "Compute Viewer" roles

  |  |
  | --- |
  | [Google Cloud configuration](https://xormon.com/pics/GoogleCloud-performance-monitoring/GoogleCloud-performance-monitoring-04.jpg) |
- Click on "Done"

  |  |
  | --- |
  | [Google Cloud configuration](https://xormon.com/pics/GoogleCloud-performance-monitoring/GoogleCloud-performance-monitoring-05.jpg) |
- Edit the new account

  |  |
  | --- |
  | [Google Cloud configuration](https://xormon.com/pics/GoogleCloud-performance-monitoring/GoogleCloud-performance-monitoring-06.jpg) |
- Click on "Add Key" and select "Create new key"

  |  |
  | --- |
  | [Google Cloud configuration](https://xormon.com/pics/GoogleCloud-performance-monitoring/GoogleCloud-performance-monitoring-07.jpg) |
- Select key type "JSON"

  |  |
  | --- |
  | [Google Cloud configuration](https://xormon.com/pics/GoogleCloud-performance-monitoring/GoogleCloud-performance-monitoring-08.jpg) |
- Save the credentials file.

#### Configure Google Cloud in XorMon

- XorMon UI ➡ Device ➡ Cloud ➡ Google Cloud ➡ New
  Enter Host alias
  Select the credentials file (json)

  |  |
  | --- |
  | [Google Cloud configuration](https://xormon.com/pics/GoogleCloud-performance-monitoring/Google-cloud-monitoring-cfg.jpg) |
- Run "Test" for configured GCloud host, it must show "OK"
- Wait about 1 hour, then refresh the web browser cache by Ctrl-F5

## AWS

Data is obtained from Amazon Web Services via AWS CLI.

#### Install AWS CLI

Install AWS CLI on your XorMon server: [general install docu](https://docs.aws.amazon.com/cli/latest/userguide/install-cliv2.html), [Linux installation](https://docs.aws.amazon.com/cli/latest/userguide/install-cliv2-linux.html)
Note that [XorMon Virtual Appliance](https://xormon.com/install-appliance.php) is shipped with pre-installed AWS CLI.

#### Create monitoring user

- Log in to Amazon Web Services Console and switch to IAM

  |  |
  | --- |
  | [AWS configuration](https://xormon.com/pics/AWS-performance-monitoring/AWS-performance-monitoring-01.jpg) |
- Go to "Users" and add new user

  |  |
  | --- |
  | [AWS configuration](https://xormon.com/pics/AWS-performance-monitoring/AWS-performance-monitoring-02.jpg) |
- Enter a user name and select a "Programmatic access" as a access type

  |  |
  | --- |
  | [AWS configuration](https://xormon.com/pics/AWS-performance-monitoring/AWS-performance-monitoring-03.jpg) |
- Select "ReadOnlyAccess" role in the permission section

  |  |
  | --- |
  | [AWS configuration](https://xormon.com/pics/AWS-performance-monitoring/AWS-performance-monitoring-04.jpg) |
- Create user

  |  |
  | --- |
  | [AWS configuration](https://xormon.com/pics/AWS-performance-monitoring/AWS-performance-monitoring-05.jpg) |
- Note down "Access key ID" and "Access key secret"

  |  |
  | --- |
  | [AWS configuration](https://xormon.com/pics/AWS-performance-monitoring/AWS-performance-monitoring-06.jpg) |

#### Configure AWS in XorMon

- XorMon UI ➡ Device ➡ Cloud ➡ AWS ➡ New
  Enter Access key, Secret key
  Select Interval
  - 5 minutes for Basic monitoring
  - 1 minute for Detailed monitoringClick on Load regions

  |  |
  | --- |
  | [AWS configuration](https://xormon.com/pics/AWS-performance-monitoring/AWS-monitoring-cfg.jpg) |

  Select monitored regions and save configuration
- Run "Test" for configured AWS host, it must show "OK"
- Wait about 1 hour, then refresh the web browser cache by Ctrl-F5
