import {
    expect,
    it,
} from 'bun:test';
import { join } from 'node:path';

import type * as Discovery from '@/core/libs/router/discovery';

import { createCoreProject } from '../../../helpers/core-project';

it.serial.each([
    'development',
    'production',
])(
    'discovers and orders the file routes for %s',
    async (environment) => {
        await using project = await createCoreProject();
        const routes = join(project.path, 'src/routes');
        for (const file of [
            'index.get.ts',
            'users/[id].get.ts',
            'users/me.get.mjs',
            'users/[id]/index.post.ts',
            'mode.get.dev.ts',
            'mode.get.prod.ts',
            'helper.ts',
        ]) await Bun.write(join(routes, file), '');

        const { discoverRouteDefinitions } = await import(join(project.path, 'src/core/libs/router/discovery.ts')) as typeof Discovery;
        const previousEnvironment = process.env.NODE_ENV;
        process.env.NODE_ENV = environment;
        try {
            const definitions = await discoverRouteDefinitions();
            const modeFile = environment === 'production' ? 'mode.get.prod.ts' : 'mode.get.dev.ts';
            const byFile = Object.fromEntries(definitions.map((route) => [
                route.filePath,
                `${route.method} ${route.path}`,
            ]));

            expect(byFile).toEqual({
                [join(routes, 'index.get.ts')]: 'get /',
                [join(routes, modeFile)]: 'get /mode',
                [join(routes, 'users/me.get.mjs')]: 'get /users/me',
                [join(routes, 'users/[id].get.ts')]: 'get /users/:id',
                [join(routes, 'users/[id]/index.post.ts')]: 'post /users/:id',
            });

            expect(definitions.find(({ path }) => path.startsWith('/users/'))?.path).toBe('/users/me');
        } finally {
            if (previousEnvironment === undefined) delete process.env.NODE_ENV;
            else process.env.NODE_ENV = previousEnvironment;
        }
    },
);
