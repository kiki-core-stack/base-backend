import type { Server } from 'bun';
import {
    BlockList,
    isIP,
    isIPv4,
} from 'node:net';

import type { Context } from 'hono';

// Constants
const namedSubnets: Record<string, string[]> = {
    linklocal: [
        '169.254.0.0/16',
        'fe80::/10',
    ],
    loopback: [
        '127.0.0.0/8',
        '::1/128',
    ],
    uniquelocal: [
        '10.0.0.0/8',
        '172.16.0.0/12',
        '192.168.0.0/16',
        'fc00::/7',
    ],
};

const trustedProxies = createTrustedProxies(process.env.SERVER_TRUSTED_PROXIES ?? 'loopback,linklocal,uniquelocal');

// Functions
function createTrustedProxies(value: string) {
    const blockList = new BlockList();
    for (const entry of value.split(',').map((entry) => entry.trim()).filter(Boolean)) {
        for (const subnet of namedSubnets[entry] ?? [entry]) {
            const [
                address = '',
                prefix,
                extra,
            ] = subnet.split('/');

            const family = isIP(address);
            if (!family || extra !== undefined || (prefix !== undefined && !/^\d+$/.test(prefix))) {
                throw new Error(`Invalid SERVER_TRUSTED_PROXIES entry: ${entry}`);
            }

            const type = family === 6 ? 'ipv6' : 'ipv4';
            if (prefix === undefined) blockList.addAddress(address, type);
            else blockList.addSubnet(address, +prefix, type);
        }
    }

    return blockList;
}

/**
 * Each trusted proxy vouches only for the hop immediately to its left in `X-Forwarded-For`.
 */
export function getClientIp(ctx: Context) {
    // Bun.serve passes the server as the second fetch argument, which Hono exposes as ctx.env.
    const server = ctx.env as Server<unknown> | undefined;
    let clientIp = normalizeIp(server?.requestIP(ctx.req.raw)?.address);
    const forwarded = ctx.req.header('x-forwarded-for') ?? '';
    let end = forwarded.length;
    while (end > 0 && clientIp && trustedProxies.check(clientIp, clientIp.includes(':') ? 'ipv6' : 'ipv4')) {
        const comma = forwarded.lastIndexOf(',', end - 1);
        const forwardedIp = normalizeIp(forwarded.slice(comma + 1, end).trim());
        if (!forwardedIp) break;
        clientIp = forwardedIp;
        end = comma;
    }

    return clientIp;
}

function normalizeIp(ip?: string) {
    if (!ip) return;
    if (/^::ffff:/i.test(ip)) {
        const ipv4 = ip.slice(7);
        if (isIPv4(ipv4)) return ipv4;
    }

    return isIP(ip) ? ip : undefined;
}
