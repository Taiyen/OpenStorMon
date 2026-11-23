import { API_URL } from "src/data/Api";
import { DataService } from "src/service/data.service";
import { postApi } from "src/util/apiCalls";
import { DeviceTableProps } from "./License";

const LICENSE_QUOTE_MAIL_TO = "sales@xorux.com"
const LICENSE_QUOTE_SUBJECT = "XorMon quote request"

export function getQuoteMailLink(classes: DeviceTableProps[]) {
  const devices = classes.map(c => {
    const header = c.title + '\n' + '-'.repeat(c.title.length);

    const hwLines = Object.values(c.hwTypes)
      .map(hwType => {
        const subsystemLines = Object.values(hwType.subsystems)
          .map(sub => `[${sub.quantity}] ${sub.label}`)
          .join(' | ');
        return `${hwType.label}: ${subsystemLines}`;
      })
      .join('\n');

    return `${header}\n${hwLines}`;
  }).join('\n\n');

  const emailBody = encodeURIComponent(
`Hello sales,

(please fill in these fields):
Full Name:
Company name:
Company address:
Support length [1/2/3 years]:

Monitored Devices:

${devices}
`
  );

  return `mailto:${LICENSE_QUOTE_MAIL_TO}?subject=${encodeURIComponent(LICENSE_QUOTE_SUBJECT)}&body=${emailBody}`;
}

export async function uploadLicense(file: File): Promise<void> {
  const formData = new FormData();
  formData.append('file', file);
  await postApi(API_URL.LICENSE, formData);
  await DataService.checkVersionReload();
}