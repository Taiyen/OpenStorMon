import { Kubernetes } from "./Kubernetes";

export namespace Tanzu {

    export class RootFolder extends Kubernetes.RootFolder {
        hwType = "tanzu";
    }

    export class ClusterFolder extends Kubernetes.ClusterFolder {
        hwType = "tanzu";
    }

    export class GroupFolder extends Kubernetes.GroupFolder {
        hwType = "tanzu";
    }

    export class NodeFolder extends Kubernetes.NodeFolder {
        hwType = "tanzu";
    }

    export class NamespacesFolder extends Kubernetes.NamespacesFolder {
        hwType = "tanzu";
    }

    export class NamespaceFolder extends Kubernetes.NamespaceFolder {
        hwType = "tanzu";
    }

    export class PodFolder extends Kubernetes.PodFolder {
        hwType = "tanzu";
    }

    export class PodsFolder extends Kubernetes.PodsFolder {
        hwType = "tanzu";
    }

    export class DeploymentsFolder extends Kubernetes.DeploymentsFolder {
        hwType = "tanzu";
    }

    export class DeploymentFolder extends Kubernetes.DeploymentFolder {
        hwType = "tanzu";
    }

    export class StatefulsetsFolder extends Kubernetes.StatefulsetsFolder {
        hwType = "tanzu";
    }

    export class StatefulsetFolder extends Kubernetes.StatefulsetFolder {
        hwType = "tanzu";
    }

    export class JobsFolder extends Kubernetes.JobsFolder {
        hwType = "tanzu";
    }

    export class ReplicasetpodsFolder extends Kubernetes.ReplicasetpodsFolder {
        hwType = "tanzu";
    }

    export class CronjobsFolder extends Kubernetes.CronjobsFolder {
        hwType = "tanzu";
    }

    export class CronjobjobsFolder extends Kubernetes.CronjobjobsFolder {
        hwType = "tanzu";
    }

    export class StatefulsetpodsFolder extends Kubernetes.StatefulsetpodsFolder {
        hwType = "tanzu";
    }

    export class JobpodsFolder extends Kubernetes.JobpodsFolder {
        hwType = "tanzu";
    }

    export class ReplicasetsFolder extends Kubernetes.ReplicasetsFolder {
        hwType = "tanzu";
    }

    export class ReplicasetFolder extends Kubernetes.ReplicasetFolder {
        hwType = "tanzu";
    }

    export class DaemonsetsFolder extends Kubernetes.DaemonsetsFolder {
        hwType = "tanzu";
    }

    export class DaemonsetFolder extends Kubernetes.DaemonsetFolder {
        hwType = "tanzu";
    }

    export class DaemonsetpodsFolder extends Kubernetes.DaemonsetpodsFolder {
        hwType = "tanzu";
    }

    export class ConfigurationPage extends Kubernetes.ConfigurationPage {
        hwType = "tanzu";
        rootFolder = RootFolder;
    }

    export class ClustertotalsPage extends Kubernetes.ClustertotalsPage {
        hwType = "tanzu";
        rootFolder = RootFolder;
    }

    export class GrouptotalsPage extends Kubernetes.GrouptotalsPage {
        hwType = "tanzu";
        rootFolder = RootFolder;
    }

    export class NodePage extends Kubernetes.NodePage {
        hwType = "tanzu";
        rootFolder = RootFolder;
    }

    export class NamespacePage extends Kubernetes.NamespacePage {
        hwType = "tanzu";
        rootFolder = RootFolder;
    }

    export class PodPage extends Kubernetes.PodPage {
        hwType = "tanzu";
        rootFolder = RootFolder;
    }

    export class ContainerPage extends Kubernetes.ContainerPage {
        hwType = "tanzu";
        rootFolder = RootFolder;
    }

    export class HeatmapPage extends Kubernetes.HeatmapPage {
        hwType = "tanzu";
        rootFolder = RootFolder;
    }

    export class TopPage extends Kubernetes.TopPage {
        hwType = "tanzu";
        rootFolder = RootFolder;
    }

    export class PodoverviewPage extends Kubernetes.PodoverviewPage {
        hwType = "tanzu";
        rootFolder = RootFolder;
    }

    export class DeploymentPage extends Kubernetes.DeploymentPage {
        hwType = "tanzu";
        subsystem = 'deployment';
        subsystemLabel = 'Deployment';
        withItemId = true;
        childSubsystems = [
            { subsystem: 'replicaset', label: 'Replica Set' },
        ];
        rootFolder = RootFolder;
    }

    export class StatefulsetPage extends Kubernetes.StatefulsetPage {
        hwType = "tanzu";
        subsystem = 'statefulset';
        subsystemLabel = 'Stateful Set';
        withItemId = true;
        childSubsystems = [
            { subsystem: 'pod', label: 'Pod' },
        ];
        rootFolder = RootFolder;
    }

    export class ReplicasetPage extends Kubernetes.ReplicasetPage {
        hwType = "tanzu";
        subsystem = 'replicaset';
        subsystemLabel = 'Replica Set';
        withItemId = true;
        childSubsystems = [
            { subsystem: 'pod', label: 'Pod' },
        ];
        rootFolder = RootFolder;
    }

    export class CronjobPage extends Kubernetes.CronjobPage {
        hwType = "tanzu";
        subsystem = 'cronjob';
        subsystemLabel = 'Cron Job';
        withItemId = true;
        childSubsystems = [
            { subsystem: 'job', label: 'Job' },
        ];
        rootFolder = RootFolder;
    }

    export class JobPage extends Kubernetes.JobPage {
        hwType = "tanzu";
        subsystem = 'job';
        subsystemLabel = 'Job';
        withItemId = true;
        rootFolder = RootFolder;
    }

    export class DaemonsetPage extends Kubernetes.DaemonsetPage {
        hwType = "tanzu";
        subsystem = 'daemonset';
        subsystemLabel = 'Daemon Set';
        withItemId = true;
        rootFolder = RootFolder;
    }

    export class HealthstatusPage extends Kubernetes.HealthstatusPage {
        hwType = "tanzu";
        rootFolder = RootFolder;
    }

    export class TopologyPage extends Kubernetes.TopologyPage {
        hwType = "tanzu";
        rootFolder = RootFolder;
    }
}