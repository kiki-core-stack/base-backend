import {
    expect,
    it,
} from 'bun:test';
import { join } from 'node:path';

import { objectEntries } from 'ts-extras';

import { createCoreProject } from '../../../helpers/core-project';

it('injects aliased and extensionless re-exports only into source modules', async () => {
    await using project = await createCoreProject();
    const files = {
        'preload.ts': `
            import { plugin } from 'bun';
            import { createAutoImportsPlugin } from './src/core/plugins/bun/auto-imports';
            await plugin(createAutoImportsPlugin({ globs: ['@/globals.ts'] }));
        `,
        'src/globals.ts': `
            export { amount /* in cents */ as price } from './amount';
            export * from './currency';
        `,
        'src/amount.ts': 'export const amount = 125;',
        'src/currency.ts': 'export const currency = \'TWD\';',
        'src/quote.ts': 'export const quote = [price, currency];',
        'main.ts': `
            import { quote } from './src/quote';
            await Bun.write('result.json', JSON.stringify([quote, typeof price]));
        `,
    };

    for (const [file, contents] of objectEntries(files)) await Bun.write(join(project.path, file), contents);

    const result = Bun.spawnSync(
        [
            process.execPath,
            '--no-env-file',
            '--preload',
            './preload.ts',
            './main.ts',
        ],
        {
            cwd: project.path,
            stderr: 'pipe',
        },
    );

    expect(result.exitCode, result.stderr.toString()).toBe(0);
    expect(await Bun.file(join(project.path, 'result.json')).json()).toEqual([
        [
            125,
            'TWD',
        ],
        'undefined',
    ]);
});
