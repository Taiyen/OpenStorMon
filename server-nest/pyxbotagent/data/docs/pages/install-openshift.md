---
title: Install OpenShift
source: https://xormon.com/install-openshift.php
fetched: 2026-10-31
category: Install / Getting started
---

# Install OpenShift

OpenShift

#### Prerequisites

- OpenShift cluster with project "xormon" (or any other - need to change namespace in yaml files)
- access to Docker Hub (oficcial docker images are used)
- default StorageClass with autoprovisioning (or specify storage in yaml files)
- OpenShift oc cli tool installed

#### Sample yaml files custopmization

- **Customize [timescaledb.yaml](https://xormon.com/openshift-installation/timescaledb.yaml)**
  - set database password in db-secret - in this example is password "CHANGE\_ME"

    |  |
    | --- |
    | [Openshift XorMon deployment 01](https://xormon.com/pics/OpenShift-monitoring/openshift-xormon-installation-01.jpg) |
  - use specific timescaledb container image version

    |  |
    | --- |
    | [Openshift XorMon deployment 02](https://xormon.com/pics/OpenShift-monitoring/openshift-xormon-installation-02.jpg) |
  - timescaledb parameters can be tuned in args section

    |  |
    | --- |
    | [Openshift XorMon deployment 03](https://xormon.com/pics/OpenShift-monitoring/openshift-xormon-installation-03.jpg) |
  - modify storage requirements

    |  |
    | --- |
    | [Openshift XorMon deployment 04](https://xormon.com/pics/OpenShift-monitoring/openshift-xormon-installation-04.jpg) |
- **Customize [xormon.yaml](https://xormon.com/openshift-installation/xormon.yaml)**
  - modify xormon secret - password must be the same as the previously configured

    |  |
    | --- |
    | [Openshift XorMon deployment 05](https://xormon.com/pics/OpenShift-monitoring/openshift-xormon-installation-05.jpg) |
  - customize storage, if needed

    |  |
    | --- |
    | [Openshift XorMon deployment 06](https://xormon.com/pics/OpenShift-monitoring/openshift-xormon-installation-06.jpg) |
  - customize container image versin

    |  |
    | --- |
    | [Openshift XorMon deployment 07](https://xormon.com/pics/OpenShift-monitoring/openshift-xormon-installation-07.jpg) |
  - customize route with hostname or use default

    |  |
    | --- |
    | [Openshift XorMon deployment 08](https://xormon.com/pics/OpenShift-monitoring/openshift-xormon-installation-08.jpg) |

#### Deployment

- Once the customization is completed, login to cluster with oc cli command. You can find oc login command in user menu:

  |  |
  | --- |
  | [Openshift XorMon deployment 09](https://xormon.com/pics/OpenShift-monitoring/openshift-xormon-installation-09.jpg) |
- Deploy timescale db and customize ServiceAccount rights:

  ```
  # deploy DB
  $ oc apply -f timescaledb.yaml
    secret/db-secret created
    serviceaccount/timescaledb created
    statefulset.apps/timescaledb created
    service/timescaledb created

  # rights to serviceaccount
  $ oc adm policy add-scc-to-user anyuid -z timescaledb -n xormon
    clusterrole.rbac.authorization.k8s.io/system:openshift:scc:anyuid added: "timescaledb"
  ```
- Wait some time for database pod starts, you can check in web UI or using cli

  ```
  $ oc get pod -n xormon
   NAME            READY   STATUS    RESTARTS   AGE
   timescaledb-0   1/1     Running   0          110s
  ```
- After database is succesfully started, deploy xormon application.

  ```
  # deploy xormon
  $ oc apply -f xormon.yaml
    configmap/xormon-config created
    secret/xormon-secret created
    serviceaccount/xormon created
    persistentvolumeclaim/xormon-data created
    deployment.apps/xormon created
    service/xormon created
    service/xormon-agent created
    route.route.openshift.io/xormon created

  # rights to serviceaccount
  $ oc adm policy add-scc-to-user anyuid -z xormon -n xormon
    clusterrole.rbac.authorization.k8s.io/system:openshift:scc:anyuid added: "xormon"

  # check
  $ oc get pod -n xormon
    NAME                      READY   STATUS    RESTARTS   AGE
    timescaledb-0             1/1     Running   0          5m5s
    xormon-7b8f97674d-qrwfx   1/1     Running   0          2m8s
  ```
- Wait for xormon application pod starts, it may take longer time.
  Wait about 5-10 minutes after pod is started and check if xormon is accessible.
  This yaml file creates route with default cluster apps domain (can be changed).

  |  |
  | --- |
  | [Openshift XorMon deployment 10](https://xormon.com/pics/OpenShift-monitoring/openshift-xormon-installation-10.jpg) |
- Valid and trusted certificates can be uploaded in application settings.
