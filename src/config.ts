export const ACCOUNT_NAME = "primary";
export const LINK_IDLE_MS = 90_000;
export const LINK_BUDGET_MS = 4 * 60 * 1000;
export const SEND_LIMIT = 20;
export const SEND_WINDOW_MS = 10 * 60 * 1000;
export const ALARM_MS = 10 * 60 * 1000;
export const MESSAGE_STORE_CHARS = 16_000;
export const MESSAGE_RETURN_CHARS = 2_000;
export const PREVIEW_CHARS = 180;
export const CRON_DRAIN_MS = 40_000;
export const TOOL_DRAIN_MS = 25_000;
export const CONNECT_BUDGET_MS = 25_000;
export const IDLE_CLOSE_MS = 2_000;

export type SessionMode = "on_demand" | "always_on";

export function publicOrigin(env: Env): string {
  let url: URL;
  try {
    url = new URL(env.PUBLIC_BASE_URL);
  } catch {
    throw new Error("PUBLIC_BASE_URL is not a valid URL");
  }
  if (url.username || url.password || url.search || url.hash) {
    throw new Error("PUBLIC_BASE_URL must be an origin without credentials, a query, or a hash");
  }
  if (url.pathname !== "/" && url.pathname !== "") {
    throw new Error("PUBLIC_BASE_URL must not include a path");
  }
  const loopback = url.hostname === "localhost" || url.hostname === "127.0.0.1" || url.hostname === "::1";
  if (url.protocol !== "https:" && !(url.protocol === "http:" && loopback)) {
    throw new Error("PUBLIC_BASE_URL must use https, or http on localhost");
  }
  return url.origin;
}

export function resourceUrl(env: Env): string {
  return `${publicOrigin(env)}/mcp`;
}

export function deviceName(env: Env): string {
  const cleaned = env.DEVICE_NAME.replace(/[^\w .-]/g, "").trim().slice(0, 40);
  return cleaned.length > 0 ? cleaned : "whatsapp-mcp";
}

export function sessionMode(env: Env): SessionMode {
  const raw = env.SESSION_MODE.trim().toLowerCase().replaceAll("-", "_");
  if (raw === "always_on") return "always_on";
  return "on_demand";
}

export function receiveIntervalMs(env: Env): number {
  return clampInt(env.RECEIVE_INTERVAL_MINUTES, 15, 24 * 60, 60) * 60 * 1000;
}

export function historyMessageCap(env: Env): number {
  return clampInt(env.HISTORY_MESSAGE_CAP, 100, 20_000, 2000);
}

export function historyDays(env: Env): number {
  return clampInt(env.HISTORY_DAYS, 1, 3650, 30);
}

export function shouldReceive(lastReceiveAt: number | null, now: number, intervalMs: number): boolean {
  if (lastReceiveAt === null) return true;
  return now - lastReceiveAt >= intervalMs;
}

export function allowedHostnames(env: Env): string[] {
  return uniqueHosts(["localhost", "127.0.0.1", new URL(publicOrigin(env)).hostname]);
}

export function allowedOriginHostnames(env: Env): string[] {
  const extras = env.ALLOWED_ORIGINS.split(",")
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  return uniqueHosts([
    "localhost",
    "127.0.0.1",
    new URL(publicOrigin(env)).hostname,
    "claude.ai",
    "claude.com",
    "chatgpt.com",
    "chat.openai.com",
    "cursor.com",
    "cursor.sh",
    ...extras,
  ]);
}

export function cleanPhone(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length < 8 || digits.length > 15) {
    throw new Error("Phone number must include the country code, with 8 to 15 digits.");
  }
  return digits;
}

function clampInt(raw: string, min: number, max: number, fallback: number): number {
  const parsed = Number(raw);
  if (!Number.isInteger(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function uniqueHosts(hosts: string[]): string[] {
  return [...new Set(hosts.map((host) => host.toLowerCase()))];
}
