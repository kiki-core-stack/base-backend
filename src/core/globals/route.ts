import type { createFactory } from 'hono/factory';

import { routeMetaSymbol } from '../constants/route';
import type {
    RouteMeta,
    RouteMetaArgs,
} from '../types/route';

type CreateHandlers = ReturnType<typeof createFactory>['createHandlers'];

/**
 * Hono's `createHandlers` overloads carry middleware Env and Input types into the final handler.
 */
export function defineRoute(...args: RouteMetaArgs): CreateHandlers {
    const meta: Partial<RouteMeta> = args[0] ?? {};
    const createHandlers = (...handlers: unknown[]) => Object.assign(handlers, { [routeMetaSymbol]: meta });
    return createHandlers as unknown as CreateHandlers;
}
