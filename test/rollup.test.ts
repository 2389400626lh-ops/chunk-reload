import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { chunkReloadRollupPlugin } from "../dist/rollup.js";

test("package.json exports ./rollup subpath and keeps rollup as an optional peer", () => {
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  assert.deepEqual(pkg.exports["./rollup"], {
    types: "./dist/rollup.d.ts",
    import: "./dist/rollup.js",
  });
  assert.ok(pkg.peerDependencies.rollup);
  assert.deepEqual(pkg.peerDependenciesMeta.rollup, { optional: true });
  assert.equal(pkg.dependencies, undefined);
});

test("injects deterministic deploy ID into JS entry chunks and HTML assets and prepends installer", () => {
  const plugin = chunkReloadRollupPlugin();
  const transformed = plugin.transform?.call(
    { getModuleInfo: (id: string) => ({ isEntry: id === "src/main.js" }) },
    'console.log("app");\n',
    "src/main.js",
  );
  assert.ok(transformed && transformed.code.startsWith('import "chunk-reload/install";\n'));

  const nonEntry = plugin.transform?.call(
    { getModuleInfo: () => ({ isEntry: false }) },
    "export const x = 1;\n",
    "src/helper.js",
  );
  assert.equal(nonEntry, null);

  const bundle1 = {
    "main.js": { type: "chunk" as const, isEntry: true, code: 'console.log("app");' },
    "chunk.js": { type: "chunk" as const, isEntry: false, code: "export const a = 1;" },
    "index.html": { type: "asset" as const, source: "<!doctype html><html><head><title>App</title></head><body></body></html>" },
  };
  const bundle2 = {
    "main.js": { type: "chunk" as const, isEntry: true, code: 'console.log("app");' },
    "chunk.js": { type: "chunk" as const, isEntry: false, code: "export const a = 1;" },
    "index.html": { type: "asset" as const, source: "<!doctype html><html><head><title>App</title></head><body></body></html>" },
  };

  plugin.generateBundle?.({}, bundle1);
  plugin.generateBundle?.({}, bundle2);

  const jsMatch = bundle1["main.js"].code.match(/window\.__CHUNK_RELOAD_DEPLOY_ID="([0-9a-f]{16})";/);
  assert.ok(jsMatch, "expected deterministic 16-char hex deploy ID in entry chunk");
  assert.ok(bundle1["main.js"].code.includes('typeof window!=="undefined"'));
  assert.equal(bundle1["chunk.js"].code, "export const a = 1;");
  assert.ok(
    bundle1["index.html"].source.includes(`<head><meta name="deploy-id" content="${jsMatch[1]}"><title>App</title>`),
  );
  assert.equal(bundle1["main.js"].code, bundle2["main.js"].code);
});

test("escapes custom deployId safely in both JS global and HTML meta tag", () => {
  const malicious = 'r1"><script>alert(1)</script>&x';
  const plugin = chunkReloadRollupPlugin({ deployId: malicious, install: false });
  assert.equal(plugin.transform, undefined);

  const bundle = {
    "entry.js": { type: "chunk" as const, isEntry: true, code: "init();" },
    "index.html": { type: "asset" as const, source: "<html><head></head><body></body></html>" },
  };
  plugin.generateBundle?.({}, bundle);

  assert.ok(!bundle["entry.js"].code.includes("</script>"));
  assert.ok(bundle["entry.js"].code.includes("\\u003c/script\\u003e"));
  assert.ok(
    bundle["index.html"].source.includes(
      '<meta name="deploy-id" content="r1&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt;&amp;x">',
    ),
  );
});

test("supports enabled: false, non-HTML builds, and option validation", () => {
  const disabled = chunkReloadRollupPlugin({ enabled: false });
  assert.equal(disabled.transform, undefined);
  assert.equal(disabled.generateBundle, undefined);

  // JS-only build with no HTML asset still receives SSR-safe window global.
  const jsOnly = chunkReloadRollupPlugin({ deployId: "release-7", injectMeta: false });
  const bundle = {
    "entry.js": { type: "chunk" as const, isEntry: true, code: "run();" },
  };
  jsOnly.generateBundle?.({}, bundle);
  assert.ok(
    bundle["entry.js"].code.startsWith(
      'if(typeof window!=="undefined")window.__CHUNK_RELOAD_DEPLOY_ID="release-7";\n',
    ),
  );

  assert.throws(
    () => chunkReloadRollupPlugin({ deployId: 123 as unknown as string }),
    TypeError,
  );
  assert.throws(
    () => chunkReloadRollupPlugin({ enabled: "yes" as unknown as boolean }),
    TypeError,
  );
});
