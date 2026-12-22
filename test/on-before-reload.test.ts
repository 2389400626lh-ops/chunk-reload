import assert from "node:assert/strict";
import { test } from "node:test";
import type { BeforeReloadContext } from "../src/index.ts";

test("onBeforeReload option", async (t) => {
  const listeners = new Map<string, Array<(event: unknown) => void>>();
  const store = new Map<string, string>();
  let storageThrows = false;
  const events: string[] = [];
  let reloads = 0;

  const globals = {
    window: {
      __CHUNK_RELOAD_DEPLOY_ID: "deploy-2",
      addEventListener(type: string, listener: (event: unknown) => void) {
        const list = listeners.get(type) ?? [];
        list.push(listener);
        listeners.set(type, list);
      },
      removeEventListener(type: string, listener: (event: unknown) => void) {
        const list = listeners.get(type);
        if (!list) return;
        listeners.set(type, list.filter((fn) => fn !== listener));
      },
    },
    document: undefined,
    sessionStorage: {
      getItem: (key: string) => {
        if (storageThrows) throw new DOMException("blocked", "SecurityError");
        return store.get(key) ?? null;
      },
      setItem: (key: string, value: string) => {
        if (storageThrows) throw new DOMException("blocked", "SecurityError");
        store.set(key, String(value));
      },
    },
    location: {
      reload: () => {
        events.push("reload");
        reloads += 1;
      },
    },
  };

  for (const [key, value] of Object.entries(globals)) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, key, previous);
      else Reflect.deleteProperty(globalThis, key);
    });
  }

  const { installChunkReload } = await import("../dist/install.js");
  const fire = (type: string, event: unknown) => {
    for (const listener of listeners.get(type) ?? []) listener(event);
  };

  const failure = new Error("Loading chunk 42 failed.");
  failure.name = "ChunkLoadError";

  await t.test("runs once before location.reload() with error and deploy IDs", () => {
    store.clear();
    store.set("chunk-reload:deploy", JSON.stringify({ previous: null, next: "deploy-1" }));
    events.length = 0;
    reloads = 0;
    storageThrows = false;

    const contexts: BeforeReloadContext[] = [];
    const uninstall = installChunkReload({
      onBeforeReload: (ctx) => {
        events.push("beforeReload");
        assert.equal(store.get("chunk-reload:once"), "1");
        contexts.push(ctx);
      },
    });
    try {
      fire("error", { error: failure });
      assert.equal(reloads, 1);
      assert.deepEqual(events, ["beforeReload", "reload"]);
      assert.equal(contexts.length, 1);
      assert.equal(contexts[0].error, failure);
      assert.equal(contexts[0].previousDeployId, "deploy-1");
      assert.equal(contexts[0].nextDeployId, "deploy-2");

      // Guard already set: neither callback nor reload runs again.
      fire("error", { error: failure });
      assert.equal(reloads, 1);
      assert.equal(contexts.length, 1);
    } finally {
      uninstall();
    }
  });

  await t.test("does not run on non-matching errors or when sessionStorage throws", () => {
    store.clear();
    reloads = 0;
    storageThrows = false;
    let calls = 0;

    const uninstall = installChunkReload({
      onBeforeReload: () => {
        calls += 1;
      },
    });
    try {
      fire("error", { error: new TypeError("Failed to fetch") });
      assert.equal(calls, 0);
      assert.equal(reloads, 0);

      storageThrows = true;
      assert.doesNotThrow(() => fire("error", { error: failure }));
      assert.equal(calls, 0);
      assert.equal(reloads, 0);
    } finally {
      storageThrows = false;
      uninstall();
    }
  });

  await t.test("a throwing callback still allows location.reload() to execute", () => {
    store.clear();
    reloads = 0;
    storageThrows = false;
    let called = false;

    const uninstall = installChunkReload({
      onBeforeReload: () => {
        called = true;
        throw new Error("callback boom");
      },
    });
    try {
      assert.doesNotThrow(() => fire("error", { error: failure }));
      assert.equal(called, true);
      assert.equal(reloads, 1);
    } finally {
      uninstall();
    }
  });
});
