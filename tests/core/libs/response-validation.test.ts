import {
    expect,
    it,
} from 'bun:test';

import { Hono } from 'hono';
import * as z from 'zod';

import type * as ResponseValidation from '@/core/libs/response-validation';

it.serial(
    'validates the documented JSON status and leaves the response body readable',
    async () => {
        const modulePath = '@/core/libs/response-validation.ts?enabled';
        const previous = process.env.VALIDATE_RESPONSES;
        process.env.VALIDATE_RESPONSES = 'true';
        let validation: typeof ResponseValidation;
        try {
            validation = await import(modulePath) as typeof ResponseValidation;
        } finally {
            if (previous === undefined) delete process.env.VALIDATE_RESPONSES;
            else process.env.VALIDATE_RESPONSES = previous;
        }

        const checked: string[] = [];
        const schema = z.string().transform(async (body) => {
            checked.push(body);
            return body.toUpperCase();
        });

        const middleware = validation.createResponseValidationMiddleware({
            filePath: 'jobs.get.ts',
            meta: { docs: { responses: { 200: schema } } },
            method: 'get',
            path: '/jobs',
        });

        const app = new Hono().get(
            '/jobs',
            middleware!,
            (ctx) =>
                ctx.req.query('pending') ? ctx.json('pending', 202) : ctx.json('done'),
        );

        await app.request('/jobs?pending=1');
        const response = await app.request('/jobs');
        expect(checked).toEqual(['done']);
        expect(await response.json()).toBe('done');
    },
);
