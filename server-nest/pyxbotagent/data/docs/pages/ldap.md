---
title: Users
source: https://xormon.com/users.php
fetched: 2026-10-31
category: Admin / Users
aliases:
  - https://xormon.com/ldap.php
  - https://xormon.com/sso.php
---

# Users

User and Access Management

Tabs on this page: Users / Groups / ACLs, Group sharing, AD / LDAP, SSO, User locking, Password policy.

## Users / Groups / ACLs

### Users / Groups / ACLs

Users, user groups, and access control lists (ACLs) are used to manage user permissions, control access, and provide sharing capabilities within groups.

##### User permissions

**Administrators**
User **"xormon"** and group **"Admin"** are built-in identities which cannot be modified or deleted.
The user "xormon" and users in the "Admin" group have full administrator access and can configure all aspects of XorMon.
They can configure application settings, create user accounts and assign ACLs, upgrade the application, upload license files, or set up certificates for HTTPS.

Users assigned to "Admin" group have full administrator access to XorMon and all devices, regardless of what other groups they may be assigned.

**Device managers**
A user group can be created as a Device manager group.
Users in Device manager groups can add, edit and delete monitored devices in XorMon.
Management access can be assigned to all devices or restricted to selected device types.

**Users**
Regular users can view monitored devices and use various XorMon tools such as Dashboards, Custom Groups, Device Groups, Alerting, Reporter, Exporter, and many others.

**Read-only users**
Read-only users have limited access to XorMon tools.
They can only view other content created by regular users and shared within the group.
The only exception is dashboards. Users with read-only rights can create personal dashboards and place charts of their choice on them.

##### Access control

ACLs (Access Control Lists) define which devices can users access in XorMon.
Granularity can be set to entire device classes, individual devices, or selected items such as VMs and Volumes.
ACLs are set at the user group level.

ACLs are applied in all views and in all tools within XroMon.

**Device managers**
Device manager groups inherit the ACL settings for the devices the group can manage.

##### Group sharing

Users can utilize various tools in XorMon, such as Dashboards, Alerts, Reports, and many others.
These tools can be used as personal or shared with a group.

Personal tools are only accessible to the user who created them.
Shared tools are accessible to the group, and all users in the group can view, edit or delete them.

For more details see [Group sharing](https://xormon.com/users.php#group_sharing)

### Examples

- [User group and ACLs](https://xormon.com/users.php#user_group)
- [Device manager group](https://xormon.com/users.php#dm_group)
- [Regular user](https://xormon.com/users.php#regular_user)
- [Read-only user](https://xormon.com/users.php#ro_user)

##### User group and ACLs

Create user group "StorageUsers" with access to all Storage and SAN devices

Procedure:

- Go to Settings -> Users
- Switch to tab "Groups"
- Click "+ Add Group"
- Fill in group information and click "Create Group

  |  |
  | --- |
  | [Add new user group](https://xormon.com/pics/user-add-group-1.png) |
  | [Fill in grooup information](https://xormon.com/pics/user-add-group-2.png) |
- Go to newly created group
- Switch to "ACL" tab
- Select "Storage" and "SAN"
- Save the configuration

  |  |
  | --- |
  | [Assign ACLs to group](https://xormon.com/pics/user-add-group-3.png) |

##### Device manager group

Create Device manager group "StorageAdmins" for Storage and SAN devices

Procedure:

- Go to Settings -> Users
- Switch to tab "Groups"
- Click "+ Add Group"
- Fill in group information
- Click "Device manager group" checkbox
- Select "SAN" and "Storage"
- Click "Create Group"

  |  |
  | --- |
  | [Assign ACLs to group](https://xormon.com/pics/user-add-group-4.png) |
- Go to newly created group
- Switch to "ACL" tab
  Note that ALC settings for "SAN" and "Storage" have been inherrited from the Device manager settings and cannot be modified.
  You can configure other ACLs for the group, if needed.
  You can modify Device manager access in "Device manager" tab.

  |  |
  | --- |
  | [Assign ACLs to group](https://xormon.com/pics/user-add-group-5.png) |

##### Regular user

Create user "JaneDee" and add to "StorageUsers" group

Procedure:

- Go to Settings -> Users
- Switch to tab "Users"
- Click "+ Add User"
- Fill in user information and click "Create User"

  |  |
  | --- |
  | [Add new user group](https://xormon.com/pics/user-add-1.png) |
  | [Fill in grooup information](https://xormon.com/pics/user-add-2.png) |
- Go to newly created user
- Select "StorageUsers" and click the right arrow to assign selected group(s) to the user

  |  |
  | --- |
  | [Add new user group](https://xormon.com/pics/user-add-3.png) |
- Sign in as the new user and observe the limited access to monitored devices and application settings in the user interface

##### Read-only user

Create read-only user "JohnDoe"

Procedure:

- Go to Settings -> Users
- Switch to tab "Users"
- Click "+ Add User"
- Fill in user information
- Click "Read-only" checkbox
- Click "Create User"

  |  |
  | --- |
  | [Add new user group](https://xormon.com/pics/user-add-4.png) |
- Add user to a group
- Sign in as the new user and observe user the limitations in the user interface.
  More information in [Group sharing](https://xormon.com/users.php#group_sharing)

## Group sharing

### Group sharing

Some tools in XorMon support sharing within a user group.
Users can decide whether they want to use a tool privately or share it with a group of users.

Private tools are only available to the user who created them.
Shared tools are available to all users in the group.
Users in the group can use, edit, and delete tools.

For example:
User Jane Dee, who is part of the StorageUsers group, creates a report called "DB volumes performance overview."
She decides to share the report with the group.
All members of the StorageUsers group will see the report in the report list and can run and edit it.
If any user deletes the report, it will be deleted for all users in the group.

##### Tools supporting group sharing

- Dashboards
- Custom groups
- Storage groups
- Alerts - Performance, Anomaly, Ping
- Reporter
- Email groups
- Change Tracker filters

##### Read-only users

Read-only users have limited access to XorMon tools.
They can only view other content created by regular users and shared with them within the group.

The only exception is **dashboards**.
Users with read-only rights can create personal dashboards and place charts of their choice on them.

### Group sharing how-to

All examples assume that there are two users, JaneDee and JohnDoe, members of the StorageUsers group.

- [Shared dashboard](https://xormon.com/users.php#shared_dashboard)
- [Shared custom group](https://xormon.com/users.php#shared_cg)
- [Shared storage group](https://xormon.com/users.php#shared_sg)
- [Shared e-mail group](https://xormon.com/users.php#shared_email)
- [Shared alert](https://xormon.com/users.php#shared_alert)
- [Shared report](https://xormon.com/users.php#shared_report)

##### Shared dashboard

Place a graph on a dashboard shared within the user group.

Procedure:

- Sign in as JaneDee
- Select a graph to share
- Click the star to add the graph to a dashboard
- Select a group dashboard

  |  |
  | --- |
  | [Add graph to group dashboard](https://xormon.com/pics/shared-dashboard-1.png) |
- Sign in as JohnDoe and find the the graph in shared dashboards

  |  |
  | --- |
  | [View group dashboard](https://xormon.com/pics/shared-dashboard-2.png) |

##### Shared custom group

Create a new custom group and share it within the group.

Procedure:

- Sign in as JaneDee
- Navigate to Settings -> Custom Group -> Storage
- Click "Add Custom Group"

  |  |
  | --- |
  | [Create new Custom Group](https://xormon.com/pics/shared-cg-1.png) |
- Fill out the form and select a group to share with

  |  |
  | --- |
  | [Share Custom group](https://xormon.com/pics/shared-cg-2.png) |
- Save custom group
- Log in as JohnDoe and see that you have access to the custom group

##### Shared storage group

Create a new storage group and share it within the group.

Procedure:

- Sign in as JohnDoe
- Navigate to Settings -> Grouping -> Storage
- Click "Add Group"

  |  |
  | --- |
  | [Create new Storage group](https://xormon.com/pics/shared-sg-1.png) |
- Fill out the form and select a group to share with

  |  |
  | --- |
  | [Share Storage group](https://xormon.com/pics/shared-sg-2.png) |
- Log in as JaneDee and see that you have access to the custom group

  |  |
  | --- |
  | [View shared Storage group](https://xormon.com/pics/shared-sg-3.png) |

##### Shared e-mail group

Email groups are used to send messages, such as reports or alerts to users.
For shared tools, it is advisable to use shared email groups so that all users can manage the tool settings.

Create a shared email group.

Procedure:

- Sign in as JaneDee
- Navigate to Settings -> Alerting -> Email
- Click "New Email Group"

  |  |
  | --- |
  | [Create new e-mail group](https://xormon.com/pics/shared-email-1.png) |
- Fill out the form and select a group to share with

  |  |
  | --- |
  | [Share email group](https://xormon.com/pics/shared-email-2.png) |
- Log in as JohnDoe and see that you have access to the email group and can edit it

##### Shared alert

Create new alert and share it with the group
Use the shared email group from the previous example as the target for alert messages.

Procedure:

- Sign in as JohnDoe
- Navigate to Settings -> Alerting -> Alert -> Performance
- Click "New Alert Group"

  |  |
  | --- |
  | [Create new performance alert](https://xormon.com/pics/shared-alert-1.png) |
- Fill out the form and select a group to share with

  |  |
  | --- |
  | [Share alert with group](https://xormon.com/pics/shared-alert-2.png) |
- Select the email group from previous example as the target for the new alert

  |  |
  | --- |
  | [Use shared email group](https://xormon.com/pics/shared-alert-3.png) |
- Save alert group
- Log in as JaneDee and see that you have access to the alert and can modify it

##### Shared report

Create a new report and share it within the group.

Procedure:

- Sign in as JaneDee
- Navigate to Settings -> Reporter -> Reports
- Click "Create New Report"

  |  |
  | --- |
  | [Create new Report](https://xormon.com/pics/shared-report-1.png) |
- Fill out the form and select a group to share with

  |  |
  | --- |
  | [Share Report](https://xormon.com/pics/shared-report-2.png) |
- Click "Create"
- Log in as JohnDoe and see that you have access to the report

  |  |
  | --- |
  | [View shared report](https://xormon.com/pics/shared-report-3.png) |

## User locking

### User locking

Users will be locked after 10 unsucessfull attempts.

**Unlock:**

- CLI (under xormon user)

  ```
  su - xormon
  cd /home/xormon/xormon-ng
  ./xormon.sh unlock <user name>
  ```
- Application UI

  |  |
  | --- |
  | [Unlock user](https://xormon.com/pics/user-locking-1.png) |

Number of failed attempts can be changed globaly

|  |
| --- |
| [Configure number of login attempts before locking](https://xormon.com/pics/user-locking-2.png) |

## Password policy

### Password policy

The XorMon administrator can set a global policy for user passwords.

|  |
| --- |
| [Password policy settings](https://xormon.com/pics/password-policy-1.png) |

## AD / LDAP

### AD / LDAP

XorMon natively supports AD and LDAP authorisation.

Navigate to UI -> Settings -> Users -> LDAP

Click "Add Configuration" button and name the new configuration.
Multiple configurations can be in use with precedence from left to right.
Login service first tries to authenticate user against local account in XorMon.
If not successful, it continues with LDAP configurations when enabled.

|  |
| --- |
| [LDAP configuration](https://xormon.com/pics/ldap-config-1.png) |

##### Directory Server

Enter LDAP URI with correct matching of protocol scheme and port number: e.g.
**ldaps://** for 636 (default if no port specified) or 3269 (preferred)
**ldap://** for 389 (default if no port specified) or 3268 (preferred).

##### Attributes

- Enter **Base DN** for all LDAP operations (e.g. dc=xorux,dc=local).
- Optionally enter Group Base to restrict group listing to only this subtree.
- Optionally enter User Base to restrict access to users only in this subtree.
- Optionally enter Required user group to allow login only to accounts with assigned group specified by this full DN.
- Optionally enter Readonly user group.
  Users from this LDAP group will have a read-only attribute set in XorMon.
- Specify **User ObjectClass** value identifying user objects (e.g. user).
- Specify **User Filter Attribute** name corresponding to login username (e.g. `userPrincipalName` for usernames like user@ad.xorux.com or
  `sAMAccountName` for Windows NT 4.0 logon names like ad\user)
- Specify **Group ObjectClass** value identifying group objects (e.g. group)
- Set **Group Filter Attribute** to specify how to check user group membership
  - select **Group** and provide group's object attribute name for assigned users e.g. member
    - for nested AD groups add extended match operator to the filter attribute e.g. member:1.2.840.113556.1.4.1941:
  - or select **User** and provide user's object attribute name for assigned groups e.g. memberOf
    - user's attribute to match group membership e.g. dn or uid
    - filter will then match groups with e.g. member=dn
- **Username prefix/postfix** allows you to skip domain part of username in login fields.

UserPrincipalName can be found from sAMAccountName logon name by:

```
ldapsearch -LLL -H ldap://your.ad.hostname -D 'yourdomain\yourusername' -W -x -b 'dc=your,dc=ad,dc=base' '(&(objectClass=user)(sAMAccountName=yourusername))' userPrincipalName
```

If command is not found then install openldap-clients as root

##### Group Mapping and ACL

You can create user groups, assign ACLs, and map LDAP groups to XorMon gropus.
This way, you can set access rights for LDAP users.

- Navigate to Settings -> Users -> Groups
- Select the group you wish to map
- Click "LDAP groups" tab
- Select LDAP group(s) you want to map to the XorMon group
- Filter LDAP groups

  |  |
  | --- |
  | [Filter LDAP groups](https://xormon.com/pics/LDAP-filter-groups.jpg) |
- Save group configuration

  |  |
  | --- |
  | [LDAP group mapping](https://xormon.com/pics/group-mapping-ldap-1.png) |
- Configure ACLs as needed and save changes

  |  |
  | --- |
  | [LDAP group ACL](https://xormon.com/pics/group-mapping-ldap-2.png) |
- Log in as LDAP user and check you have the right access rights

##### Read-only users

Read-only users have limited access to XorMon tools.
They can only view other content created by regular users and shared with them within the group.

To set read-only attribute to LDAP users:

- Create a "read-only" group in your LDAP and assign users to it
- Add your "read-only" LDAP group to "Readonly user group" field in XorMon LDAP configuration.

  |  |
  | --- |
  | [Read-only LDAP group](https://xormon.com/pics/ldap-config-2.png) |

All users assigned to the "read-only" LDAP group will have a read-only attribute set in XorMon.

## SSO

### Single Sign On

**Tested/supported SSOs**

- Keycloak
- Okta
- Authentik
- PingID
- MS Entra

|  |
| --- |
| [SSO configuration](https://xormon.com/pics/sso-config-1.png) |

**Parameters**

- Server:
  Enter the base URL of your OpenID Connect Identity Access Manager (IAM).
  This is usually your Keycloak, Okta, or another OIDC IdP server endpoint.
- Client ID:
  The identifier registered with your IdP for XorMon.
  It allows the IdP to recognize XorMon as a valid client.
- Client Secret:
  A secret (password) associated with the Client ID.
- User Info Role Property:
  Defines where in the IdP user claims the role information is located.
  XorMon uses this to assign roles/permissions to authenticated users.
- Readonly role:
  Defines which role is used to assign the read-only attribute.
  Users who have this role assigned will be marked as read-only in XorMon.
- Test:
  After a configuration is saved, the test button will perform OIDC login and display user info.
- Trusted CA (Certificate Authority):
  Allows you to upload intermediate CA certificates.
  This is required if your IAM uses a self-signed or private CA certificate.
- Redirect host:
  The hostname part of redirect URL registered at the Authorization Server.
  Can leave blank if your proxy is configured to preserve host of XorMon external URL.

**Identity and Access Management / Identity Provider configuration**
For SSO to work, the IAM must be configured properly before XorMon can connect:

- In your IdP admin console, register a new OIDC client/application for XorMon
- Provide Redirect URI / Callback URL → this must point back to XorMon
  - https://<xormon-server>/api/oidc/v1/\* if wildcards are allowed
  - Otherwise https://<xormon-server>/api/oidc/v1/roles for test and https://<xormon-server>/api/oidc/v1/login for login
- Ensure the IdP exposes a UserInfo endpoint
- Define which roles or groups will be passed to XorMon in User Info, these will be looked up by above "User Info Role Property" path from JWT

##### Group Mapping and ACL

You can create user groups, assign ACLs, and map SSO roles to XorMon gropus.
This way, you can set access rights for SSO users.

- Navigate to Settings -> Users -> Groups
- Select the group you wish to map
- Click "SSO roles" tab
- Enter the name of the SSO role you want to map to the selected user group
- Click "Add"

  |  |
  | --- |
  | [SSO group mapping](https://xormon.com/pics/group-mapping-sso-1.png) |
- Configure ACLs as needed and save changes

  |  |
  | --- |
  | [SSO group ACL](https://xormon.com/pics/group-mapping-ldap-2.png) |
- Log in using SSO and check you have the right access rights

##### Read-only users

Read-only users have limited access to XorMon tools.
They can only view other content created by regular users and shared with them within the group.

To set read-only attribute to SSO users:

- Create a "read-only" role in your SSO and assign users it to users
- Add your "read-only" SSO role to "Readonly role" field in XorMon SSO configuration.

  |  |
  | --- |
  | [Read-only SSO group](https://xormon.com/pics/sso-config-2.png) |

All users assigned the "read-only" SSO role will have a read-only attribute set in XorMon.
