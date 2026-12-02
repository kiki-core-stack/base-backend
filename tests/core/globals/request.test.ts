import {
    expect,
    it,
} from 'bun:test';

import { Hono } from 'hono';

import type * as RequestGlobals from '@/core/globals/request';

async function loadRequestGlobals(proxies: string) {
    const previous = process.env.SERVER_TRUSTED_PROXIES;
    process.env.SERVER_TRUSTED_PROXIES = proxies;
    try {
        return await import(`@/core/globals/request.ts?proxies=${encodeURIComponent(proxies)}`) as typeof RequestGlobals;
    } finally {
        if (previous === undefined) delete process.env.SERVER_TRUSTED_PROXIES;
        else process.env.SERVER_TRUSTED_PROXIES = previous;
    }
}

it.serial.each([
    [
        'untrusted peer',
        '198.51.100.1',
        '203.0.113.3',
        '198.51.100.1',
    ],
    [
        'trusted IPv4 and IPv6 hops',
        '::FFFF:127.0.0.1',
        '203.0.113.3, 198.51.100.1, 2001:db8::2, 192.0.2.8',
        '198.51.100.1',
    ],
    [
        'malformed intermediate hop',
        '127.0.0.1',
        '203.0.113.3, unknown, 192.0.2.8',
        '192.0.2.8',
    ],
    [
        'empty trailing hop',
        '127.0.0.1',
        '203.0.113.3,',
        '127.0.0.1',
    ],
    [
        'absent forwarding header',
        '::ffff:192.0.2.8',
        undefined,
        '192.0.2.8',
    ],
    [
        'unavailable peer',
        undefined,
        '203.0.113.3',
        null,
    ],
] as const)(
    'resolves the client IP for %s',
    async (_case, peer, forwarded, expected) => {
        const { getClientIp } = await loadRequestGlobals('loopback, 192.0.2.0/24, 2001:db8::2');
        const app = new Hono().get('/', (ctx) => ctx.json(getClientIp(ctx) ?? null));
        const response = await app.request(
            '/',
            { headers: forwarded === undefined ? {} : { 'X-Forwarded-For': forwarded } },
            { requestIP: () => peer ? { address: peer } : null },
        );

        expect(await response.json()).toBe(expected);
    },
);

it.serial(
    'rejects a trusted subnet with extra CIDR components',
    () =>
        expect(loadRequestGlobals('192.0.2.0/24/1')).rejects.toThrow('Invalid SERVER_TRUSTED_PROXIES entry: 192.0.2.0/24/1'),
);
