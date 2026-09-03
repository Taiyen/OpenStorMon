/**
 * Opt-in entitlement policy for the independently maintained OpenStorMon build.
 *
 * This policy is deliberately inactive unless the runtime image explicitly sets
 * OPENSTORMON_DISTRIBUTION=independent. It does not modify upstream license
 * signature verification for normal upstream deployments.
 */
export class OpenStorMonPolicy {
    private static readonly DISTRIBUTION = 'independent';
    private static readonly SUBJECT = 'OpenStorMon';
    private static readonly EXPIRATION_DATE = '9999-12-31';

    public static enabled(): boolean {
        return process.env.OPENSTORMON_DISTRIBUTION?.trim().toLowerCase() === this.DISTRIBUTION;
    }

    public static licenseData() {
        return {
            subject: this.SUBJECT,
            sign: null,
            verified: true,
            isTrial: false,
            expirationDate: this.EXPIRATION_DATE,
            edition: 'openstormon' as const,
            officialSupport: false,
            technologies: [
                {
                    technology: '*',
                    expirationDate: this.EXPIRATION_DATE,
                    limit: -1,
                    maxDeviceCount: -1,
                    publicAPI: true,
                }
            ],
        };
    }
}
