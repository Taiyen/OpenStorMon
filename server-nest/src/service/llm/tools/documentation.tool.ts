import { ToolDefinition } from './ToolDefinition';

const documentation = {
  "AD / LDAP": "https://xormon.com/ldap.php",
  "Alerting": "https://xormon.com/alerting.php",
  "Aliasing": "https://xormon.com/aliasing.php",
  "Change Tracker": "https://xormon.com/CFG-Tracker.php",
  "Custom Group": "https://xormon.com/custom_groups.php",
  "Certificate": "https://xormon.com/certificate-load.php",
  "Dark mode": "https://xormon.com/dark-mode.php",
  "Dashboard": "https://xormon.com/dashboard.php",
  "Data averaging": "https://xormon.com/max_vrs_average.php",
  "Data frequency": "https://xormon.com/data-frequency.php",
  "Data retention": "https://xormon.com/data_retention.php",
  "Exporter": "https://xormon.com/exporter.php",
  "Favorites": "https://xormon.com/favorites.php",
  "Grafana": "https://xormon.com/grafana.php",
  "Graphing features": "https://xormon.com/graphing.php",
  "Health Status": "https://xormon.com/healthstatus.php",
  "Menu filtering": "https://xormon.com/menu-filtering.php",
  "Ping testing": "https://xormon.com/ping-test.php",
  "Predictions": "https://xormon.com/Enhanced-Predictions.php",
  "Proxy": "https://xormon.com/proxy-agent.php",
  "Public API (REST API)": "https://xormon.com/public-api.php",
  "Reporter": "https://xormon.com/reporter.php",
  "Search": "https://xormon.com/search-application.php",
  "Self monitoring": "https://xormon.com/self-monitoring.php",
  "Summary": "https://xormon.com/Summary.php",
  "Tags": "https://xormon.com/tagging.php",
  "Timezone setup": "https://xormon.com/timezone-setup.php",
  "Topology": "https://xormon.com/Topology.php",
  "Users": "https://xormon.com/users.php",
  "VM migration": "https://xormon.com/vm-migration.php"
}

const rule = "Don't give any specific advice, just refer to the documentation at the given URL.";

export const DocumentationTool: ToolDefinition = {
  NAME: 'documentation',
  DESCRIPTION: 'Obtaining information from the inherited OpenStorMon application documentation.',
  INPUT_SCHEMA: {
    type: 'object',
    properties: {
      feature: {
        type: 'string',
        description: `Name of the functionality for which the user wants to know a procedure. Eg.: ${Object.keys(documentation).join(', ')}, etc.`,
      }
    },
    required: ['feature'],
  },
  execute: async (input: { [key: string]: string }): Promise<string> => {
    const feature = input.feature.toLowerCase();
    if (documentation[feature]) {
      return `Documentation for ${feature} can be found here: ${documentation[feature]}` + ` ${rule}`;
    } else {
      return `Documentation links: ${JSON.stringify(documentation, null, 2)}\n All documentations can be found at this link: https://xormon.com/documentation-ng.php ${rule}`;
    }
  }
};
