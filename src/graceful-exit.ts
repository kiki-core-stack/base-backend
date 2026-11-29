import type { Server } from 'bun';

import { redisClient } from '@kcs-project/pack/connections/redis';
import { withTimeout } from 'es-toolkit/promise';
import mongoose from 'mongoose';

// Constants/Variables
let shutdownPromise: Promise<void> | undefined;

// Functions
export const isShuttingDown = () => !!shutdownPromise;

export async function gracefulExit(server?: Server<undefined>) {
    return await (shutdownPromise ??= Promise
        .resolve()
        .then(async () => {
            const timeoutController = new AbortController();
            logger.info('Starting graceful shutdown...');

            try {
                await withTimeout(
                    async () => {
                        const errors: unknown[] = [];

                        await server?.stop().catch((error: unknown) => errors.push(error));

                        // Close application-owned resources here, after requests have drained.
                        await wsIoClient.disconnect().catch((error: unknown) => errors.push(error));

                        redisClient.close();
                        await mongoose.disconnect().catch((error: unknown) => errors.push(error));

                        if (errors.length) throw new AggregateError(errors, 'Resource cleanup failed');
                    },
                    30 * 1000,
                    { signal: timeoutController.signal },
                );
            } finally {
                timeoutController.abort();
            }

            logger.success('Graceful shutdown completed');
        })
        .catch((error: unknown) => {
            logger.error('Graceful shutdown failed', error);
            process.exit(1);
        }));
}
