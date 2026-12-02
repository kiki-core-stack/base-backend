import { Glob } from 'bun';

import * as corePaths from '../../constants/paths';
import { allowedRouteHttpMethods } from '../../constants/route';
import type {
    RouteDefinition,
    RouteHttpMethod,
} from '../../types/route';

// Functions
export async function discoverRouteDefinitions() {
    const envSuffix = process.env.NODE_ENV === 'production' ? 'prod' : 'dev';
    const filePattern = new RegExp(
        `^(.*?)(?:/index)?\\.(${allowedRouteHttpMethods.join('|')})(?:\\.${envSuffix})?\\.(?:mj|t)s$`,
    );

    const routeDefinitions: RouteDefinition[] = [];
    const scanner = new Glob('**/*.{mj,t}s').scan({
        absolute: true,
        cwd: corePaths.routesDir.value,
        onlyFiles: true,
    });

    for await (const filePath of scanner) {
        const matches = filePattern.exec(filePath.slice(corePaths.routesDir.value.length));
        if (!matches) continue;
        routeDefinitions.push({
            filePath,
            method: matches[2] as RouteHttpMethod,
            path: matches[1]!.replaceAll(/\[([^/]+)\]/g, ':$1') || '/',
        });
    }

    if (routeDefinitions.length < 2) return routeDefinitions;
    const byRank = Map.groupBy(routeDefinitions, (route) => routePathToRank(route.path));
    return Array.from(byRank).sort(([a], [b]) => a - b).flatMap(([, routes]) => routes);
}

function routePathToRank(path: string) {
    const segments = path.split('/');
    return +segments.map((segment, i) => {
        if (segment === '*') return i === segments.length - 1 ? 1e12 : 1e10;
        if (segment.startsWith(':')) return segment.includes('.') ? 11 : 111;
        return 1;
    }).join('');
}
