# Monthly cost

These are estimates for one personal WhatsApp account on the Workers Paid plan, using prices published as of 1 December 2026. They are not a measurement of this repo. Included allowances are account-wide, so an account that already runs other Workers or Durable Objects pays the overage rates below on top of what it already uses. A new account that only runs this server pays the $5 Workers Paid minimum for the light, typical, and heavy shapes below.

The 20 second connect used in the table is an engineering estimate: handshake, a short offline drain, and disconnect. A slow history sync can use the whole drain budget (about 40 seconds on the cron, about 25 seconds for `receive_now`). That still lands inside the included duration, which the last rows show.

## Prices used

| Product | What this server uses | Price | Source |
| --- | --- | --- | --- |
| Workers Paid | The MCP Worker, the cron, and the plan minimum | $5 per month minimum. 10 million requests included, then $0.30 per million. No duration charge. 30 million CPU-ms included, then $0.02 per million CPU-ms. Workers have no egress fee. | [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) |
| Durable Objects | One SQLite object per account. Requests and wall time while it is awake | 1 million requests included, then $0.15 per million. 400,000 GB-s included, then $12.50 per million GB-s. Duration is billed as 128 MB, which is 0.125 GB. An overage is rounded up to the next 1,000,000 GB-s, so the first second past the allowance costs $12.50. A hibernating object is not billed for duration. | [Durable Object pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/) |
| DO SQLite | Encrypted keys, chats, messages, contacts | 25 billion rows read included, then $0.001 per million. 50 million rows written, then $1 per million. 5 GB-month included, then $0.20 per GB-month. Deletes count as writes. | [SQLite storage backend](https://developers.cloudflare.com/durable-objects/platform/pricing/#sqlite-storage-backend) |
| KV | OAuth grants only. `workers-oauth-provider` requires a KV namespace | 10 million reads, 1 million writes, and 1 GB included, then $0.50 per million reads, $5 per million writes, $0.50 per GB-month. | [KV pricing](https://developers.cloudflare.com/kv/platform/pricing/) |
| Observability | Structured logs and traces at sampling rate 1 | From 1 December 2026 the Paid plan includes 50 GB of ingestion and 10 GB-month of storage, then $0.25 per GB ingested and $0.10 per GB-month stored. The Workers pricing page may still show the older per-event log table. The rate in effect is the observability page. | [Observability pricing](https://developers.cloudflare.com/observability/pricing/) |
| D1 | Not provisioned | Same row rates as Durable Object SQLite. Storage is 5 GB included, then $0.75 per GB-month. | [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/) |
| R2 | Not provisioned | 10 GB-month, 1 million Class A, and 10 million Class B included. Then $0.015 per GB-month, $4.50 per million Class A, $0.36 per million Class B. | [R2 pricing](https://developers.cloudflare.com/r2/pricing/) |

Outbound WebSockets do not hibernate. Hibernation applies to WebSockets the Durable Object accepts. WhatsApp's socket is one this object opens, and from June 2026 an outbound WebSocket or TCP connection keeps the object alive for the life of that connection. The lifecycle docs also cap how long a single in-progress operation, including a timer or an outbound socket, can hold the object: on the order of 15 minutes from when that operation started. `always_on` therefore reschedules a 60 second timer and a 10 minute alarm. Those exist so the session survives that cap, and they are why the object stays billable the whole time. After `on_demand` closes the socket and clears its timers, the object can hibernate. The idle gap after close is treated here as not billed. That matches the hibernation rules and is an assumption, not a line item from an invoice.

Duration examples at 128 MB:

- 20 seconds awake is 20 × 0.125 = **2.5 GB-s**
- A 4 minute link is 240 × 0.125 = **30 GB-s**
- 30 days continuous is 30 × 86,400 × 0.125 = **324,000 GB-s**
- 31 days continuous is 31 × 86,400 × 0.125 = **334,800 GB-s**

The included duration is 400,000 GB-s. A single always-on object for a 31-day month uses about 84% of that, with roughly 65,000 GB-s (about six days) of headroom. Past 400,000 GB-s the bill adds $12.50 because the overage rounds up to 1,000,000 GB-s.

## Assumptions

- One linked account, and this is the only Durable Object on the Cloudflare account.
- Cron is every 15 minutes: 2,880 Worker requests and 2,880 Durable Object requests a month. Most of those return after a single meta read when the interval has not elapsed.
- The default interval is 60 minutes, so about 720 of those ticks open WhatsApp.
- A skipped tick is about 50 ms. 2,160 of them are about 14 GB-s.
- Stored reads do not open a socket.
- A personal archive of a few thousand messages is megabytes, against 5 GB of included SQLite, and the row counts are far under the included reads and writes.
- CPU is well under 30 million CPU-ms. A rough 10 ms per stored message, plus one heavier history decrypt on the first link, still leaves the allowance intact. The free plan's 10 ms CPU limit is not enough, which is why the server requires Workers Paid. `limits.cpu_ms` is 300,000 so that first decrypt is allowed to finish.
- The WhatsApp socket is a Worker subrequest. Subrequests are not billed as Worker requests.
- Logs omit message bodies. A personal month is megabytes of JSON, against 50 GB of included ingestion.

## Per wake, before the monthly allowances

One 20 second connect is 2.5 GB-s and one Durable Object request (plus the Worker request that invoked it). At the overage rate that would be 2.5 / 1,000,000 × $12.50 = $0.000031. The scenarios below never leave the included 400,000 GB-s, so the overage rate does not apply.

| Interval | Real connects / month | Duration at 20 s | Share of 400,000 GB-s |
| --- | --- | --- | --- |
| 60 minutes (default) | 720 | 1,800 GB-s | 0.5% |
| 15 minutes | 2,880 | 7,200 GB-s | 1.8% |
| 15 minutes, if every drain ran 3 minutes | 2,880 | 64,800 GB-s | 16% |

## Scenarios

Interactive time assumes the session does not overlap a cron wake. "About $5" means the Workers Paid minimum and no Durable Object, SQLite, KV, or log overage for an account that runs only this server.

| Scenario | What it includes | Duration | Above the $5 minimum | **Monthly total** |
| --- | --- | --- | --- | --- |
| Light | Hourly receive, about 5 sends or receives of 30 seconds | about 1,820 GB-s | $0 | **about $5** |
| Typical | Hourly receive, about 40 sessions of 30 seconds | about 1,950 GB-s | $0 | **about $5** |
| Heavy | 15-minute receive, about 150 sessions of 45 seconds | about 8,050 GB-s | $0 | **about $5** |
| Heavy, slow drains | 15-minute receive where every drain takes 3 minutes, plus the same interactive use | about 66,000 GB-s | $0 | **about $5** |
| Always on | `SESSION_MODE=always_on` for a 31-day month, this object only | about 334,800 GB-s | $0 | **about $5** |
| Always on, past the allowance | The same mode once duration exceeds 400,000 GB-s (a second busy object, or extra time on top of a full month) | over 400,000 GB-s | $12.50 | **about $17.50** |

Requests, SQLite rows, KV, and logs stay inside their included amounts in all of these. The figure that changes the bill is leaving `always_on` on alongside other Durable Objects until the shared 400,000 GB-s is gone. The rounding rule makes that cliff $12.50, not a fraction of a cent.

## SQLite, KV, R2, and D1

Keys are small and change a row at a time. The archive is queried with the keys. Both live in the object's SQLite, so a creds write and a message insert share one transactional database. At a personal volume, R2's storage and request allowances would also be $0, and D1's row allowances would also be $0. D1 storage after 5 GB is $0.75 per GB-month, against $0.20 for Durable Object SQLite. A second store would also be another place for the session and the archive to disagree. KV is provisioned because the OAuth library requires it. It holds grants, not messages.

## Script size

`wrangler deploy --dry-run` reports about 7,861 KiB uploaded and about 1,041 KiB gzip. The Workers Paid script limit is 10 MiB. The free plan is 3 MiB, which this bundle exceeds. Limits: [Workers limits](https://developers.cloudflare.com/workers/platform/limits/).
