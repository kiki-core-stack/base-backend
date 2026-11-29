import { createAutoImportsPlugin } from '@/core/plugins/bun/auto-imports';

export const autoImports = createAutoImportsPlugin({
    globs: [
        // The default settings are generally safe to use; you won't need to modify them here.
        '@/core/globals/**/*.ts',

        // Add your own settings here.
        '@/globals/**/*.ts',
    ],
});
