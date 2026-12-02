import {
    expect,
    it,
} from 'bun:test';
import { join } from 'node:path';

import { describeRoute } from 'hono-openapi';
import * as z from 'zod';

import type * as App from '@/core/app';
import type * as OpenApi from '@/core/libs/openapi';

import { createCoreProject } from '../../helpers/core-project';

it('merges route responses by status and replaces shared defaults for an overridden method', async () => {
    await using project = await createCoreProject();
    const core = join(project.path, 'src/core');
    const { honoApp } = await import(join(core, 'app.ts')) as typeof App;
    const { createOpenApiDocumentHandler, routeDocsToDescribeRouteOptions } = await import(join(core, 'libs/openapi.ts')) as typeof OpenApi;

    honoApp.get('/users/:id', describeRoute(routeDocsToDescribeRouteOptions({ responses: { 200: z.number() } })), (ctx) => ctx.json(42));
    honoApp.post('/users', describeRoute({ summary: 'Create user' }), (ctx) => ctx.text('created', 201));
    honoApp.get(
        '/schema',
        createOpenApiDocumentHandler({
            defaultDocs: {
                responses: {
                    200: z.string(),
                    404: { description: 'Missing user' },
                },
            },
            defaultOptions: { POST: { responses: { 201: { description: 'Created user' } } } },
        }),
    );

    const response = await honoApp.request('/schema');
    const document = await response.json();
    expect(document).toHaveProperty('paths./users/{id}.get.responses.200.content.application/json.schema.type', 'number');
    expect(document).toHaveProperty('paths./users/{id}.get.responses.404', { description: 'Missing user' });
    expect(document).toHaveProperty('paths./users.post.responses', { 201: { description: 'Created user' } });
});
