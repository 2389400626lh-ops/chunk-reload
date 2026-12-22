import assert from "node:assert/strict";
import { test } from "node:test";
import { readDeployTransition, type DeployTransition } from "../dist/index.js";

function withSessionStorage(
  t: { after: (fn: () => void) => void },
  descriptor: PropertyDescriptor | null,
) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "sessionStorage");
  if (descriptor === null) {
    Reflect.deleteProperty(globalThis, "sessionStorage");
  } else {
    Object.defineProperty(globalThis, "sessionStorage", { configurable: true, ...descriptor });
  }
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, "sessionStorage", previous);
    else Reflect.deleteProperty(globalThis, "sessionStorage");
  });
}

test("readDeployTransition returns null in SSR when sessionStorage is undefined", (t) => {
  withSessionStorage(t, null);
  assert.equal(readDeployTransition(), null);
});

test("readDeployTransition returns valid DeployTransition records", (t) => {
  const store = new Map<string, string>();
  withSessionStorage(t, {
    writable: true,
    value: { getItem: (key: string) => store.get(key) ?? null },
  });

  assert.equal(readDeployTransition(), null);

  store.set("chunk-reload:deploy", JSON.stringify({ previous: "2026-12-16.1", next: "2026-12-16.2" }));
  const full: DeployTransition | null = readDeployTransition();
  assert.deepEqual(full, { previous: "2026-12-16.1", next: "2026-12-16.2" });

  store.set("chunk-reload:deploy", JSON.stringify({ previous: null, next: "2026-12-16.2" }));
  assert.deepEqual(readDeployTransition(), { previous: null, next: "2026-12-16.2" });

  store.set("chunk-reload:deploy", JSON.stringify({ previous: null, next: null }));
  assert.deepEqual(readDeployTransition(), { previous: null, next: null });
});

test("readDeployTransition returns null for corrupt or invalid shapes", (t) => {
  const store = new Map<string, string>();
  withSessionStorage(t, {
    writable: true,
    value: { getItem: (key: string) => store.get(key) ?? null },
  });

  for (const raw of [
    "",
    "not json",
    "null",
    "42",
    "[]",
    "{}",
    JSON.stringify({ previous: "a" }),
    JSON.stringify({ next: "b" }),
    JSON.stringify({ previous: 1, next: "b" }),
    JSON.stringify({ previous: "a", next: true }),
  ]) {
    store.set("chunk-reload:deploy", raw);
    assert.equal(readDeployTransition(), null, `expected null for ${raw}`);
  }
});

test("readDeployTransition returns null when sessionStorage getter or getItem throws", (t) => {
  withSessionStorage(t, {
    get() {
      throw new DOMException("Storage blocked", "SecurityError");
    },
  });
  assert.doesNotThrow(() => {
    assert.equal(readDeployTransition(), null);
  });

  withSessionStorage(t, {
    writable: true,
    value: {
      getItem() {
        throw new DOMException("Storage blocked", "SecurityError");
      },
    },
  });
  assert.doesNotThrow(() => {
    assert.equal(readDeployTransition(), null);
  });
});
