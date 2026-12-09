// Copyright (c) 2026 System Automation Corporation.
// This file is licensed under the MIT License.

import { useCallback, useEffect, useState } from 'react';
import { useApiBaseUrl, useApiServices } from '../api/index.js';

// A tenant without a valid time zone uses UTC.
const defaultTimeZone = 'UTC';

// One request and its result per API base URL, shared by every caller on the page.
const timeZoneRequests = new Map<string, Promise<string>>();
const loadedTimeZones = new Map<string, string>();

function isValidTimeZone(timeZone: string) {
    try {
        new Intl.DateTimeFormat(undefined, { timeZone });

        return true;
    } catch {
        return false;
    }
}

/**
 * The current moment as an ISO string in the given IANA time zone, with its offset.
 */
function getNowInTimeZone(timeZone: string) {
    const parts: Partial<Record<Intl.DateTimeFormatPartTypes, string>> = {};

    new Intl.DateTimeFormat('en-US', {
        timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hourCycle: 'h23',
        timeZoneName: 'longOffset',
    })
        .formatToParts(new Date())
        .forEach((part) => (parts[part.type] = part.value));

    // The offset comes as `GMT-05:00`, or just `GMT` when it's zero.
    const offset = parts.timeZoneName?.replace('GMT', '') || '+00:00';

    return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}${offset}`;
}

/** Returns the current time in the tenant's time zone, or `undefined` until the time zone loads. */
export type GetTenantNow = () => string | undefined;

/**
 * Loads the tenant's time zone.
 *
 * @returns `timeZone`, the tenant's IANA time zone, and `getTenantNow`, the current time in that time zone as an ISO
 * string with its UTC offset. Both are `undefined` until the time zone loads; a missing or invalid time zone is UTC.
 */
export function useTenantTimeZone() {
    const apiServices = useApiServices();
    const baseUrl = useApiBaseUrl();
    const [timeZone, setTimeZone] = useState(() => loadedTimeZones.get(baseUrl));

    useEffect(() => {
        let request = timeZoneRequests.get(baseUrl);

        if (!request) {
            request = apiServices
                .get<{ timezone?: string } | undefined>('admin/tenant/public')
                .then((tenant) => {
                    const loadedTimeZone =
                        tenant?.timezone && isValidTimeZone(tenant.timezone) ? tenant.timezone : defaultTimeZone;
                    loadedTimeZones.set(baseUrl, loadedTimeZone);

                    return loadedTimeZone;
                })
                .catch(() => {
                    // Not cached, so the next caller retries instead of keeping UTC for the rest of the page.
                    timeZoneRequests.delete(baseUrl);

                    return defaultTimeZone;
                });

            timeZoneRequests.set(baseUrl, request);
        }

        request.then(setTimeZone);
    }, [apiServices, baseUrl]);

    const getTenantNow: GetTenantNow = useCallback(
        () => (timeZone ? getNowInTimeZone(timeZone) : undefined),
        [timeZone],
    );

    return { timeZone, getTenantNow };
}
