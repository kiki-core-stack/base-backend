import {
    afterAll,
    beforeAll,
    expect,
    expectTypeOf,
    it,
} from 'bun:test';
import { join } from 'node:path';

import { validator } from 'hono/validator';

import type * as App from '@/core/app';
import type * as RouteGlobals from '@/core/globals/route';
import type * as Registry from '@/core/libs/router/registry';

import { createCoreProject } from '../../../helpers/core-project';

const project = await createCoreProject();
afterAll(async () => await project.remove());
const core = join(project.path, 'src/core');
const { honoApp } = await import(join(core, 'app.ts')) as typeof App;
const { defineRoute } = await import(join(core, 'globals/route.ts')) as typeof RouteGlobals;
const { registerRoute, useRouteMiddleware } = await import(join(core, 'libs/router/registry.ts')) as typeof Registry;

beforeAll(() => {
    useRouteMiddleware(
        '/users/*',
        async (ctx, route, next) => {
            ctx.header('X-Matched-Route', route.path);
            await next();
        },
    );

    useRouteMiddleware(
        '/users/:id',
        async (ctx, route, next) => {
            ctx.header('X-Route-Summary', route.meta.docs?.summary);
            await next();
        },
    );

    registerRoute({
        filePath: 'users/[id].get.ts',
        method: 'get',
        module: {
            default: defineRoute({ docs: { summary: 'Find user' } })(
                validator('param', ({ id }) => ({ id: Number(id) })),
                (ctx) => {
                    const input = ctx.req.valid('param');
                    expectTypeOf(input).toEqualTypeOf<{ id: number }>();
                    return ctx.json({
                        ...input,
                        file: ctx.var.route.filePath,
                    });
                },
            ),
        },
        path: '/users/:id',
    });

    for (const path of [
        '/users',
        '/users-archive',
    ]) {
        const filePath = `${path.slice(1)}.post.ts`;
        registerRoute({
            filePath,
            method: 'post',
            module: { default: defineRoute()((ctx) => ctx.text('created')) },
            path,
        });
    }
});

it('passes route metadata and validated input through the middleware chain', async () => {
    const response = await honoApp.request('/users/42');
    expect(await response.json()).toEqual({
        file: 'users/[id].get.ts',
        id: 42,
    });

    expect(response.headers.get('X-Matched-Route')).toBe('/users/:id');
    expect(response.headers.get('X-Route-Summary')).toBe('Find user');
});

it.each([
    [
        '/users',
        '/users',
    ],
    [
        '/users-archive',
        null,
    ],
] as const)(
    'matches wildcard middleware at the segment boundary for %s',
    async (path, expected) => {
        const response = await honoApp.request(path, { method: 'POST' });
        expect(response.status).toBe(200);
        expect(response.headers.get('X-Matched-Route')).toBe(expected);
        expect(response.headers.get('X-Route-Summary')).toBeNull();
    },
);

it('reports both files when the method and path are registered twice', () => {
    expect(() => registerRoute({
        filePath: 'users/[id]/index.get.ts',
        method: 'get',
        module: { default: defineRoute()((ctx) => ctx.text('duplicate')) },
        path: '/users/:id',
    })).toThrow('Duplicate route GET /users/:id at users/[id]/index.get.ts, already registered by users/[id].get.ts');
});

it('rejects middleware registered after the routes are loaded', () => {
    expect(() => useRouteMiddleware('/*', async (_ctx, _route, next) => await next()))
        .toThrow('Route middlewares must be registered before routes are loaded');
});
