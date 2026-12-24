import { createHash } from "node:crypto";

export interface ChunkReloadRollupPluginOptions {
  /** Explicit deploy ID. Defaults to a deterministic SHA-256 fingerprint of non-HTML bundle outputs. */
  deployId?: string;
  /** Prepend `import "chunk-reload/install";` to entry modules. Defaults to true. */
  install?: boolean;
  /** Inject `<meta name="deploy-id" content="...">` into emitted `.html` assets. Defaults to true. */
  injectMeta?: boolean;
  /** Prepend an SSR-safe `window.__CHUNK_RELOAD_DEPLOY_ID` assignment to entry chunks. Defaults to true. */
  defineGlobal?: boolean;
  /** Set to false to disable the plugin completely. Defaults to true. */
  enabled?: boolean;
}

interface RollupOutputChunk {
  type: "chunk";
  code: string;
  isEntry?: boolean;
}

interface RollupOutputAsset {
  type: "asset";
  source: string | Uint8Array;
}

type RollupOutputBundle = Record<string, RollupOutputChunk | RollupOutputAsset>;

interface RollupTransformContext {
  getModuleInfo?: (id: string) => { isEntry?: boolean } | null;
}

export interface RollupPluginLike {
  name: string;
  transform?: (
    this: RollupTransformContext,
    code: string,
    id: string,
  ) => { code: string; map: null } | null | void;
  generateBundle?: (_options: unknown, bundle: RollupOutputBundle) => void;
}

const INSTALL_IMPORT = 'import "chunk-reload/install";\n';

function fingerprint(bundle: RollupOutputBundle): string {
  const hash = createHash("sha256");
  let hasNonHtml = false;
  for (const name of Object.keys(bundle).sort()) {
    if (name.endsWith(".html")) continue;
    const output = bundle[name];
    if (!output) continue;
    hasNonHtml = true;
    const content = output.type === "chunk" ? output.code : output.source;
    hash.update(JSON.stringify([name, Buffer.byteLength(content)]));
    hash.update(content);
  }
  return hasNonHtml ? hash.digest("hex").slice(0, 16) : "";
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function escapeJsString(value: string): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

function injectDeployMeta(html: string, id: string): string {
  const tag = `<meta name="deploy-id" content="${escapeHtmlAttr(id)}">`;
  const headMatch = /<head\b[^>]*>/i.exec(html);
  if (headMatch) {
    const pos = headMatch.index + headMatch[0].length;
    return `${html.slice(0, pos)}${tag}${html.slice(pos)}`;
  }
  return `${tag}${html}`;
}

/** Rollup plugin that injects a deploy ID and optionally prepends `chunk-reload/install`. */
export function chunkReloadRollupPlugin({
  deployId,
  install = true,
  injectMeta = true,
  defineGlobal = true,
  enabled = true,
}: ChunkReloadRollupPluginOptions = {}): RollupPluginLike {
  if (deployId !== undefined && typeof deployId !== "string") {
    throw new TypeError("chunk-reload: deployId must be a string");
  }
  if (
    typeof install !== "boolean" ||
    typeof injectMeta !== "boolean" ||
    typeof defineGlobal !== "boolean" ||
    typeof enabled !== "boolean"
  ) {
    throw new TypeError("chunk-reload: boolean options must be booleans");
  }

  const plugin: RollupPluginLike = { name: "chunk-reload" };
  if (!enabled) return plugin;

  if (install) {
    plugin.transform = function transform(code: string, id: string) {
      if (!this.getModuleInfo?.(id)?.isEntry) return null;
      if (code.includes("chunk-reload/install")) return null;
      return { code: `${INSTALL_IMPORT}${code}`, map: null };
    };
  }

  plugin.generateBundle = (_options: unknown, bundle: RollupOutputBundle) => {
    const id = deployId?.trim() ? deployId.trim() : fingerprint(bundle);
    if (!id) return;

    if (defineGlobal) {
      const snippet = `if(typeof window!=="undefined")window.__CHUNK_RELOAD_DEPLOY_ID=${escapeJsString(id)};\n`;
      for (const output of Object.values(bundle)) {
        if (output.type === "chunk" && output.isEntry) {
          output.code = `${snippet}${output.code}`;
        }
      }
    }

    if (injectMeta) {
      for (const [name, output] of Object.entries(bundle)) {
        if (output.type === "asset" && name.endsWith(".html") && typeof output.source === "string") {
          output.source = injectDeployMeta(output.source, id);
        }
      }
    }
  };

  return plugin;
}

export default chunkReloadRollupPlugin;
