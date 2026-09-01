import cfgTrackerWrapper from "src/content/tools/confChanges/CFGTracker";
import { CFGTrackerTable } from "src/content/tools/confChanges/CFGTrackerTable";

const CfgTrackerPart = cfgTrackerWrapper(CFGTrackerTable);
export default CfgTrackerPart;