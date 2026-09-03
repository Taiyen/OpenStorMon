import { OpenStorMonPolicy } from './OpenStorMonPolicy';

describe('OpenStorMonPolicy', () => {
    const originalDistribution = process.env.OPENSTORMON_DISTRIBUTION;

    afterEach(() => {
        if (originalDistribution === undefined) {
            delete process.env.OPENSTORMON_DISTRIBUTION;
        } else {
            process.env.OPENSTORMON_DISTRIBUTION = originalDistribution;
        }
    });

    it('is disabled when the independent distribution is not explicitly selected', () => {
        delete process.env.OPENSTORMON_DISTRIBUTION;
        expect(OpenStorMonPolicy.enabled()).toBe(false);

        process.env.OPENSTORMON_DISTRIBUTION = 'upstream';
        expect(OpenStorMonPolicy.enabled()).toBe(false);
    });

    it('accepts a normalized independent distribution value', () => {
        process.env.OPENSTORMON_DISTRIBUTION = ' Independent ';
        expect(OpenStorMonPolicy.enabled()).toBe(true);
    });

    it('returns the OpenStorMon entitlement metadata', () => {
        const data = OpenStorMonPolicy.licenseData();

        expect(data).toMatchObject({
            subject: 'OpenStorMon',
            verified: true,
            isTrial: false,
            edition: 'openstormon',
            officialSupport: false,
        });
        expect(data.technologies).toEqual([
            expect.objectContaining({
                technology: '*',
                limit: -1,
                publicAPI: true,
            })
        ]);
    });
});
