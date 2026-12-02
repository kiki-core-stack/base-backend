import {
    cp,
    mkdtempDisposable,
    symlink,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import {
    basename,
    join,
} from 'node:path';

const root = join(import.meta.dirname, '../..');

export async function createCoreProject() {
    const directory = await mkdtempDisposable(join(tmpdir(), 'auto-hono.[test]-'));
    try {
        await cp(
            join(root, 'src/core'),
            join(directory.path, 'src/core'),
            {
                filter: (path) => basename(path) !== '.generated',
                recursive: true,
            },
        );

        await symlink(join(root, 'node_modules'), join(directory.path, 'node_modules'), 'junction');
        return directory;
    } catch (error) {
        await directory.remove();
        throw error;
    }
}
