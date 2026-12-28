# R-01 — Hosting, Quota, and Licence Research

- **Work package:** `R-01`
- **Branch:** `research/R-01-hosting`
- **Date:** `2026-12-28`
- **Scope:** Zero-cost hosting, signaling, NAT traversal (STUN/TURN), static asset platforms, candidate npm dependencies, and open-source licensing for `party-platform`.
- **Evidence policy (`AGENTS.md`):** Every factual claim is labeled `SOURCED` (with verbatim decisive quote, official URL, and access date `2026-12-28`), `ASSUMED`, `UNKNOWN` (not stated in official documentation), or `BLOCKED` (cannot be verified without violating Phase 0 hard limits such as creating accounts, adding payment methods, or running remote deployments).

## Yönetici Özeti (Proje Sahibi İçin Kısa Türkçe Özet)

28 Aralık 2026 tarihli resmî doküman incelemesine göre **statik arayüz + Cloudflare Workers Free + SQLite tabanlı Durable Objects Free + ücretsiz STUN (`stun.cloudflare.com`)** bileşimi, ödeme yöntemi eklenmeden **sıfır maliyet garantisiyle** çalışabilir; çünkü Workers Free ve Durable Objects Free kotaları (`00:00 UTC` günlük sıfırlamalı) aşıldığında otomatik fatura üretmez, hata döndürür (`Error 1027` / DO başlangıç hatası). Buna karşılık **Cloudflare Realtime TURN** aylık `1.000 GB` ortak (SFU/TURN/WebSocket adaptörü paylaşımlı) ücretsiz çıkış (egress) kotası sunsa da aşım durumunda `0,05 USD/GB` ücretlendirilir ve Cloudflare Spend Management üzerinde Realtime TURN için **kesin harcama üst sınırı (hard spending cap) yoktur** (yalnızca bilgilendirici e-posta bütçe alarmları vardır); bu nedenle ödeme yöntemi tanımlı bir hesapta TURN açılırsa **sıfır harcama garanti edilemez** ve TURN varsayılan olarak kapalı tutulmalıdır. Ayrıca Cloudflare güncel belgelerinde yeni projeler için Cloudflare Pages yerine **Workers Static Assets** önermektedir; paket tarafında ise `typescript` npm'de `7.1.2` sürümüne geçmiş olup `svelte-check@4.8.2` TypeScript 7.1'i desteklerken `typescript-eslint@8.77.0` hâlâ `typescript <6.1.0` (`6.0.3`) gerektirmektedir.

---

## 1. Cloudflare Workers Free & Durable Objects Free (SQLite)

All facts below are `SOURCED` from official Cloudflare documentation accessed on `2026-12-28`, except where explicitly marked `UNKNOWN` or `BLOCKED`.

### 1.1 Daily Requests

- **Workers Free daily requests:** `100,000` requests/day per account, shared across Workers, Pages Functions, and Workflows. Subrequests and static asset hits do not count as Workers requests. (`SOURCED`)
  - Quote: `"Accounts on the Workers Free plan have a daily request limit of 100,000 requests, resetting at midnight UTC."` — <https://developers.cloudflare.com/workers/platform/limits/> (accessed `2026-12-28`).
  - Quote: `"Inbound requests to your Worker. Cloudflare does not bill for subrequests you make from your Worker."` and `"Requests to static assets are free and unlimited."` — <https://developers.cloudflare.com/workers/platform/pricing/> (accessed `2026-12-28`).
- **Durable Objects Free availability & daily requests:** `100,000` compute requests/day per account; **only SQLite-backed Durable Objects** are available on Workers Free. Note that an external HTTP/WebSocket request routed through an entrypoint Worker into a Durable Object consumes **1 Worker request + 1 Durable Object request**. (`SOURCED`)
  - Quote: `"Workers Free plan: Only Durable Objects with SQLite storage backend are available."` — <https://developers.cloudflare.com/durable-objects/platform/pricing/> (accessed `2026-12-28`).
  - Quote: `"Requests | Free plan: 100,000 / day | Paid plan: 1 million / month, + $0.15/million — Includes HTTP requests, RPC sessions, WebSocket messages, and alarm invocations"` — <https://developers.cloudflare.com/durable-objects/platform/pricing/> (accessed `2026-12-28`).
  - Quote: `"Both Workers and Durable Objects are billed based on the number of requests. Validate requests in your Worker to avoid billing for invalid requests against a Durable Object."` — <https://developers.cloudflare.com/durable-objects/best-practices/websockets/> (accessed `2026-12-28`).
- **Per-object throughput soft limit:** Soft limit of `1,000` requests/second per individual Durable Object instance (`Unlimited` objects per namespace/account). (`SOURCED`)
  - Quote: `"An individual Object has a soft limit of 1,000 requests per second. You can have an unlimited number of individual objects per namespace."` — <https://developers.cloudflare.com/durable-objects/platform/limits/> (accessed `2026-12-28`).

### 1.2 Incoming WebSocket Message Billing & Ratio

- **Workers layer:** Only the initial HTTP `Upgrade` handshake counts as `1` Worker request; subsequent WebSocket frames routed through the Worker consume `0` Worker requests. (`SOURCED`)
  - Quote: `"WebSocket connections made to a Worker are charged as a request, representing the initial Upgrade connection made to establish the WebSocket. WebSocket messages routed through a Worker do not count as requests."` — <https://developers.cloudflare.com/workers/platform/pricing/> (accessed `2026-12-28`).
- **Durable Objects layer (`20:1` ratio):** Establishing the WebSocket connection requires `1` DO request; thereafter, **incoming client WebSocket messages are billed at a `20:1` ratio** (`1` billed request per `20` incoming messages, i.e. `0.05` request/message). **Outgoing WebSocket messages and incoming RFC 6455 protocol pings are free (`0` requests).** (`SOURCED`)
  - Quote: `"A request is needed to create a WebSocket connection. There is no charge for outgoing WebSocket messages, nor for incoming WebSocket protocol pings. For compute requests billing-only, a 20:1 ratio is applied to incoming WebSocket messages to factor in smaller messages for real-time communication. For example, 100 WebSocket incoming messages would be charged as 5 requests for billing purposes."` — <https://developers.cloudflare.com/durable-objects/platform/pricing/> (accessed `2026-12-28`).

### 1.3 Duration (`GB-s`)

- **Workers Free duration:** `No charge for duration`, and no hard wall-clock duration limit on incoming HTTP/WebSocket connections while the client stays connected (`15 minutes` wall-clock cap for Cron Triggers, Queue consumers, and DO alarm handlers). (`SOURCED`)
  - Quote: `"Free | Requests: 100,000 per day | Duration: No charge for duration | CPU time: 10 milliseconds of CPU time per invocation"` — <https://developers.cloudflare.com/workers/platform/pricing/> (accessed `2026-12-28`).
  - Quote: `"There is no hard limit on duration for HTTP-triggered Workers. As long as the client remains connected, the Worker can continue processing, making subrequests, and streaming a response body."` — <https://developers.cloudflare.com/workers/platform/limits/> (accessed `2026-12-28`).
- **Durable Objects Free duration:** `13,000 GB-s / day` across the account, metered using a fixed `128 MB` (`0.128 GB`) memory allocation per active Durable Object regardless of actual RAM usage or isolate sharing — equivalent to **`101,562.5` active object-seconds/day** (`~28.21` active object-hours/day). Duration is shared across concurrent requests on the same DO instance. (`SOURCED`)
  - Quote: `"Duration | Free plan: 13,000 GB-s / day | Paid plan: 400,000 GB-s / month, + $12.50/million GB-s"` — <https://developers.cloudflare.com/durable-objects/platform/pricing/> (accessed `2026-12-28`).
  - Quote: `"Duration billing charges for the 128 MB of memory your Durable Object is allocated, regardless of actual usage."` — <https://developers.cloudflare.com/durable-objects/platform/pricing/> (accessed `2026-12-28`).

### 1.4 How Hibernation Affects Duration

- **Zero duration billing once eligible for hibernation:** Using the WebSocket Hibernation API (`this.ctx.acceptWebSocket(server)` instead of `server.accept()`), a Durable Object stops accruing duration charges as soon as all event handlers finish and the object is idle and eligible for hibernation — **even during the ~10-second window before the runtime evicts it from memory**. (`SOURCED`)
  - Quote: `"Durable Objects that are idle and eligible for hibernation are not billed for duration, even before the runtime has hibernated them."` — <https://developers.cloudflare.com/durable-objects/platform/pricing/> (accessed `2026-12-28`).
  - Quote: `"Calling accept() on a WebSocket in an Object will incur duration charges for the entire time the WebSocket is connected. It is recommended to use the WebSocket Hibernation API to avoid incurring duration charges once all event handlers finish running."` — <https://developers.cloudflare.com/durable-objects/platform/pricing/> (accessed `2026-12-28`).
- **Conditions required for hibernation & keepalive behavior:** Any `setTimeout`/`setInterval`, unfinished `waitUntil()` promise or pending I/O, open outbound connection/WebSocket, or standard `ws.accept()` prevents hibernation (keeping the DO billed in memory for `70–140 seconds` of inactivity, or up to `15 minutes` per pending I/O operation). Protocol ping frames and `setWebSocketAutoResponse()` replies do **not** wake a hibernated DO or accrue duration. Max hibernatable WebSockets per DO: `32,768`. (`SOURCED`)
  - Quote: `"After 10 seconds of no incoming request or event, and all the above conditions satisfied, the Durable Object will transition into the hibernated state."` and `"While in the idle, in-memory, non-hibernateable state, after 70-140 seconds of inactivity (no incoming requests or events), the Durable Object will be evicted entirely from memory"` — <https://developers.cloudflare.com/durable-objects/concepts/durable-object-lifecycle/> (accessed `2026-12-28`).
  - Quote: `"Application level auto-response messages handled by state.setWebSocketAutoResponse() will not incur additional wall-clock time, and so they will not be charged."` — <https://developers.cloudflare.com/durable-objects/platform/pricing/> (accessed `2026-12-28`).
  - Quote: `"Incoming ping frames receive automatic pong responses. Ping/pong handling does not interrupt hibernation."` — <https://developers.cloudflare.com/durable-objects/best-practices/websockets/> (accessed `2026-12-28`).
  - Quote: `"The WebSocket Hibernation API permits a maximum of 32,768 WebSocket connections per Durable Object"` — <https://developers.cloudflare.com/durable-objects/api/state/> (accessed `2026-12-28`).

### 1.5 SQLite Rows Read & Rows Written

- **Daily allowances on Workers Free:** `5,000,000` rows read/day and `100,000` rows written/day per account. (`SOURCED`)
  - Quote: `"Rows reads: 5 million / day | Rows written: 100,000 / day | SQL Stored data: 5 GB (total)"` — <https://developers.cloudflare.com/durable-objects/platform/pricing/> (accessed `2026-12-28`).
- **Counting rules:** Row size does not affect counts; `SELECT` scans count every scanned row (full table scans without indexes multiply reads); `INSERT`, `UPDATE`, and `DELETE` all count as rows written; updating an indexed column adds an extra row written per index; KV-style `ctx.storage.get/put/delete/list` methods on a SQLite DO operate on a hidden SQLite table and count as SQLite rows read/written. (`SOURCED`)
  - Quote: `"Key-value methods like get(), put(), delete(), or list() store and query data in a hidden SQLite table and are billed as rows read and rows written."` and `"Deletes are counted as rows written."` — <https://developers.cloudflare.com/durable-objects/platform/pricing/> (accessed `2026-12-28`).
  - Quote: `"When writing data, every row update of an index counts as an additional row."` — <https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/> (accessed `2026-12-28`).

### 1.6 Storage Limits

- **Account-wide & per-object SQLite storage on Workers Free:** `5 GB` (`5,000,000,000 bytes`, decimal GB) total SQLite storage across the account on Workers Free; individual SQLite Durable Object max storage is `1 GB` on Workers Free (`10 GB` on Workers Paid). Each empty SQLite DO consumes `~12 KB` plus internal write metadata until `deleteAll()` removes all data. (`SOURCED`)
  - Quote: `"Storage per account: Unlimited (Workers Paid) / 5GB (Free)"` and `"Durable Objects both bills and measures storage based on a gigabyte (1 GB = 1,000,000,000 bytes) and not a gibibyte (GiB)."` — <https://developers.cloudflare.com/durable-objects/platform/limits/> (accessed `2026-12-28`).
  - Quote: `"When a SQLite-backed Durable Object reaches its maximum storage limit (10 GB on Workers Paid, or 1 GB on the Free plan), write operations (such as INSERT, UPDATE, or calls to the put() and sql.exec() storage APIs) will fail with the following error: database or disk is full: SQLITE_FULL"` — <https://developers.cloudflare.com/durable-objects/platform/limits/> (accessed `2026-12-28`).
  - Quote: `"An empty SQLite database consumes approximately 12 KB of storage."` and `"The metadata remains in the Durable Object until you call deleteAll()."` — <https://developers.cloudflare.com/durable-objects/platform/pricing/> (accessed `2026-12-28`).

### 1.7 Alarms, `setAlarm()`, and `serializeAttachment()` Cost

- **Alarms & `setAlarm()`:** Each DO can schedule one active alarm at a time. Calling `setAlarm()` costs **`1` row written**. When the alarm fires, the `alarm()` handler invocation costs **`1` Durable Object compute request** plus active **duration (`GB-s`)** while executing (max `15 minutes` wall time; retried up to `6` times with exponential backoff starting at `2 seconds` if `alarm()` throws). (`SOURCED`)
  - Quote: `"Each setAlarm() is billed as a single row written."` and `"Includes HTTP requests, RPC sessions, WebSocket messages, and alarm invocations"` — <https://developers.cloudflare.com/durable-objects/platform/pricing/> (accessed `2026-12-28`).
  - Quote: `"Each Durable Object is able to schedule a single alarm at a time by calling setAlarm()."` and `"Retries are performed using exponential backoff starting at a 2 second delay from the first failure with up to 6 retries allowed."` — <https://developers.cloudflare.com/durable-objects/api/alarms/> (accessed `2026-12-28`).
  - Quote: `"Durable Object alarm handlers | Wall time limit: 15 minutes"` — <https://developers.cloudflare.com/durable-objects/platform/limits/> (accessed `2026-12-28`).
- **`WebSocket.serializeAttachment()` / `deserializeAttachment()`:** Persists up to `16,384 bytes` of structured-cloneable per-connection state across hibernation (discarded when the WebSocket closes, and distinct from `DurableObjectStorage`). **Explicit billing cost:** `UNKNOWN` — official Cloudflare pricing, state, storage, and WebSocket hibernation docs do not list any request, row-write, or storage charge for `serializeAttachment()`, nor do they explicitly state that it is unbilled. (`SOURCED` size/behavior; `UNKNOWN` explicit billing treatment)
  - Quote: `"Serialized attachments persist through hibernation as long as the WebSocket remains healthy"`, `"If either side closes the connection, attachments are lost"`, and `"Maximum serialized size is 16,384 bytes"` — <https://developers.cloudflare.com/durable-objects/best-practices/websockets/> (accessed `2026-12-28`).

### 1.8 CPU Limit

- **Workers Free per-invocation CPU limit:** `10 ms` active CPU time per HTTP request or Cron Trigger (waiting on network/storage I/O does not count). Exceeding it terminates execution with `Error 1102` (`Worker exceeded resource limits`). (`SOURCED`)
  - Quote: `"CPU time per HTTP request | Workers Free: 10 ms | Workers Paid: 5 min (default: 30 seconds)"` and `"When a Worker exceeds its CPU time limit, Cloudflare returns Error 1102 to the client with the message Worker exceeded resource limits."` — <https://developers.cloudflare.com/workers/platform/limits/> (accessed `2026-12-28`).
- **Durable Objects per-invocation CPU limit:** The DO Limits table lists `30 seconds` active CPU time per HTTP request, WebSocket message, or alarm invocation (resetting on each incoming HTTP request or WebSocket message, configurable up to `5 minutes` via `limits.cpu_ms`), while also stating that plan-dependent Workers limits apply to Durable Objects. Whether a Durable Object running on a **Workers Free** account receives the full `30 seconds` DO default or is capped at the `10 ms` Workers Free CPU limit is `UNKNOWN` from the conflicting table statements (`BLOCKED` from live deployment verification by Phase 0 no-deploy rule). (`SOURCED` docs; `UNKNOWN` Free-plan DO precedence)
  - Quote: `"Durable Objects are a special kind of Worker, so Workers limits also apply. Limits that depend on your Workers plan are identified on that page."` and `"CPU per request | 30 seconds (default) / configurable to 5 minutes of active CPU time"` — <https://developers.cloudflare.com/durable-objects/platform/limits/> (accessed `2026-12-28`).

### 1.9 Maximum WebSocket Message Size

- **Received WebSocket messages (Workers & Durable Objects):** `32 MiB` (`33,554,432 bytes`). Messages larger than `32 MiB` cause the runtime to close the WebSocket with status code `1009` (`Message is too large`). (`SOURCED`)
  - Quote: `"WebSocket message size | 32 MiB (only for received messages)"` — <https://developers.cloudflare.com/durable-objects/platform/limits/> (accessed `2026-12-28`).
  - Quote: `"WebSocket messages received by a Worker have a size limit of 32 MiB (33,554,432 bytes). If a larger message is sent, the WebSocket will be automatically closed with a 1009 \"Message is too large\" response."` — <https://developers.cloudflare.com/workers/runtime-apis/websockets/> (accessed `2026-12-28`).
- **Outgoing WebSocket messages (`ws.send()`):** `UNKNOWN` explicit single-frame byte cap in official docs (bounded in practice by the `128 MB` isolate memory limit).

### 1.10 What Happens at the Limit (Errors or a Bill?) & Reset Time

- **Workers Free & Durable Objects Free never auto-bill overages — they fail with errors:**
  - **Workers Free request limit hit:** Returns Cloudflare **Error `1027`** on fail-closed routes (or bypasses the Worker on fail-open routes; Workers Static Assets routes using `run_worker_first` return HTTP **`429 (Too Many Requests)`** while non-Worker static asset paths continue serving). (`SOURCED`)
    - Quote: `"When a Worker exceeds this limit, Cloudflare returns Error 1027."` — <https://developers.cloudflare.com/workers/platform/limits/> (accessed `2026-12-28`).
    - Quote: `"If you exceed your free tier request limits, these requests will receive a 429 (Too Many Requests) response instead of falling back to static asset serving."` — <https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/> (accessed `2026-12-28`).
  - **Durable Objects Free limits hit:** Further DO operations fail with errors. **Critical operational hazard:** if the account hits the daily `rows read` (`5M`) or `rows written` (`100k`) limit, **SQLite-backed Durable Objects cannot start at all until reset**, even for requests that do not touch storage. Hitting per-object SQLite storage capacity throws `SQLITE_FULL` on writes while reads and `DELETE` continue working. (`SOURCED`)
    - Quote: `"On Workers Free plan: If you exceed any one of the free tier limits, further operations on your Durable Objects may fail with an error. If your account exceeds its daily limit for rows read or rows written, SQLite-backed Durable Objects in that account cannot start until the limits reset. Requests that need to start an object fail, even if they do not access storage."` — <https://developers.cloudflare.com/durable-objects/platform/pricing/> (accessed `2026-12-28`).
- **Reset time:** Daily free limits on both Workers Free and Durable Objects Free reset at **`00:00 UTC` (midnight UTC)**. (`SOURCED`)
  - Quote: `"Daily free limits reset at 00:00 UTC."` — <https://developers.cloudflare.com/durable-objects/platform/pricing/> (accessed `2026-12-28`).

---

## 2. Cloudflare Realtime TURN

### 2.1 Free Allowance & Price Past It

- **STUN (`stun.cloudflare.com:3478` / `:443`):** Free and unlimited. (`SOURCED`)
  - Quote: `"Cloudflare's STUN service at stun.cloudflare.com is free and unlimited."` — <https://developers.cloudflare.com/realtime/turn/faq/> (accessed `2026-12-28`).
- **TURN free allowance:** `1,000 GB` per month of outbound egress, **shared** at the account level across Realtime SFU, Realtime TURN, and the Realtime WebSocket adapter (not an independent TURN-only pool). (`SOURCED`)
  - Quote: `"The first 1,000 GB each month is free. SFU and TURN share this allowance; they do not have independent free tiers. Realtime usage appears as a single line item on your Cloudflare bill."` — <https://developers.cloudflare.com/realtime/sfu/platform/pricing/> (accessed `2026-12-28`).
- **Price past free allowance:** `$0.05` USD per GB of egress (`$0.00` when traffic is relayed internally to Cloudflare Realtime SFU or Stream WHIP/WHEP). (`SOURCED`)
  - Quote: `"Realtime billing is based on data sent from Cloudflare to your application. The SFU and TURN services cost $0.05 per GB of egress."` — <https://developers.cloudflare.com/realtime/sfu/platform/pricing/> (accessed `2026-12-28`).

### 2.2 Payment Method Requirement & Hard Spending Cap vs Alerts

- **Is a payment method required to enable Realtime TURN?** `UNKNOWN` (`BLOCKED` from live dashboard check because creating accounts is prohibited in Phase 0). Official TURN and SFU setup pages list only `"A Cloudflare account"` under prerequisites, whereas Cloudflare Billing documentation states `"A primary payment method is required to purchase Cloudflare products and services"` without specifying whether creating a Realtime TURN key on a Free account requires a payment method on file or what happens at `1,000 GB` if no payment method exists.
  - Quote: `"Prerequisites: A Cloudflare account."` — <https://developers.cloudflare.com/realtime/sfu/get-started/> (accessed `2026-12-28`).
  - Quote: `"A primary payment method is required to purchase Cloudflare products and services."` — <https://developers.cloudflare.com/billing/get-started/create-billing-profile/> (accessed `2026-12-28`).
- **Is there any hard spending cap or only alerts?** **Only alerts — there is NO hard spending cap for Realtime TURN.** Cloudflare Spend Management (`Billing > Spend Management`) supports blocking spending limits **only for Workers and Durable Objects** (plus AI Gateway budgets), and even for Workers/DO Cloudflare states that a spending limit does not guarantee a maximum invoice. For all other usage-based products including Realtime TURN, Cloudflare offers only account-wide **Budget Alerts** (and product usage notifications on Pro+), which are strictly informational emails and do **not** pause or block traffic. (`SOURCED`)
  - Quote: `"Set spending limits for Workers and Durable Objects, or receive email alerts when spending reaches a threshold. Support for more products is coming soon."` and `"A limit does not guarantee a maximum invoice amount. Usage reporting and blocking take time, and some charges continue during a pause."` — <https://developers.cloudflare.com/billing/manage/spend-management/> (accessed `2026-12-28`).
  - Quote: `"Budget alerts are informational only. They do not pause or limit usage. Your monthly invoice remains the authoritative source for billing."` — <https://developers.cloudflare.com/billing/manage/budget-alerts/> (accessed `2026-12-28`).
- **Monthly reset anchor for Realtime TURN free tier:** `UNKNOWN` whether the `1,000 GB` monthly free allowance resets on the 1st of each calendar month UTC or on the account's subscription billing date (Cloudflare Billing docs state `"Your first paid purchase on a Cloudflare account sets the billing date for all future monthly subscriptions"` in UTC, without specifying free-only Realtime TURN reset day).

### 2.3 Credential TTL & Revocation API

- **Credential generation & TTL:** Backend calls `POST https://rtc.live.cloudflare.com/v1/turn/keys/$TURN_KEY_ID/credentials/generate-ice-servers` with `Authorization: Bearer $TURN_KEY_API_TOKEN` and JSON `{"ttl": <seconds>, "customIdentifier": "<optional <=64 chars>"}`. **`ttl` ranges from `60` seconds (1 minute) to `172800` seconds (48 hours), defaulting to `86400` seconds (24 hours).** Up to `1,000` TURN keys per account; no hard cap on credentials per key (recommended ramp from `500` credentials/s with `>50%` utilization). Note that expiry validation is asynchronous, so allocations may briefly relay unbilled traffic after expiry before disconnecting. (`SOURCED`)
  - Quote: `"The ttl value sets how long the credentials last, in seconds, from 60 (1 minute) to 172800 (48 hours). If you leave it out, credentials expire after 86400 seconds (24 hours)."` — <https://developers.cloudflare.com/realtime/turn/generate-credentials/> (accessed `2026-12-28`).
  - Quote: `"Cloudflare Realtime TURN validates credential expiration asynchronously to keep connection setup fast and maintain high availability. As a result, an active allocation can relay data briefly after the credential expires."` and `"Cloudflare does not bill for traffic relayed after credential expiration."` — <https://developers.cloudflare.com/realtime/turn/faq/> (accessed `2026-12-28`).
- **Revocation API:** Individual credentials can be revoked prior to TTL expiry via `POST https://rtc.live.cloudflare.com/v1/turn/keys/$TURN_KEY_ID/credentials/$USERNAME/revoke` (returns HTTP `204 No Content`). Deleting a TURN key also invalidates credentials issued by it, though cutoff is asynchronous because edge relays cache key status locally. (`SOURCED`)
  - Quote: `"Short lived credentials can also be revoked before their TTL expires with a API call like this: curl --request POST https://rtc.live.cloudflare.com/v1/turn/keys/$TURN_KEY_ID/credentials/$USERNAME/revoke --header \"Authorization: Bearer $TURN_KEY_API_TOKEN\" — A 204 (No Content) response is returned if the credential is successfully revoked."` — <https://developers.cloudflare.com/realtime/turn/generate-credentials/> (accessed `2026-12-28`).
  - Quote: `"After you delete a key, relays reject credentials generated with it once they check that the key is still active — this is not an immediate cutoff, because relays can authenticate credentials locally before checking key status."` — <https://developers.cloudflare.com/realtime/turn/generate-credentials/> (accessed `2026-12-28`).

### 2.4 Which Traffic Direction Counts

- **Only outbound traffic from the Cloudflare TURN server to the authenticated TURN client (`egressBytes`), including TURN protocol overhead after authentication, is billed.** Ingress from the TURN client to Cloudflare TURN is free, and the TURN-server-to-remote-peer leg is unbilled — **except** that in a P2P match where *both* peers allocate Cloudflare TURN relays using your TURN credentials, data sent from Peer A to Peer B enters Peer A's TURN allocation (free ingress), traverses Cloudflare to Peer B's TURN allocation, and exits from Cloudflare to Peer B as billed egress on Peer B's allocation (and vice versa). (`SOURCED`)
  - Quote: `"Cloudflare TURN pricing is based on the data sent from the Cloudflare edge to the TURN client, as described in RFC 8656 Figure 1. This means data sent from the TURN server to the TURN client and captures all data, including TURN overhead, following successful authentication."` — <https://developers.cloudflare.com/realtime/turn/faq/> (accessed `2026-12-28`).
  - Quote: `"Cloudflare Realtime only bills for traffic from Cloudflare's servers to your client, called egressBytes."` — <https://developers.cloudflare.com/realtime/turn/replacing-existing/> (accessed `2026-12-28`).

### 2.5 Ports, Protocol Restrictions & Blocked Ports in Browsers

- **Cloudflare TURN endpoints (`generate-ice-servers`):** `turn.cloudflare.com` on `3478/udp`, `443/udp`, `3478/tcp`, `80/tcp`, and `turns:` (TLS) on `5349/tcp` and `443/tcp` (`stun.cloudflare.com` on `3478/udp` and `443/udp`). Per-allocation rate limits: `>5` new unique IPs/s, `>5–10 kpps`, `>50–100 Mbps` (excess packets dropped). Does **not** support TCP-to-peer relaying (RFC 6062), TURN over DTLS, or IPv6 relay allocations (RFC 6156; issues IPv4 relay addresses only, and denies private/loopback/BYOIP ranges). (`SOURCED`)
  - Quote: `"TURN is listed on ports 3478 and 5349, and also on ports 443 and 80 for networks that block those ports."` — <https://developers.cloudflare.com/realtime/turn/generate-credentials/> (accessed `2026-12-28`).
  - Quote: `"No. Realtime does not implement RFC6062"` and `"Realtime TURN will not respect REQUESTED-ADDRESS-FAMILY STUN attribute if specified and will issue IPv4 addresses only."` — <https://developers.cloudflare.com/realtime/turn/faq/> (accessed `2026-12-28`).
- **Blocked ports in browsers & networks:** Under the W3C WebRTC Recommendation, browsers **must** block ICE connections to every port on the WHATWG Fetch **bad port** list (silently acting as if no response arrived). Port **`53` (`domain`)** — previously listed as an alternate STUN/TURN UDP port in Cloudflare RealtimeKit allowlists — **is on the WHATWG Fetch bad port list (`53`), alongside ports such as `21`, `22`, `25`, `110`, `143`, `5060`, `5061`, `6000`, `6665–6669`, `6697`, and `10080`**. Ports **`80`, `443`, `3478`, and `5349` are NOT blocked by browsers**, though Cloudflare notes that corporate proxies/VPNs inspecting ports `80` and `443` can still block non-HTTP/TLS TURN traffic on those ports. (`SOURCED`)
  - Quote: `"The UA MUST prohibit connections to addresses on the [[!Fetch]] [= block bad port =] list, and MAY choose to prohibit connections to other addresses."` — <https://www.w3.org/TR/webrtc/> (source: `w3c/webrtc-pc`, accessed `2026-12-28`).
  - Quote: `"Port: 53 | Typical service: domain"` in the `<dfn export>bad port</dfn>` table — <https://fetch.spec.whatwg.org/#port-blocking> (source: `whatwg/fetch`, accessed `2026-12-28`).
  - Quote: `"Do not rely only on 53/udp, because Internet service providers and browsers can block this port."` — <https://developers.cloudflare.com/realtime/realtimekit/platform/network-allowlist/> (accessed `2026-12-28`).
  - Quote: `"Networks that proxy or inspect traffic on ports 80 and 443, such as some corporate VPNs, can block TURN on those ports."` — <https://developers.cloudflare.com/realtime/turn/generate-credentials/> (accessed `2026-12-28`).

### 2.6 Verdict: Can Zero Spend Be Guaranteed with Cloudflare Realtime TURN?

**NO — zero spend CANNOT be guaranteed if Cloudflare Realtime TURN is enabled on an account with a payment method on file.**

1. Cloudflare provides **no provider-side hard spending cap** for Realtime TURN (only non-blocking email Budget Alerts).
2. TURN analytics have a `30-second` visibility lag and adaptive sampling (`https://developers.cloudflare.com/realtime/turn/faq/`, `https://developers.cloudflare.com/realtime/turn/replacing-existing/`), and single TURN allocations allow `50–100 Mbps` (`~22.5–45 GB/hour` per allocation) with unlimited concurrent credentials per key. Even an aggressive application-level kill switch polling GraphQL analytics and revoking credentials/keys could leak tens or hundreds of gigabytes during a credential-abuse burst before edge relays stop forwarding.
3. **Zero-cost enforcement rule for `party-platform`:** Keep `TURN_ENABLED=false` by default (using free unlimited `stun:stun.cloudflare.com:3478` for direct P2P and optional quota-capped DO WebSocket relay fallback within Workers Free, where overages strictly error out at `$0.00`). Only enable Cloudflare TURN if (a) deployment-day verification on a **no-payment-method** account proves TURN key creation works without a card, or (b) the project owner explicitly approves residual overage risk alongside short TTLs (`ttl: 300–900`), strict per-room/per-IP issuance quotas in the Room DO, and automated GraphQL `egressBytes` circuit-breaking at `70% / 85% / 95%` of `1,000 GB`.

---

## 3. Cloudflare Pages versus Workers Static Assets

### 3.1 Cloudflare Pages Limits, `_headers`, SPA Fallback, and Functions Billing

- **Builds, files, and project limits (Free plan):** `1` concurrent build, `500` builds/month, `20-minute` build timeout; `20,000` files per site (`100,000` on paid plans with `PAGES_WRANGLER_MAJOR_VERSION=4`); `25 MiB` max single asset size; `100` custom domains per project; `100` Pages projects per account; deployment retention of `30 days` (always keeping the `100` most recent deployments plus current production); `_redirects` limit of `2,000` static + `100` dynamic = `2,100` rules (`1,000` chars/rule). (`SOURCED`)
  - Quote: `"Builds | Free: 1 build at a time | Builds per month: 500"`, `"Builds time out after 20 minutes."`, `"Cloudflare Pages sites can contain up to 20,000 files on the Free plan."`, and `"The maximum file size for a single Cloudflare Pages site asset is 25 MiB."` — <https://developers.cloudflare.com/pages/platform/limits/> (accessed `2026-12-28`).
- **Custom headers (`_headers`):** Plain-text `_headers` file in build output supports up to `100` header rules and `2,000` characters per line (supports `! Header-Name` detach syntax to override defaults like `Access-Control-Allow-Origin: *` or `Cache-Control`). **Applies only to static asset responses, never to Pages Functions responses.** (`SOURCED`)
  - Quote: `"You may define up to 100 header rules. Each line in the _headers file has a 2,000 character limit."` and `"Custom headers defined in the _headers file are not applied to responses generated by Pages Functions, even if the request URL matches a rule defined in _headers."` — <https://developers.cloudflare.com/pages/configuration/headers/> (accessed `2026-12-28`).
- **SPA fallback:** Automatic when no root `404.html` is present — unmatched paths return `200 OK` with root `index.html`. Placing a `404.html` at the build root **disables** SPA fallback; placing `404.html` inside an asset subdirectory (e.g. `static/404.html`) returns `404` for missing files under `/static/*` while preserving SPA fallback for app routes. (`SOURCED`)
  - Quote: `"If Pages cannot find a static asset or a custom 404.html for a request, it falls back to the root index.html. This lets your SPA handle routes on the client. A top-level 404.html disables the fallback because Pages always finds a custom 404 page for unmatched paths."` — <https://developers.cloudflare.com/pages/configuration/serving-pages/> (accessed `2026-12-28`).
- **Functions invocation billing & Durable Object bindings:** Static asset requests that do not invoke Pages Functions are **free and unlimited**. Pages Functions invocations share the Workers Free `100,000/day` request quota (`00:00 UTC` reset) and `10 ms` CPU limit. Durable Object classes cannot be defined directly inside a Pages project; Pages Functions can only bind to a Durable Object exported by a separately deployed Worker. (`SOURCED`)
  - Quote: `"On both free and paid plans, requests to static assets are free and unlimited. A request is considered static when it does not invoke Functions."` and `"Requests to your Pages Functions count towards your quota for the Workers Free plan."` — <https://developers.cloudflare.com/pages/functions/pricing/> (accessed `2026-12-28`).
  - Quote: `"To use Durable Objects with your Cloudflare Pages project, you must create a separate Worker with a Durable Object and then declare a binding to it in both your Production and Preview environments."` — <https://developers.cloudflare.com/workers/static-assets/compatibility-matrix/> (accessed `2026-12-28`).

### 3.2 Current Cloudflare Guidance: Pages vs Workers Static Assets for New Projects

- **Decisive Cloudflare recommendation (2026):** Cloudflare explicitly directs **all new static sites, SPAs, and full-stack applications to use Cloudflare Workers Static Assets + Workers Builds instead of Cloudflare Pages**. Pages remains supported, but new platform capabilities and optimizations target Workers. (`SOURCED`)
  - Quote: `"Workers Static Assets is the recommended way to deploy static sites, single-page applications, and full-stack apps on Cloudflare. If you are starting a new project, use Workers instead of Pages. Pages continues to work, but new features and optimizations are focused on Workers."` — <https://developers.cloudflare.com/workers/best-practices/> (via Cloudflare Docs search endpoint, accessed `2026-12-28`).
  - Quote: `"For new static sites and full-stack applications, start with Cloudflare Workers."` — <https://developers.cloudflare.com/pages/> (accessed `2026-12-28`).

| Dimension | Cloudflare Pages (Free) | Cloudflare Workers Static Assets (Free) | Source (`2026-12-28`) |
|---|---|---|---|
| Official status for new projects | Legacy / maintenance mode | **Recommended default** | `developers.cloudflare.com/pages/` |
| Static asset requests & storage | Free & unlimited | Free & unlimited (`$0` asset storage) | `workers/static-assets/billing-and-limitations/` |
| File count / max single file size | `20,000` files / `25 MiB` | `20,000` files / `25 MiB` | `workers/platform/limits/#static-assets` |
| `_headers` & `_redirects` limits | `100` rules (`2,000` chars/line); `2,100` redirects | Identical (`100` rules; `2,100` redirects) | `workers/platform/limits/#static-assets` |
| SPA fallback | Implicit when no root `404.html` exists | Explicit `assets.not_found_handling = "single-page-application"` | `workers/static-assets/` |
| Durable Objects hosting | Must deploy a separate Worker | Native in the same or separate Worker + `@cloudflare/vite-plugin` | `workers/static-assets/compatibility-matrix/` |
| Observability (Workers Logs / Tail) | Real-time logs only (no Workers Logs) | Full Workers Logs, Tail Workers, source maps | `workers/static-assets/compatibility-matrix/` |
| HTTP `Range` requests on assets | Returns `200` (documented under Serving Pages) | Returns `200 OK` full file unless handled in Worker (`206`) | `workers/static-assets/billing-and-limitations/` |
| Custom domain DNS requirement | Supports external DNS via `CNAME` | **Requires Cloudflare-managed nameservers** | `workers/static-assets/compatibility-matrix/` |

---

## 4. GitHub Pages

- **Usage & build limits:** `1` user/organization site (`<owner>.github.io`) per account and `1` project site (`<owner>.github.io/<repo>`) per repository; recommended `1 GB` source repository limit; **hard `1 GB` published site size limit**; **`10-minute` deployment timeout**; **soft `100 GB/month` bandwidth limit**; **soft `10` builds/hour limit** (does **not** apply when building and publishing via a custom GitHub Actions workflow); dynamic rate limiting returns HTTP `429`. Note that GitHub logs visitor IP addresses on all GitHub Pages visits for security purposes (must be disclosed in the platform's privacy notice). (`SOURCED`)
  - Quote: `"Published GitHub Pages sites may be no larger than 1 GB."`, `"GitHub Pages deployments will timeout if they take longer than 10 minutes."`, `"GitHub Pages sites have a soft bandwidth limit of 100 GB per month."`, and `"GitHub Pages sites have a soft limit of 10 builds per hour. This limit does not apply if you build and publish your site with a custom GitHub Actions workflow."` — <https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits> (accessed `2026-12-28`).
  - Quote: `"When a GitHub Pages site is visited, the visitor's IP address is logged and stored for security purposes, regardless of whether the visitor has signed into GitHub or not."` — <https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages> (accessed `2026-12-28`).
- **Commercial-use terms:** Prohibited for running an online business, e-commerce, commercial transactions, or commercial SaaS. Free, open-source project showcases with passive donation/crowdfunding links are permitted; if `party-platform` ever monetizes as a commercial service, frontend hosting must run on Cloudflare rather than GitHub Pages. (`SOURCED`)
  - Quote: `"GitHub Pages is not intended for or allowed to be used as a free web hosting service to run your online business, e-commerce site, or any other website that is primarily directed at either facilitating commercial transactions or providing commercial software as a service (SaaS). Some monetization efforts are permitted on Pages, such as donation buttons and crowdfunding links."` — <https://docs.github.com/en/site-policy/github-terms/github-terms-for-additional-products-and-features> (Effective `August 27, 2026`, accessed `2026-12-28`).
- **Private repository eligibility per plan:**
  - **GitHub Free (personal) & GitHub Free for organizations:** Repository **must be public** (Actions standard runners are also free for public repositories).
  - **GitHub Pro, GitHub Team, GitHub Enterprise:** May publish a **publicly accessible** GitHub Pages site from a private repository (Actions build minutes draw from the plan's monthly compute allowance for private repos).
  - **Access-controlled (privately published) GitHub Pages sites:** Require **GitHub Enterprise Cloud** on an organization account. (`SOURCED`)
  - Quote: `"If the account that owns the repository uses GitHub Free or GitHub Free for organizations, the repository must be public."` and `"GitHub Pages sites are publicly available on the internet, even if the repository for the site is private (if your plan or organization allows it)."` — <https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-github-pages-site> (accessed `2026-12-28`).
  - Quote: `"To publish a GitHub Pages site privately, your organization must use GitHub Enterprise Cloud."` — <https://docs.github.com/en/pages/getting-started-with-github-pages/changing-the-visibility-of-your-github-pages-site> (accessed `2026-12-28`).
  - Quote: GitHub Free lists `"GitHub Pages in public repositories"`, whereas GitHub Pro and GitHub Team list `"GitHub Pages"` under `"Advanced tools and insights in private repositories"` — <https://docs.github.com/en/get-started/learning-about-github/githubs-plans> (accessed `2026-12-28`).
- **Custom response headers support:** **Not supported.** GitHub Pages provides no `_headers`, `.htaccess`, or custom HTTP response header configuration, and does not even allow per-repository custom MIME types (relying on global `mime-db`). Consequently, HTTP-only security headers (`Content-Security-Policy: frame-ancestors`, `X-Frame-Options`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, `Cross-Origin-Embedder-Policy`) cannot be set on GitHub Pages; only HTML `<meta http-equiv="Content-Security-Policy">` works for subset directives, and `SharedArrayBuffer` (required by multi-threaded WASM builds) cannot be enabled natively without a service-worker header-injection workaround. (`SOURCED`)
  - Quote: `"While you can't specify custom MIME types on a per-file or per-repository basis, you can add or modify MIME types for use on GitHub Pages."` — <https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-github-pages-site> (accessed `2026-12-28`).
- **SPA / `404` behaviour:** GitHub Pages has **no server-side SPA fallback** that rewrites deep routes to `index.html` with HTTP `200`. Unmatched routes serve `/404.html` with HTTP `404` status. For project sites hosted under `/<repo>/`, clean zero-404 deep linking requires either **hash routing** (`/#/...`) or a custom `404.html` redirect shim (plus `.nojekyll` or a custom GitHub Actions artifact deployment so Jekyll does not strip `_`-prefixed files). (`SOURCED`)
  - Quote: `"You can display a custom 404 error page when people try to access nonexistent pages on your site."` (by creating `404.html` or `404.md` with `permalink: /404.html`) — <https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-custom-404-page-for-your-github-pages-site> (accessed `2026-12-28`).

---

## 5. Alternatives if Cloudflare TURN Is Unsuitable & Public STUN Servers

Because **STUN** only reflects a client's reflexive IP:port during ICE gathering (tiny packets, no media/game relay), public STUN is free and zero-risk, whereas **TURN** relays every encrypted game packet when symmetric NATs/firewalls block direct UDP hole punching.

| Option | Role | Free Allowance / Cost | Licence / Terms & Operational Caveats | Source (`2026-12-28`) |
|---|---|---|---|---|
| **Cloudflare Public STUN** (`stun.cloudflare.com:3478`, `:443`) | Public STUN only | **Free & unlimited** (`$0`, no account/key needed) | `SOURCED`: `"Cloudflare's STUN service at stun.cloudflare.com is free and unlimited."` Anycast global network (excludes China network). Recommended primary STUN server. | <https://developers.cloudflare.com/realtime/turn/faq/> |
| **Google Public STUN** (`stun.l.google.com:19302`) | Public STUN only | Free public endpoint (`$0`) | `SOURCED` in WebRTC.org sample config (`stun:stun.l.google.com:19302`); formal standalone SLA/rate-limit ToS is `UNKNOWN` (no official Google SLA/quota page published). Suitable only as secondary fallback STUN. | <https://webrtc.org/getting-started/peer-connections> |
| **Metered Open Relay** (`openrelay.metered.ca`) | Managed free STUN + TURN (`80`/`443` UDP/TCP/TLS) | **20 GB/month** free TURN relay (free account + API key required) | `SOURCED`: `"Open Relay is a free TURN server provided by Metered Video... The TURN Server provides 20 GB of free TURN Usage every month."` Small quota (`20 GB` vs Cloudflare `1,000 GB`); third-party account & API key required; no formal uptime SLA on free tier. | <https://www.metered.ca/tools/openrelay/> |
| **Durable Object WebSocket Relay Fallback** (in-house) | Quota-bounded WSS game packet relay when P2P fails | **$0 guaranteed** on Workers Free (`100k` req/day, `20:1` inbound WS billing, `13,000 GB-s/day`) | `SOURCED` quotas (Section 1). Works for low-rate turn-based games (`≤4 KiB` moves) over TCP/443 WSS even behind strict corporate proxies blocking UDP/TURN; hard-capped at `$0` because Workers Free errors out (`1027`) rather than billing. Unsuitable for high-Hz physics/voice at scale. | <https://developers.cloudflare.com/durable-objects/platform/pricing/> |
| **Self-hosted `coturn`** | Full STUN/TURN server (C, UDP/TCP/TLS/DTLS, REST secret auth) | Software `$0`; requires VPS/host with public IP + bandwidth | `SOURCED`: `BSD-3-Clause` licence (`coturn/coturn`, 14.6k stars, pushed `2026-12-28`). Zero software cost, but violates Master Plan §1.1 ("no paid VPS or always-on personal PC") unless run on an optional community/self-hosted node; cloud "free tiers" typically require a credit card for verification and carry egress overage risks. | <https://github.com/coturn/coturn> |
| **Self-hosted `pion/turn`** | Embeddable STUN/TURN server & library (Go) | Software `$0`; requires public host | `SOURCED`: `MIT` licence (`pion/turn`, 2.3k stars, pushed `2026-12-24`). Ideal if building a lightweight custom Go signaling+TURN single binary for optional self-hosters, subject to the same hosting constraint as `coturn`. | <https://github.com/pion/turn> |
| **Self-hosted `eturnal`** | Modern STUN/TURN server (Erlang/OTP, `draft-uberti-behave-turn-rest-00`) | Software `$0`; requires public host | `SOURCED`: `Apache-2.0` licence (`processone/eturnal`, 350 stars, pushed `2026-10-21`). Simple YAML config with shared-secret REST auth; same VPS hosting constraint. | <https://github.com/processone/eturnal> |

---

## 6. Package Candidates (npm Registry & GitHub Verification — `2026-12-28`)

All versions, publish timestamps, licences, `peerDependencies`, and repository activity metrics below are `SOURCED` directly from `https://registry.npmjs.org/<package>` and `https://api.github.com/repos/<owner>/<repo>` on `2026-12-28`.

| Package | Latest Version | Release Date (UTC) | Licence (npm / Repo) | Maintenance Signal (`2026-12-28`) | Source URLs |
|---|---|---|---|---|---|
| `svelte` | `5.63.0` | `2026-12-20` | `MIT` | Active — `sveltejs/svelte` (`90.5k`★, pushed `2026-12-27`, 5 releases in Dec 2026) | <https://registry.npmjs.org/svelte> · <https://github.com/sveltejs/svelte> |
| `vite` | `8.4.6` | `2026-12-24` | `MIT` | Active — `vitejs/vite` (`85.1k`★, pushed `2026-12-28`, `8.5.0-beta.0` active) | <https://registry.npmjs.org/vite> · <https://github.com/vitejs/vite> |
| `vitest` | `5.1.2` | `2026-11-25` | `MIT` | Active — `vitest-dev/vitest` (`17.7k`★, pushed `2026-12-28`, `5.2.0-beta.3` on `2026-12-16`, peers support `vite ^6.4.0 \|\| ^7.0.0 \|\| ^8.0.0` & Node `>=24`) | <https://registry.npmjs.org/vitest> · <https://github.com/vitest-dev/vitest> |
| `playwright` / `@playwright/test` | `1.66.1` | `2026-12-17` | `Apache-2.0` | Active — `microsoft/playwright` (`103.7k`★, pushed `2026-12-28`, daily `1.67.0-alpha` builds) | <https://registry.npmjs.org/playwright> · <https://github.com/microsoft/playwright> |
| `fast-check` | `5.0.1` | `2026-12-17` | `MIT` | Active — `dubzzz/fast-check` (`5.5k`★, pushed `2026-12-28`, v5 major released Dec 2026, 1 dep) | <https://registry.npmjs.org/fast-check> · <https://github.com/dubzzz/fast-check> |
| `wrangler` | `4.177.0` | `2026-12-22` | `MIT OR Apache-2.0` (npm) / `Apache-2.0` (repo) | Active — `cloudflare/workers-sdk` (`4.9k`★, pushed `2026-12-28`, multiple releases/week) | <https://registry.npmjs.org/wrangler> · <https://github.com/cloudflare/workers-sdk> |
| `typescript` | `7.1.2` (latest); `6.0.3` (v6); `5.9.3` (v5) | `2026-12-17` (`7.1.2`); `2026-04-16` (`6.0.3`) | `Apache-2.0` | Active — `microsoft/TypeScript` (`112.2k`★, pushed `2026-12-28`; `microsoft/typescript-go` archived `2026-08-31` after merging native port into `TypeScript` 7) | <https://registry.npmjs.org/typescript> · <https://github.com/microsoft/TypeScript> |
| `svelte-check` *(compat check)* | `4.8.2` | `2026-12-21` | `MIT` | Active — `sveltejs/language-tools` (`1.5k`★, pushed `2026-12-25`); `peerDependencies.typescript`: `"^5.0.0 \|\| ^6.0.0 \|\| ^7.1.0"` | <https://registry.npmjs.org/svelte-check> · <https://github.com/sveltejs/language-tools> |
| `typescript-eslint` *(compat check)* | `8.77.0` | `2026-12-21` | `MIT` | Active — `typescript-eslint/typescript-eslint` (`16.5k`★, pushed `2026-12-26`); `peerDependencies.typescript`: `">=4.8.4 <6.1.0"` | <https://registry.npmjs.org/typescript-eslint> · <https://github.com/typescript-eslint/typescript-eslint> |
| `zod` | `4.6.7` | `2026-10-12` | `MIT` | Active — `colinhacks/zod` (`44.7k`★, pushed `2026-12-23`, 0 deps; CF Workers Limits explicitly advises `zod >= 4.5.0` for low isolate memory) | <https://registry.npmjs.org/zod> · <https://github.com/colinhacks/zod> |
| `valibot` | `1.6.0` | `2026-12-04` | `MIT` | Active — `open-circle/valibot` / `fabian-hiller/valibot` (`9.2k`★, pushed `2026-12-26`, 0 deps, modular tree-shakable bundle) | <https://registry.npmjs.org/valibot> · <https://github.com/fabian-hiller/valibot> |
| `chess.js` | `1.4.0` | `2025-06-14` | `BSD-2-Clause` | Stable / low-churn — `jhlywa/chess.js` (`4.5k`★, last push `2026-08-11`, 0 deps, pure TS chess move validation/FEN/PGN) | <https://registry.npmjs.org/chess.js> · <https://github.com/jhlywa/chess.js> |
| `@dimforge/rapier2d-compat` | `0.21.0` | `2026-09-25` | `Apache-2.0` | Active — consolidated into `dimforge/rapier` (`6.6k`★, pushed `2026-11-01`; standalone `dimforge/rapier.js` repo archived `2026-07-12`) | <https://registry.npmjs.org/@dimforge/rapier2d-compat> · <https://github.com/dimforge/rapier> |
| `idb` | `8.0.4` | `2026-10-06` | `ISC` | Mature & maintained — `jakearchibald/idb` (`7.5k`★, pushed `2026-10-06`, 0 deps, tiny Promise wrapper around IndexedDB) | <https://registry.npmjs.org/idb> · <https://github.com/jakearchibald/idb> |
| `vite-plugin-pwa` | `2.0.0` | `2026-10-03` | `MIT` | Active — `vite-pwa/vite-plugin-pwa` (`4.3k`★, pushed `2026-12-12`, v2.0 supports `vite ^8.0.0` and `workbox-build ^7.4.1`) | <https://registry.npmjs.org/vite-plugin-pwa> · <https://github.com/vite-pwa/vite-plugin-pwa> |
| **QR candidate A:** `lean-qr` *(recommended)* | `2.7.4` | `2026-09-07` | `MIT` | Active — `davidje13/lean-qr` (`63`★, pushed `2026-12-20`, 0 deps, tiny isomorphic SVG/Canvas QR encoder) | <https://registry.npmjs.org/lean-qr> · <https://github.com/davidje13/lean-qr> |
| **QR candidate B:** `uqr` | `0.1.3` | `2026-04-03` | `MIT` | Maintained — `unjs/uqr` (`813`★, pushed `2026-04-03`, 0 deps, zero-DOM SVG/Unicode QR generator) | <https://registry.npmjs.org/uqr> · <https://github.com/unjs/uqr> |
| **QR candidate C:** `qrcode` | `1.5.4` | `2024-08-05` | `MIT` | Dormant — `soldair/node-qrcode` (`8.2k`★, last code push `2024-08-23`, 3 runtime deps including `pngjs`) | <https://registry.npmjs.org/qrcode> · <https://github.com/soldair/node-qrcode> |
| **Stockfish WASM A:** `stockfish` (`nmrugg/stockfish.js`) | `19.0.2` | `2026-12-10` | `GPL-3.0` (engine & npm tarball; glue code `MIT`) | Active — `nmrugg/stockfish.js` (`1.3k`★, pushed `2026-12-21`, tracks `official-stockfish/Stockfish` 19; `lite-single` flavor is `~1.7 MB` and requires no COOP/COEP headers) | <https://registry.npmjs.org/stockfish> · <https://github.com/nmrugg/stockfish.js> |
| **Stockfish WASM B:** `stockfish.wasm` / `lichess-org/stockfish-web` | `0.10.0` (npm) | `2021-02-23` (npm) | `GPL-3.0` | **npm `stockfish.wasm` is unmaintained** (`2021`); Lichess maintains `lichess-org/stockfish-web` (`76`★, pushed `2026-12-02`, `GPL-3.0`) on GitHub instead | <https://registry.npmjs.org/stockfish.wasm> · <https://github.com/lichess-org/stockfish-web> |

### 6.1 TypeScript `7.1.2` Compatibility with `svelte-check` and `typescript-eslint`

- **`svelte-check@4.8.2`:** **Compatible with TypeScript `7.1.x`.** Its `peerDependencies` declare `"typescript": "^5.0.0 || ^6.0.0 || ^7.1.0"`. (`SOURCED`: <https://registry.npmjs.org/svelte-check>, accessed `2026-12-28`.)
- **`typescript-eslint@8.77.0`:** **NOT standalone-compatible with TypeScript `7.1.x` — especially for `.svelte` files.** Its `peerDependencies` declare `"typescript": ">=4.8.4 <6.1.0"`. Official `typescript-eslint` parser documentation states that TypeScript `>=7.1` is supported only via `projectService.EXPERIMENTAL_backend: 'tsgo'` (or `'tsrs'`), which **still requires a side-by-side installation of classic TypeScript 6 (`typescript@^6`, latest `6.0.3`)** AND **does not yet support `parserOptions.extraFileExtensions`** (required by `eslint-plugin-svelte` to lint `.svelte` components). (`SOURCED`)
  - Quote: `"The parser includes experimental backends for TypeScript >=7.1's native implementations: tsgo... Both require a Node.js version that can require() ES modules (20.19, 22.12, or newer) and a side-by-side installation of classic TypeScript 6."` and `"They also do not yet support parserOptions.extraFileExtensions"` — <https://typescript-eslint.io/packages/parser/> (accessed `2026-12-28`).
- **Actionable Phase 1 recommendation:** Pin `typescript` to **`6.0.3`** across the workspace initially so `tsc`, `svelte-check@4.8.2`, and `typescript-eslint@8.77.0` (including `.svelte` files) share a single officially supported compiler; adopt `@typescript/native` (`7.1.2+`) as an optional fast typecheck CLI or upgrade once `typescript-eslint` removes the `extraFileExtensions` limitation.

### 6.2 Stockfish WASM Builds: Technical & GPL-3.0 Implications for an MIT or Apache-2.0 App

- **Technical constraints (`nmrugg/stockfish.js` `19.0.2`):**
  1. The `Full` engine (`stockfish-19.wasm`, `~94 MB`) **exceeds the `25 MiB` per-file limit** of both Cloudflare Pages and Workers Static Assets unless compiled with `--split=6`.
  2. Multi-threaded WASM engines require `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp` (`SharedArrayBuffer`), which **cannot be served natively by GitHub Pages**.
  3. The **`Lite, single-threaded` build (`stockfish-19-lite-single.js` + `.wasm`, `~1.7 MB`)** requires **no COOP/COEP headers**, fits well inside the `25 MiB` file limit and Master Plan §10.2 optional module separation, and communicates exclusively via standard UCI text strings over `Worker.postMessage()`. (`SOURCED`: <https://raw.githubusercontent.com/nmrugg/stockfish.js/master/README.md>, accessed `2026-12-28`.)
- **GPL-3.0 legal implications for an MIT or Apache-2.0 project:**
  - Stockfish and `stockfish` (`19.0.2`) are licensed under **GNU GPL v3 (`GPL-3.0`)**. (`SOURCED`: `"Stockfish.js engine code is GPL v3 (see Copying.txt). The published npm package is licensed under GPL-3.0 because it contains the engine."` — <https://raw.githubusercontent.com/nmrugg/stockfish.js/master/README.md>, accessed `2026-12-28`.)
  - Both MIT and Apache-2.0 are **one-way compatible into GPL-3.0**, meaning GPL-3.0 code **cannot** be statically linked or combined into a single derivative program distributed purely under MIT or Apache-2.0 terms without the combined derivative work becoming subject to GPL-3.0. (`SOURCED`: `"Apache 2 software can therefore be included in GPLv3 projects, because the GPLv3 license accepts our software into GPLv3 works. However, GPLv3 software cannot be included in Apache projects. The licenses are incompatible in one direction only... This licensing incompatibility applies only when some Apache project software becomes a derivative work of some GPLv3 software, because then the Apache software would have to be distributed under GPLv3."` — <https://www.apache.org/licenses/GPL-compatibility.html>, accessed `2026-12-28`.)
  - Under **GPL-3.0 Section 5 ("Aggregate")**, distributing a covered work alongside separate and independent works on a distribution medium does not cause GPL-3.0 to extend to the other works, provided they are not combined to form a single larger program and you comply with **GPL-3.0 Section 6** (providing `Copying.txt` and Corresponding Source / build scripts for the Stockfish `.js`/`.wasm` binary). (`SOURCED`: `"Inclusion of a covered work in an aggregate does not cause this License to apply to the other parts of the aggregate."` — <https://raw.githubusercontent.com/official-stockfish/Stockfish/master/Copying.txt>, accessed `2026-12-28`.)
  - **Safe architectural options for `games/chess` (owner legal decision):**
    1. **Zero-copyleft default (safest for MVP):** Ship a pure-TypeScript alpha-beta/minimax chess bot (MIT/Apache-2.0) in a Web Worker for MVP casual play, avoiding GPL-3.0 distribution entirely.
    2. **Separate UCI Web Worker asset (if stronger AI is desired):** Do **not** bundle or `import` Stockfish into the MIT/Apache-2.0 application bundle; keep it as a standalone, lazily downloaded Web Worker artifact (`new Worker('/engines/stockfish-19-lite-single.js')`) talking only standard engine-agnostic UCI strings over `postMessage`, accompanied by its `GPL-3.0` notice, `THIRD_PARTY_NOTICES.md` entry, and exact Corresponding Source link/mirror per GPL-3.0 §6 (noting that browser JS/WASM process-boundary interpretation between "mere aggregation" and "combined program" has no binding court precedent, so keeping Stockfish in a separate optional asset repo/package avoids tainting the core monorepo tarball).

---

## 7. MIT versus Apache-2.0 for This Project

Both `MIT` (<https://opensource.org/license/mit>, accessed `2026-12-28`) and `Apache-2.0` (<https://www.apache.org/licenses/LICENSE-2.0.txt>, accessed `2026-12-28`) are OSI-approved permissive open-source licences fully compatible with every non-GPL dependency candidate (`MIT`, `Apache-2.0`, `BSD-2-Clause`, `ISC`), and both allow commercial and non-commercial reuse, forks, and closed-source derivatives without copyleft obligations. The decisive differences are that **Apache-2.0** includes an explicit contributor-to-user **patent grant and defensive patent termination clause** (Section 3, protecting the project and downstream users against patent litigation over game-engine, synchronization, or physics algorithms), an explicit **trademark exclusion** (Section 6, reinforcing Master Plan §1.1/§2.3 brand protection once the final platform name is chosen), and mandatory modification notices (`NOTICE` / changed-file attribution in Section 4), whereas **MIT** is a single ultra-short notice licence with no express patent or trademark clauses (and is compatible with legacy `GPL-2.0-only`, whereas Apache-2.0 is one-way compatible with `GPL-3.0` but not `GPL-2.0-only`). **Recommendation (owner decides):** Choose **`Apache-2.0`** if explicit patent-retaliation protection, contributor patent grants, and built-in trademark reservation matter most for a multi-contributor game SDK/platform; choose **`MIT`** only if maximum brevity and zero `NOTICE`/modification-header ceremony for casual community game-module authors are prioritized over express patent protection.

---

## 8. Machine-Readable Limits Table (JSON for `R-06`)

```json
{
  "schemaVersion": "1.0.0",
  "workPackage": "R-01",
  "accessDate": "2026-12-28",
  "currency": "USD",
  "cloudflare": {
    "workersFree": {
      "sourceUrl": "https://developers.cloudflare.com/workers/platform/pricing/",
      "limitsUrl": "https://developers.cloudflare.com/workers/platform/limits/",
      "requestsPerDay": 100000,
      "requestsSharedWith": ["pagesFunctions", "workflows"],
      "subrequestsBilled": false,
      "subrequestsPerInvocationMax": 50,
      "staticAssetRequestsBilled": false,
      "websocketUpgradeBilledRequests": 1,
      "websocketPassThroughMessagesBilledRequests": 0,
      "websocketReceivedMessageMaxBytes": 33554432,
      "websocketOutgoingMessageMaxBytes": "UNKNOWN",
      "cpuTimeMsPerInvocation": 10,
      "memoryMBPerIsolate": 128,
      "bundleSizeUncompressedMaxBytes": 67108864,
      "startupTimeMaxMs": 1000,
      "wallTimeHttpRequestLimitSeconds": null,
      "wallTimeCronOrAlarmLimitSeconds": 900,
      "dailyResetTimeUtc": "00:00:00Z",
      "overLimitBehavior": "error_1027_or_429_no_bill",
      "autoOverageBillingOnFree": false
    },
    "durableObjectsFreeSqlite": {
      "sourceUrl": "https://developers.cloudflare.com/durable-objects/platform/pricing/",
      "limitsUrl": "https://developers.cloudflare.com/durable-objects/platform/limits/",
      "websocketsUrl": "https://developers.cloudflare.com/durable-objects/best-practices/websockets/",
      "sqliteRequiredOnFree": true,
      "requestsPerDay": 100000,
      "incomingWebsocketMessageBillingRatio": 20,
      "incomingWebsocketMessageBilledRequestsEach": 0.05,
      "outgoingWebsocketMessageBilledRequestsEach": 0,
      "incomingWebsocketProtocolPingBilledRequestsEach": 0,
      "webSocketAutoResponseDurationBilled": false,
      "durationGbSecondsPerDay": 13000,
      "assumedMemoryAllocationGbPerActiveObject": 0.128,
      "activeObjectSecondsPerDayEquivalent": 101562.5,
      "hibernationIdleTransitionSeconds": 10,
      "nonHibernatableIdleEvictionSecondsRange": [70, 140],
      "hibernatedDurationBilled": false,
      "idleEligibleForHibernationDurationBilled": false,
      "maxHibernatableWebsocketsPerObject": 32768,
      "websocketAttachmentMaxBytes": 16384,
      "serializeAttachmentExplicitBillingCost": "UNKNOWN",
      "rowsReadPerDay": 5000000,
      "rowsWrittenPerDay": 100000,
      "deleteCountsAsRowWritten": true,
      "indexUpdateCountsAsAdditionalRowWritten": true,
      "setAlarmBilledRowsWritten": 1,
      "alarmInvocationBilledRequests": 1,
      "alarmMaxRetriesOnUncaughtError": 6,
      "alarmWallTimeMaxSeconds": 900,
      "storageMaxBytesPerAccount": 5000000000,
      "storageMaxBytesPerObjectFree": 1000000000,
      "emptySqliteObjectApproxBytes": 12000,
      "softRequestsPerSecondPerObject": 1000,
      "cpuTimePerRequestDocDefaultMs": 30000,
      "cpuTimePerRequestEffectiveOnWorkersFreeMs": "UNKNOWN",
      "websocketReceivedMessageMaxBytes": 33554432,
      "dailyResetTimeUtc": "00:00:00Z",
      "overLimitBehavior": "errors_and_blocks_do_startup_on_row_quota_exhaustion_no_bill",
      "autoOverageBillingOnFree": false
    },
    "realtimeTurn": {
      "sourceUrl": "https://developers.cloudflare.com/realtime/turn/faq/",
      "pricingUrl": "https://developers.cloudflare.com/realtime/sfu/platform/pricing/",
      "credentialsUrl": "https://developers.cloudflare.com/realtime/turn/generate-credentials/",
      "spendManagementUrl": "https://developers.cloudflare.com/billing/manage/spend-management/",
      "stunFreeAndUnlimited": true,
      "freeEgressGbPerMonth": 1000,
      "freeAllowanceSharedWith": ["realtimeSfu", "realtimeWebsocketAdapter"],
      "overagePriceUsdPerGbEgress": 0.05,
      "billedTrafficDirection": "cloudflare_turn_server_to_turn_client_egress_including_turn_overhead",
      "ingressBilled": false,
      "peerLegBilledWhenPeerNotUsingSameTurnAccount": false,
      "bothPeersRelayedMultipliesBilledEgressBy": 2,
      "paymentMethodRequiredToEnable": "UNKNOWN",
      "freeTierResetAnchorUtc": "UNKNOWN",
      "providerHardSpendingCapAvailable": false,
      "budgetAlertsBlockTraffic": false,
      "analyticsVisibilityDelaySeconds": 30,
      "credentialTtlMinSeconds": 60,
      "credentialTtlDefaultSeconds": 86400,
      "credentialTtlMaxSeconds": 172800,
      "credentialRevocationSupported": true,
      "credentialRevocationImmediateCutoff": false,
      "turnKeysMaxPerAccount": 1000,
      "perAllocationLimits": {
        "newUniqueIpsPerSecondMax": 5,
        "packetRateKppsRange": [5, 10],
        "dataRateMbpsRange": [50, 100]
      },
      "supportedPorts": {
        "stunUdp": [3478, 443],
        "turnUdp": [3478, 443],
        "turnTcp": [3478, 80],
        "turnsTlsTcp": [5349, 443]
      },
      "browserBlockedPortWarning": [53],
      "supportsTcpToPeerRelayRfc6062": false,
      "supportsIpv6RelayAllocationRfc6156": false,
      "zeroSpendGuaranteed": false
    },
    "pagesAndWorkersStaticAssetsFree": {
      "pagesLimitsUrl": "https://developers.cloudflare.com/pages/platform/limits/",
      "workersStaticAssetsLimitsUrl": "https://developers.cloudflare.com/workers/platform/limits/#static-assets",
      "recommendedForNewProjects": "workers_static_assets",
      "staticAssetRequestsLimit": null,
      "staticAssetBandwidthLimit": null,
      "filesMaxPerDeploymentFree": 20000,
      "singleFileMaxBytes": 26214400,
      "headersRulesMax": 100,
      "headersLineMaxChars": 2000,
      "staticRedirectsMax": 2000,
      "dynamicRedirectsMax": 100,
      "pagesConcurrentBuildsFree": 1,
      "pagesBuildsPerMonthFree": 500,
      "pagesBuildTimeoutMinutes": 20,
      "pagesProjectsMaxPerAccount": 100,
      "workersScriptsMaxPerAccountFree": 100
    }
  },
  "githubPages": {
    "sourceUrl": "https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits",
    "termsUrl": "https://docs.github.com/en/site-policy/github-terms/github-terms-for-additional-products-and-features",
    "plansUrl": "https://docs.github.com/en/get-started/learning-about-github/githubs-plans",
    "publishedSiteMaxBytes": 1073741824,
    "recommendedSourceRepoMaxBytes": 1073741824,
    "softBandwidthBytesPerMonth": 107374182400,
    "deploymentTimeoutMinutes": 10,
    "softBuildsPerHourJekyll": 10,
    "softBuildsPerHourAppliesToCustomActions": false,
    "commercialSaasOrEcommerceAllowed": false,
    "privateRepoSourceAllowedOnGitHubFree": false,
    "privateRepoSourceAllowedOnProTeamEnterprise": true,
    "privateSiteAccessControlRequires": "github_enterprise_cloud",
    "customResponseHeadersSupported": false,
    "nativeSpa200FallbackSupported": false
  },
  "alternativeTurnFree": {
    "meteredOpenRelay": {
      "sourceUrl": "https://www.metered.ca/tools/openrelay/",
      "freeTurnGbPerMonth": 20,
      "requiresAccountAndApiKey": true
    }
  }
}
```

---

## 9. Corrections and Refinements to `MASTER_PLAN.md` Section 9.2 (and 9.1)

The four headline numbers cited in `docs/MASTER_PLAN.md` §9.2 (`100,000/day` Workers Free requests, free/unlimited static asset requests when Functions do not run, SQLite availability on Durable Objects Free, and `1,000 GB/month` shared TURN/SFU free egress + `$0.05/GB` overage) are **verified accurate as of `2026-12-28`**. However, the following **five corrections/clarifications** should be incorporated into the cost model (`R-06`) and Phase 1 deployment ADRs:

1. **Cloudflare's target static hosting platform (§9.1):** §9.1 designates **Cloudflare Pages** as the primary target. Official Cloudflare documentation as of `2026-12-28` explicitly recommends **Cloudflare Workers Static Assets** over Pages for all new static, SPA, and full-stack projects (`https://developers.cloudflare.com/pages/`, `https://developers.cloudflare.com/workers/best-practices/`), with identical `20,000`-file / `25 MiB` / `_headers` free-tier limits and direct Durable Object support. Retain Cloudflare Pages only if using an external non-Cloudflare DNS CNAME domain.
2. **Concrete Durable Objects Free quotas (§9.2 says "ayrıca ölçülür"):** DO Free limits are fixed daily/account quotas rather than unknown empirical limits: `100,000` compute requests/day (`20:1` incoming WS message billing ratio; outgoing WS messages and RFC 6455 pings free), `13,000 GB-s/day` duration (at fixed `128 MB` billing allocation = `101,562.5` active object-seconds/day), `5,000,000` SQLite rows read/day, `100,000` SQLite rows written/day (`setAlarm()` = `1` row written; `DELETE` and index updates count as writes), and `5 GB` total SQLite storage (`1 GB` per DO on Free).
3. **Worker + DO double request counting on initial HTTP/WS hits (§9.2 formula):** Every HTTP call (`POST /v1/rooms`, `join`, `resume`, `leave`, `turn`) and initial `WSS /v1/session` upgrade routed through the signaling Worker to a Room DO consumes **both `1` Worker Free request (out of `100k/day`, shared with any Pages Functions) AND `1` DO Free request (out of `100k/day`)**, whereas subsequent WebSocket frames over the open connection consume **`0` Worker requests and `0.05` DO request per incoming client frame**.
4. **Realtime TURN free pool scope & dual-relay egress multiplier (§9.2):** The `1,000 GB/month` free allowance is shared across **Realtime SFU, Realtime TURN, and the Realtime WebSocket adapter** (`https://developers.cloudflare.com/realtime/sfu/platform/pricing/`). In addition, when *both* peers in a P2P connection connect via Cloudflare TURN allocations issued under the platform's TURN key, every relayed packet is billed on exit to the receiving TURN client (`egressBytes`), doubling total billed bytes compared to a single-relayed leg.
5. **No Cloudflare hard spending cap exists for Realtime TURN (§9.2):** §9.2 asks to verify provider hard caps. Cloudflare Spend Management (`https://developers.cloudflare.com/billing/manage/spend-management/`) supports blocking caps **only** for Workers, Durable Objects, and AI Gateway (and explicitly disclaims guaranteed maximum invoices even there); Realtime TURN has **only non-blocking email alerts**.

---

## 10. Top Cost Risks & Mitigations for `R-06`

1. **Unbounded TURN egress bill via credential abuse or high-bandwidth relay (`CRITICAL` financial risk):** Because Cloudflare Realtime TURN has no hard spending cap and each allocation permits `50–100 Mbps`, leaked or farmed TURN credentials on a card-backed account can exceed `1,000 GB/month` (`$50` per additional TB) before `30s`-delayed analytics and asynchronous revocation take effect. *Mitigation:* Keep TURN disabled by default (`$0` guaranteed with `stun.cloudflare.com` + Workers Free); only enable behind owner approval, short `ttl` (`300–600s`), active-room-member gate, per-IP issuance caps, and automated GraphQL circuit-breaker.
2. **Account-wide Durable Object startup outage from SQLite `rows written` (`100,000/day`) exhaustion (`HIGH` availability risk at `$0` cost):** On Workers Free, every `INSERT`, `UPDATE`, `DELETE`, indexed column update, and `setAlarm()` consumes `rows written`, and hitting `100,000/day` **prevents every SQLite DO in the account from starting until `00:00 UTC`**. *Mitigation:* Keep ephemeral WebSocket presence/SDP/ICE state in memory + `serializeAttachment()` (`≤16 KiB`), batch room metadata writes only on membership/epoch transitions, avoid secondary SQLite indexes unless read-heavy, and coalesce TTL cleanup into a single `setAlarm()` per room lifecycle rather than resetting alarms on every heartbeat.
3. **Accidental non-hibernating Room Durable Object draining `13,000 GB-s/day` (`HIGH` availability risk at `$0` cost):** Calling standard `ws.accept()`, leaving a `setTimeout`/`setInterval` timer running, or holding unresolved `waitUntil()`/outbound I/O prevents hibernation and burns `0.128 GB-s` every wall-clock second (`~28.2` room-hours/day exhausts the entire account). *Mitigation:* Enforce `ctx.acceptWebSocket()` exclusively, ban `setTimeout`/`setInterval` in DO classes (lint/review rule), rely on browser/protocol WebSocket pings or `setWebSocketAutoResponse()`, and test hibernation reconstruction in `P-03`.
4. **Zombie SQLite storage accumulation toward the `5 GB` account cap (`MEDIUM` availability risk):** Empty or stale SQLite DOs retain `~12 KB` + write metadata indefinitely until `ctx.storage.deleteAll()` runs. *Mitigation:* Always invoke `await this.ctx.storage.deleteAll()` inside the final room-expiry `alarm()` handler.
5. **Workers Free `100,000/day` request exhaustion from polling or accidental Worker invocation on static routes (`MEDIUM` availability risk):** Routing static assets through a Worker (`run_worker_first: true`) or using HTTP polling instead of WebSockets burns the `100,000/day` Workers quota (`Error 1027` / `429`). *Mitigation:* Serve static assets purely statically (no Worker invocation on asset paths) and multiplex all post-join signaling over the single hibernatable WebSocket (`20:1` DO ratio, `0` Worker requests).

---

## 11. Consolidated List of All `UNKNOWN` and `BLOCKED` Items

| Item | Label | Reason |
|---|---|---|
| `WebSocket.serializeAttachment()` explicit billing charge | `UNKNOWN` | Official Cloudflare DO pricing, storage, and WebSocket hibernation docs specify its `16,384`-byte cap and non-Storage-API lifecycle, but neither list a billing charge nor explicitly state `$0`. |
| Whether enabling Cloudflare Realtime TURN (`turn_keys` creation) requires a payment method on file | `UNKNOWN` / `BLOCKED` | Public TURN/SFU docs list only `"A Cloudflare account"` under prerequisites, while Billing docs require a primary payment method to purchase services; live dashboard verification is `BLOCKED` by R-01's no-account rule. |
| Cloudflare Realtime TURN `1,000 GB` monthly reset day & cutoff behavior on an account with no payment method | `UNKNOWN` | Official pricing docs state `"The first 1,000 GB each month is free"` without specifying calendar-month vs billing-cycle reset on unpaid accounts or free-only cutoff behavior. |
| Effective per-invocation CPU time limit for a Durable Object on Workers Free (`10 ms` vs `30 s`) | `UNKNOWN` / `BLOCKED` | Workers Limits sets `10 ms` on Workers Free, while DO Limits lists `30 seconds (default)` in the SQLite DO table without a Free/Paid split while noting plan-dependent Workers limits apply; live test is `BLOCKED` by Phase 0 no-deploy rule. |
| Outgoing WebSocket single-message maximum size (`ws.send()`) on Workers / Durable Objects | `UNKNOWN` | Official docs specify `32 MiB (only for received messages)` (`1009` on overflow) and `128 MB` isolate RAM, but state no explicit outgoing single-frame byte limit. |
| Google Public STUN (`stun.l.google.com:19302`) formal Terms of Service / rate limits | `UNKNOWN` | Referenced in `webrtc.org` example snippets, but Google publishes no official standalone SLA, quota, or production ToS page for the endpoint. |
