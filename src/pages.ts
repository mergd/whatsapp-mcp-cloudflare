import { renderSVG } from "uqr";
import type { LinkStatus } from "./types";

const CSS = `
:root { color-scheme: light; --paper: #f3efe4; --ink: #1c1915; --muted: #5e584e; --line: #e2d8c6; --card: #fffdf8; --accent: #146c43; }
* { box-sizing: border-box; }
body { margin: 0; min-height: 100vh; background: radial-gradient(1200px 500px at 10% -10%, #f3fff6, transparent 50%), var(--paper); color: var(--ink); font: 17px/1.5 "Iowan Old Style", Palatino, Georgia, serif; }
main { max-width: 42rem; margin: 0 auto; padding: 3.2rem 1.25rem 4rem; }
h1 { font-weight: 520; letter-spacing: -0.035em; font-size: 2.4rem; line-height: 1.1; margin: 0 0 0.6rem; }
h2 { font-size: 1.15rem; font-weight: 560; margin: 0 0 0.4rem; }
p, li { color: var(--ink); }
.muted { color: var(--muted); }
a { color: var(--accent); }
.card { background: var(--card); border: 1px solid var(--line); border-radius: 20px; padding: 1.2rem 1.2rem 1.3rem; margin: 1rem 0; box-shadow: 0 16px 40px rgba(20, 50, 30, 0.05); }
label { display: block; font-size: 0.92rem; margin: 0.8rem 0 0.35rem; }
input { width: 100%; font: inherit; padding: 0.72rem 0.8rem; border-radius: 12px; border: 1px solid var(--line); background: white; }
.row { display: flex; gap: 0.6rem; flex-wrap: wrap; align-items: center; margin-top: 0.9rem; }
button { font: inherit; background: var(--ink); color: var(--paper); border: 0; border-radius: 999px; padding: 0.68rem 1.05rem; cursor: pointer; }
button.secondary { background: transparent; color: var(--ink); border: 1px solid var(--line); }
.error { color: #9a3412; }
code, .uri, .code { font-family: "IBM Plex Mono", ui-monospace, monospace; }
.uri { font-size: 0.86rem; word-break: break-all; }
.code { display: block; font-size: 2rem; letter-spacing: 0.28em; margin: 0.4rem 0 0.2rem; }
.qr { width: min(100%, 280px); height: auto; background: white; border-radius: 12px; margin-top: 1rem; }
.qr svg { width: 100%; height: auto; display: block; }
`;

export function renderHome(origin: string): string {
  return layout(
    "WhatsApp MCP",
    `
    <h1>WhatsApp MCP</h1>
    <p class="muted">A private remote MCP server for one linked WhatsApp device. It connects on a schedule, drains messages, and goes back to sleep.</p>
    <div class="card">
      <h2>Connect</h2>
      <p>MCP endpoint</p>
      <p class="uri">${escapeHtml(`${origin}/mcp`)}</p>
      <p><a href="/link">Link this server from WhatsApp</a></p>
    </div>
    `,
  );
}

export function renderLogin(error: string | null, action: string): string {
  return layout(
    "Sign in",
    `
    <h1>Sign in</h1>
    <p class="muted">Enter the access token for this server. It is the same value as <span class="uri">MCP_AUTH_TOKEN</span>.</p>
    <form class="card" method="post" action="${escapeHtml(action)}">
      ${error ? `<p class="error">${escapeHtml(error)}</p>` : ""}
      <label for="token">Access token</label>
      <input id="token" name="token" type="password" autocomplete="current-password" required>
      <div class="row"><button type="submit">Continue</button></div>
    </form>
    `,
  );
}

export function renderLinkPage(status: LinkStatus): string {
  const qr = status.qr ? qrMarkup(status.qr) : "";
  const pending = status.linkPhase === "pending" && !status.linked;
  const code = status.pairingCode;
  return layout(
    "Link WhatsApp",
    `
    <h1>Link a device</h1>
    <p class="muted">On your phone, open WhatsApp, then Settings, then Linked devices. This uses one of the four device slots. Keep this page open until it says the device is linked.</p>
    ${status.lastError && !status.linked ? `<p class="error">${escapeHtml(status.lastError)}</p>` : ""}
    <div class="card" data-poll="${pending ? "1" : "0"}" data-qr="${escapeHtml(status.qr ?? "")}" data-code="${escapeHtml(code ?? "")}">
      ${
        status.linked
          ? `<h2>Linked</h2><p>This server is linked${status.accountName || status.phone ? ` as ${escapeHtml(status.accountName || status.phone || "")}` : ""}. The schedule checks in so WhatsApp keeps the device.</p>`
          : pending
            ? `<h2>Waiting for the phone</h2>`
            : `<form method="post" action="/link/start">
              <label for="phone">Phone number, optional</label>
              <input id="phone" name="phone" inputmode="tel" autocomplete="tel" placeholder="Country code and number, for a pairing code">
              <p class="muted">Leave this blank to scan a QR code. Fill it in before starting if you want a pairing code instead.</p>
              <div class="row"><button type="submit">Start linking</button></div>
            </form>`
      }
      ${qr ? `<div class="qr">${qr}</div><p id="status" class="muted">Scan this from Linked devices.</p>` : ""}
      ${code ? `<p class="muted">Or, on the phone, choose Link with phone number and enter</p><p class="code">${escapeHtml(code)}</p>` : ""}
      ${!qr && !code ? `<p id="status" class="muted">${status.linked ? "You can close this page." : "No code yet."}</p>` : ""}
    </div>
    ${pending ? `<noscript><meta http-equiv="refresh" content="3"></noscript>${POLL_SCRIPT}` : ""}
    `,
  );
}

export function renderMessage(title: string, message: string): string {
  return layout(title, `<h1>${escapeHtml(title)}</h1><p>${escapeHtml(message)}</p>`);
}

export interface ConsentView {
  clientName: string;
  clientDomain: string | null;
  redirectHost: string;
  redirectIsLoopback: boolean;
  scope: string[];
  handle: string;
}

export function renderConsent(view: ConsentView, action: string): string {
  const scopes = view.scope.length > 0 ? view.scope.map((scope) => `<li>${escapeHtml(scope)}</li>`).join("") : "<li>mcp:read</li>";
  return layout(
    "Allow access",
    `
    <h1>Allow access</h1>
    <p class="muted">This app will be able to read and, if you grant it, send WhatsApp messages as you.</p>
    <form class="card" method="post" action="${escapeHtml(action)}">
      <input type="hidden" name="stage" value="consent">
      <input type="hidden" name="handle" value="${escapeHtml(view.handle)}">
      <h2>${escapeHtml(view.clientName)}</h2>
      ${view.clientDomain ? `<p>Verified domain: ${escapeHtml(view.clientDomain)}</p>` : `<p class="muted">This name was supplied by the app and is not verified.</p>`}
      <p>Redirects to <strong>${escapeHtml(view.redirectHost)}</strong></p>
      ${view.redirectIsLoopback ? `<p class="error">The redirect goes to this computer. Any local app could be listening.</p>` : ""}
      <p>Requested access</p>
      <ul>${scopes}</ul>
      <div class="row">
        <button type="submit" name="decision" value="approve">Allow</button>
        <button class="secondary" type="submit" name="decision" value="deny">Deny</button>
      </div>
    </form>
    `,
  );
}

export function renderAuthorizeLogin(error: string | null, action: string): string {
  return layout(
    "Confirm access",
    `
    <h1>Confirm access</h1>
    <p class="muted">Enter this server's access token before choosing what the app can do.</p>
    <form class="card" method="post" action="${escapeHtml(action)}">
      <input type="hidden" name="stage" value="token">
      ${error ? `<p class="error">${escapeHtml(error)}</p>` : ""}
      <label for="token">Access token</label>
      <input id="token" name="token" type="password" autocomplete="current-password" required>
      <div class="row"><button type="submit">Continue</button></div>
    </form>
    `,
  );
}

export function htmlResponse(body: string, status = 200, extra?: Headers): Response {
  const headers = extra ?? new Headers();
  if (!headers.has("content-type")) headers.set("content-type", "text/html; charset=utf-8");
  headers.set("cache-control", "no-store");
  headers.set("x-content-type-options", "nosniff");
  headers.set("referrer-policy", "no-referrer");
  headers.set("x-robots-tag", "noindex");
  return new Response(body, { status, headers });
}

function layout(title: string, body: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${escapeHtml(title)}</title>
<style>${CSS}</style>
</head>
<body><main>${body}</main></body>
</html>`;
}

function qrMarkup(value: string): string {
  const svg = renderSVG(value, {
    ecc: "M",
    border: 2,
    pixelSize: 6,
    whiteColor: "#fffdf8",
    blackColor: "#1c1915",
  });
  if (!svg.startsWith("<svg") || /<script/i.test(svg)) {
    throw new Error("QR renderer returned unexpected markup");
  }
  return svg;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

const POLL_SCRIPT = `<script>
async function poll() {
  const root = document.querySelector("[data-poll]");
  const status = document.querySelector("#status");
  const currentQr = root ? root.getAttribute("data-qr") || "" : "";
  const currentCode = root ? root.getAttribute("data-code") || "" : "";
  const response = await fetch("/link/status", { headers: { accept: "application/json" } });
  if (!response.ok) {
    if (status) status.textContent = "Could not refresh status. This page will try again.";
    window.setTimeout(poll, 3000);
    return;
  }
  const data = await response.json();
  if (data.linked || data.linkPhase === "error") {
    location.reload();
    return;
  }
  const nextQr = data.qr || "";
  const nextCode = data.pairingCode || "";
  if (nextQr !== currentQr || nextCode !== currentCode) {
    if (nextQr || nextCode) location.reload();
  }
  window.setTimeout(poll, 2000);
}
poll();
</script>`;
