// Copyright (c) 2026 System Automation Corporation.
// This file is licensed under the MIT License.

import { act, render, waitFor } from '@testing-library/react';
import chai, { expect } from 'chai';
import dirtyChai from 'dirty-chai';
import 'global-jsdom/register';
import sinon, { SinonStub } from 'sinon';
import { ApiBaseUrlProvider, ApiServices } from '../../api/index.js';
import { useTenantTimeZone } from '../../tenant/index.js';

chai.use(dirtyChai);

describe('useTenantTimeZone', () => {
    let getStub: SinonStub;
    let result: { timeZone?: string; getTenantNow: () => string | undefined } | undefined;

    const TestComponent = () => {
        result = useTenantTimeZone();
        return null;
    };

    const settleRequests = () => act(() => new Promise((resolve) => setTimeout(resolve)));

    beforeEach(() => {
        getStub = sinon.stub(ApiServices.prototype, 'get') as unknown as SinonStub;
        result = undefined;
    });

    afterEach(() => {
        sinon.restore();
    });

    it('returns the time zone from the public tenant endpoint', async () => {
        getStub.withArgs('admin/tenant/public').resolves({ timezone: 'America/New_York' });

        render(
            <ApiBaseUrlProvider url="https://tenant-zone.test/api">
                <TestComponent />
            </ApiBaseUrlProvider>,
        );

        await waitFor(() => expect(result?.timeZone).to.equal('America/New_York'));
    });

    it('returns no time zone until the time zone loads', () => {
        getStub.withArgs('admin/tenant/public').returns(new Promise(() => {}));

        render(
            <ApiBaseUrlProvider url="https://tenant-loading.test/api">
                <TestComponent />
            </ApiBaseUrlProvider>,
        );

        expect(result?.timeZone).to.be.undefined();
    });

    it('returns no current moment until the time zone loads', () => {
        getStub.withArgs('admin/tenant/public').returns(new Promise(() => {}));

        render(
            <ApiBaseUrlProvider url="https://tenant-loading-now.test/api">
                <TestComponent />
            </ApiBaseUrlProvider>,
        );

        expect(result?.getTenantNow()).to.be.undefined();
    });

    it('returns the loaded time zone on the first render of a later caller', async () => {
        getStub.withArgs('admin/tenant/public').resolves({ timezone: 'Asia/Tokyo' });
        const { unmount } = render(
            <ApiBaseUrlProvider url="https://tenant-later.test/api">
                <TestComponent />
            </ApiBaseUrlProvider>,
        );
        await waitFor(() => expect(result?.timeZone).to.equal('Asia/Tokyo'));
        unmount();
        result = undefined as typeof result;

        render(
            <ApiBaseUrlProvider url="https://tenant-later.test/api">
                <TestComponent />
            </ApiBaseUrlProvider>,
        );

        expect(result?.timeZone).to.equal('Asia/Tokyo');
    });

    it('returns UTC when the tenant has no time zone', async () => {
        getStub.withArgs('admin/tenant/public').resolves({});

        render(
            <ApiBaseUrlProvider url="https://tenant-no-zone.test/api">
                <TestComponent />
            </ApiBaseUrlProvider>,
        );

        await settleRequests();
        expect(result?.timeZone).to.equal('UTC');
    });

    it("returns UTC when the tenant's time zone isn't a valid IANA time zone", async () => {
        getStub.withArgs('admin/tenant/public').resolves({ timezone: 'Not/A_Zone' });

        render(
            <ApiBaseUrlProvider url="https://tenant-invalid-zone.test/api">
                <TestComponent />
            </ApiBaseUrlProvider>,
        );

        await settleRequests();
        expect(result?.timeZone).to.equal('UTC');
    });

    it('returns UTC when the request fails', async () => {
        getStub.withArgs('admin/tenant/public').rejects(new Error('Forbidden'));

        render(
            <ApiBaseUrlProvider url="https://tenant-failed.test/api">
                <TestComponent />
            </ApiBaseUrlProvider>,
        );

        await settleRequests();
        expect(result?.timeZone).to.equal('UTC');
    });

    it('requests the time zone again after a failed request', async () => {
        getStub.withArgs('admin/tenant/public').onFirstCall().rejects(new Error('Network error'));
        getStub.withArgs('admin/tenant/public').onSecondCall().resolves({ timezone: 'Europe/Paris' });

        const { unmount } = render(
            <ApiBaseUrlProvider url="https://tenant-retry.test/api">
                <TestComponent />
            </ApiBaseUrlProvider>,
        );
        await settleRequests();
        unmount();

        render(
            <ApiBaseUrlProvider url="https://tenant-retry.test/api">
                <TestComponent />
            </ApiBaseUrlProvider>,
        );

        await waitFor(() => expect(result?.timeZone).to.equal('Europe/Paris'));
    });

    it('requests the time zone once for every caller', async () => {
        getStub.withArgs('admin/tenant/public').resolves({ timezone: 'Europe/London' });

        render(
            <ApiBaseUrlProvider url="https://tenant-shared.test/api">
                <TestComponent />
                <TestComponent />
            </ApiBaseUrlProvider>,
        );

        await waitFor(() => expect(result?.timeZone).to.equal('Europe/London'));
        sinon.assert.calledOnce(getStub);
    });

    it("returns now in the tenant's time zone", async () => {
        getStub.withArgs('admin/tenant/public').resolves({ timezone: 'Pacific/Kiritimati' });
        sinon.useFakeTimers({ now: new Date('2026-12-04T12:00:00Z'), toFake: ['Date'] });

        render(
            <ApiBaseUrlProvider url="https://tenant-now.test/api">
                <TestComponent />
            </ApiBaseUrlProvider>,
        );

        await waitFor(() => expect(result?.timeZone).to.equal('Pacific/Kiritimati'));
        expect(result?.getTenantNow()).to.equal('2026-12-05T02:00:00+14:00');
    });

    it("returns the tenant's midnight as hour 00", async () => {
        getStub.withArgs('admin/tenant/public').resolves({ timezone: 'America/New_York' });
        sinon.useFakeTimers({ now: new Date('2026-12-04T05:00:00Z'), toFake: ['Date'] });

        render(
            <ApiBaseUrlProvider url="https://tenant-midnight.test/api">
                <TestComponent />
            </ApiBaseUrlProvider>,
        );

        await waitFor(() => expect(result?.timeZone).to.equal('America/New_York'));
        expect(result?.getTenantNow()).to.equal('2026-12-04T00:00:00-05:00');
    });

    it('returns now with a +00:00 offset in UTC', async () => {
        getStub.withArgs('admin/tenant/public').resolves({});
        sinon.useFakeTimers({ now: new Date('2026-12-04T12:00:00Z'), toFake: ['Date'] });

        render(
            <ApiBaseUrlProvider url="https://tenant-utc-now.test/api">
                <TestComponent />
            </ApiBaseUrlProvider>,
        );

        await settleRequests();
        expect(result?.getTenantNow()).to.equal('2026-12-04T12:00:00+00:00');
    });

    it('returns now with a negative half-hour offset', async () => {
        getStub.withArgs('admin/tenant/public').resolves({ timezone: 'America/St_Johns' });
        sinon.useFakeTimers({ now: new Date('2026-12-04T12:00:00.999Z'), toFake: ['Date'] });

        render(
            <ApiBaseUrlProvider url="https://tenant-half-hour.test/api">
                <TestComponent />
            </ApiBaseUrlProvider>,
        );

        await waitFor(() => expect(result?.timeZone).to.equal('America/St_Johns'));
        expect(result?.getTenantNow()).to.equal('2026-12-04T08:30:00-03:30');
    });
});
