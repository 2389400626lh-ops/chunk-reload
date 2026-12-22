const DEPLOY_KEY = "chunk-reload:deploy";

export interface DeployTransition {
  previous: string | null;
  next: string | null;
}

function isDeployId(value: unknown): value is string | null {
  return value === null || typeof value === "string";
}

export function readDeployTransition(): DeployTransition | null {
  let raw: string | null;
  try {
    if (typeof sessionStorage === "undefined" || sessionStorage === null) return null;
    raw = sessionStorage.getItem(DEPLOY_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null;
    if (!("previous" in parsed) || !("next" in parsed)) return null;
    const { previous, next } = parsed as { previous: unknown; next: unknown };
    if (!isDeployId(previous) || !isDeployId(next)) return null;
    return { previous, next };
  } catch {
    return null;
  }
}
