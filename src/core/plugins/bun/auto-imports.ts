import { Glob } from 'bun';
import type {
    Loader,
    PluginBuilder,
} from 'bun';
import { isBuiltin } from 'node:module';
import {
    isAbsolute,
    sep,
} from 'node:path';
import { pathToFileURL } from 'node:url';

import { Path } from '@kikiutils/shared/classes/path';
import { escapeRegExp } from 'es-toolkit/string/escapeRegExp';
import {
    findExports,
    resolveModuleExportNames,
} from 'mlly';
import type { NamedExport } from 'mlly';
import { objectKeys } from 'ts-extras';
import { createUnimport } from 'unimport';
import type { Import } from 'unimport';

import * as corePaths from '../../constants/paths';
import { logger } from '../../logger';

interface AutoImportsOptions {
    globs: string[];
    imports: Import[];
}

// Constants
const allowedExtensionsPattern = '\\.(?:[cCmM]?[jJ]|[tT])[sS]$';
// eslint-disable-next-line regexp/use-ignore-case -- The onLoad filter embeds this pattern after a case-sensitive POSIX path.
const allowedExtensionsRegexp = new RegExp(allowedExtensionsPattern);
const dtsFileHeader = `
// @ts-nocheck
// prettier-ignore
// Auto-generated. Do not edit manually.
// Ignored by Git via .gitignore.

`.trimStart();

const dtsFilePath = corePaths.projectSrcDir.join('core/.generated/auto-imports.d.ts').value;

// Functions
async function collectFileExportsRecursively(filePath: string, visitedFiles: Set<string>, imports: Import[]) {
    if (visitedFiles.has(filePath)) return;
    visitedFiles.add(filePath);

    let source = await Bun.file(filePath).text();
    // mlly includes comments in named bindings. Keep the TS parser off the common startup path.
    if (/\bexport\s*[/{]/.test(source) && /\/[/*]/.test(source)) {
        const ts = await import('typescript');
        const file = ts.createSourceFile(filePath, source, ts.ScriptTarget.Latest);
        source = ts.createPrinter({ removeComments: true }).printFile(file);
    }

    for (const esmExport of findExports(source)) {
        switch (esmExport.type) {
            case 'declaration':
            case 'named': {
                if (!esmExport.specifier) {
                    for (const name of esmExport.names) {
                        if (name === 'default') continue;
                        imports.push({
                            declarationType: esmExport.declarationType,
                            from: filePath,
                            name,
                        });
                    }

                    break;
                }

                const specifier = normalizeImportPath(esmExport.specifier, new Path(filePath).dirname());

                // Keep the original binding and exported alias without importing the barrel.
                const exportedNames = new Set(esmExport.names);
                for (const binding of (esmExport as NamedExport).exports.split(',')) {
                    const [name, exportedName = name] = binding.trim().split(/\s+as\s+/);
                    if (
                        !name
                        || !exportedName
                        || exportedName === 'default'
                        || !exportedNames.has(exportedName)
                    ) continue;

                    imports.push({
                        as: exportedName,
                        declarationType: esmExport.declarationType,
                        from: specifier,
                        name,
                    });
                }

                break;
            }
            case 'default':
                break;
            case 'star': {
                if (!esmExport.specifier) break;
                const fileDir = new Path(filePath).dirname();
                const specifier = normalizeImportPath(esmExport.specifier, fileDir);
                if (esmExport.name) {
                    imports.push({
                        as: esmExport.name,
                        from: specifier,
                        name: '*',
                    });
                } else if (isAbsolute(specifier)) {
                    const source = await Bun.file(specifier).exists() ? specifier : Bun.resolveSync(specifier, fileDir.value);
                    await collectFileExportsRecursively(source, visitedFiles, imports);
                } else {
                    // Builtins have no source file. Parse other packages without executing their code.
                    const exportNames = isBuiltin(specifier)
                        ? objectKeys(process.getBuiltinModule(specifier) ?? {})
                        : await resolveModuleExportNames(specifier, { url: pathToFileURL(filePath) });

                    const previousCount = imports.length;
                    for (const name of exportNames) {
                        if (name === 'default') continue;
                        imports.push({
                            from: specifier,
                            name,
                        });
                    }

                    if (imports.length === previousCount) {
                        logger.warn(`[auto-imports] No exports found for "export * from '${specifier}'" in ${filePath}; CJS packages cannot be parsed statically, use named re-exports instead`);
                    }
                }

                break;
            }
        }
    }
}

async function collectMatchedFiles(globPatterns: string[]) {
    const matchedFiles = new Set<string>();
    await Promise.all(
        globPatterns.filter(isEligibleSourceFile).map(async (pattern) => {
            const normalized = normalizeImportPath(pattern, corePaths.projectRoot);
            const glob = isAbsolute(normalized) ? corePaths.projectSrcDir.relative(normalized).value : normalized;
            const scanner = new Glob(glob).scan({
                absolute: true,
                cwd: corePaths.projectSrcDir.value,
                onlyFiles: true,
            });

            for await (const filePath of scanner) {
                if (
                    isEligibleSourceFile(filePath)
                    && allowedExtensionsRegexp.test(filePath)
                ) matchedFiles.add(filePath);
            }
        }),
    );

    return Array.from(matchedFiles).sort();
}

export function createAutoImportsPlugin(options: Partial<AutoImportsOptions>) {
    return {
        name: 'bun-auto-imports',
        async setup(builder: PluginBuilder) {
            const resolvedOptions: AutoImportsOptions = {
                globs: [],
                imports: [],
                ...options,
            };

            const normalizedImports = resolvedOptions.imports.map((importDefinition) => ({
                ...importDefinition,
                from: normalizeImportPath(importDefinition.from, corePaths.projectRoot),
            }));

            const imports: Import[] = [];
            const visitedFiles = new Set<string>();
            for (const filePath of await collectMatchedFiles(resolvedOptions.globs)) {
                await collectFileExportsRecursively(filePath, visitedFiles, imports);
            }

            for (const definition of normalizedImports) imports.push(definition);

            const unimport = createUnimport({ imports });
            await Bun.write(dtsFilePath, `${dtsFileHeader}${await unimport.generateTypeDeclarations()}\n`);
            if (!imports.length) return;

            builder.onLoad(
                {
                    filter: new RegExp(
                        `^${escapeRegExp(corePaths.projectSrcDir.value + sep)}.*${allowedExtensionsPattern}`,
                        process.platform === 'win32' ? 'i' : '',
                    ),
                },
                async ({ path }) => {
                    const fileContent = await Bun.file(path).text();
                    const transformedFileContent = await unimport.injectImports(fileContent);
                    return {
                        contents: transformedFileContent.code,
                        loader: path.slice(-2).toLowerCase() as Loader,
                    };
                },
            );

            logger.info(`[auto-imports] ${imports.length} imports resolved`);
        },
    };
}

function isEligibleSourceFile(filePath: string) {
    return !filePath.endsWith('.d.ts') && !filePath.includes('node_modules');
}

function normalizeImportPath(path: string, basePath: Path) {
    if (path.startsWith('@/')) return corePaths.projectSrcDir.join(path.substring(2)).value;
    if (path.startsWith('.')) return Path.resolve(basePath, path).value;
    // Bun needs the bare specifier to keep packages external when bundling.
    return path;
}
