import { registerHooks } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

// The repository imports `server-only`, which throws outside Next.js. Resolve it to an
// empty stub for this test process. registerHooks covers both require() and import().
const stub = pathToFileURL(join(__dirname, 'server-only-stub.cjs')).href;
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'server-only') return { url: stub, format: 'commonjs', shortCircuit: true };
    return nextResolve(specifier, context);
  },
});

/**
 * Loads the in-memory adapter and the store helpers. The imports are dynamic so the
 * hook above is registered before they resolve.
 */
export async function loadMemory() {
  const [{ memoryRepo }, store] = await Promise.all([
    import('../../src/server/repo/memory'),
    import('../../src/server/repo/store'),
  ]);
  return { repo: memoryRepo, resetStore: store.resetStore, getStore: store.getStore };
}
