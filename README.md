# WhatsApp MCP

A self-hosted remote [MCP](https://modelcontextprotocol.io) server for one WhatsApp account. It runs on a Cloudflare Worker and a Durable Object. The WhatsApp session is [Baileys](https://github.com/WhiskeySockets/Baileys) inside that object: connect, drain, disconnect, hibernate. There is no container.

This is an unofficial client for the WhatsApp Web multi-device protocol. It is not affiliated with WhatsApp or Meta.

## Risks

Read this before linking a phone you care about.

- The protocol is unofficial. WhatsApp's terms restrict unofficial clients, and accounts get banned for using them. A ban can take the phone number with it.
- Linking uses one of the four companion-device slots.
- WhatsApp logs companion devices out when the phone stays offline for about 14 days. The phone has to come online on its own. This server cannot keep a device alive through that.
- A companion that never checks in goes stale. The schedule defaults to hourly and will not go longer than 24 hours, because the device should reconnect at least once a day.
- Traffic leaves from Cloudflare's network. WhatsApp can flag datacenter addresses and TLS fingerprints. This Worker cannot choose a residential IP or a browser TLS stack.
- The QR code and the pairing code grant full access to the linked device. `/link` requires the same access token as the MCP endpoint. The MCP tools never receive the QR string.

## Architecture

```mermaid
flowchart LR
  client[Claude / Cursor / ChatGPT]
  worker[Worker /mcp]
  account[WhatsAppAccount Durable Object]
  sqlite[(SQLite: encrypted keys and archive)]
  wa[WhatsApp Web]

  client -->|Streamable HTTP| worker
  worker --> account
  account --> sqlite
  account -->|Baileys, on demand| wa
  cron[Cron] --> worker
```

The Worker terminates MCP at `POST /mcp`, with OAuth and a static bearer token on the same route. `WhatsAppAccount` is one SQLite Durable Object named `primary`. It holds the encrypted session keys and the message archive. Baileys runs in that isolate.

`list_chats`, `get_chat`, `search_messages`, `list_contacts`, and `link_status` read SQLite and do not open a socket. Sending, reactions, read receipts, `receive_now`, linking, and unlinking connect, do the work, and disconnect. The cron does the same on a schedule.

Default `SESSION_MODE` is `on_demand`. `always_on` keeps the socket up. An outbound WebSocket cannot use the Durable Object hibernation API (that API is for sockets the object accepts), so always-on bills duration the whole time. See [COSTS.md](COSTS.md).

## Schedule

The cron fires every 15 minutes and asks the object whether a receive is due. `RECEIVE_INTERVAL_MINUTES` (15 to 1440, default 60) skips the socket when the interval has not elapsed. A skipped tick reads one row and returns. A failed receive does not move the clock, so the next cron retries. A successful receive moves it even when zero new messages were stored, which keeps the companion from looking idle.

After the drain, the socket closes within a couple of seconds unless another call is using it. The object can then hibernate. WhatsApp's own rule is separate: the phone still has to be online about every 14 days.

## Keys and archive

Session creds and Signal key records are separate SQLite rows, each sealed with AES-256-GCM under `STATE_ENCRYPTION_KEY`. The additional data is the row name, so a blob cannot be moved to a different key. Bytes are base64 inside JSON. The archive (chats, messages, contacts) is plaintext in the same database, which is covered by Cloudflare's disk encryption. Message bodies are not encrypted again, because that would spend CPU on every insert and every search.

History sync stores recent chats, up to `HISTORY_MESSAGE_CAP` messages (default 2000) from the last `HISTORY_DAYS` (default 30). Once the archive is full, later connects skip history sync and only take live messages. Delivery ticks are not stored. View-once text is not stored. A revoke clears the stored body when this server sees it. Disappearing messages keep their text until the expiry, and a later read clears it.

## Deploy

You need a Cloudflare account on the Workers Paid plan, Node 20 or newer, and Wrangler. The free plan's 10ms CPU limit is too small for the session crypto, and the Baileys bundle is about 8 MiB, which is over the free-plan script limit and under the paid 10 MiB limit.

1. Install and log in.

   ```sh
   npm install
   npx wrangler login
   ```

2. Set `PUBLIC_BASE_URL` in `wrangler.jsonc` to the exact origin clients will use, such as `https://whatsapp-mcp.<account>.workers.dev`. No path and no trailing slash. OAuth metadata is derived from it.

3. The `OAUTH_KV` binding has no id. The first deploy can provision it. OAuth grant state is the only thing in KV. Messages and WhatsApp keys stay in the Durable Object.

4. Generate the two secrets. `STATE_ENCRYPTION_KEY` is 32 bytes, as base64 or 64 hex characters. Losing it means linking again.

   ```sh
   openssl rand -base64 32
   ```

   `MCP_AUTH_TOKEN` is a long random string.

   ```sh
   npx wrangler secret put MCP_AUTH_TOKEN
   npx wrangler secret put STATE_ENCRYPTION_KEY
   ```

5. Optional settings in `wrangler.jsonc`:

   - `DEVICE_NAME`, shown on the phone (default `whatsapp-mcp`)
   - `RECEIVE_INTERVAL_MINUTES` (default `60`)
   - `SESSION_MODE`, `on_demand` or `always_on`
   - `HISTORY_MESSAGE_CAP` and `HISTORY_DAYS`
   - `ALLOWED_ORIGINS`, extra browser hostnames, comma-separated

6. Deploy.

   ```sh
   npx wrangler deploy
   ```

7. Open `https://<your-host>/link`, enter `MCP_AUTH_TOKEN`, and start linking. On the phone: WhatsApp, Settings, Linked devices, Link a device, then scan the code. Leave the page open until it says linked. The page is the session: closing it for more than about 90 seconds drops the QR.

   To pair without a camera, type the phone number with country code before starting. The page shows a pairing code. On the phone choose Link with phone number.

## Add it to a client

The MCP URL is `https://<your-host>/mcp`.

Cursor can send the bearer token directly. In `~/.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "whatsapp": {
      "url": "https://<your-host>/mcp",
      "headers": {
        "Authorization": "Bearer <MCP_AUTH_TOKEN>"
      }
    }
  }
}
```

Claude and ChatGPT custom connectors that speak remote MCP over Streamable HTTP and OAuth only need the URL. Dynamic client registration is open. The consent page asks for `MCP_AUTH_TOKEN` before it approves anything, shows the app name and where the redirect goes, and warns when that redirect is a local app. A connector that only asks for `mcp:read` cannot send.

OAuth needs HTTPS. `http://localhost` is accepted for `wrangler dev`. Private-use redirect URIs are allowed so native apps can complete OAuth too.

A send or a `receive_now` on a cold object can take long enough to hit a client's tool timeout. Stored reads do not.

## Tools

| Tool | Connects | What it does |
| --- | --- | --- |
| `list_chats` | no | Stored chats, newest activity first. Optional query. |
| `get_chat` | no | Stored messages in one chat, newest first, with `before_timestamp` / `before_id` and an optional query. |
| `search_messages` | no | Full-text search of stored bodies, optionally inside one chat. |
| `list_contacts` | no | Stored contacts. |
| `link_status` | no | Whether the device is linked. Points at `/link` and does not return a QR. |
| `send_message` | yes | Text as the owner, 1 to 4000 characters. `to` is a phone number with country code or a jid. Optional `reply_to`. |
| `mark_read` | yes | Read receipts for incoming messages, then clears the stored unread count. |
| `send_reaction` | yes | React to a stored message. An empty emoji removes the reaction. |
| `receive_now` | yes | Connect, drain offline messages, disconnect. |
| `link_start` | yes | Start a QR session. Pass `phone` to also get a pairing code. |
| `unlink` | yes | Log the companion out. `confirm` must be `UNLINK-WHATSAPP`. Messages stay. |
| `reset_device` | best effort | Delete keys even if logout fails. `confirm` must be `DELETE-WHATSAPP-DEVICE`. The phone may still list the device until you remove it there. |

Sends and reactions share a limit of 20 per 10 minutes.

## Limits

Text only. No calls, status posts, media upload, or media download. Thumbnails are not stored. Group descriptions are not fetched. The isolate is the standard 128 MB Durable Object, and the CPU limit for an invocation is raised to 5 minutes in `wrangler.jsonc` so the first history decrypt can finish. Baileys 6.7.24 is pinned on purpose. See [SHIMS.md](SHIMS.md).

## Security

`MCP_AUTH_TOKEN` is compared by hashing both sides with SHA-256 and then comparing in constant time. The browser session cookie is an HMAC of that token, HttpOnly, for 12 hours. Message text, names, and profile fields are untrusted data and the tool descriptions say so. Logs are structured JSON and do not include bodies, QR strings, tokens, or keys.

OAuth scopes are `mcp:read`, `mcp:write`, and `offline_access`. `mcp:read` is required.

## Develop

```sh
npm install
cp .dev.vars.example .dev.vars
npm run typecheck
npx wrangler dev
```

`npm run typecheck` generates `worker-configuration.d.ts` and runs `tsc --noEmit`. That file is gitignored. Bindings are not hand-written.

Nothing in this repo has been deployed. `wrangler deploy --dry-run` is how the bundle was checked. A local `wrangler dev` run opened a socket to WhatsApp and the link page rendered a QR. That check did not scan the code with a phone.
