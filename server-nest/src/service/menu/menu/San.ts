import { BOX_TYPE, CHART_TYPE, TEXT_STYLE_CLASS } from '@const/pageResponse.constants';
import { UNIT } from '@const/subsystemMetricsResponse.constants';
import { MenuFolder, MenuItem, MenuLink, Newable } from '@dto/menuResponse.dto';
import { GraphTableProperty, HeatmapBox, HtmlTextBox, MenuFormPageItem, Page, PortHealthStatusBox, PortHealthStatusHwType, PortHealthStatusLegend, PortHealthStatusPort, Tab, TextBox, TopologyBox, TopologyItem, TopologyRequestBox, TopologyRequestItem, TopologyType } from '@dto/pageResponse.dto';
import { getDataSource } from '@xormon/config/dataSource';
import { ObjectItem } from '@entity/objectItem.entity';
import { San } from '@xormon/service/metrics/Classes';
import { HwTypeKey } from '@const/hwTypeKey.constants';
import { Tape as TapeConfig } from '@xormon/service/metrics/class/Tape';

import { In, Like } from 'typeorm';
import { HeatmapSan } from './Heatmap';
import { URL } from './URL';
import { Request } from 'express';
import { GraphBuilder } from './GraphBuilder';
import { ACLCheck } from '@xormon/service/acl/ACLCheck';
import type { HasPerformanceIngredients } from '../MenuHandler';
import { HealthStatus } from './HealthStatus';
import { ConfigurationTable } from './ConfigurationTable';
import { Color } from '@const/color.constants';
import { MetricsWrapper } from '@xormon/service/metrics/MetricsWrapper';
import { License } from '@xormon/config/License';
import { MicroserviceVariables } from '@entity/microserviceVariables.entity';
import { Status } from '@entity/healthStatus.entity';
import { SanPortAlertMode } from '@dto/settings.dto';
import { getGroupFoldersMenu, StorUniversalGroupAbstractFolder, UniversalGroupAbstractPage, UniversalGroupStorAbstractPage } from './AbstractMenu';
import { Topology } from './Topology';
import { ItemSingleProperty } from '@xormon/service/configuration/ItemPropertiesWrapper';
import { NotFoundException } from '@nestjs/common';
import { ClassKey } from '@const/class.constants';
import { ServerGroup } from '@entity/serverGroup.entity';
import { ServerGroupItems } from '@entity/serverGroupItems.entity';
import { User } from '@xormon/service/users/User';
import { Summary } from './Summary';
import { generateHistoricalReportPage } from '@xormon/service/reporter/Reporter';
import { CustomTop } from "./CustomTop";
import { HealthStatusTimeLineTabFactory } from "./HealthStatusTimelineBuilder";
import { TabFactory } from "./TabFactory";

const cpu_mem_help = {
  url: "https://xormon.com/SAN-CPU-Memory.php",
  text: "How it works?",
};

const hsColors = {
  ['yellow']: 'yellow',
  ['green']: 'green',
  ['red']: 'red',
  ['gray']: 'gray'
};

export const SAN_PORT_COLOR_MAPPING = {
  ['inSync']: hsColors.green,
  ['validating']: hsColors.green,
  ['online']: hsColors.green,
  ['up']: hsColors.green,
  ['none']: hsColors.green,
  ['noLight']: hsColors.yellow,
  ['noSync']: hsColors.yellow,
  ['lockRef']: hsColors.yellow,
  ['offline']: hsColors.yellow,
  ['down']: hsColors.yellow,
  ['testing']: hsColors.yellow,
  ['linkFailure']: hsColors.yellow,
  ['laserFault']: hsColors.red,
  ['portFault']: hsColors.red,
  ['diagFault']: hsColors.red,
  ['invalidModule']: hsColors.red,
  ['faulty']: hsColors.red,
  ['lowerLayerDown']: hsColors.red,
  ['noCard']: hsColors.gray,
  ['noTransceiver']: hsColors.gray,
  ['noSigDet']: hsColors.gray,
  ['unknown']: hsColors.gray,
  ['notPresent']: hsColors.gray,
  ['fcotNotPresent']: hsColors.gray,
  //SANnav
  ['In_Sync']: hsColors.green,
  ['Online']: hsColors.green,
  ['Mod_Val']: hsColors.green,
  ['No_Card']: hsColors.gray,
  ['No_Module']: hsColors.gray,
  ['No_SigDet']: hsColors.gray,
  ['No_Light']: hsColors.yellow,
  ['No_Sync']: hsColors.yellow,
  ['Lock_Ref']: hsColors.yellow,
  ['Offline']: hsColors.yellow,
  ['Disabled']: hsColors.yellow,
  ['Testing']: hsColors.yellow,
  ['Transient']: hsColors.yellow,
  ['Faulty']: hsColors.red,
  ['Laser_Flt']: hsColors.red,
  ['Port_Flt']: hsColors.red,
  ['Hard_Flt']: hsColors.red,
  ['Mod_Inv']: hsColors.red,
  ['Mod_Uns']: hsColors.red,
  //sanbrcdrestapi
  // operational
  //['Online']: hsColors.green,
  ['Undefined']: hsColors.gray,
  //['Offline']: hsColors.yellow,
  //['Testing']: hsColors.yellow,
  //['Faulty']: hsColors.red,
  // physical
  //['online']: hsColors.green,
  ['e_port']: hsColors.green,
  ['f_port']: hsColors.green,
  ['in_sync']: hsColors.green,
  ['mod_val']: hsColors.green,
  //['unknown']: hsColors.gray,
  ['no_port']: hsColors.gray,
  ['no_module']: hsColors.gray,
  ['no_sigdet']: hsColors.gray,
  //['offline']: hsColors.yellow,
  //['testing']: hsColors.yellow,
  ['segmented']: hsColors.yellow,
  ['no_light']: hsColors.yellow,
  ['no_sync']: hsColors.yellow,
  ['lock_ref']: hsColors.yellow,
  //['faulty']: hsColors.red,
  ['laser_flt']: hsColors.red,
  ['port_flt']: hsColors.red,
  ['hard_flt']: hsColors.red,
  ['diag_flt']: hsColors.red,
  ['mod_inv']: hsColors.red,
  ['mod_flt']: hsColors.red,
  ['mod_uns']: hsColors.red,
};

export const SAN_PORT_OPERATIONAL_STATUS_REASON = [
  { label: "adminDown", color: hsColors.yellow },
  { label: "adminStateConfigChange", color: hsColors.yellow },
  { label: "authzPending", color: hsColors.yellow },
  { label: "badFramesRcvdFromLink", color: hsColors.yellow },
  { label: "bitErrRTThresExceeded", color: hsColors.red },
  { label: "bundleMisCfg", color: hsColors.yellow },
  { label: "bundleStandby", color: hsColors.yellow },
  { label: "cdpInfoUnavailable", color: hsColors.yellow },
  { label: "cellularModemUnattached", color: hsColors.yellow },
  { label: "channelAdminDown", color: hsColors.yellow },
  { label: "channelConfigurationInProgress", color: hsColors.yellow },
  { label: "channelErrDisabled", color: hsColors.yellow },
  { label: "channelOperSuspended", color: hsColors.yellow },
  { label: "corePortMct", color: hsColors.yellow },
  { label: "dcxCompatMismatch", color: hsColors.yellow },
  { label: "dcxHundredPdusRcvdNoAck", color: hsColors.yellow },
  { label: "dcxMultipleMsapIds", color: hsColors.yellow },
  { label: "deniedDueToPortBinding", color: hsColors.yellow },
  { label: "domainAddrAssignFailureIsolation", color: hsColors.yellow },
  { label: "domainIdConfigMismatch", color: hsColors.yellow },
  { label: "domainIdsInvalid", color: hsColors.yellow },
  { label: "domainInvalidRCFReceived", color: hsColors.yellow },
  { label: "domainManagerDisabled", color: hsColors.yellow },
  { label: "domainMaxReTxFailure", color: hsColors.yellow },
  { label: "domainNotAllowedIsolated", color: hsColors.yellow },
  { label: "domainOther", color: hsColors.yellow },
  { label: "domainOtherSideEportIsolation", color: hsColors.yellow },
  { label: "domainOverlapIsolation", color: hsColors.yellow },
  { label: "dot1xSecViolationErrDisabled", color: hsColors.yellow },
  { label: "dupTunnelConfigDetected", color: hsColors.yellow },
  { label: "ePortProhibited", color: hsColors.red },
  { label: "ecSuspendedLoop", color: hsColors.yellow },
  { label: "elpFailureAllZeroPeerWWNRcvd", color: hsColors.yellow },
  { label: "elpFailureClassFParamErr", color: hsColors.yellow },
  { label: "elpFailureClassNParamErr", color: hsColors.yellow },
  { label: "elpFailureInvalidFlowCTLParam", color: hsColors.yellow },
  { label: "elpFailureInvalidPayloadSize", color: hsColors.yellow },
  { label: "elpFailureInvalidPortName", color: hsColors.yellow },
  { label: "elpFailureInvalidSwitchName", color: hsColors.yellow },
  { label: "elpFailureInvalidTxBBCredit", color: hsColors.yellow },
  { label: "elpFailureIsolation", color: hsColors.yellow },
  { label: "elpFailureLoopbackDetected", color: hsColors.yellow },
  { label: "elpFailureRatovEdtovMismatch", color: hsColors.yellow },
  { label: "elpFailureRevMismatch", color: hsColors.yellow },
  { label: "elpFailureUnknownFlowCTLCode", color: hsColors.yellow },
  { label: "emptyEchoUDLD", color: hsColors.yellow },
  { label: "enmLoopDetected", color: hsColors.yellow },
  { label: "enmPinFailLinkDown", color: hsColors.yellow },
  { label: "enmSatIncompatibleUplink", color: hsColors.yellow },
  { label: "eppFailure", color: hsColors.yellow },
  { label: "errDisableHandShkFailure", color: hsColors.yellow },
  { label: "errDisabledBPDUGuard", color: hsColors.yellow },
  { label: "errDisabledIpConflict", color: hsColors.yellow },
  { label: "errDisabledLacpMiscfg", color: hsColors.yellow },
  { label: "errorDisabled", color: hsColors.yellow },
  { label: "errorDisabledReInitLimitReached", color: hsColors.yellow },
  { label: "escFailureIsolation", color: hsColors.yellow },
  { label: "ethIntfInvalidBinding", color: hsColors.yellow },
  { label: "ethIntfNotLicensed", color: hsColors.gray },
  { label: "ethL2VlanDown", color: hsColors.yellow },
  { label: "externallyDisabled", color: hsColors.yellow },
  { label: "fabricBindingDBMismatch", color: hsColors.yellow },
  { label: "fabricBindingDomainInvalid", color: hsColors.yellow },
  { label: "fabricBindingNoRspFromPeer", color: hsColors.yellow },
  { label: "fabricBindingSWWNNotFound", color: hsColors.yellow },
  { label: "fabricNameInvalid", color: hsColors.yellow },
  { label: "fcRedirectIsolation", color: hsColors.yellow },
  { label: "fcidAllocationFailed", color: hsColors.yellow },
  { label: "fcipPortAdminCfgChange", color: hsColors.gray },
  { label: "fcipPortKeepAliveTimerExpire", color: hsColors.yellow },
  { label: "fcipPortMaxReTx", color: hsColors.yellow },
  { label: "fcipPortPersistTimerExpire", color: hsColors.yellow },
  { label: "fcipPortSrcAdminDown", color: hsColors.gray },
  { label: "fcipPortSrcLinkDown", color: hsColors.red },
  { label: "fcipSrcModuleNotOnline", color: hsColors.gray },
  { label: "fcipSrcPortRemoved", color: hsColors.gray },
  { label: "fcotChksumErr", color: hsColors.red },
  { label: "fcotClkRateMismatch", color: hsColors.yellow },
  { label: "fcotNotPresent", color: hsColors.gray },
  { label: "fcotValidationFailedAtDriver", color: hsColors.yellow },
  { label: "fcotVendorNotSupported", color: hsColors.gray },
  { label: "fcspAuthenfailure", color: hsColors.red },
  { label: "fexSfpInvalid", color: hsColors.yellow },
  { label: "ficonBeingEnabled", color: hsColors.yellow },
  { label: "ficonDupPortNum", color: hsColors.yellow },
  { label: "ficonInorderNotActive", color: hsColors.yellow },
  { label: "ficonInvalidPortNum", color: hsColors.yellow },
  { label: "ficonNoPortSwapLogicalPort", color: hsColors.yellow },
  { label: "ficonNoPortnumber", color: hsColors.yellow },
  { label: "ficonNotEnabled", color: hsColors.yellow },
  { label: "ficonVsanDown", color: hsColors.yellow },
  { label: "firstPortNotUp", color: hsColors.yellow },
  { label: "firstPortUpAsEport", color: hsColors.yellow },
  { label: "flowControlMismatch", color: hsColors.yellow },
  { label: "hotStdbyInBundle", color: hsColors.yellow },
  { label: "hwFailure", color: hsColors.red },
  { label: "hwProgrammingFailed", color: hsColors.yellow },
  { label: "ifSifLimitExceeded", color: hsColors.yellow },
  { label: "inactiveM1PortFpathActiveVlan", color: hsColors.yellow },
  { label: "incomAdminRxBBCreditPerBuf", color: hsColors.yellow },
  { label: "incompatibleAdminMode", color: hsColors.yellow },
  { label: "incompatibleAdminRxBBCredit", color: hsColors.yellow },
  { label: "incompatibleAdminRxBufferSize", color: hsColors.yellow },
  { label: "incompatibleAdminSpeed", color: hsColors.yellow },
  { label: "incompleteConfig", color: hsColors.yellow },
  { label: "incompleteTunnelCfg", color: hsColors.yellow },
  { label: "initializing", color: hsColors.yellow },
  { label: "interfaceRemoved", color: hsColors.gray },
  { label: "invalidAttachment", color: hsColors.yellow },
  { label: "invalidConfig", color: hsColors.yellow },
  { label: "invalidEncapsulation", color: hsColors.yellow },
  { label: "invalidFabricBindExh", color: hsColors.yellow },
  { label: "invalidOtherSidePrincEFPReqRecd", color: hsColors.yellow },
  { label: "invalidSatFabricIf", color: hsColors.yellow },
  { label: "ipQosDcbxpCompatFailure", color: hsColors.yellow },
  { label: "ipQosMgrPolicyAppFailure", color: hsColors.yellow },
  { label: "ipSecHndshkInProgress", color: hsColors.yellow },
  { label: "isolateBundleLimitExceeded", color: hsColors.yellow },
  { label: "isolatedBundle", color: hsColors.yellow },
  { label: "l3NotReady", color: hsColors.yellow },
  { label: "linkFailCreditLoss", color: hsColors.red },
  { label: "linkFailCreditLossB2B", color: hsColors.red },
  { label: "linkFailDebounceTimeout", color: hsColors.red },
  { label: "linkFailLIPF8Rcvd", color: hsColors.red },
  { label: "linkFailLIPRcvdB2B", color: hsColors.red },
  { label: "linkFailLRRcvdB2B", color: hsColors.red },
  { label: "linkFailLineCardPortShutdown", color: hsColors.red },
  { label: "linkFailLinkReset", color: hsColors.red },
  { label: "linkFailLossOfSignal", color: hsColors.red },
  { label: "linkFailLossOfSync", color: hsColors.red },
  { label: "linkFailNOSRcvd", color: hsColors.red },
  { label: "linkFailOLSRcvd", color: hsColors.red },
  { label: "linkFailOPNYRETB2B", color: hsColors.red },
  { label: "linkFailOPNYTMOB2B", color: hsColors.red },
  { label: "linkFailPortInitFail", color: hsColors.red },
  { label: "linkFailPortUnusable", color: hsColors.red },
  { label: "linkFailRxQOverFlow", color: hsColors.red },
  { label: "linkFailTooManyINTR", color: hsColors.red },
  { label: "linkFailure", color: hsColors.yellow },
  { label: "localRcf", color: hsColors.yellow },
  { label: "loopbackDiagFailure", color: hsColors.red },
  { label: "loopbackIsolation", color: hsColors.yellow },
  { label: "lstGrpUplinkDown", color: hsColors.yellow },
  { label: "modemLineDeasserted", color: hsColors.yellow },
  { label: "moduleOffline", color: hsColors.gray },
  { label: "moduleRemoved", color: hsColors.gray },
  { label: "neighborMismatchUDLD", color: hsColors.yellow },
  { label: "noCommonVsanIsolation", color: hsColors.yellow },
  { label: "noFcoe", color: hsColors.yellow },
  { label: "noRemoteChassis", color: hsColors.yellow },
  { label: "nonCiscoHbaVfTag", color: hsColors.yellow },
  { label: "nonCorePortMct", color: hsColors.yellow },
  { label: "nonExistentVlan", color: hsColors.yellow },
  { label: "nonParticipating", color: hsColors.yellow },
  { label: "nonStickyExternallyDisabled", color: hsColors.yellow },
  { label: "none", color: hsColors.green },
  { label: "npivNotEnabledInUpstream", color: hsColors.yellow },
  { label: "offline", color: hsColors.red },
  { label: "ohmsExtLBTest", color: hsColors.yellow },
  { label: "other", color: hsColors.gray },
  { label: "outOfGlblRxBuffers", color: hsColors.yellow },
  { label: "outOfService", color: hsColors.yellow },
  { label: "parentDown", color: hsColors.yellow },
  { label: "parentPortDown", color: hsColors.yellow },
  { label: "pauseRateLimitErrDisabled", color: hsColors.yellow },
  { label: "peerFCIPPortClosedConnection", color: hsColors.yellow },
  { label: "peerFCIPPortResetConnection", color: hsColors.yellow },
  { label: "peerNotSupportBundle", color: hsColors.yellow },
  { label: "phyIntfDown", color: hsColors.red },
  { label: "pmonFailure", color: hsColors.yellow },
  { label: "portActLicenseNotAvailable", color: hsColors.yellow },
  { label: "portAuthFailed", color: hsColors.yellow },
  { label: "portBindFailure", color: hsColors.yellow },
  { label: "portBlocked", color: hsColors.yellow },
  { label: "portBringupIsolation", color: hsColors.yellow },
  { label: "portCapabilitiesUnknown", color: hsColors.yellow },
  { label: "portChannelMembersDown", color: hsColors.yellow },
  { label: "portConnectorTypeErr", color: hsColors.yellow },
  { label: "portDisabled", color: hsColors.gray },
  { label: "portFabricBindFailure", color: hsColors.yellow },
  { label: "portGracefulShutdown", color: hsColors.gray },
  { label: "portGuardBitErrRate", color: hsColors.red },
  { label: "portGuardCreditLoss", color: hsColors.red },
  { label: "portGuardLinkReset", color: hsColors.red },
  { label: "portGuardSigLoss", color: hsColors.red },
  { label: "portGuardSyncLoss", color: hsColors.red },
  { label: "portGuardTrustSecViolation", color: hsColors.yellow },
  { label: "portVsanMismatchIsolation", color: hsColors.yellow },
  { label: "pppAuthFailed", color: hsColors.yellow },
  { label: "pppPeerNotResponding", color: hsColors.yellow },
  { label: "preferredPathIsolation", color: hsColors.yellow },
  { label: "primaryVLANDown", color: hsColors.yellow },
  { label: "profileNotFound", color: hsColors.yellow },
  { label: "protoPortSuspend", color: hsColors.yellow },
  { label: "pvlanNativeVlanErr", color: hsColors.yellow },
  { label: "rcfInProgress", color: hsColors.yellow },
  { label: "remotePortInL2vpnDown", color: hsColors.yellow },
  { label: "routerMacFailure", color: hsColors.yellow },
  { label: "satFabricIfDown", color: hsColors.yellow },
  { label: "satIncompatTopo", color: hsColors.yellow },
  { label: "satNotConfigured", color: hsColors.yellow },
  { label: "sdmIsolation", color: hsColors.yellow },
  { label: "sdpTimeout", color: hsColors.yellow },
  { label: "setPortStateFailed", color: hsColors.yellow },
  { label: "sfpAbsent", color: hsColors.gray },
  { label: "sfpEthCompliantErr", color: hsColors.yellow },
  { label: "sfpFcCompliantErr", color: hsColors.red },
  { label: "sfpInvalid", color: hsColors.yellow },
  { label: "sfpReadError", color: hsColors.yellow },
  { label: "sfpSpeedMismatch", color: hsColors.yellow },
  { label: "sifAdminDown", color: hsColors.gray },
  { label: "sifHoldDown", color: hsColors.yellow },
  { label: "sifNotBound", color: hsColors.yellow },
  { label: "speedMismatch", color: hsColors.yellow },
  { label: "srcPortNotBound", color: hsColors.yellow },
  { label: "stickyDnLinkFailure", color: hsColors.yellow },
  { label: "stickyDownOnLinkFailure", color: hsColors.yellow },
  { label: "stpInconsVpcPeerDisabled", color: hsColors.yellow },
  { label: "stpNotFwdingInFcoeMappedVlan", color: hsColors.yellow },
  { label: "subGroupIdNotAssigned", color: hsColors.yellow },
  { label: "suspendByMtu", color: hsColors.yellow },
  { label: "suspendedByMode", color: hsColors.yellow },
  { label: "suspendedBySpeed", color: hsColors.yellow },
  { label: "suspendedByVpc", color: hsColors.yellow },
  { label: "suspendedByWWN", color: hsColors.yellow },
  { label: "suspendedDueToMinLinks", color: hsColors.yellow },
  { label: "suspendedDueToNoLacpPdus", color: hsColors.yellow },
  { label: "swFailure", color: hsColors.red },
  { label: "tooManyInvalidFLOGIs", color: hsColors.yellow },
  { label: "tooManyLinkFlapsErr", color: hsColors.yellow },
  { label: "tovMismatch", color: hsColors.yellow },
  { label: "trackedPortDown", color: hsColors.yellow },
  { label: "trunkNotFullyActive", color: hsColors.yellow },
  { label: "tunnelDstNotConfigured", color: hsColors.yellow },
  { label: "tunnelDstUnreachable", color: hsColors.yellow },
  { label: "tunnelModeNotConfigured", color: hsColors.yellow },
  { label: "tunnelSrcDown", color: hsColors.yellow },
  { label: "tunnelSrcNotConfigured", color: hsColors.yellow },
  { label: "tunnelUnableToResolveDstIP", color: hsColors.yellow },
  { label: "tunnelUnableToResolveSrcIP", color: hsColors.yellow },
  { label: "tunnelVrfDown", color: hsColors.yellow },
  { label: "twoSwitchesWithSameWWN", color: hsColors.yellow },
  { label: "txRxLoopUDLD", color: hsColors.yellow },
  { label: "udldAggModeLinkFailure", color: hsColors.yellow },
  { label: "unavailableNPVPrefUpstreamPort", color: hsColors.yellow },
  { label: "unavailableNPVUpstreamPort", color: hsColors.yellow },
  { label: "unidirectionalUDLD", color: hsColors.yellow },
  { label: "unsupportedTransceiver", color: hsColors.yellow },
  { label: "unsupportedTransceiverMd5DigestNotSame", color: hsColors.yellow },
  { label: "upgradeInProgress", color: hsColors.yellow },
  { label: "vdcMode", color: hsColors.yellow },
  { label: "vemUnlicensed", color: hsColors.yellow },
  { label: "vfTaggingCapErr", color: hsColors.yellow },
  { label: "vfcBindingInvalid", color: hsColors.yellow },
  { label: "vicDisableReceived", color: hsColors.yellow },
  { label: "vicEnableNotReceived", color: hsColors.yellow },
  { label: "virtualIvrDomainOverlapIsolation", color: hsColors.yellow },
  { label: "vlanAllowedList", color: hsColors.yellow },
  { label: "vlanAllowedListAdd", color: hsColors.yellow },
  { label: "vlanAllowedListOverride", color: hsColors.yellow },
  { label: "vlanAllowedRemove", color: hsColors.yellow },
  { label: "vlanCfgDelete", color: hsColors.yellow },
  { label: "vlanCfgStateChange", color: hsColors.yellow },
  { label: "vlanDown", color: hsColors.yellow },
  { label: "vlanInvalidType", color: hsColors.yellow },
  { label: "vlanNotFcoeEnabled", color: hsColors.yellow },
  { label: "vlanVsanMappingNotEnabled", color: hsColors.yellow },
  { label: "vpcCfgInProgress", color: hsColors.yellow },
  { label: "vpcNoRspFromPeer", color: hsColors.yellow },
  { label: "vpcPeerLinkDown", color: hsColors.yellow },
  { label: "vpcPeerUpgrade", color: hsColors.yellow },
  { label: "vrfForwardReferencing", color: hsColors.yellow },
  { label: "vrfMismatch", color: hsColors.yellow },
  { label: "vrfUnusable", color: hsColors.yellow },
  { label: "vsanInactive", color: hsColors.yellow },
  { label: "vsanMismatchIsolation", color: hsColors.yellow },
  { label: "vsanMismatchWithUpstreamSwPort", color: hsColors.yellow },
  { label: "vsanNotFound", color: hsColors.yellow },
  { label: "vsanSuspended", color: hsColors.yellow },
  { label: "waitForFlogi", color: hsColors.yellow },
  { label: "xcvrAbsent", color: hsColors.yellow },
  { label: "xcvrAuthFailed", color: hsColors.yellow },
  { label: "xcvrInitializing", color: hsColors.yellow },
  { label: "xcvrInvalid", color: hsColors.yellow },
  { label: "zoneMergeFailureIsolation", color: hsColors.yellow },
  { label: "zoneRemoteNoRespIsolation", color: hsColors.yellow }
];

export const SAN_PORT_STATUS_REGEX = /The operational status is (.+?)(?:,| and) the physical status is (.+?)(?: and operational status reason is (.+?))?(?:\.|$)/i;

export const buildSanPortOsrColorMapping = async (): Promise<{ [label: string]: string; }> => {
  const osrColorMapping: { [label: string]: string; } = {};
  for (const status of SAN_PORT_OPERATIONAL_STATUS_REASON) {
    osrColorMapping[status.label] = status.color;
  }
  const osrVariables = await getDataSource().getRepository(MicroserviceVariables).find({
    where: {
      hw_type: 'sancisco',
      key: Like(`%OSR_%`)
    }
  });
  for (const variable of osrVariables) {
    osrColorMapping[variable.key.replace("OSR_", "")] = variable.value;
  }
  return osrColorMapping;
};

export const deriveSanPortAlertStatus = (
  data: string,
  mode: SanPortAlertMode,
  osrColorMapping: { [label: string]: string; }
): Status | undefined => {
  const match = data?.match(SAN_PORT_STATUS_REGEX);
  if (!match) {
    return undefined;
  }
  const operStatus = match[1];
  const physStatus = match[2];
  const osr = match[3];

  if (mode === SanPortAlertMode.OFFLINE) {
    if (operStatus.toLowerCase() === "offline" || operStatus.toLowerCase() === "down" || physStatus.toLowerCase() === "offline" || physStatus.toLowerCase() === "down") {
      return Status.WARNING;
    }
    return undefined;
  }

  // ANY_CHANGE
  const operColor = SAN_PORT_COLOR_MAPPING[operStatus.trim()];
  const physColor = SAN_PORT_COLOR_MAPPING[physStatus.trim()];
  const osrColor = osr ? osrColorMapping[osr.trim()] : undefined;
  if (operColor || physColor || osrColor) {
    if (operColor === 'red' || physColor === 'red' || osrColor === 'red') {
      return Status.ERROR;
    }
    if (operColor === 'yellow' || physColor === 'yellow' || osrColor === 'yellow') {
      return Status.WARNING;
    }
    if (operColor === 'gray' || physColor === 'gray' || osrColor === 'gray') {
      // Gray states (noCard/noTransceiver/noSigDet/unknown/notPresent/Undefined/...) are
      // absent/unknown ports; alert them as WARNING on any change.
      return Status.WARNING;
    }
  }
  return undefined;
};

export const sanGlobalPages = (): MenuItem[] => {
  let menuItems: MenuItem[] = [];

  menuItems.push(new MenuLink('Totals', 'san/totals', 'totals', undefined, true));
  menuItems.push(new MenuLink('Fabric', 'san/fabric', 'fabric'));
  menuItems.push(new MenuLink('ISL', 'san/isl', 'isl'));
  menuItems.push(new MenuLink('Health Status', 'san/health-status', 'healthstatus'));
  menuItems.push(new MenuLink('Heatmap', 'san/heatmap', 'heatmap'));
  menuItems.push(new MenuLink('Configuration', 'san/configuration', 'configuration'));
  menuItems.push(new MenuLink('Topology', 'san/santopology', 'santopology'));
  menuItems.push(new MenuLink('Historical Reports', 'san/historical-reports', 'historical-reports'));
  menuItems.push(new MenuLink('TOP', 'san/top', 'top'));
  menuItems.push(new MenuLink('Performance View', 'san/global-performance', 'global-performance'));

  return menuItems;
};

export const sanDeviceTopologyBox = async (itemId: string): Promise<TopologyRequestBox | HtmlTextBox> => {

  const isFree = !((await License.checkTechnology('storage')) || (await License.checkTechnology('san')));
  if (isFree) {
    return Topology.getTopologyLicenseBox('SAN or Storage');
  }

  let topologies: TopologyRequestItem[] = [
    {
      label: "SAN Switch - Storage",
      type: "switch-storage",
      item_id: itemId
    }
  ];

  return {
    type: BOX_TYPE.TopologyRequestBox,
    topologies: topologies
  };
};

export const sanGlobalTopologyBox = async (): Promise<TopologyRequestBox | HtmlTextBox> => {

  const isFree = !((await License.checkTechnology('storage')) || (await License.checkTechnology('san')));
  if (isFree) {
    return Topology.getTopologyLicenseBox('SAN or Storage');
  }

  let topologies: TopologyRequestItem[] = [];

  const topologyDefinitions = MetricsWrapper.getTopologies(ClassKey.SAN);
  for (const topologyKey in topologyDefinitions) {
    const topologyValue = topologyDefinitions[topologyKey];
    topologies.push({
      label: typeof topologyValue === 'string' ? topologyValue : topologyValue.label,
      type: topologyKey as TopologyType,
    });
  }

  // Check for tape devices
  const tapes = await getDataSource().getRepository(ObjectItem).findBy({ hw_type: In(TapeConfig.supportedHwTypes), subsystem: 'device' });
  if (tapes.length > 0) {
    topologies.push({
      label: "SAN Switch - Tape",
      type: "switch-tape"
    });
  }

  const fabrics = await getDataSource().getRepository(ObjectItem).findBy({ hw_type: In(['sanbrcd', 'sannav', 'sancisco', 'sanbrcdrestapi']), subsystem: 'fabric' });
  for (const fabric of fabrics) {
    topologies.push({
      label: `Fabric: ${fabric.label}`,
      type: 'fabric',
      item_id: fabric.item_id
    });
  }

  return {
    type: BOX_TYPE.TopologyRequestBox,
    topologies: topologies
  };
};


export class SanFolder extends StorUniversalGroupAbstractFolder {
  serverGroupsRepository = getDataSource().getRepository(ServerGroup);
  serverGroupItemsRepository = getDataSource().getRepository(ServerGroupItems);
}

export class SanSubsystemFolder extends SanFolder {
  subsystem: string;
  itemId: string;
  itemIds: string[];
  group_id: string;

  constructor(hwType: string, subsystem?: string, itemId?: string[] | string, request?: Request, group_id?: string) {
    super(hwType, subsystem, "");
    if (itemId !== null) {
      if (Array.isArray(itemId)) {
        if (itemId.length === 1) {
          this.itemId = itemId[0];
        } else {
          this.itemIds = itemId;
        }
      } else {
        this.itemId = itemId;
      }
    }
    if (subsystem !== null) {
      this.subsystem = subsystem.toString();
    }
    this.group_id = group_id;

  }
}

export class SanRootFolder extends SanFolder {

  constructor(hwType: string, subsystem?: string, itemId?: string, request?: Request, discardGroupFolders: boolean = false) {
    super(itemId, subsystem, itemId, request, undefined, discardGroupFolders);
    this.hwType = hwType;
    this.subsystem = subsystem;
    this.request = request;
  }

  async getChildren() {
    let menuItems: MenuItem[] = [];

    let devices = await this.objectItemsRepository.find({
      relations: {
        hw_type_entity: true,
        parents: {
          _parent: true
        }
      },
      where: {
        subsystem: 'device',
        hw_type_entity: {
          class: 'san'
        },
      }
    });

    devices.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));

    if (devices.length >= 1) {
      menuItems = sanGlobalPages();
    }

    const fabrics = await this.objectItemsRepository.find({
      where: {
        hw_type_entity: {
          class: 'san'
        },
        subsystem: 'fabric'
      }, relations: {
        hw_type_entity: true,
        children: true
      }
    });

    fabrics.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));
    const groups = [];
    for (const fabric of fabrics) {
      if (fabric.hw_type !== HwTypeKey.SANCISCO && fabric.children && fabric.children.length >= 1) {
        let path = fabric.hw_type.toLowerCase() + '/fabric?ids=' + fabric.item_id;
        groups.push(new MenuFolder(fabric.label, path, fabric.hw_type.toLowerCase(), 'fabric', fabric.item_id, SanFabricFolder));
      }
    }


    if (groups.length > 0) {
      menuItems.push(...groups.sort((a, b) => a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' })));
    }
    if (devices.length >= 1) {
      const { groupItems, filterIds } = await getGroupFoldersMenu(this.request, 'sancisco/group', 'group', SanGroupFolder, undefined, "sancisco");
      menuItems.push(...groupItems);
      devices = devices.filter(d => !filterIds.has(d.item_id));
    }
    for (const device of devices.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }))) {
      if (device.parents.find(parent => parent._parent.subsystem === 'fabric') === undefined) {
        let path = device.hw_type.toLowerCase() + '/device?ids=' + device.item_id;
        menuItems.push(new MenuFolder(device.label, path, device.hw_type.toLowerCase(), 'device', device.item_id, SanDeviceFolder));
      }
    }

    return menuItems;
  }
}

export class SanFabricFolder extends SanSubsystemFolder {
  subsystem: string = 'fabric';

  async getChildren() {
    let menuItems: MenuItem[] = [];

    let devices = await this.objectItemsRepository.find({
      where: {
        subsystem: 'device',
        parents: {
          parent: this.itemId.toString()
        }
      },
      relations: {
        parents: true
      }
    });

    devices.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));

    for (let item of devices) {
      let path = item.hw_type.toLowerCase() + '/device?ids=' + item.item_id;
      menuItems.push(new MenuFolder(item.label, path, item.hw_type.toLowerCase(), 'device', item.item_id, SanDeviceFolder));
    }
    this.children = menuItems;

    return menuItems;
  }
}

export class SanDeviceFolder extends SanSubsystemFolder {
  subsystem: string = 'device';

  async getChildren() {
    if (!San.technology[this.hwType]) {
      return [];
    }

    let menuItems = await (new SanSubsystemItemsFolder(this.hwType, 'sanport', this.itemId, this.request, this.group_id)).getChildren();
    this.children = menuItems;
    return menuItems;
  }

  async getChildrenAcl() {
    if (!San.technology[this.hwType]) {
      return [];
    }
    const itemId = Array.isArray(this.itemId) ? this.itemId[0] : this.itemId;
    const path = this.hwType + '/sanport-items?ids=' + itemId;
    return [new MenuFolder('Port', path, this.hwType, 'sanport', itemId, SanSubsystemItemsFolder)];
  }

}



export class SanSubsystemItemsFolder extends SanSubsystemFolder {
  constructor(hwType: string, subsystem?: string, itemId?: string, request?: Request, group_id?: string) {
    super(hwType, subsystem, itemId, null, group_id);
    this.subsystem = subsystem.toString();
  }

  // pages: items
  async getChildren() {
    let menuItems = [];

    if (
      San.technology[this.hwType]['subsystems'][this.subsystem] ||
      San.technology[this.hwType]['subsystems'][this.subsystem.replace('-items', '').replace('items', '')]
    ) {
      const groupedItemId = this.group_id ? this.itemId + "&group_id=" + this.group_id : this.itemId;

      if (this.subsystem.includes('items')) {
        const subsys = this.subsystem.replace('-items', '').replace('items', '');
        let parentChildren = await this.itemRelationsRepository.find({
          relations: {
            _child: {
              properties: true
            }
          },
          where: {
            parent: this.itemId.toString(),
            _child: {
              hw_type: this.hwType,
              subsystem: subsys
            }
          }
        });

        let items: ObjectItem[] = [];
        let unusedItems: ObjectItem[] = [];
        for (const child of parentChildren) {
          if (child._child.properties.find(property => property.property_name === 'working_state' && property.property_value === 'unused')) {
            unusedItems.push(child._child);
          } else {
            items.push(child._child);
          }
        }

        items.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));
        for (let item of items) {
          let groupedId = this.group_id ? item.item_id + "&group_id=" + this.group_id : item.item_id;
          let path = this.hwType.toLowerCase() + '/' + subsys + '?item_id=' + groupedId;
          menuItems.push(new MenuLink(item.label, path, subsys, item.item_id));
        }

        if (unusedItems.length >= 1) {
          let path = this.hwType.toLowerCase() + '/unused-ports?ids=' + groupedItemId;
          menuItems.push(new MenuFolder('Unused', path, this.hwType.toLowerCase(), 'unused-ports', this.itemId.toString(), SanSubsystemItemsFolder));
        }
        this.children = menuItems;
      } else {

        // Summary is the first tab of the Total page (same as Storage)
        menuItems.push(new MenuLink('Totals', this.hwType.toLowerCase() + '/device-totals?item_id=' + groupedItemId, 'totals', this.itemId, true));

        menuItems.push(new MenuLink(
          'Health Status',
          this.hwType + '/health-status?item_id=' + groupedItemId,
          'healthstatus',
          this.itemId
        ));

        menuItems.push(new MenuLink(
          'Configuration',
          this.hwType + '/configuration?item_id=' + groupedItemId,
          'configuration',
          this.itemId
        ));

        let path = this.hwType + '/' + this.subsystem + '-items' + (this.itemId !== null ? '?ids=' + groupedItemId : '');
        menuItems.push(new MenuFolder('Port', path, this.hwType, this.subsystem, this.itemId, SanSubsystemItemsFolder));
        this.children = menuItems;
      }
    } else if (this.subsystem === 'unused-ports') {
      let parentChildren = await this.itemRelationsRepository.find({
        relations: {
          _child: {
            properties: true
          }
        },
        where: {
          parent: this.itemId.toString(),
          _child: {
            hw_type: this.hwType,
            subsystem: 'sanport',
            properties: {
              property_name: 'working_state',
              property_value: 'unused'
            }
          }
        }
      });
      let items: ObjectItem[] = [];
      for (const child of parentChildren) {
        items.push(child._child);
      }

      items.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));

      for (let item of items) {
        let groupedId = this.group_id ? item.item_id + "&group_id=" + this.group_id : item.item_id;
        let path = this.hwType.toLowerCase() + '/sanport?item_id=' + groupedId;
        menuItems.push(new MenuLink(item.label, path, 'sanport', item.item_id));
      }
    }

    return menuItems;
  }
}

export class SanPage extends UniversalGroupStorAbstractPage {
  withItemId: boolean = true;
  rootFolder: Newable<StorUniversalGroupAbstractFolder> = SanRootFolder;
}

export class SimpleSanPage extends UniversalGroupAbstractPage {
  withItemId: boolean = true;
  rootFolder: Newable<StorUniversalGroupAbstractFolder> = SanRootFolder;
}

export abstract class SanSingleItemPage extends SanPage {
  subsystem: string;
  parentSubsystem: string = 'device';
}

export class SanItemPage extends SanSingleItemPage {
  pageType: string;

  constructor(hwType: string, pageType: string, itemId: string, request: Request, group_id?: string) {
    super(hwType, pageType, itemId, request, group_id);
    this.pageType = pageType;
  }

  async getPage() {

    this.subsystem = this.pageType.split('-')[0];
    this.pageType = this.pageType.split('-')[1];

    // Unknown page type (e.g. an old bookmark) → device Total page, otherwise empty page
    const subsysDef = San.technology[this.hwType]?.['subsystems']?.[this.subsystem];
    if (this.pageType ? !subsysDef?.['totals']?.[this.pageType] : !subsysDef) {
      const item = this.itemId ? await this.objectItemsRepository.findOneBy({ item_id: this.itemId }) : null;
      this.page = item?.subsystem === 'device'
        ? await new SanDevicetotalsPage(this.itemId, this.request, this.group_id).getPage()
        : new Page('', []);
      return this.page;
    }

    let sanItems = [];
    let tabs: Tab[] = [];
    let title: string;

    if (this.pageType) {
      // totals
      let items = await this.objectItemsRepository.findBy({
        hw_type: this.hwType,
        subsystem: this.subsystem,
      });
      let parentChildren = await this.itemRelationsRepository.find({ where: { parent: this.itemId.toString() } });
      let childrenIds = parentChildren.map((relation) => relation.child);
      for (let item of items) {
        if (childrenIds.includes(item.item_id)) {
          sanItems.push(item.item_id);
        }
      }

      title = this.subsystem + ' totals';

      const tabFactory = new TabFactory(ClassKey.SAN, this.hwType as HwTypeKey, this.subsystem, sanItems);
      for (const tabIndex in San.technology[this.hwType]['subsystems'][this.subsystem]['totals'][
        this.pageType
      ]['tabs']) {
        const tab =
          San.technology[this.hwType]['subsystems'][this.subsystem]['totals'][this.pageType]['tabs'][
          tabIndex
          ];
        tabFactory.addTab(tab.label, tab.metrics, { tabId: `san-${tabIndex}`, setAggregated: true });
      }
      tabs.push(...tabFactory.getTabs());
    } else {
      // single
      let item = await this.objectItemsRepository.findOneBy({
        item_id: this.itemId,
      });
      sanItems.push(item.item_id);

      if (San.technology[this.hwType]['subsystems'][this.subsystem]['single']) {
        const tabFactory = new TabFactory(ClassKey.SAN, this.hwType as HwTypeKey, this.subsystem, sanItems);
        for (const tabIndex in San.technology[this.hwType]['subsystems'][this.subsystem]['single']) {
          const tab = San.technology[this.hwType]['subsystems'][this.subsystem]['single'][tabIndex];
          if (!tab) {
            console.error("Cannot find tab definition for " + tabIndex);
            continue;
          }
          tabFactory.addTab(tab.label ? tab.label : 'unlabeled', tab.metrics, { tabId: `san-${tabIndex}` });
        }
        tabs.push(...tabFactory.getTabs());

        if (Topology.hasTopology(ClassKey.SAN, this.hwType, this.subsystem)) {
          tabs.push(
            await Topology.getTopologyRequestTab(item.hw_type, item.subsystem, item.item_id)
          );
        }
      }
    }

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class SanDevicesummaryPage extends SimpleSanPage {
  async getPage() {
    let title = 'Summary';

    let tabs: Tab[] = [];
    const summary = await (new Summary(this.itemId, this.request, undefined, this.group_id)).gen();
    if (summary) {
      tabs.push(summary);
    }

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class SanSanportcpumemoryPage extends SimpleSanPage {
  title: string = 'System';

  async getPage() {
    let title = 'System';
    let tabs: Tab[] = [];

    const tabFactory = new TabFactory(ClassKey.SAN, this.hwType as HwTypeKey, 'sanport', [this.itemId]);
    tabFactory.addTab('CPU', { metric: 'cpu_system', type: CHART_TYPE.line, stacked: false, color: Color.metric.primary }, { tabId: `san-cpu`, help: cpu_mem_help });
    tabFactory.addTab('Memory %', { metric: 'memory_used_percent', type: CHART_TYPE.line, stacked: false, color: Color.metric.primary });
    tabs.push(...tabFactory.getTabs());

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class SanSanportcpuflashmemoryPage extends SimpleSanPage {
  title: string = 'System';

  async getPage() {
    let title = 'System';
    let tabs: Tab[] = [];

    const tabFactory = new TabFactory(ClassKey.SAN, this.hwType as HwTypeKey, 'sanport', [this.itemId]);
    tabFactory.addTab('CPU', { metric: 'cpu_system', type: CHART_TYPE.line, stacked: false, color: Color.metric.primary }, { tabId: `san-cpu`, help: cpu_mem_help });
    tabFactory.addTab('Memory', { metric: 'memory_used', type: CHART_TYPE.line, stacked: false, color: Color.metric.primary }, { tabId: `san-memory` });
    tabFactory.addTab('Memory %', { metric: 'memory_used_percent', type: CHART_TYPE.line, stacked: false, color: Color.metric.primary });
    tabFactory.addTab('Flash Memory', { metric: 'flash_memory_used_percent', type: CHART_TYPE.line, stacked: false, color: Color.metric.primary });
    tabs.push(...tabFactory.getTabs());

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class SanGlobalperformancePage extends SimpleSanPage implements HasPerformanceIngredients {
  title: string = 'Performance View';

  async buildBoxIngredients() {
    let devices = await this.objectItemsRepository.find({
      relations: {
        hw_type_entity: true
      },
      where: {
        subsystem: 'device',
        hw_type_entity: {
          class: 'san'
        }
      }
    });

    // ACL filter
    if (this.request) {
      const user = await User.getUserByRequest(this.request, true);
      const devicesIds = await ACLCheck.filterItems(user.groups.map(group => group.group_id), devices.map(device => device.item_id));

      devices = devices.filter(device => devicesIds.includes(device.item_id));
    }

    const itemIds = devices.map(device => device.item_id);
    const representativeHwType = (devices.length > 0 ? devices[0].hw_type : HwTypeKey.SANBRCD) as HwTypeKey;

    const typeProperty: GraphTableProperty = {
      label: 'Switch Type',
      search: true,
      values: Object.fromEntries(devices.map(device => [device.item_id, {
        value: device.hw_type_entity?.label ?? device.hw_type
      }]))
    };

    const builder = new GraphBuilder(ClassKey.SAN, representativeHwType, 'device');
    builder
      .addMetric('data_in')
      // .addMetric('frames_in')
      .addMetric('bb_credits')
      // .addMetric('data_out')
      // .addMetric('frames_out')
      .addMetric('total_errors')
      .addItems(itemIds)
      .setAggregated()
      .addProperty(typeProperty)
      .setFilterProperties(['Switch', 'Switch Type'])
      .addUrl();

    return { itemIds, properties: [typeProperty], filterProperties: ['Switch', 'Switch Type'], builder };
  }

  async getPage() {
    const { builder } = await this.buildBoxIngredients();
    const performanceBox = await builder.generatePerformanceBox();

    this.page = new Page(this.title, [{ title: 'Performance View', content: [performanceBox] }]);
    return this.page;
  }
}

export class SanTotalsBasePage extends SimpleSanPage {
  title: string = 'Data';
  type: string;

  constructor(itemId: string, request: Request, type: string) {
    super(itemId, request);
    this.type = type;
  }

  async getPage() {
    let title = 'Data';

    let tabs: Tab[] = [];

    const devicesIds = (await this.objectItemsRepository.find({
      relations: {
        hw_type_entity: true
      },
      where: {
        subsystem: 'device',
        hw_type_entity: {
          class: 'san'
        }
      }
    })).map((device) => device.item_id);

    const tabFactory = new TabFactory(ClassKey.SAN, HwTypeKey.SANBRCD, 'device', devicesIds);

    if (this.type === 'data') {

      tabFactory.addTab('In [B]', { metric: 'data_in', type: CHART_TYPE.area, stacked: true }, { tabId: `san-data-in-bytes`, setAggregated: true });
      tabFactory.addTab('Out [B]', { metric: 'data_out', type: CHART_TYPE.area, stacked: true }, { tabId: `san-data-out-bytes`, setAggregated: true });
      tabFactory.addTab('In [b]', { metric: 'bits_data_in', type: CHART_TYPE.area, stacked: true }, { tabId: `san-data-in-bits`, setAggregated: true });
      tabFactory.addTab('Out [b]', { metric: 'bits_data_out', type: CHART_TYPE.area, stacked: true }, { tabId: `san-data-out-bits`, setAggregated: true });

      // SFP Power
      const ports = await this.objectItemsRepository.find({
        where: {
          parents: {
            _parent: {
              subsystem: 'device',
              hw_type: In(['sanbrcd', 'sannav', 'sanbrcdrestapi']),
            }
          },
          hw_type: In(['sanbrcd', 'sannav', 'sanbrcdrestapi']),
          subsystem: 'sanport'
        },
        relations: {
          parents: {
            _parent: true
          }
        }
      });

      if (ports.length > 0) {

        // SFP Power graphs
        let portsIds: string[] = [];
        portsIds = ports.map((item) => item.item_id);

        tabFactory.setSubsystem('sanport');
        tabFactory.setItems(portsIds);
        tabFactory.addTab('SFP Power in', { metric: 'sfp_power_in', type: CHART_TYPE.line, stacked: false },
          { tabId: `san-sfp-power-in`, parent: { label: "Switch Name", subsystem: "device" }, skipNull: true, setAggregated: true });
        tabFactory.addTab('SFP Power out', { metric: 'sfp_power_out', type: CHART_TYPE.line, stacked: false },
          { tabId: `san-sfp-power-out`, parent: { label: "Switch Name", subsystem: "device" }, skipNull: true, setAggregated: true });

        // SFP Power table
        let portTable = this.table()
          .addHeader({ value: 'Switch' })
          .addHeader({ value: 'Port' })
          .addHeader({ value: 'SFP Power in', unit: UNIT.sfp_power_in, number: true })
          .addHeader({ value: 'SFP Power out', unit: UNIT.sfp_power_out, number: true });

        const portIds = ports.map(port => port.item_id);
        const lastValues = await (new MetricsWrapper(['sfp_power_in', 'sfp_power_out'], portIds)).getLastHourValueFromTable();
        for (const port of ports) {
          const device = port.parents.find(parent => parent._parent.subsystem === 'device');

          if (lastValues[port.item_id]) {
            const value_in = lastValues[port.item_id]['sfp_power_in'];
            const value_out = lastValues[port.item_id]['sfp_power_out'];
            if (value_in || value_out) { // show only ports with values
              portTable.addRow([
                { order: 0, value: device ? device._parent.label : 'undefined' },
                { order: 1, value: port.label, url: URL.generate(port.hw_type, 'sanport', port.item_id) },
                { order: 2, value: value_in ? value_in : null },
                { order: 3, value: value_out ? value_out : null },
              ]);
            }
          }
        }

        portTable.sortByIndex(3, true);
        portTable.sortByIndex(2, true);

        tabs.push({
          title: 'SFP Power table',
          content: [portTable.generateBox()],
        });
      }

    } else if (this.type === 'frame') {
      tabFactory.addTab('In', { metric: 'frames_in', type: CHART_TYPE.area, stacked: true }, { tabId: `san-frames-in`, setAggregated: true });
      tabFactory.addTab('Out', { metric: 'frames_out', type: CHART_TYPE.area, stacked: true }, { tabId: `san-frames-out`, setAggregated: true });
      tabFactory.addTab('BB Credits', { metric: 'bb_credits', type: CHART_TYPE.line, stacked: false }, { tabId: `san-bb-credits`, setAggregated: true });
      tabFactory.addTab('Total errors', { metric: 'total_errors', type: CHART_TYPE.line, stacked: false }, { tabId: `san-total-errors`, setAggregated: true });
      tabFactory.addTab('CRC errors', { metric: 'crc_errors', type: CHART_TYPE.line, stacked: false }, { tabId: `san-crc-errors`, setAggregated: true });
      tabFactory.addTab('PCS errors', { metric: 'pcs_errors', type: CHART_TYPE.line, stacked: false }, { tabId: `san-pcs-errors`, setAggregated: true });
      tabFactory.addTab('ENC out', { metric: 'enc_out', type: CHART_TYPE.line, stacked: false }, { tabId: `san-enc-out`, setAggregated: true });
      tabFactory.addTab('Disc C3 frames', { metric: 'disc_c3', type: CHART_TYPE.line, stacked: false }, { tabId: `san-disc-c3-frames`, setAggregated: true });
      tabFactory.addTab('Link fail', { metric: 'link_fail', type: CHART_TYPE.line, stacked: false }, { tabId: `san-link-fail`, setAggregated: true });
      tabFactory.addTab('Loss sync', { metric: 'loss_sync', type: CHART_TYPE.line, stacked: false }, { tabId: `san-loss-sync`, setAggregated: true });

    } else if (this.type === 'cpumemory') {

      tabFactory.addTab('CPU', { metric: 'cpu_system', type: CHART_TYPE.line, stacked: false }, { tabId: `san-cpu`, setAggregated: true, help: cpu_mem_help });
      tabFactory.addTab('Memory', { metric: 'memory_used', type: CHART_TYPE.line, stacked: false }, { tabId: `san-memory`, setAggregated: true });
      tabFactory.addTab('Memory %', { metric: 'memory_used_percent', type: CHART_TYPE.line, stacked: false }, { setAggregated: true });
      tabFactory.addTab('Flash Memory', { metric: 'flash_memory_used_percent', type: CHART_TYPE.line, stacked: false }, { setAggregated: true });

    }

    tabs.push(...tabFactory.getTabs());

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class SanDataPage extends SanTotalsBasePage {
  constructor(itemId: string, request: Request) {
    super(itemId, request, 'data');
  }
}

export class SanFramePage extends SanTotalsBasePage {
  constructor(itemId: string, request: Request) {
    super(itemId, request, 'frame');
  }
}

export class SanFabricPage extends SimpleSanPage {

  async getPage() {
    const title = 'Fabric totals';

    const fabrics = await this.objectItemsRepository.findBy({
      subsystem: 'fabric',
      hw_type: In(['sanbrcd', 'sancisco', 'sannav', 'sanbrcdrestapi'])
    });
    const fabricIds = fabrics.map(item => item.item_id);

    const factory = new TabFactory(ClassKey.SAN, HwTypeKey.SANBRCD, 'fabric', fabricIds);

    // Data tab
    factory.addSubtab('Data', 'san-data-in-bytes',  'In [B]',  { metric: 'data_in',       type: CHART_TYPE.area, stacked: true }, { setAggregated: true });
    factory.addSubtab('Data', 'san-data-out-bytes', 'Out [B]', { metric: 'data_out',      type: CHART_TYPE.area, stacked: true }, { setAggregated: true });
    factory.addSubtab('Data', 'san-data-in-bits',   'In [b]',  { metric: 'bits_data_in',  type: CHART_TYPE.area, stacked: true }, { setAggregated: true });
    factory.addSubtab('Data', 'san-data-out-bits',  'Out [b]', { metric: 'bits_data_out', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

    // Frame tab
    factory.addSubtab('Frame', 'san-frames-in',  'In',  { metric: 'frames_in',  type: CHART_TYPE.area, stacked: true }, { setAggregated: true });
    factory.addSubtab('Frame', 'san-frames-out', 'Out', { metric: 'frames_out', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

    // BB Credits standalone tab
    factory.addTab('BB Credits', { metric: 'bb_credits', type: CHART_TYPE.line, stacked: false }, { tabId: 'san-bb-credits', setAggregated: true });

    // Error tab
    factory.addSubtab('Error', 'san-crc-errors',     'CRC',            { metric: 'crc_errors', type: CHART_TYPE.line, stacked: true },  { setAggregated: true });
    factory.addSubtab('Error', 'san-pcs-errors',     'PCS',            { metric: 'pcs_errors', type: CHART_TYPE.line, stacked: true },  { setAggregated: true });
    factory.addSubtab('Error', 'san-enc-out',        'ENC out',        { metric: 'enc_out',    type: CHART_TYPE.line, stacked: true },  { setAggregated: true });
    factory.addSubtab('Error', 'san-disc-c3-frames', 'Disc C3 frames', { metric: 'disc_c3',    type: CHART_TYPE.line, stacked: false }, { setAggregated: true });
    factory.addSubtab('Error', 'san-link-fail',      'Link fail',      { metric: 'link_fail',  type: CHART_TYPE.line, stacked: true },  { setAggregated: true });
    factory.addSubtab('Error', 'san-loss-sync',      'Loss sync',      { metric: 'loss_sync',  type: CHART_TYPE.line, stacked: true },  { setAggregated: true });

    //Fabric table (only for Brocade)
    let fabricTable = this.table()
      .addHeader({ value: 'Fabric Name' })
      .addHeader({ value: 'Switch Name' });

    const brcdSwitches = await this.objectItemsRepository.find({
      where: {
        parents: {
          _parent: {
            subsystem: 'fabric',
            hw_type: In(['sanbrcd', 'sannav', 'sanbrcdrestapi']),
          }
        },
        hw_type: In(['sanbrcd', 'sannav', 'sanbrcdrestapi']),
        subsystem: 'device'
      },
      relations: {
        parents: {
          _parent: true
        }
      }
    });

    for (const device of brcdSwitches) {
      const fabric = device.parents.find(parent => parent._parent.subsystem === 'fabric');
      fabricTable.addRow([
        { order: 0, value: fabric ? fabric._parent.label : 'undefined' },
        { order: 2, value: device.label, url: URL.generate(device.hw_type, 'device', device.item_id) },
      ]);
    }

    fabricTable.sortByIndex(0);

    //vSAN table (only for Cisco)
    let vsanTable = this.table()
      .addHeader({ value: 'vSAN Name' })
      .addHeader({ value: 'Switch Name' })
      .addHeader({ value: 'Port Name' });

    const ciscoPorts = await this.objectItemsRepository.find({
      where: {
        parents: {
          _parent: {
            //subsystem: 'fabric',
            subsystem: In(['fabric', 'device']),
            hw_type: In(['sancisco']),
          }
        },
        hw_type: In(['sancisco']),
        subsystem: 'sanport'
      },
      relations: {
        parents: {
          _parent: true
        }
      }
    });

    for (const port of ciscoPorts) {
      const vsan = port.parents.find(parent => parent._parent.subsystem === 'fabric');
      const device = port.parents.find(parent => parent._parent.subsystem === 'device');
      vsanTable.addRow([
        { order: 0, value: vsan ? vsan._parent.label : 'undefined' },
        { order: 1, value: device._parent.label, url: URL.generate(device._parent.hw_type, device._parent.subsystem, device._parent.item_id) },
        { order: 2, value: port.label, url: URL.generate(port.hw_type, port.subsystem, port.item_id) },
      ]);
    }

    vsanTable.sortByIndex(0);

    factory.addContentTab('Configuration', [
      { type: BOX_TYPE.TextBox, styleClass: TEXT_STYLE_CLASS.h2, text: 'Fabrics' } as TextBox,
      fabricTable.generateBox(),
      { type: BOX_TYPE.TextBox, styleClass: TEXT_STYLE_CLASS.h2, text: 'vSAN' } as TextBox,
      vsanTable.generateBox(),
    ]);

    const sannavmgmt = await getDataSource().getRepository(ObjectItem).findBy({ hw_type: In(['sannav']), subsystem: 'mgmt' });

    if (sannavmgmt) {
      for (const mgmt of sannavmgmt) {
        if (mgmt.item_id) {
          const itemProperties = await this.itemPropertiesRepository.find({ where: { item_id: mgmt.item_id, property_name: 'zones' } });
          //{ "fabric_name" => $fabric_name, "zoneset_name" => $var->{zoneConfigString}, "zone_name" => $var->{zonename}, "aliasname" => $alias_var->{aliasname}, "wwn" => $wwn }

          const zonesText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "SANnav Zones"
          };

          // header
          let zonesTable = this.table()
            .addHeader({ value: 'Fabric Name' })
            .addHeader({ value: 'Zoneset Name' })
            .addHeader({ value: 'Zone Name' })
            .addHeader({ value: 'Alias' })
            .addHeader({ value: 'WWN' });

          if (itemProperties) {
            for (const items of itemProperties) {
              const data = (JSON.parse(items.property_value));
              //console.log(data);

              for (const row of data) {
                zonesTable.addRow([
                  { order: 0, value: row.fabric_name },
                  { order: 1, value: row.zoneset_name },
                  { order: 2, value: row.zone_name },
                  { order: 3, value: row.aliasname },
                  { order: 4, value: row.wwn },
                ]);
              }
            }
          }
          else {
            zonesTable.addRow([
              { order: 0, value: '' },
              { order: 1, value: '' },
              { order: 2, value: '' },
              { order: 3, value: '' },
              { order: 4, value: '' },
            ]);
          }

          factory.addContentTab('SANnav Zones', [
            zonesText,
            zonesTable.generateBox(),
          ]);
        }
      }
    }

    const sanbrcdrestapidevices = await getDataSource().getRepository(ObjectItem).findBy({ hw_type: In(['sanbrcdrestapi']), subsystem: 'device' });

    if (sanbrcdrestapidevices.length > 0) {

      const zonesText: TextBox = {
        type: BOX_TYPE.TextBox,
        styleClass: TEXT_STYLE_CLASS.h2,
        text: "Brocade Zones"
      };

      // header
      let zonesTable = this.table()
        .addHeader({ value: 'Fabric Name' })
        .addHeader({ value: 'Switch Name' })
        .addHeader({ value: 'Configuration Name' })
        .addHeader({ value: 'Zone Name' })
        .addHeader({ value: 'Alias' })
        .addHeader({ value: 'WWN' })
        .addHeader({ value: 'Zone Type' })
        .addHeader({ value: 'Member Role' });

      for (const dev of sanbrcdrestapidevices) {
        if (dev.item_id) {
          const itemProperties = await this.itemPropertiesRepository.find({ where: { item_id: dev.item_id, property_name: 'zones' } });

          if (itemProperties) {
            for (const items of itemProperties) {
              const data = (JSON.parse(items.property_value));
              //console.log(data);

              for (const row of data) {
                zonesTable.addRow([
                  { order: 0, value: row.fabric_name },
                  { order: 1, value: dev.label, url: URL.generate(dev.hw_type, dev.subsystem, dev.item_id) },
                  { order: 2, value: row.zoneset_name },
                  { order: 3, value: row.zone_name },
                  { order: 4, value: row.aliasname },
                  { order: 5, value: row.wwn },
                  { order: 6, value: row.zone_type },
                  { order: 7, value: row.member_role },
                ]);
              }
            }
          }
          else {
            zonesTable.addRow([
              { order: 0, value: '' },
              { order: 1, value: '' },
              { order: 2, value: '' },
              { order: 3, value: '' },
              { order: 4, value: '' },
              { order: 5, value: '' },
            ]);
          }
        }
      }

      factory.addContentTab('Brocade Zones', [
        zonesText,
        zonesTable.generateBox(),
      ]);

      // HBA
      const hbaText: TextBox = {
        type: BOX_TYPE.TextBox,
        styleClass: TEXT_STYLE_CLASS.h2,
        text: "HBAs"
      };

      // header
      let hbaTable = this.table()
        .addHeader({ value: 'Fabric Name' })
        .addHeader({ value: 'Switch Name' })
        .addHeader({ value: 'SAN port' })
        .addHeader({ value: 'Device Name' })
        .addHeader({ value: 'Host Name' })
        .addHeader({ value: 'Port WWN' })
        .addHeader({ value: 'Speed' })
        .addHeader({ value: 'Description' })
        .addHeader({ value: 'Model' })
        .addHeader({ value: 'Firmware' })
        .addHeader({ value: 'Driver' })
        .addHeader({ value: 'Additional Information' });

      for (const dev of sanbrcdrestapidevices) {
        if (dev.item_id) {
          const itemPropertiesHBA = await this.itemPropertiesRepository.find({ where: { item_id: dev.item_id, property_name: 'hba_cfg' } });

          if (itemPropertiesHBA) {
            for (const items of itemPropertiesHBA) {
              const data = (JSON.parse(items.property_value));

              for (const row of data) {
                hbaTable.addRow([
                  { order: 0, value: row.fabric_name },
                  { order: 1, value: dev.label, url: URL.generate(dev.hw_type, dev.subsystem, dev.item_id) },
                  { order: 2, value: row.san_port_label, url: URL.generate('sanbrcdrestapi', 'sanport', row.san_port_item_id) },
                  { order: 3, value: row.device_name },
                  { order: 4, value: row.host_name },
                  { order: 5, value: row.wwn },
                  { order: 6, value: row.host_port_speed },
                  { order: 7, value: row.description },
                  { order: 8, value: row.model },
                  { order: 9, value: row.fw_version },
                  { order: 10, value: row.driver_version },
                  { order: 11, value: row.os_version },
                ]);
              }
            }
          }
          else {
            hbaTable.addRow([
              { order: 0, value: '' },
              { order: 1, value: '' },
              { order: 2, value: '' },
              { order: 3, value: '' },
              { order: 4, value: '' },
              { order: 5, value: '' },
              { order: 6, value: '' },
              { order: 7, value: '' },
              { order: 8, value: '' },
              { order: 9, value: '' },
              { order: 10, value: '' },
              { order: 11, value: '' },
            ]);
          }
          hbaTable.sortByIndex(0, true);
          hbaTable.sortByIndex(1, true);
          hbaTable.sortByIndex(3, true);

        }
      }

      factory.addContentTab('HBAs', [
        hbaText,
        hbaTable.generateBox(),
      ]);

    }

    this.page = new Page(title, factory.getTabs());
    return this.page;
  }
}

export class SanCpumemoryPage extends SanTotalsBasePage {
  constructor(itemId: string, request: Request) {
    super(itemId, request, 'cpumemory');
  }
}

export class SanCpuflashmemoryPage extends SanTotalsBasePage {
  constructor(itemId: string, request: Request) {
    super(itemId, request, 'cpuflashmemory');
  }
}

export class SanConfigurationPage extends SimpleSanPage {
  title: string = 'Configuration';

  async getPage() {
    let title = 'Configuration';
    let tabs: Tab[] = [];

    if (this.itemId) {
      // per device

      const device = await this.objectItemsRepository.findOneBy({
        item_id: this.itemId
      });

      const ports = await this.objectItemsRepository.findBy({
        subsystem: 'sanport',
        parents: {
          parent: this.itemId
        }
      });

      if (device.hw_type === 'sanbrcd') {

        const switchesTable = this.configTable([device.item_id], ["chassis_name", "ip_address", "wwn", "model", "days_up", "speed", "version", "serial", "total_ports", "available_ports", "free_ports", "unused_ports"]);
        switchesTable.setItemLabel('Switch Name');
        switchesTable.setAcl(this.request);
        const portsTable = this.configTable(ports.map(port => port.item_id), ["alias", "wwn", "host_wwn", "speed", "working_state", "operational_status", "physical_status", "encrypt", "compression"], ["device"]);
        portsTable.setItemLabel('Port');
        portsTable.sortByColumn(0, 'desc', true);
        portsTable.setAcl(this.request);

        tabs.push({
          title: 'Switch',
          content: [
            await switchesTable.generate(),
            {
              type: BOX_TYPE.TextBox,
              styleClass: TEXT_STYLE_CLASS.h2,
              text: 'Ports'
            } as TextBox,
            await portsTable.generate()
          ],
        });
      } else if (device.hw_type === 'sanbrcdrestapi') {

        const switchesTable = this.configTable([device.item_id], ["chassis_name", "ip_address", "wwn", "model", "days_up", "speed", "version", "serial", "total_ports", "available_ports", "free_ports", "unused_ports", "licensed_ports"]);
        switchesTable.setItemLabel('Switch Name');
        switchesTable.setAcl(this.request);
        const portsTable = this.configTable(ports.map(port => port.item_id), ["alias", "wwn", "host_wwn", "speed", "working_state", "operational_status", "physical_status", "encrypt", "compression", "license", "sfp_serial"], ["device"]);
        portsTable.setItemLabel('Port');
        portsTable.sortByColumn(0, 'desc', true);
        portsTable.setAcl(this.request);

        tabs.push({
          title: 'Switch',
          content: [
            await switchesTable.generate(),
            {
              type: BOX_TYPE.TextBox,
              styleClass: TEXT_STYLE_CLASS.h2,
              text: 'Ports'
            } as TextBox,
            await portsTable.generate()
          ],
        });

        // zones
        const zonesText: TextBox = {
          type: BOX_TYPE.TextBox,
          styleClass: TEXT_STYLE_CLASS.h2,
          text: "Zones"
        };

        // header
        let zonesTable = this.table()
          .addHeader({ value: 'Fabric Name' })
          .addHeader({ value: 'Switch Name' })
          .addHeader({ value: 'Configuration Name' })
          .addHeader({ value: 'Zone Name' })
          .addHeader({ value: 'Alias' })
          .addHeader({ value: 'WWN' })
          .addHeader({ value: 'Zone Type' })
          .addHeader({ value: 'Member Role' });

        const itemProperties = await this.itemPropertiesRepository.find({ where: { item_id: device.item_id, property_name: 'zones' } });
        //{ "fabric_name" => $fabric_name, "zoneset_name" => $var->{zoneConfigString}, "zone_name" => $var->{zonename}, "aliasname" => $alias_var->{aliasname}, "wwn" => $wwn }

        if (itemProperties) {
          for (const items of itemProperties) {
            const data = (JSON.parse(items.property_value));
            //console.log(data);

            for (const row of data) {
              zonesTable.addRow([
                { order: 0, value: row.fabric_name },
                { order: 1, value: device ? device.label : 'undefined' },
                { order: 2, value: row.zoneset_name },
                { order: 3, value: row.zone_name },
                { order: 4, value: row.aliasname },
                { order: 5, value: row.wwn },
                { order: 6, value: row.zone_type },
                { order: 7, value: row.member_role },
              ]);
            }
          }
        }
        else {
          zonesTable.addRow([
            { order: 0, value: '' },
            { order: 1, value: '' },
            { order: 2, value: '' },
            { order: 3, value: '' },
            { order: 4, value: '' },
            { order: 5, value: '' },
          ]);
        }

        tabs.push({
          title: 'Zones',
          content: [
            zonesText,
            zonesTable.generateBox(),
          ],
        });

        // HBA
        const hbaText: TextBox = {
          type: BOX_TYPE.TextBox,
          styleClass: TEXT_STYLE_CLASS.h2,
          text: "HBAs"
        };

        // header
        let hbaTable = this.table()
          .addHeader({ value: 'SAN port' })
          .addHeader({ value: 'Device Name' })
          .addHeader({ value: 'Host Name' })
          .addHeader({ value: 'Port WWN' })
          .addHeader({ value: 'Speed' })
          .addHeader({ value: 'Description' })
          .addHeader({ value: 'Model' })
          .addHeader({ value: 'Firmware' })
          .addHeader({ value: 'Driver' })
          .addHeader({ value: 'Additional Information' });

        const itemPropertiesHBA = await this.itemPropertiesRepository.find({ where: { item_id: device.item_id, property_name: 'hba_cfg' } });

        if (itemPropertiesHBA) {
          for (const items of itemPropertiesHBA) {
            const data = (JSON.parse(items.property_value));

            for (const row of data) {
              hbaTable.addRow([
                { order: 0, value: row.san_port_label, url: URL.generate('sanbrcdrestapi', 'sanport', row.san_port_item_id) },
                { order: 1, value: row.device_name },
                { order: 2, value: row.host_name },
                { order: 3, value: row.wwn },
                { order: 4, value: row.host_port_speed },
                { order: 5, value: row.description },
                { order: 6, value: row.model },
                { order: 7, value: row.fw_version },
                { order: 8, value: row.driver_version },
                { order: 9, value: row.os_version },
              ]);
            }
          }
        }
        else {
          hbaTable.addRow([
            { order: 0, value: '' },
            { order: 1, value: '' },
            { order: 2, value: '' },
            { order: 3, value: '' },
            { order: 4, value: '' },
            { order: 5, value: '' },
            { order: 6, value: '' },
            { order: 7, value: '' },
            { order: 8, value: '' },
            { order: 9, value: '' },
          ]);
        }
        hbaTable.sortByIndex(0, true);

        tabs.push({
          title: 'HBAs',
          content: [
            hbaText,
            hbaTable.generateBox(),
          ],
        });

      } else if (device.hw_type === 'sannav') {

        const switchesTable = this.configTable([device.item_id], ["fabric_name", "domain_id", "chassis_name", "ip_address", "wwn", "model", "days_up", "speed", "version", "serial", "total_ports", "available_ports", "free_ports", "unused_ports", "isl_ports", "licensed_ports"]);
        switchesTable.setItemLabel('Switch Name');
        switchesTable.setAcl(this.request);
        const portsTable = this.configTable(ports.map(port => port.item_id), ["alias", "wwn", "host_wwn", "zone_alias", "target_port", "isl", "speed", "working_state", "operational_status", "physical_status", "license"], ["device"]);
        portsTable.setItemLabel('Port');
        portsTable.sortByColumn(0, 'desc', true);
        portsTable.setAcl(this.request);

        tabs.push({
          title: 'Switch',
          content: [
            await switchesTable.generate(),
            {
              type: BOX_TYPE.TextBox,
              styleClass: TEXT_STYLE_CLASS.h2,
              text: 'Ports'
            } as TextBox,
            await portsTable.generate()
          ],
        });
      } else if (device.hw_type === 'sancisco') {

        const switchesTable = this.configTable([device.item_id], ["chassis_name", "ip_address", "wwn", "model", "days_up", "speed", "version", "serial", "total_ports", "available_ports", "free_ports", "unused_ports", "licensed_ports"]);
        switchesTable.setItemLabel('Switch Name');
        switchesTable.setAcl(this.request);
        const portsTable = this.configTable(ports.map(port => port.item_id), ["alias", "wwn", "host_wwn", "vsan_name", "speed", "working_state", "operational_status", "operational_status_reason", "physical_status"], ["device"]);
        portsTable.setItemLabel('Port');
        portsTable.sortByColumn(0, 'desc', true);
        portsTable.setAcl(this.request);

        tabs.push({
          title: 'Switch',
          content: [
            await switchesTable.generate(),
            {
              type: BOX_TYPE.TextBox,
              styleClass: TEXT_STYLE_CLASS.h2,
              text: 'Ports'
            } as TextBox,
            await portsTable.generate()
          ],
        });

      }

    } else {
      // global

      const devicesWithProperties = await this.objectItemsRepository.find({
        relations: {
          hw_type_entity: true,
          properties: true
        },
        where: {
          subsystem: 'device',
          hw_type_entity: {
            class: 'san'
          }
        }
      });

      const switchesTable = this.configTable(devicesWithProperties.map(i => i.item_id), ["fabric_name", "domain_id", "chassis_name", "ip_address", "wwn", "model", "days_up", "speed", "version", "serial", "total_ports", "available_ports", "free_ports", "unused_ports", "licensed_ports"]);
      switchesTable.setItemLabel('Switch Name');
      switchesTable.setAcl(this.request);

      tabs.push({
        title: 'Configuration',
        content: [await switchesTable.generate(),],
      });
    }

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class SanSantopologyPage extends SimpleSanPage {
  title: string = 'SAN Topology';

  async getPage() {
    let title = 'SAN Topology';
    let tabs: Tab[] = [];

    const topologyBox = await sanGlobalTopologyBox();

    tabs.push({
      title: 'SAN Topology',
      content: [topologyBox],
    });


    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class SanIslPage extends SimpleSanPage {
  title: string = 'ISL';

  async getPage() {
    let title = 'ISL';
    const topology = await Topology.getPage({
      type: 'switch-switch'
    }, this.request);

    const topologyBox = (topology.content[0] as TopologyBox);
    let allChildren: Array<TopologyItem & { device: string; device_id: string, device_url: string; }> = [];
    topologyBox.groups[0].children.forEach(device => {
      allChildren = allChildren.concat(device.children.map(ch => { return { ...ch, device: device.label, device_id: device.id, device_url: device.url }; }));
    });

    let portIds: string[] = [];
    let mapping: ItemSingleProperty = {};
    let sourceSwitch: ItemSingleProperty = {};
    let destinationSwitch: ItemSingleProperty = {};

    for (const device of topologyBox.groups[0].children) {
      for (const port of device.children) {
        const connection = topologyBox.connections.find(c => c.sourceId === port.id);
        if (connection) {
          const destination = allChildren.find(ch => ch.id === connection.destinationId);
          if (destination) {
            portIds.push(port.id);
            mapping[port.id] = {
              value: destination.label,
              url: destination.url
            };
            sourceSwitch[port.id] = {
              value: device.label,
              url: device.url
            };
            destinationSwitch[port.id] = {
              value: destination.device,
              url: destination.device_url
            };
          }
        }
      }
    }


    const islProperties = (search: boolean = false) => [
      { label: "Source Switch", values: sourceSwitch, search },
      { label: "Target Port", values: mapping, search },
      { label: "Target Switch", values: destinationSwitch, search },
    ];

    const factory = new TabFactory(ClassKey.SAN, HwTypeKey.SANBRCD, 'sanport', portIds);

    // Data tab
    factory.addSubtab('Data', 'isl-in-bytes',  'In [B]',  { metric: 'data_in',         type: CHART_TYPE.line, stacked: false }, { setAggregated: true, label: "Source Port", properties: islProperties(true) });
    factory.addSubtab('Data', 'isl-out-bytes', 'Out [B]', { metric: 'data_out',        type: CHART_TYPE.line, stacked: false }, { setAggregated: true, label: "Port", properties: islProperties() });
    factory.addSubtab('Data', 'isl-in-bits',   'In [b]',  { metric: 'bits_data_in',    type: CHART_TYPE.line, stacked: false }, { setAggregated: true, label: "Port", properties: islProperties() });
    factory.addSubtab('Data', 'isl-out-bits',  'Out [b]', { metric: 'bits_data_out',   type: CHART_TYPE.line, stacked: false }, { setAggregated: true, label: "Port", properties: islProperties() });
    factory.addSubtab('Data', 'isl-in-util',   'In [%]',  { metric: 'utilization_in',  type: CHART_TYPE.line, stacked: false }, { setAggregated: true, label: "Port", properties: islProperties() });
    factory.addSubtab('Data', 'isl-out-util',  'Out [%]', { metric: 'utilization_out', type: CHART_TYPE.line, stacked: false }, { setAggregated: true, label: "Port", properties: islProperties() });

    // Frame tab
    factory.addSubtab('Frame', 'isl-frames-in',  'In',  { metric: 'frames_in',  type: CHART_TYPE.line, stacked: false }, { setAggregated: true, label: "Port", properties: islProperties() });
    factory.addSubtab('Frame', 'isl-frames-out', 'Out', { metric: 'frames_out', type: CHART_TYPE.line, stacked: false }, { setAggregated: true, label: "Port", properties: islProperties() });

    // BB Credits standalone tab
    factory.addTab('BB Credits', { metric: 'bb_credits', type: CHART_TYPE.line, stacked: false }, { tabId: 'isl-bb-credits', setAggregated: true, label: "Port", properties: islProperties() });

    // Error tab
    factory.addSubtab('Error', 'isl-crc-errors',     'CRC',            { metric: 'crc_errors', type: CHART_TYPE.line, stacked: false }, { setAggregated: true, label: "Port", properties: islProperties() });
    factory.addSubtab('Error', 'isl-pcs-errors',     'PCS',            { metric: 'pcs_errors', type: CHART_TYPE.line, stacked: false }, { setAggregated: true, label: "Port", properties: islProperties() });
    factory.addSubtab('Error', 'isl-enc-out',        'ENC out',        { metric: 'enc_out',    type: CHART_TYPE.line, stacked: false }, { setAggregated: true, label: "Port", properties: islProperties() });
    factory.addSubtab('Error', 'isl-disc-c3-frames', 'Disc C3 frames', { metric: 'disc_c3',    type: CHART_TYPE.line, stacked: false }, { setAggregated: true, label: "Port", properties: islProperties() });
    factory.addSubtab('Error', 'isl-link-fail',      'Link fail',      { metric: 'link_fail',  type: CHART_TYPE.line, stacked: false }, { setAggregated: true, label: "Port", properties: islProperties() });
    factory.addSubtab('Error', 'isl-loss-sync',      'Loss sync',      { metric: 'loss_sync',  type: CHART_TYPE.line, stacked: false }, { setAggregated: true, label: "Port", properties: islProperties() });

    this.page = new Page(title, factory.getTabs());
    return this.page;
  }
}

export class SanHistoricalreportsPage extends SimpleSanPage {
  async getPage() {
    return await generateHistoricalReportPage(this.request, 'san', 'device');
  }
}

export class SanTopPage extends SimpleSanPage {
  title: string = 'TOP';

  async getPage() {
    let tabs: Tab[] = [];

    const customPortTop = CustomTop.generateRequestBox(
      'san',
      'sanport',
      ['data_in', 'data_out', 'utilization_in', 'utilization_out', 'sfp_power_in', 'sfp_power_out'],
      ['device'],
      undefined,
      true,
      true
    );

    tabs.push({
      title: 'Port',
      content: [customPortTop],
    });

    this.page = new Page(this.title, tabs);
    return this.page;
  }
}

export class SanHeatmapPage extends SimpleSanPage {
  title: string = 'Heatmap';

  async getTab(tab: string) {
    if (tab === 'in') {
      const heatmap = new HeatmapSan(this.request);

      const heatmapBox = await heatmap.gen();
      const dataIn = (heatmapBox.heatmapBox as HeatmapBox).metrics.find(m => m.metric === 'data_in_util');

      return {
        title: 'SAN In',
        content: [],
        subTabs: [
          {
            title: 'Heatmap',
            content: [{
              type: BOX_TYPE.HeatmapBox,
              metrics: dataIn ? [dataIn] : []
            }, heatmapBox.textBox]
          }, {
            title: 'Table',
            content: dataIn ? [await heatmap.table("data_in_util")] : []
          }
        ]
      };
    } else if (tab === 'out') {
      const heatmap = new HeatmapSan(this.request);

      const heatmapBox = await heatmap.gen();
      const dataOut = (heatmapBox.heatmapBox as HeatmapBox).metrics.find(m => m.metric === 'data_out_util');

      return {
        title: 'SAN Out',
        content: [],
        subTabs: [
          {
            title: 'Heatmap',
            content: [{
              type: BOX_TYPE.HeatmapBox,
              metrics: dataOut ? [dataOut] : []
            }, heatmapBox.textBox]
          }, {
            title: 'Table',
            content: dataOut ? [await heatmap.table("data_out_util")] : []
          }
        ]
      };
    } else {
      throw new NotFoundException();
    }
  }

  async getPage() {
    let title = 'Heatmap';

    let tabs: Tab[] = [];

    const heatmap = new HeatmapSan(this.request);

    tabs.push({
      title: 'Heatmap',
      content:
        Object.values(await heatmap.gen())
      ,
    });

    tabs.push({
      title: 'Ports',
      content: [
        await heatmap.table()
      ],
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class SanHealthstatusPage extends SimpleSanPage {
  title: string = 'Health Status';

  async getPage() {
    let title = 'Health Status';

    let tabs: Tab[] = [];

    let portHealthStatus: PortHealthStatusBox = {
      type: BOX_TYPE.PortHealthStatusBox,
      hwTypes: []
    };

    let customStatuses: Array<{ color: string, label: string; }> = [];
    const variables = await getDataSource().getRepository(MicroserviceVariables).find({
      where: {
        hw_type: 'sancisco',
        key: Like(`%OSR_%`)
      }
    });
    for (const variable of variables) {
      const label = variable.key.replace("OSR_", "");
      customStatuses.push({
        label: label,
        color: variable.value
      });
    }

    let osrColorMapping = {};

    let colorMapping = { ...SAN_PORT_COLOR_MAPPING };
    const operationalStatusReason = [...SAN_PORT_OPERATIONAL_STATUS_REASON];

    for (const status of operationalStatusReason) {
      osrColorMapping[status.label] = status.color;
    }

    // apply custom status
    for (const customStatus of customStatuses) {
      osrColorMapping[customStatus.label] = customStatus.color;
      const fStatus = operationalStatusReason.find(osr => osr.label == customStatus.label);
      if (fStatus) {
        fStatus.color = customStatus.color;
      } else {
        operationalStatusReason.push(customStatus);
      }
    }

    const legends: { [hwType: string]: PortHealthStatusLegend[]; } = {
      'sanbrcd': [
        {
          'type': 'physicalStatus',
          'label': "Physical status",
          'statuses': [
            { 'color': colorMapping['inSync'], 'label': 'inSync', 'text': 'The module is receiving light and is in sync.' },
            { 'color': colorMapping['validating'], 'label': 'validating', 'text': 'The module is being validated.' },
            { 'color': colorMapping['noCard'], 'label': 'noCard', 'text': 'No card is present in this switch slot.' },
            { 'color': colorMapping['noTransceiver'], 'label': 'noTransceiver', 'text': 'No Transceiver module in this port. (Transceiver is the generic name for GBIC, SFP, and so on' },
            { 'color': colorMapping['noSigDet'], 'label': 'noSigDet', 'text': 'No Signal is detected in the port.' },
            { 'color': colorMapping['unknown'], 'label': 'unknown', 'text': 'The module is unknown.' },
            { 'color': colorMapping['noLight'], 'label': 'noLight', 'text': 'The module is not receiving light.' },
            { 'color': colorMapping['noSync'], 'label': 'noSync', 'text': 'The module is receiving light but is out of sync.' },
            { 'color': colorMapping['lockRef'], 'label': 'lockRef', 'text': 'Port is locking to the reference signal.' },
            { 'color': colorMapping['laserFault'], 'label': 'laserFault', 'text': 'The module is signaling a laser fault. (defective GBIC)' },
            { 'color': colorMapping['portFault'], 'label': 'portFault', 'text': 'The port is marked faulty. (defective GBIC, cable, or device)' },
            { 'color': colorMapping['diagFault'], 'label': 'diagFault', 'text': 'The port failed diagnostics. (defective G_Port or FL_Port card or motherboard)' },
            { 'color': colorMapping['invalidModule'], 'label': 'lockRef', 'text': 'The module is invalid.' },
          ]
        },
        {
          'type': 'operationalStatus',
          'label': "Operational status",
          'statuses': [
            { 'color': colorMapping['online'], 'label': 'online', 'text': 'User frames can be passed.' },
            { 'color': colorMapping['unknown'], 'label': 'unknown', 'text': 'The port module is physically absent.' },
            { 'color': colorMapping['offline'], 'label': 'offline', 'text': 'No user frames can be passed.' },
            { 'color': colorMapping['faulty'], 'label': 'faulty', 'text': 'The port module is physically faulty.' },
          ]
        }
      ],
      'sancisco': [
        {
          'type': 'adminStatus',
          'label': "Admin status",
          "text": "The desired state of the interface.",
          'statuses': [
            { 'color': colorMapping['up'], 'label': 'up' },
            { 'color': colorMapping['down'], 'label': 'down' },
            { 'color': colorMapping['testing'], 'label': 'testing' },
          ]
        },
        {
          'type': 'operationalStatus',
          'label': "Operational status",
          "text": "The current operational state of the interface.",
          'statuses': [
            { 'color': colorMapping['up'], 'label': 'up' },
            { 'color': colorMapping['notPresent'], 'label': 'notPresent' },
            { 'color': colorMapping['unknown'], 'label': 'unknown' },
            { 'color': colorMapping['down'], 'label': 'down' },
            { 'color': colorMapping['testing'], 'label': 'testing' },
            { 'color': colorMapping['lowerLayerDown'], 'label': 'lowerLayerDown' }
          ]
        },
        {
          'type': 'operationalStatusReason',
          'label': "Operational status reason",
          'text': "The cause of current operational state of the port.",
          'statuses': operationalStatusReason
        }
      ],
      'sannav': [
        {
          'type': 'physicalStatus',
          'label': "Physical status",
          'statuses': [
            { 'color': colorMapping['In_Sync'], 'label': 'In_Sync', 'text': 'The module is receiving light and in sync.' },
            { 'color': colorMapping['Online'], 'label': 'Online', 'text': 'The port is up and running.' },
            { 'color': colorMapping['Mod_Val'], 'label': 'Mod_Val', 'text': 'Module validation in process.' },
            { 'color': colorMapping['No_Card'], 'label': 'No_Card', 'text': 'No interface card present.' },
            { 'color': colorMapping['No_Module'], 'label': 'No_Module', 'text': 'No module (GBIC or other) present.' },
            { 'color': colorMapping['No_SigDet'], 'label': 'No_SigDet', 'text': 'No signal is detected on the port. For 16Gb/s-capable interchassis link (ICL) ports, this state replaces the No_Light indicator. It indicates that a quad small form-factor pluggable (QSFP) has been installed but is not connected with a cable.' },
            { 'color': colorMapping['No_Light'], 'label': 'No_Light', 'text': 'The module is not receiving light. This state is not applicable to 16Gb/s-capable interchassis link (ICL) ports.' },
            { 'color': colorMapping['No_Sync'], 'label': 'No_Sync', 'text': 'The module is receiving light but is out of sync.' },
            { 'color': colorMapping['Lock_Ref'], 'label': 'Lock_Ref', 'text': 'The port is locking to the reference signal.' },
            { 'color': colorMapping['Offline'], 'label': 'Offline', 'text': 'A port connection is not established (for virtual ports only).' },
            { 'color': colorMapping['Disabled'], 'label': 'Disabled', 'text': 'The port is disabled.' },
            { 'color': colorMapping['Testing'], 'label': 'Testing', 'text': 'The port is running diagnostics.' },
            { 'color': colorMapping['Transient'], 'label': 'Transient', 'text': 'The port is disabled and re-enabled by MAPS to recover from the bottleneck condition caused by the target device.' },
            { 'color': colorMapping['Laser_Flt'], 'label': 'Laser_Flt', 'text': 'The module is signaling a laser fault.' },
            { 'color': colorMapping['Port_Flt'], 'label': 'Port_Flt', 'text': 'The port is marked faulty.' },
            { 'color': colorMapping['Hard_Flt'], 'label': 'Hard_Flt', 'text': 'The port is hard faulted.' },
            { 'color': colorMapping['Mod_Inv'], 'label': 'Mod_Inv', 'text': 'Module speed mismatch or incompatible SFP.' },
            { 'color': colorMapping['Mod_Uns'], 'label': 'Mod_Uns', 'text': 'Module unsupported.' },
          ]
        },
        {
          'type': 'operationalStatus',
          'label': "Operational status",
          'statuses': [
            { 'color': colorMapping['Online'], 'label': 'Online', 'text': 'User frames can be passed.' },
            { 'color': colorMapping['Unknown'], 'label': 'Unknown', 'text': 'The port module is physically absent.' },
            { 'color': colorMapping['Offline'], 'label': 'Offline', 'text': 'No user frames can be passed.' },
            { 'color': colorMapping['Faulty'], 'label': 'Faulty', 'text': 'The port module is physically faulty.' },
          ]
        }
      ],
      'sanbrcdrestapi': [
        {
          'type': 'physicalStatus',
          'label': "Physical status",
          'statuses': [
            { 'color': colorMapping['online'], 'label': 'online', 'text': 'The port is up and running.' },
            { 'color': colorMapping['offline'], 'label': 'offline', 'text': 'Connection not established (only for virtual ports).' },
            { 'color': colorMapping['testing'], 'label': 'testing', 'text': 'Running Diagnostics.' },
            { 'color': colorMapping['faulty'], 'label': 'faulty', 'text': 'Port is marked faulty.' },
            { 'color': colorMapping['e_port'], 'label': 'e_port', 'text': 'Port is an E_Port.' },
            { 'color': colorMapping['f_port'], 'label': 'f_port', 'text': 'Port is an F_Port.' },
            { 'color': colorMapping['segmented'], 'label': 'segmented', 'text': 'Port has segmented.' },
            { 'color': colorMapping['unknown'], 'label': 'unknown', 'text': 'No interface card present.' },
            { 'color': colorMapping['no_port'], 'label': 'no_port', 'text': 'state unknown.' },
            { 'color': colorMapping['no_module'], 'label': 'no_module', 'text': 'No module (GBIC or other) present.' },
            { 'color': colorMapping['laser_flt'], 'label': 'laser_flt', 'text': 'Module is signaling a laser fault.' },
            { 'color': colorMapping['no_light'], 'label': 'no_light', 'text': 'The module is not receiving light.' },
            { 'color': colorMapping['no_sync'], 'label': 'no_sync', 'text': 'Module is receiving light but out of sync.' },
            { 'color': colorMapping['in_sync'], 'label': 'in_sync', 'text': 'Module is receiving light and is in sync.' },
            { 'color': colorMapping['port_flt'], 'label': 'port_flt', 'text': 'Defective GBIC, SFP, cable or device.' },
            { 'color': colorMapping['hard_flt'], 'label': 'hard_flt', 'text': 'Hard fault.' },
            { 'color': colorMapping['diag_flt'], 'label': 'diag_flt', 'text': 'Defective G-port, FL port card or motherboard.' },
            { 'color': colorMapping['lock_ref'], 'label': 'lock_ref', 'text': 'The port is locking to the reference signal.' },
            { 'color': colorMapping['mod_inv'], 'label': 'mod_inv', 'text': 'Invalid module.' },
            { 'color': colorMapping['mod_val'], 'label': 'mod_val', 'text': 'Module validation in process.' },
            { 'color': colorMapping['no_sigdet'], 'label': 'no_sigdet', 'text': 'No HSS Signal.' },
            { 'color': colorMapping['mod_flt'], 'label': 'mod_flt', 'text': 'Module is Faulted.' },
            { 'color': colorMapping['mod_uns'], 'label': 'mod_uns', 'text': 'Module is not supported or 2nd channel of dual-ported SFP-DD with single-ported SFP+ inserted.' },
          ]
        },
        {
          'type': 'operationalStatus',
          'label': "Operational status",
          'statuses': [
            { 'color': colorMapping['Online'], 'label': 'Online', 'text': 'User frames can be passed.' },
            { 'color': colorMapping['Undefined'], 'label': 'Undefined', 'text': 'The port module is physically absent.' },
            { 'color': colorMapping['Offline'], 'label': 'Offline', 'text': 'No user frames can be passed.' },
            { 'color': colorMapping['Faulty'], 'label': 'Faulty', 'text': 'The port module is physically faulty.' },
            { 'color': colorMapping['Testing'], 'label': 'Testing', 'text': 'The port is in testing mode.' },
          ]
        }
      ],
    };


    let devices: ObjectItem[] = [];
    let devicePorts: ObjectItem[] = [];
    if (this.itemId) {
      devices = await this.objectItemsRepository.find({
        where: {
          item_id: this.itemId,
        }
      });
    } else {
      devices = await this.objectItemsRepository.find({
        relations: {
          hw_type_entity: true,
          health_status: true,
          hostcfg_relations: {
            _hostcfg: true
          }
        },
        where: {
          hw_type_entity: {
            class: 'san'
          },
          subsystem: 'device',
        }
      });

      const hs = new HealthStatus().setAcl(this.request);
      let healthStatus = hs.generateBasicTableInHsBox(devices, "Switch");
      let history = hs.getHistory(ClassKey.SAN, "device");
      tabs.push({
        title: 'Health Status',
        content: [await healthStatus],
      });
      tabs.push({
        title: 'Device History',
        content: [await history],
      });
      //tabs.push({
      //  title: 'SANnav events',
      //  content: [await history],
      //});
    }

    devicePorts = await this.objectItemsRepository.find({
      relations: {
        properties: true,
        parents: true
      },
      where: {
        subsystem: 'sanport',
        properties: {
          property_name: In(['operational_status', 'physical_status', 'operational_status_reason', 'admin_status'])
        },
        parents: {
          parent: In(devices.map(i => i.item_id))
        }
      }
    });

    let sanbrcd: PortHealthStatusHwType = {
      label: 'Brocade (SNMP)',
      devices: [],
      legends: legends['sanbrcd']
    };
    let sanbrcdrestapi: PortHealthStatusHwType = {
      label: 'Brocade (REST API)',
      devices: [],
      legends: legends['sanbrcdrestapi']
    };
    let sannav: PortHealthStatusHwType = {
      label: 'Brocade (SANnav)',
      devices: [],
      legends: legends['sannav']
    };
    let cisco: PortHealthStatusHwType = {
      label: 'Cisco',
      devices: [],
      legends: legends['sancisco']
    };

    for (const device of devices) {
      let dPorts = devicePorts.filter(p => p.parents[0]?.parent === device.item_id);
      if (dPorts.length === 0) {
        continue;
      }

      const deviceUrl = URL.generate(device.hw_type, device.subsystem, device.item_id, undefined, undefined, this.group_id);
      let ports: PortHealthStatusPort[] = [];

      for (const port of dPorts) {
        if (port.properties.length >= 2) {

          let propertiesMap = {};
          for (const property of port.properties) {
            propertiesMap[property.property_name] = property.property_value;
          }
          ports.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));

          ports.push({
            label: port.label,
            url: URL.generate(port.hw_type, port.subsystem, port.item_id, undefined, undefined, this.group_id),
            physicalStatus: (port.hw_type === 'sanbrcd' || port.hw_type === 'sannav' || port.hw_type === 'sanbrcdrestapi') && propertiesMap['physical_status'] ? propertiesMap['physical_status'] : undefined,
            physicalStatusColor: (port.hw_type === 'sanbrcd' || port.hw_type === 'sannav' || port.hw_type === 'sanbrcdrestapi') && propertiesMap['physical_status'] ? colorMapping[propertiesMap['physical_status']] : undefined,
            operationalStatus: propertiesMap['operational_status'] ? propertiesMap['operational_status'] : undefined,
            operationalStatusColor: propertiesMap['operational_status'] ? colorMapping[propertiesMap['operational_status']] : undefined,
            operationalStatusReason: propertiesMap['operational_status_reason'] ? propertiesMap['operational_status_reason'] : undefined,
            operationalStatusReasonColor: propertiesMap['operational_status_reason'] ? osrColorMapping[propertiesMap['operational_status_reason']] : undefined,
            adminStatus: port.hw_type === 'sancisco' && propertiesMap['physical_status'] ? propertiesMap['physical_status'] : undefined,
            adminStatusColor: port.hw_type === 'sancisco' && propertiesMap['physical_status'] ? colorMapping[propertiesMap['physical_status']] : undefined,
          });
        }
      }

      if (device.hw_type === 'sanbrcd') {
        sanbrcd['devices'].push({
          label: device.label,
          url: deviceUrl,
          ports: ports
        });
      } else if (device.hw_type === 'sanbrcdrestapi') {
        sanbrcdrestapi['devices'].push({
          label: device.label,
          url: deviceUrl,
          ports: ports
        });
      } else if (device.hw_type === 'sannav') {
        sannav['devices'].push({
          label: device.label,
          url: deviceUrl,
          ports: ports
        });
      } else if (device.hw_type === 'sancisco') {
        cisco['devices'].push({
          label: device.label,
          url: deviceUrl,
          ports: ports
        });
      }
    }

    if (sanbrcd.devices.length >= 1) {
      portHealthStatus.hwTypes.push(sanbrcd);
    }

    if (sanbrcdrestapi.devices.length >= 1) {
      portHealthStatus.hwTypes.push(sanbrcdrestapi);
    }

    if (sannav.devices.length >= 1) {
      portHealthStatus.hwTypes.push(sannav);
    }

    if (cisco.devices.length >= 1) {
      portHealthStatus.hwTypes.push(cisco);
    }

    // Switch detail (sanrestapi only)
    if (this.itemId) {
      for (const device of devices) {
        if (device.hw_type === 'sanbrcdrestapi') {
          const itemProperties = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'hs_detail' } });

          const detailText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Switch detail"
          };

          // header
          let detailTable = this.table()
            //.addHeader({ value: 'ID' })
            .addHeader({ value: 'Type' })
            .addHeader({ value: 'Status' })
            .addHeader({ value: 'Description' });

          if (itemProperties) {
            for (const items of itemProperties) {
              const data = (JSON.parse(items.property_value));
              //console.log(data);

              for (const row of data) {
                detailTable.addRow([
                  //{ order: 0, value: row.id },
                  { order: 0, value: row.name },
                  { order: 1, value: row.status },
                  { order: 2, value: row.description },
                ]);
              }
            }
          }
          else {
            detailTable.addRow([
              { order: 0, value: '' },
              { order: 1, value: '' },
              { order: 2, value: '' },
            ]);
          }

          portHealthStatus.tabs = [
            {
              title: "Switch detail",
              content: [
                detailText,
                detailTable.generateBox(),
              ],
            }
          ];
        };

      }
    }

    // Events (Brocade only)
    if (this.itemId) {
      for (const device of devices) {
        if (device.hw_type === 'sanbrcd') {
          const itemProperties = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'events' } });

          const eventsText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Events"
          };

          // header
          let eventsTable = this.table()
            //.addHeader({ value: 'ID' })
            .addHeader({ value: 'Date/Time' })
            .addHeader({ value: 'Severity' })
            .addHeader({ value: 'Description' });

          if (itemProperties) {
            for (const items of itemProperties) {
              const data = (JSON.parse(items.property_value));
              //console.log(data);

              for (const row of data) {
                eventsTable.addRow([
                  //{ order: 0, value: row.id },
                  { order: 0, value: row.time },
                  { order: 1, value: row.severity },
                  { order: 2, value: row.description },
                ]);
              }
            }
          }
          else {
            eventsTable.addRow([
              { order: 0, value: '' },
              { order: 1, value: '' },
              { order: 2, value: '' },
            ]);
          }

          portHealthStatus.tabs = [
            {
              title: "Events",
              content: [
                eventsText,
                eventsTable.generateBox(),
              ],
            }
          ];
        };
        if (device.hw_type === 'sannav') {
          const itemProperties = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'events' } });

          const eventsText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Events"
          };

          // header
          let eventsTable = this.table()
            //.addHeader({ value: 'ID' })
            .addHeader({ value: 'Date/Time' })
            .addHeader({ value: 'Severity' })
            .addHeader({ value: 'Category' })
            .addHeader({ value: 'Source name' })
            .addHeader({ value: 'Source address' })
            .addHeader({ value: 'Description' });

          if (itemProperties) {
            for (const items of itemProperties) {
              const data = (JSON.parse(items.property_value));
              //console.log(data);

              for (const row of data) {
                eventsTable.addRow([
                  //{ order: 0, value: row.id },
                  { order: 0, value: row.time },
                  { order: 1, value: row.severity },
                  { order: 2, value: row.event_category },
                  { order: 3, value: row.source_name },
                  { order: 4, value: row.source_address },
                  { order: 5, value: row.description },
                ]);
              }
            }
          }
          else {
            eventsTable.addRow([
              { order: 0, value: '' },
              { order: 1, value: '' },
              { order: 2, value: '' },
              { order: 3, value: '' },
              { order: 4, value: '' },
              { order: 5, value: '' },
            ]);
          }

          portHealthStatus.tabs = [
            {
              title: "Events",
              content: [
                eventsText,
                eventsTable.generateBox(),
              ],
            }
          ];

        }
      }
    }

    // port details table
    tabs.push({
      title: 'Details',
      content: [portHealthStatus],
    });

    // SANnav events in global HS
    if (!this.itemId) {
      const sannavmgmt = await getDataSource().getRepository(ObjectItem).findBy({ hw_type: In(['sannav']), subsystem: 'mgmt' });

      if (sannavmgmt) {
        for (const mgmt of sannavmgmt) {
          if (mgmt.item_id) {
            const itemProperties = await this.itemPropertiesRepository.find({ where: { item_id: mgmt.item_id, property_name: 'events' } });

            const eventsText: TextBox = {
              type: BOX_TYPE.TextBox,
              styleClass: TEXT_STYLE_CLASS.h2,
              text: "SANnav Events"
            };

            // header
            let eventsTable = this.table()
              //.addHeader({ value: 'ID' })
              .addHeader({ value: 'Date/Time' })
              .addHeader({ value: 'Severity' })
              .addHeader({ value: 'Category' })
              .addHeader({ value: 'Source name' })
              .addHeader({ value: 'Source address' })
              .addHeader({ value: 'Description' });

            if (itemProperties) {
              for (const items of itemProperties) {
                const data = (JSON.parse(items.property_value));
                //console.log(data);

                for (const row of data) {
                  eventsTable.addRow([
                    //{ order: 0, value: row.id },
                    { order: 0, value: row.time },
                    { order: 1, value: row.severity },
                    { order: 2, value: row.event_category },
                    { order: 3, value: row.source_name },
                    { order: 4, value: row.source_address },
                    { order: 5, value: row.description },
                  ]);
                }
              }
            }
            else {
              eventsTable.addRow([
                { order: 0, value: '' },
                { order: 1, value: '' },
                { order: 2, value: '' },
                { order: 3, value: '' },
                { order: 4, value: '' },
                { order: 5, value: '' },
              ]);
            }

            tabs.push({
              title: 'SANnav events',
              content: [
                eventsText,
                eventsTable.generateBox(),
              ],
            });
          }
        }
      }
    }

    this.page = new Page(title, tabs);
    return this.page;
  }

}

export class SanGroupconfigurationPage extends SanPage {
  async getPage() {
    const hwTypes: MenuFormPageItem[] = [
      {
        hwType: "sancisco",
        subsystem: "device",
        class: ClassKey.SAN
      }
    ];
    this.page = new Page("Cisco Groups", [], { title: "Cisco", hwTypes: hwTypes });
    return this.page;
  }
}

export class SanGroupFolder extends SanSubsystemFolder {

  subsystem: string = "group";

  async getChildren(request?: Request, group_id?: string) {
    let menuItems = [];
    let user = null;
    if (this.request) {
      user = await User.getUserByRequest(this.request);
    } else if (request) {
      user = await User.getUserByRequest(request);
    }
    const sGroup = await this.serverGroupsRepository.findOne({
      where: {
        server_group_id: this.itemId,
        server_group_items: {
          isPrimary: true
        },
        user_id: user ? user.user_id : undefined
      },
      relations: {
        server_group_items: {
          _item: true
        }
      }
    });

    if (sGroup) {
      for (const { _item: item } of sGroup.server_group_items) {
        if (item?.label) {
          menuItems.push(
            new MenuFolder(
              item.label,
              item.hw_type + "/device?ids=" + item.item_id + "&group_id=" + this.itemId,
              item.hw_type,
              "device",
              item.item_id,
              SanDeviceFolder
            )
          );
        }
      }
    }

    this.children = menuItems;
    return menuItems;
  }
}

export class SanTotalsPage extends SimpleSanPage {
  async getPage() {
    const title = 'Totals';

    const devicesIds = (await this.objectItemsRepository.find({
      relations: { hw_type_entity: true },
      where: { subsystem: 'device', hw_type_entity: { class: 'san' } }
    })).map((device) => device.item_id);

    const factory = new TabFactory(ClassKey.SAN, HwTypeKey.SANBRCD, 'device', devicesIds);

    // Data tab
    factory.addSubtab('Data', 'san-data-in-bytes',  'In [B]',  { metric: 'data_in',       type: CHART_TYPE.area, stacked: true }, { setAggregated: true });
    factory.addSubtab('Data', 'san-data-out-bytes', 'Out [B]', { metric: 'data_out',      type: CHART_TYPE.area, stacked: true }, { setAggregated: true });
    factory.addSubtab('Data', 'san-data-in-bits',   'In [b]',  { metric: 'bits_data_in',  type: CHART_TYPE.area, stacked: true }, { setAggregated: true });
    factory.addSubtab('Data', 'san-data-out-bits',  'Out [b]', { metric: 'bits_data_out', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

    // Frame tab
    factory.addSubtab('Frame', 'san-frames-in',  'In',  { metric: 'frames_in',  type: CHART_TYPE.area, stacked: true }, { setAggregated: true });
    factory.addSubtab('Frame', 'san-frames-out', 'Out', { metric: 'frames_out', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

    // BB Credits standalone tab
    factory.addTab('BB Credits', { metric: 'bb_credits', type: CHART_TYPE.line, stacked: false }, { tabId: 'san-bb-credits', setAggregated: true });

    // Error tab
    factory.addSubtab('Error', 'san-total-errors',   'Total',          { metric: 'total_errors', type: CHART_TYPE.line, stacked: false }, { setAggregated: true });
    factory.addSubtab('Error', 'san-crc-errors',     'CRC',            { metric: 'crc_errors',   type: CHART_TYPE.line, stacked: false }, { setAggregated: true });
    factory.addSubtab('Error', 'san-pcs-errors',     'PCS',            { metric: 'pcs_errors',   type: CHART_TYPE.line, stacked: false }, { setAggregated: true });
    factory.addSubtab('Error', 'san-enc-out',        'ENC out',        { metric: 'enc_out',      type: CHART_TYPE.line, stacked: false }, { setAggregated: true });
    factory.addSubtab('Error', 'san-disc-c3-frames', 'Disc C3 frames', { metric: 'disc_c3',      type: CHART_TYPE.line, stacked: false }, { setAggregated: true });
    factory.addSubtab('Error', 'san-link-fail',      'Link fail',      { metric: 'link_fail',    type: CHART_TYPE.line, stacked: false }, { setAggregated: true });
    factory.addSubtab('Error', 'san-loss-sync',      'Loss sync',      { metric: 'loss_sync',    type: CHART_TYPE.line, stacked: false }, { setAggregated: true });

    // System tab
    factory.addSubtab('System', 'san-cpu',    'CPU',          { metric: 'cpu_system',                type: CHART_TYPE.line, stacked: false }, { setAggregated: true, help: cpu_mem_help });
    factory.addSubtab('System', 'san-memory', 'Memory',       { metric: 'memory_used',               type: CHART_TYPE.line, stacked: false }, { setAggregated: true });
    factory.addSubtab('System', 'san-mem-pc', 'Memory %',     { metric: 'memory_used_percent',       type: CHART_TYPE.line, stacked: false }, { setAggregated: true });
    factory.addSubtab('System', 'san-flash',  'Flash Memory', { metric: 'flash_memory_used_percent', type: CHART_TYPE.line, stacked: false }, { setAggregated: true });

    // SFP Power tab (only for Brocade/SANnav ports)
    const ports = await this.objectItemsRepository.find({
      where: {
        parents: { _parent: { subsystem: 'device', hw_type: In(['sanbrcd', 'sannav', 'sanbrcdrestapi']) } },
        hw_type: In(['sanbrcd', 'sannav', 'sanbrcdrestapi']),
        subsystem: 'sanport'
      },
      relations: { parents: { _parent: true } }
    });

    if (ports.length > 0) {
      const portsIds = ports.map((item) => item.item_id);

      factory.setItems(portsIds);
      factory.setSubsystem('sanport');

      factory.addSubtab('SFP Power', 'san-sfp-power-in',  'In',  { metric: 'sfp_power_in',  type: CHART_TYPE.line, stacked: false }, { setAggregated: true, skipNull: true, parent: { label: 'Switch Name', subsystem: 'device' } });
      factory.addSubtab('SFP Power', 'san-sfp-power-out', 'Out', { metric: 'sfp_power_out', type: CHART_TYPE.line, stacked: false }, { setAggregated: true, skipNull: true, parent: { label: 'Switch Name', subsystem: 'device' } });

      let portTable = this.table()
        .addHeader({ value: 'Switch' })
        .addHeader({ value: 'Port' })
        .addHeader({ value: 'SFP Power in',  unit: UNIT.sfp_power_in,  number: true })
        .addHeader({ value: 'SFP Power out', unit: UNIT.sfp_power_out, number: true });

      const lastValues = await (new MetricsWrapper(['sfp_power_in', 'sfp_power_out'], portsIds)).getLastHourValueFromTable();
      for (const port of ports) {
        const device = port.parents.find(parent => parent._parent.subsystem === 'device');
        if (lastValues[port.item_id]) {
          const value_in  = lastValues[port.item_id]['sfp_power_in'];
          const value_out = lastValues[port.item_id]['sfp_power_out'];
          if (value_in || value_out) {
            portTable.addRow([
              { order: 0, value: device ? device._parent.label : 'undefined' },
              { order: 1, value: port.label, url: URL.generate(port.hw_type, 'sanport', port.item_id) },
              { order: 2, value: value_in  ? value_in  : null },
              { order: 3, value: value_out ? value_out : null },
            ]);
          }
        }
      }
      portTable.sortByIndex(3, true);
      portTable.sortByIndex(2, true);

      factory.addContentSubtab('SFP Power', 'san-sfp-power-table', 'Table', [portTable.generateBox()]);
    }

    this.page = new Page(title, factory.getTabs());
    return this.page;
  }
}

export class SanDevicetotalsPage extends SimpleSanPage {
  async getPage() {
    const device = await this.objectItemsRepository.findOneBy({ item_id: this.itemId });
    if (!device) return new Page('Totals', []);
    const hwType = device.hw_type;

    const parentChildren = await this.itemRelationsRepository.find({ where: { parent: this.itemId.toString() } });
    const childrenIds = parentChildren.map(r => r.child);
    const sanportItems = await this.objectItemsRepository.find({
      where: { item_id: In(childrenIds), subsystem: 'sanport' }
    });
    const portIds = sanportItems.map(p => p.item_id);

    const factory = new TabFactory(ClassKey.SAN, hwType as HwTypeKey, 'sanport', portIds);

    // ── Data tab ──────────────────────────────────────────────────────────────
    factory.addSubtab('Data', 'san-data-in-bytes',    'In [B]',  { metric: 'data_in',         type: CHART_TYPE.area, stacked: true }, { setAggregated: true });
    factory.addSubtab('Data', 'san-data-out-bytes',   'Out [B]', { metric: 'data_out',        type: CHART_TYPE.area, stacked: true }, { setAggregated: true });
    factory.addSubtab('Data', 'san-data-in-bits',     'In [b]',  { metric: 'bits_data_in',    type: CHART_TYPE.area, stacked: true }, { setAggregated: true });
    factory.addSubtab('Data', 'san-data-out-bits',    'Out [b]', { metric: 'bits_data_out',   type: CHART_TYPE.area, stacked: true }, { setAggregated: true });
    factory.addSubtab('Data', 'san-data-in-percent',  'In [%]',  { metric: 'utilization_in',  type: CHART_TYPE.line, stacked: false }, { setAggregated: true });
    factory.addSubtab('Data', 'san-data-out-percent', 'Out [%]', { metric: 'utilization_out', type: CHART_TYPE.line, stacked: false }, { setAggregated: true });

    // ── Frame tab — only hwTypes with frames_in/frames_out (not sannav) ──────
    if (hwType !== 'sannav') {
      factory.addSubtab('Frame', 'san-frames-in',  'In',  { metric: 'frames_in',  type: CHART_TYPE.area, stacked: true }, { setAggregated: true });
      factory.addSubtab('Frame', 'san-frames-out', 'Out', { metric: 'frames_out', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });
    }

    // ── BB Credits standalone tab ──────────────────────────────────────────────
    factory.addTab('BB Credits', { metric: 'bb_credits', type: CHART_TYPE.line, stacked: false }, { tabId: 'san-bb-credits', setAggregated: true });

    // ── Error tab — same order as SanTotalsPage: Total, CRC, PCS, ENC out, Disc C3, Link fail, Loss sync
    // Total is a device-level metric
    factory.setItems([this.itemId]);
    factory.setSubsystem('device');
    factory.addSubtab('Error', 'san-total-errors', 'Total', { metric: 'total_errors', type: CHART_TYPE.line, stacked: false });
    factory.setItems(portIds);
    factory.setSubsystem('sanport');
    factory.addSubtab('Error', 'san-crc-errors', 'CRC', { metric: 'crc_errors', type: CHART_TYPE.line, stacked: false }, { setAggregated: true });
    // sancisco has only CRC + Link fail + Loss sync; others add PCS, ENC out, Disc C3
    if (hwType !== 'sancisco') {
      factory.addSubtab('Error', 'san-pcs-errors',     'PCS',            { metric: 'pcs_errors', type: CHART_TYPE.line, stacked: false }, { setAggregated: true });
      factory.addSubtab('Error', 'san-enc-out',        'ENC out',        { metric: 'enc_out',    type: CHART_TYPE.line, stacked: false }, { setAggregated: true });
      factory.addSubtab('Error', 'san-disc-c3-frames', 'Disc C3 frames', { metric: 'disc_c3',    type: CHART_TYPE.line, stacked: false }, { setAggregated: true });
    }
    factory.addSubtab('Error', 'san-link-fail',  'Link fail', { metric: 'link_fail',  type: CHART_TYPE.line, stacked: false }, { setAggregated: true });
    factory.addSubtab('Error', 'san-loss-sync',  'Loss sync', { metric: 'loss_sync',  type: CHART_TYPE.line, stacked: false }, { setAggregated: true });

    // ── System tab — switch to device level ───────────────────────────────────
    factory.setItems([this.itemId]);
    factory.setSubsystem('device');
    factory.addSubtab('System', 'san-cpu', 'CPU', { metric: 'cpu_system', type: CHART_TYPE.line, stacked: false }, { help: cpu_mem_help });
    if (hwType === 'sanbrcdrestapi') {
      factory.addSubtab('System', 'san-memory', 'Memory',       { metric: 'memory_used',               type: CHART_TYPE.line, stacked: false });
      factory.addSubtab('System', 'san-mem-pc', 'Memory %',     { metric: 'memory_used_percent',       type: CHART_TYPE.line, stacked: false });
      factory.addSubtab('System', 'san-flash',  'Flash Memory', { metric: 'flash_memory_used_percent', type: CHART_TYPE.line, stacked: false });
    } else {
      factory.addSubtab('System', 'san-mem-pc', 'Memory %', { metric: 'memory_used_percent', type: CHART_TYPE.line, stacked: false });
    }

    // ── SFP Power tab (sanbrcd, sanbrcdrestapi, sannav; not sancisco) ─────────
    if (hwType !== 'sancisco' && portIds.length > 0) {
      factory.setItems(portIds);
      factory.setSubsystem('sanport');

      factory.addSubtab('SFP Power', 'san-sfp-power-in',  'In',  { metric: 'sfp_power_in',  type: CHART_TYPE.line, stacked: false }, { setAggregated: true, skipNull: true });
      factory.addSubtab('SFP Power', 'san-sfp-power-out', 'Out', { metric: 'sfp_power_out', type: CHART_TYPE.line, stacked: false }, { setAggregated: true, skipNull: true });
      if (hwType === 'sanbrcdrestapi') {
        factory.addSubtab('SFP Power', 'san-remote-sfp-power-in',    'Remote Power in',    { metric: 'remote_sfp_power_in',    type: CHART_TYPE.line, stacked: false }, { setAggregated: true, skipNull: true });
        factory.addSubtab('SFP Power', 'san-remote-sfp-power-out',   'Remote Power out',   { metric: 'remote_sfp_power_out',   type: CHART_TYPE.line, stacked: false }, { setAggregated: true, skipNull: true });
        factory.addSubtab('SFP Power', 'san-sfp-temperature',        'Temperature',        { metric: 'sfp_temperature',        type: CHART_TYPE.line, stacked: false }, { setAggregated: true, skipNull: true });
        factory.addSubtab('SFP Power', 'san-remote-sfp-temperature', 'Remote Temperature', { metric: 'remote_sfp_temperature', type: CHART_TYPE.line, stacked: false }, { setAggregated: true, skipNull: true });
        factory.addSubtab('SFP Power', 'san-sfp-voltage',            'Voltage',            { metric: 'sfp_voltage',            type: CHART_TYPE.line, stacked: false }, { setAggregated: true, skipNull: true });
        factory.addSubtab('SFP Power', 'san-remote-sfp-voltage',     'Remote Voltage',     { metric: 'remote_sfp_voltage',     type: CHART_TYPE.line, stacked: false }, { setAggregated: true, skipNull: true });
      }

      const lastValues = await (new MetricsWrapper(['sfp_power_in', 'sfp_power_out'], portIds)).getLastHourValueFromTable();
      let portTable = this.table()
        .addHeader({ value: 'Port' })
        .addHeader({ value: 'SFP Power in',  unit: UNIT.sfp_power_in,  number: true })
        .addHeader({ value: 'SFP Power out', unit: UNIT.sfp_power_out, number: true });
      let hasData = false;
      for (const port of sanportItems) {
        if (lastValues[port.item_id]) {
          const value_in  = lastValues[port.item_id]['sfp_power_in'];
          const value_out = lastValues[port.item_id]['sfp_power_out'];
          if (value_in || value_out) {
            hasData = true;
            portTable.addRow([
              { order: 0, value: port.label, url: URL.generate(port.hw_type, 'sanport', port.item_id) },
              { order: 1, value: value_in  ?? null },
              { order: 2, value: value_out ?? null },
            ]);
          }
        }
      }
      if (hasData) {
        portTable.sortByIndex(2, true);
        portTable.sortByIndex(1, true);
        factory.addContentSubtab('SFP Power', 'san-sfp-power-table', 'Table', [portTable.generateBox()]);
      }
    }

    const summary = await (new Summary(this.itemId, this.request, undefined, this.group_id)).genSafe();
    this.page = new Page('Totals', [...(summary ? [summary] : []), ...factory.getTabs()]);
    return this.page;
  }
}
