import '@kcs-project/pack/hono-backend/setups/mongoose-model-extensions';
import './hono-context';

import { setupHonoAppErrorHandling } from '@kcs-project/pack/hono-backend/setups/error-handling';

import { honoApp } from '@/core/app';

setupHonoAppErrorHandling(honoApp, logger);
