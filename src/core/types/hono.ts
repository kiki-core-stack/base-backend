import type { RegisteredRoute } from './route';

declare module 'hono' {
    interface ContextVariableMap {
        /**
         * Available only after a registered file route starts its middleware chain.
         */
        route: RegisteredRoute;
    }
}
