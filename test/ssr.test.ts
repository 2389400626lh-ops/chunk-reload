import assert from "node:assert/strict";
import { test } from "node:test";

test("server-side imports leave the installer ready for the browser", async (t) => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "window");
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, "window", previous);
    else Reflect.deleteProperty(globalThis, "window");
  });
  Reflect.deleteProperty(globalThis, "window");
  assert.equal(globalThis.window, undefined);

  const { installChunkReload } = await import("../dist/install.js");
  assert.doesNotThrow(() => installChunkReload());
  await assert.doesNotReject(import("../dist/install-entry.js"));

  const listeners: string[] = [];
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { addEventListener(type: string) { listeners.push(type); } },
  });
  installChunkReload();
  assert.deepEqual(listeners.sort(), ["error", "unhandledrejection", "vite:preloadError"]);
});
