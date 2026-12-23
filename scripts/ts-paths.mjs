// Lets a plain Node script import the app's own .ts files, which use "@/..." paths.
import { registerHooks } from 'node:module';

const root = new URL('../', import.meta.url);
registerHooks({
    resolve(specifier, context, next) {
        if (!specifier.startsWith('@/')) return next(specifier, context);
        const path = specifier.slice(2);
        return next(new URL(/\.\w+$/.test(path) ? path : `${path}.ts`, root).href, context);
    },
});
