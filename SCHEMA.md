# TrueSight DAO - Google Sheets Schema Documentation

> **Last Updated:** 2026-10-16
> 
> This document provides a consolidated reference for all Google Sheets used across TrueSight DAO's Google Apps Scripts. Use this as a central schema reference when making code changes.

## 📝 Recent Changes (2026-12-01)

### Content-marketing spreadsheet documented + post-engagement tracking

- **New section:** [Content Marketing Spreadsheets](#-content-marketing-spreadsheets) — the workbook `20250924 - Instagram Content Marketing Schedule` (`1ghZXeMqFq97Vl6yLKrtDmMQdQkd-4EN5yQs34NA_sBQ`), all 15 tabs, with full column tables for `Published Content Index`, `TikTok Video Metrics`, `TikTok Content Schedule`, `TikTok Orders`. Previously this workbook was **entirely undocumented** here.
- **New tool:** `app/tools/social_post_tracker.py` (PR truesight_autopilot#736). Given a post URL it canonicalises it to a stable key (e.g. `tiktok_7714327138945551629`), scrapes live engagement where the platform allows it, and writes by **column name** — never fixed offset — into `Published Content Index` and `TikTok Video Metrics`.
- **New tab columns in use:** `Published Content Index` **O** (`views`) and **P** (`metrics_snapshot_date`) now carry live counts. `TikTok Video Metrics` D–H are populated from the TikTok SSR blob.
- **Two invariants worth knowing:** `views` is **never** written as `0` for a failed read (blank = unknown), and `TikTok Video Metrics` is append-only so multiple rows per `primary_key` are a legitimate time series, not duplicates.

## 📝 Recent Changes (2026-09-22)

### **Ledger history** — column **P** (`Scoring Hash Key`) + idempotent transfers

- **Column P header:** `Scoring Hash Key` — the origin `Scored Chatlogs` **column K** hash key for the submission that produced the row, copied verbatim at transfer time.
- **Why:** the transfer GAS had no persisted dedup key. Column I (`Solana Transfer Hash`) is overwritten by airdrop processing, so it cannot carry the key. Column P is never overwritten.
- **Transfer GAS** (`Code.js`): now (1) writes `hash_key` to ledger **column P** on append, (2) reads the dedup set from column P in addition to the txn-ID / content guards, and (3) wraps `processAllReviewedRows` in `LockService.getScriptLock()` so the 30s re-arm / cron / manual drain cannot overlap.
- **Backfill:** column P was backfilled for 3,624 of ~12.5K ledger rows (those traceable to a `Scored Chatlogs` origin row); blank where the origin could not be resolved unambiguously.

## 📝 Recent Changes (2026-09-20)

### SunMint farmer-settlement + batch QR-tree linking — 3 new ledger literals, 2 new columns

Source roadmap: `SUNMINT_FARMER_SETTLEMENT_AND_BATCH_LINK_PLAN.md` (in `agentic_ai_context`), plan PR1.
Docs-only — no code, no `Currencies` rows, no new tabs.

**Three new ledger line-item literals** (plain strings in the ledger `Currency` / `Inventory Type`
column, never `Currencies` tab rows — same convention as the existing `Cacao Tree To Be Planted`;
see [Tree-Planting Ledger Literals](#tree-planting-ledger-literals) below):

| Literal | Category | First booked by |
|---------|----------|-----------------|
| `Cacao Tree Purchased - Not Planted` | Asset | `[TREE PURCHASE EVENT]` (plan PR2) |
| `Cacao Tree - To Be Paid For` | Liability | reconciliation match (plan PR3) |
| `Cacao Tree Planted - Unassigned` | Asset (settled pool) | reconciliation match (plan PR3) / `[FARMER PAYMENT EVENT]` (plan PR4) |

**Two new columns:**

| Sheet | New column | Purpose |
|-------|-----------|---------|
| `Agroverse QR codes` | **AC — `Linked Plot ID`** | Plot-fallback link target (plan PR6). Blank for the existing tree-level link path. |
| `SunMint Tree Planting` | **U — `Submission Source` (LIVE) / `Payment Event Ref` (PR3, PARKED) — conflict** | The **live** tab's col U header is `Submission Source`. The PARKED PR3 reconciliation treats U as `Payment Event Ref` (`SUNMINT_PAYMENT_EVENT_REF_COL = 20`). Reconcile before either writes U. |
| `SunMint Tree Planting` | **V — `request_transaction_id`** | The signed `Request Transaction ID` — the canonical **dedup key** (do NOT key on the transport ids in cols A/D/H). Trailing column, located by header name so no column is reordered. Written by `process_tree_planting_telegram_logs.js`; backfill via `?action=backfillSunMintTreeTxIds&apply=1`. Convention: `agentic_ai_context/conventions/DEDUP_KEY_CONVENTION.md`. |

**Also added below (first-time `SCHEMA.md` coverage of live tabs):** `SunMint Plots`, `Asset Receipts`,
`payouts`; plus `SunMint Tree Planting`'s previously-undocumented `Plot ID` column.

**PR9 addendum (2026-09-20) — two columns + a correction:**
- New `Currencies` column **U `Tree Charge`** — the per-tree infra charge booked at link time (col U;
  *not* col B retail/AUM, *not* `SunMint Tree Planting` col P farm cost). See the `Currencies` section.
- New `SunMint Plots` column **T `Farmer`** — the registry-held farmer identity for plot-level
  links, plus the **invalidated-plot eligibility filter** (`Status` col E `= invalid` ⇒ not linkable).
- **Correction:** the tree-planting literals note below previously read *"never a `Currencies` tab row."*
  That is true for the three **line-item** literals, but the two **tree-charge** literals
  (`Cacao Tree To Be Planted` / `Cacao Tree Planted`) **do** have `Currencies` rows — they carry the
  charge (col U). Corrected in place below.

---

## 📝 Recent Changes (2026-09-18)

### **offchain assets in transit** — column **Q** (`NF-e Chave`)

- **Workbook:** Main Ledger (`1GE7PUq-UT6x2rBN-Q2ksogbWpgyuh2SaxJyG_uEK6PU`), tab **`offchain assets in transit`** (`gid=1888711771`).
- **Column Q header:** **`NF-e Chave`** — the 44-digit Brazilian NF-e access key (*chave de acesso*), stored as **TEXT** (`numberFormat=TEXT`) so no digit precision is lost.
- **Purpose:** associate each in-transit register line with the fiscal invoice (NF-e) it shipped under, joining to **`shipment_nfe`** column **B** (`NF-e Chave`). Blank when the parcel has no NF-e.
- **Cardinality is 1:N** — one NF-e may cover several register lines (a box split into product lines). E.g. NF-e #5 → rows 10+11, NF-e #12 → rows 17+18+19.
- **Backfill:** initial 19 rows populated via `agroverse-ledger-manager@get-data-io.iam.gserviceaccount.com`.

---

## 📝 Recent Changes (2026-07-13)

### **Stripe Social Media Checkout ID** — subscription renewal columns R/S/T

- **Column R — `Invoice ID`**: Stripe invoice ID for subscription renewal payments (`in_xxx`). Blank for one-time checkouts.
- **Column S — `Payment Intent ID`**: Stripe payment intent ID for subscription renewals (`pi_xxx`). Blank for one-time checkouts.
- **Column T — `Payment Type`**: `subscription_renewal` for renewal rows, blank for legacy/one-time rows.
- **Existing columns O/P/Q unchanged**: O = Tracking Notification Sent, P = Ledger Routed, Q = Environment.
- **Webhook + poller**: `handleStripeWebhook()` now handles `invoice.paid` events; `syncStripeOrdersForEnvironment()` polls `/v1/invoices?status=paid` with 7-day lookback.

---

### **Inventory Movement** / **Scored Expense Submissions** — signer vs manager authorization (GAS)

- **`process_movement_telegram_logs.gs`:** Column **N** (`STATUS`) is **`NEW`** when **Telegram Chat Logs** column **S** (`Governor`) is **`YES`** OR column **T** (`Is Sentinel`) is **`TRUE`**, or when the **ACTIVE** signer (**Contributors Digital Signatures**) matches **`- Manager Name:`** from the movement payload; otherwise **`unauthorized`**. **`processInventoryMovementToLedgers`** only processes **`NEW`** (skips **`unauthorized`**).
- **`tdg_expenses_processing.gs`:** **Scored Expense Submissions** column **N** — **`Processing Status`**: **`authorized`** under the same governor rule or when **Reporter Name** (column **E**) matches **DAO Member Name** (column **H**); otherwise **`unauthorized`**. **`InsertExpenseRecords`** does not write to ledgers when column **N** is **`unauthorized`** (row is still appended for audit). Legacy scored rows with only columns **A–M** are treated as authorized when inserted into ledgers by older code paths.

---

## 📝 Recent Changes (2026-04-21)

### **Telegram Chat Logs** — column **S** (`Governor`)

- **Workbook:** TrueSight DAO Telegram & Submissions (`1qbZZhf-_7xzmDTriaJVWj6OZshyQsFkdsAV8-pyzASQ`), tab **`Telegram Chat Logs`** (`gid=0`).
- **Column S header:** **`Governor`**
- **Values (Edgar / `sentiment_importer`):** **`YES`** — signer verified and **ACTIVE** **Contributors Digital Signatures** **Contributor Name** matches a value in **Main Ledger** tab **`Governors`** column **A** (case-insensitive). **`NO`** — verified signer not on that list. **Blank** — signature not successful or signer could not be resolved to an **ACTIVE** contributor row.
- **Operations meaning:** **`YES`** = **global override** for downstream Google Apps Script that processes sales, inventory movement, and expenses from this tab (governors may correct submissions when other members do not update records). **`NO`** / blank = downstream scripts should apply existing signer-vs-inventory scope rules and skip or flag ledger mutations when out of scope.
- **Implementation:** Edgar appends **20 columns** (**A–T**) on `POST /dao/submit_contribution` and express contribution paths; column S values are cached server-side from **`Governors`!A2:A** for a short TTL; column T reads **Contributors contact information** column W (`Is Sentinel`).

---

## 📝 Recent Changes (2026-04-12)

### **QR Code Sales** — columns **L–R** (Telegram ingest, Stripe append, ledgers)

Canonical layout for **`QR Code Sales`** (workbook `1qbZZ…`, `gid=1003674539`), aligned with `process_sales_telegram_logs.gs`, `sales_update_*_ledger.gs`, and **`sentiment_importer`** `QrCodeCheckController` Stripe rows:

| Column | Header (auto-created when blank) | Role |
|--------|----------------------------------|------|
| **L** | Owner email | From `[SALES EVENT]` / DApp when present |
| **M** | Stripe Session ID | Parsed or Stripe checkout |
| **N** | Shipping Provider | EasyPost / carrier text when present |
| **O** | Tracking Number | Carrier tracking |
| **P** | Sold by | Inventory / “sold-by” line for **managed AGL** ledger scripts (0-based col **15**) |
| **Q** | Cash Collected By | Cash proceeds line for **offchain** + **managed AGL** ledger scripts (0-based col **16**) |
| **R** | Remarks | Parser audit (e.g. **IGNORED** reason), Stripe note (`Stripe checkout (online)`), etc. |

- **Column J (`Status`):** Ledger jobs still treat **empty J** as “pending tokenization.” Values include **`PROCESSING`**, **`TOKENIZED`**, **`ACCOUNTED`**, and **`IGNORED`** (Telegram row matched sale heuristics but no sale row was written; **B** = Telegram message id dedupes repeat Grok runs).
- **Append width:** New rows from GAS / Stripe use **18 columns** (A–I core + J–R tail).
- **Legacy rows:** Older data may have had cash vs tracking under different **O–Q** positions; normalize manually if needed.

---

## 📝 Recent Changes (2026-04-11)

### Holistic wellness Hit List — **Recent Field Agent Location** (DApp + automation)

- **Workbook:** `1eiqZr3LW-qEI6Hmy0Vrur_8flbRwxwA7jXVrbUnHbvc` (same as **Hit List** / **DApp Remarks** in `market_research`).
- **Tab:** `Recent Field Agent Location` — **`gid=881847228`**. Row 1 headers (canonical): **`Logged At`**, **`Latitude`**, **`Longitude`**, **`Digital Signature`**, **`Location ID`**, **`Status`** (`pending` → Python sets **`pulled`** or **`ignored because already pulled`**).
- **Write path:** DApp **`stores_nearby.html`** (signed user, throttled) calls **Stores Nearby** GAS web app (`tokenomics/clasp_mirrors/1NpHrKJW…/Code.js`) with **`save_location=true`** on a normal store search `GET`; GAS appends one pending row.
- **Automation:** **`market_research/scripts/field_agent_location_places_pull.py`** — Places Nearby + dedupe → **Hit List**; GitHub Action **`.github/workflows/field_agent_location_places_pull.yml`**. Docs: **`agentic_ai_context/DAPP_PAGE_CONVENTIONS.md` §14**, **`market_research/HIT_LIST_CREDENTIALS.md`**.

---

## 📝 Recent Changes (2026-04-10)

### Sales reporter ↔ Stripe ↔ Agroverse QR linking

- **`Stripe Social Media Checkout ID`**: **Column P — `Agroverse QR code`** (NEW in operations; link Stripe checkout Session ID row to the serialized bag QR). Code treats **C** = Stripe Session ID, **N** = Tracking Number, **P** = Agroverse QR code.
- **DApp Sales Reporter** (`report_sales.html`) and **`agroverse_qr_codes` web app** (`list_unassigned_stripe_sessions`, `lookup`, etc.) use column **P** to show unassigned sessions and to write **P** + **N** (+ **M** shipping provider) when a `[SALES EVENT]` is processed (`process_sales_telegram_logs.gs` → `updateStripeCheckoutMetadata`).
- **`QR Code Sales`** (`gid=1003674539`): See **2026-04-12** changelog above for canonical **L–R** (tracking **O**, sold-by **P**, cash **Q**, remarks **R**). Column **D** remains legacy reporter / cash display name; **`process_sales_telegram_logs.gs`** fills **P**/**Q** from parsed `[SALES EVENT]` lines where applicable.

---

## 📝 Recent Changes (2025-12-26)

### Structural Changes Identified

**Column Header Formatting Issues:**
- Several columns contain line breaks (`\n`) in their headers, which can cause issues with exact string matching in code:
  - `Telegram Chat Logs`: Column K (`TDGs Issued\n(reviewed by Governor)`) and Column M (`Main Ledger \nLine Number`)
  - `Contributors Digital Signatures`: Column B (`Created \nTime Stamp`) and Column C (`Last Active \nTime Stamp`)
  - `Agroverse QR codes`: Column M (`Onboarding Email \nSent Date`), Column N (`Tree Planting Date\n(YYYYMMDD)`), and Column U (`Manager \nName`)
- `Capital Injection`: Column F header contains tab character and type annotation (`Amount\tNumber`)
- `Inventory Movement`: All columns H-O are now uppercase (e.g., `SENDER NAME`, `RECIPIENT NAME`, `CURRENCY`, `AMOUNT`, etc.)

**New Columns Added:**
- `Contributors contact information`: 
  - Column S: `TikTok` (NEW)
  - Column T: `Is Store Manager` (NEW)
- `Agroverse QR codes`: 
  - Column V: `Ledger Name` (NEW)

**Column Name Updates:**
- `Contributors contact information`: Column B updated from `TRUESIGHT Wallet Address (Solana)` to `TRUESIGHT Wallet Address (Solana mainnet)`
- `Inventory Movement`: Column O renamed from `Row Numbers` to `RECORD ROWS`
- `offchain asset location`: Structure completely changed - now tracks currency, location, amount managed, unit cost, and total value (previously tracked asset name, manager, and quantity)

**New Sheets Documented:**
- **Telegram & Submissions Spreadsheet:**
  - `Proposal Submissions` - DAO proposal tracking
  - `SunMint Tree Planting` - Tree planting submissions
  - `SunMint Registered Farms` - Farm registrations
  - `Document Notarizations` - Document notarization tracking
  - `States` - Status reference values

- **Main Ledger & Contributors Spreadsheet:**
  - `Outstanding Airdrops` - Pending TDG airdrops
  - `Recurring Transactions` - Recurring transaction tokenization
  - `offchain assets in transit` - Shipping and logistics tracking
  - `Consignments` - Retail consignment inventory
  - `Contribution submission` - Web form submissions
  - `Governors` - DAO governor tracking
  - `Intiatives Scoring Rubric` - Contribution scoring rubric
  - `TRUESIGHT token details` - Token wallet management
  - `Agroverse Active Contributors` - Active contributor tracking
  - `States` - Comprehensive status reference
  - `Currencies` - Currency and product metadata
  - `Contributor Staking` - TDG staking tracking
  - `Recent Contributions - 180` - 180-day contribution summary
  - `Commodity Prices Exchange Rate` - Commodity price tracking
  - `Agroverse Price Components` - Price component breakdown
  - `Agroverse Cacao Category Pricing` - Category pricing multipliers
  - `Agroverse Cacao Processing Cost` - Processing cost tracking
  - `Stripe Social Media Checkout ID` - Stripe order tracking
  - `Shipment Ledger Listing` - Shipment and ledger master list
  - `Agroverse SKUs` - Product SKU management
  - `Agroverse News Letter Subscribers` - Newsletter subscribers
  - `Performance Statistics` - Performance metrics
  - `Monthly Statistics` - Monthly sales statistics

**Recommendations for Code Updates:**
1. Use case-insensitive and whitespace-normalized matching for column headers
2. Handle line breaks in headers by normalizing whitespace before comparison
3. Update any hardcoded column references to use the new column names
4. Consider using column indices instead of names for critical operations

---

## 📑 Table of Contents

### Quick Navigation
- [🧪 Schema Validation](#-schema-validation)
- [📊 Main Spreadsheets](#-main-spreadsheets)
  - [Telegram & Submissions Spreadsheet](#1-truesight-dao-telegram--submissions-spreadsheet)
  - [Main Ledger & Contributors Spreadsheet](#2-main-truesight-dao-ledger--operations-spreadsheet)
- [📋 Additional Reference Spreadsheets](#-additional-reference-spreadsheets)
- [🔍 Common Patterns & Constants](#-common-patterns--constants)
- [🔐 Access & Authentication](#-access--authentication)
- [🔄 Wix Data Collections](#-wix-data-collections)
- [📝 Usage Notes](#-usage-notes)

### Sheet-by-Sheet Index

**Telegram & Submissions (1qbZZ...)**
- [Telegram Chat Logs](#sheet-telegram-chat-logs)
- [Scored Expense Submissions](#sheet-scored-expense-submissions)
- [Capital Injection](#sheet-capital-injection)
- [QR Code Sales](#sheet-qr-code-sales)
- [Inventory Movement](#sheet-inventory-movement)
- [QR Code Generation](#sheet-qr-code-generation)
- [Proposal Submissions](#sheet-proposal-submissions)
- [SunMint Tree Planting](#sheet-sunmint-tree-planting)
- [SunMint Registered Farms](#sheet-sunmint-registered-farms)
- [SunMint Plots](#sheet-sunmint-plots)
- [Asset Receipts](#sheet-asset-receipts)
- [payouts](#sheet-payouts)
- [Document Notarizations](#sheet-document-notarizations)
- [Currency Creation](#sheet-currency-creation)
- [States](#sheet-states-telegram)

**Main Ledger & Contributors (1GE7P...)**
- [Ledger history](#sheet-ledger-history)
- [Contributors voting weight](#sheet-contributors-voting-weight)
- [Outstanding Airdrops](#sheet-outstanding-airdrops)
- [Contributors contact information](#sheet-contributors-contact-information)
- [Contributors Digital Signatures](#sheet-contributors-digital-signatures)
- [offchain transactions](#sheet-offchain-transactions)
- [offchain asset location](#sheet-offchain-asset-location)
- [Recurring Transactions](#sheet-recurring-transactions)
- [offchain assets in transit](#sheet-offchain-assets-in-transit)
- [off chain asset balance](#sheet-off-chain-asset-balance)
- [Consignments](#sheet-consignments)
- [Contribution submission](#sheet-contribution-submission)
- [Governors](#sheet-governors)
- [Intiatives Scoring Rubric](#sheet-intiatives-scoring-rubric)
- [TRUESIGHT token details](#sheet-truesight-token-details)
- [Agroverse Active Contributors](#sheet-agroverse-active-contributors)
- [States](#sheet-states-main-ledger)
- [Currencies](#sheet-currencies)
- [Contributor Staking](#sheet-contributor-staking)
- [Recent Contributions - 180](#sheet-recent-contributions-180)
- [Commodity Prices Exchange Rate](#sheet-commodity-prices-exchange-rate)
- [Agroverse Price Components](#sheet-agroverse-price-components)
- [Agroverse Cacao Category Pricing](#sheet-agroverse-cacao-category-pricing)
- [Agroverse Cacao Processing Cost](#sheet-agroverse-cacao-processing-cost)
- [Agroverse QR codes](#sheet-agroverse-qr-codes)
- [Stripe Social Media Checkout ID](#sheet-stripe-social-media-checkout-id)
- [Shipment Ledger Listing](#sheet-shipment-ledger-listing)
- [Agroverse SKUs](#sheet-agroverse-skus)
- [Agroverse News Letter Subscribers](#sheet-agroverse-news-letter-subscribers)
- [Performance Statistics](#sheet-performance-statistics)
- [Monthly Statistics](#sheet-monthly-statistics)

**Managed AGL Ledgers**
- [Overview & Active Ledgers List](#-managed-agl-ledgers-dynamic)
- [Transactions Sheet Structure](#sheet-transactions)
- [Balance Sheet Structure](#sheet-balance)

**Additional Spreadsheets**
- [Grok Scored Contributions](#3-grok-scored-contributions-origin)
- [Holistic wellness Hit List (field agent pipeline)](#4-holistic-wellness-hit-list-stores-nearby--pipeline)

---

## 📅 Content Marketing Spreadsheets

### 3. TrueSight DAO Content Marketing Spreadsheet
**Spreadsheet ID:** `1ghZXeMqFq97Vl6yLKrtDmMQdQkd-4EN5yQs34NA_sBQ`

**Title:** `20250924 - Instagram Content Marketing Schedule`

**Purpose:** Forward content calendar, published-post ledger, and per-platform engagement metrics for Agroverse / TrueSight DAO marketing.

> **Access note:** this workbook is **not** readable by the default service account. The autopilot reads and writes it via the `social_post_tracker` credential path (`app/tools/google_creds.py` → `resolve_credentials_path`).

**Tabs (15, live grid dims and observed header-cell counts):**

| Tab | Rows | Cols | Header cells |
|-----|------|------|--------------|
| `Instagram Content Schedule` | 931 | 27 | 14 |
| `Instagram Content Schedule SNAPSHOT 2026-11-28` | 1000 | 26 | 14 |
| `Agroverse Blog Content Schedule` | 1050 | 26 | 17 |
| `TrueSight Blog Content Schedule` | 1040 | 26 | 18 |
| `Linkedin Content Schedule` | 1000 | 26 | **0** |
| `Email Newsletter` | 1000 | 26 | 16 |
| `Feedback on Content` | 1000 | 26 | 4 |
| `Hashtag suggestions` | 1009 | 26 | 4 |
| `Sample target profiles` | 998 | 26 | 2 |
| `Configuration` | 1029 | 27 | 2 |
| `Published Content Index` | 503 | 18 | **16** |
| `F5 Content Schedule` | 200 | 15 | 15 |
| `TikTok Content Schedule` | 600 | 20 | 20 |
| `TikTok Video Metrics` | 602 | 20 | **14** |
| `TikTok Orders` | 600 | 20 | 10 |

**⚠️ Column-count mismatches.** `Published Content Index` declares **16** headers in an **18**-column grid, and `TikTok Video Metrics` declares **14** in a **20**-column grid. Never write by fixed column offset on these tabs — resolve the column index **by header name** first.

**⚠️ `Linkedin Content Schedule` has no header row.** It is 26 columns wide with `A1:Z1` empty. Do not assume a schema for it; inspect before writing.

`Instagram Content Schedule SNAPSHOT 2026-11-28` is a point-in-time copy, **not** the live tab. Write to `Instagram Content Schedule`.

---

#### Sheet: `Published Content Index`
**Purpose:** Cross-platform ledger of every actually-published post (one row per post per platform). This is the canonical "did we ship it and did it perform" record.

**Header Row:** 1 · **16 headers**

| Column | Name | Type | Description |
|--------|------|------|-------------|
| A | `publish_date` | String | `YYYY-MM-DD` |
| B | `platform` | String | `Instagram`, `TikTok`, `LinkedIn`, `Blog`, … |
| C | `content_type` | String | e.g. `reel`, `Reel`, `article` |
| D | `url` | String | Canonical post URL |
| E | `status` | String | e.g. `PUBLISHED` |
| F | `title_topic` | String | Short topic label |
| G | `caption` | String | Full posted caption text, verbatim |
| H | `hashtags` | String | Space-separated, as posted |
| I | `duration_secs` | String | Video duration (blank where unverified) |
| J | `resolution` | String | e.g. `1080x1920` |
| K | `master_asset` | String | Master filename(s) and sizes |
| L | `da_record` | String | Source archive location |
| M | `collection` | String | Content collection grouping |
| N | `notes` | String | Provenance: who posted, what was verified vs unverified |
| O | `views` | String | Latest view count. **`scraped` (TikTok) or governor-supplied (Instagram); blank means unknown, never `0`** |
| P | `metrics_snapshot_date` | String | Date the `views` value was captured |

**`views` provenance rule:** a blank cell means *not measured*. It is never written as `0`, because a failed scrape and a genuine zero-view reading are different facts. Per-snapshot counts with their `source` live in `TikTok Video Metrics`.

---

#### Sheet: `TikTok Video Metrics`
**Purpose:** Append-only **time series** of TikTok engagement snapshots. Multiple rows per video are correct and expected — one per measurement, not one per video. Do not dedupe on `primary_key` alone.

**Header Row:** 1 · **14 headers** (in a 20-column grid)

| Column | Name | Type | Description |
|--------|------|------|-------------|
| A | `snapshot_date` | String | `YYYY-MM-DD` of this measurement |
| B | `primary_key` | String | Canonical id, e.g. `tiktok_7714327138945551629` |
| C | `video_url` | String | Canonical video URL |
| D | `views` | String | `playCount` at snapshot time |
| E | `likes` | String | `diggCount` |
| F | `comments` | String | `commentCount` |
| G | `shares` | String | `shareCount` |
| H | `saves` | String | `collectCount` |
| I | `avg_watch_secs` | String | Not exposed unauthenticated — governor-supplied |
| J | `followers_gained` | String | Governor-supplied |
| K | `profile_visits` | String | Governor-supplied |
| L | `product_clicks` | String | Governor-supplied |
| M | `shop_orders_attributed` | String | Governor-supplied |
| N | `notes` | String | How the snapshot was obtained |

**Measurement vs. identity:** identity is `primary_key` (from the canonical URL); measurement is the row itself. A single post legitimately accumulates many rows over time.

**Automation status:** columns D–H **are** readable from TikTok's public SSR rehydration blob, unauthenticated, no API key — see `app/tools/social_post_tracker.py` (`scrape_tiktok`). Columns I–M require the TikTok Shop/creator API or manual entry.

---

#### Sheet: `TikTok Content Schedule`
**Purpose:** Forward plan of TikTok posts (20 headers). Empty as of 2026-12-01 — ad-hoc posts are recorded in `Published Content Index` instead.

#### Sheet: `TikTok Orders`
**Purpose:** Attribution of shop orders to posts (10 headers). Empty as of 2026-12-01.

---

#### Platform measurement capability

| Platform | Auto-readable? | Method |
|----------|----------------|--------|
| **TikTok** | ✅ Yes | Public page SSR rehydration blob (`__UNIVERSAL_DATA_FOR_REHYDRATION__`) — `playCount`, `diggCount`, `commentCount`, `shareCount`, `collectCount`, `createTime`, `duration` |
| **Instagram** | ❌ No | Login-walled; `web_extract` returns the login screen. Views must be governor-supplied |

**Tool:** `python -m app.tools.social_post_tracker {scrape,record}` — `scrape` is read-only; `record` writes and defaults to `dry_run=True`.

---

## 🧪 Schema Validation

**Test Script:** `python_scripts/schema_validation/test_schema_validation.py`

To verify this documentation is accurate, run:
```bash
python python_scripts/schema_validation/test_schema_validation.py
```

This validates:
- ✅ All spreadsheet IDs and sheet names
- ✅ Column structures and extracts actual headers
- ✅ Wix collection accessibility (optional)
- ✅ ExchangeRate data item IDs
- 📊 Generates comprehensive test report
- 💾 Saves discovered headers to JSON

**Setup Requirements:**
- Install dependencies: `pip install -r python_scripts/requirements.txt`
- Set up [Google Sheets API credentials](https://console.cloud.google.com/) (save as `python_scripts/schema_validation/credentials.json`)
- Set `WIX_ACCESS_TOKEN` environment variable (optional)

See [`python_scripts/schema_validation/README.md`](./python_scripts/schema_validation/README.md) for detailed setup instructions.

---

## 📊 Main Spreadsheets

### 1. TrueSight DAO Telegram & Submissions Spreadsheet
**Spreadsheet ID:** `1qbZZhf-_7xzmDTriaJVWj6OZshyQsFkdsAV8-pyzASQ`

**URL:** https://docs.google.com/spreadsheets/d/1qbZZhf-_7xzmDTriaJVWj6OZshyQsFkdsAV8-pyzASQ/edit

**Purpose:** Stores Telegram chat logs, scored submissions, sales data, and various event submissions

#### Sheets:

##### Sheet: `Telegram Chat Logs`
**Purpose:** Raw Telegram chat messages and events

**Sheet URL:** https://docs.google.com/spreadsheets/d/1qbZZhf-_7xzmDTriaJVWj6OZshyQsFkdsAV8-pyzASQ/edit#gid=0

**Header Row:** 2

| Column | Name | Type | Description |
|--------|------|------|-------------|
| A | Telegram Update ID | Number | Unique Telegram update identifier |
| B | Telegram Chatroom ID | Number | Telegram chat/group ID |
| C | Telegram Chatroom Name | String | Telegram chatroom name |
| D | Telegram Message ID | Number | Unique message identifier |
| E | Contributor Name | String | Telegram username/handle |
| F | Project Name | String | Associated project |
| G | Contribution Made | String | Full message content or contribution description |
| H | Rubric classification | String | Classification category |
| I | TDGs Provisioned | Number | TDG tokens provisioned |
| J | Status | String | Status of the contribution. **Ownership: TDG scoring script only.** Other Telegram-log consumers (QR code updates, sales, etc.) must NOT read or write this column — they should dedup via their own tracking sheet keyed on (row number, Telegram Update ID). |
| K | TDGs Issued\n(reviewed by Governor) | String | Issued TDG tokens (note: header contains line break) |
| L | Status date | Date | Date of message/status (YYYYMMDD) |
| M | Main Ledger \nLine Number | Number | Reference to main ledger (note: header contains line break) |
| N | Scoring Hash Key | String | SHA-256 hash for deduplication |
| O | Telegram File IDs | String | Comma-separated file IDs from Telegram |
| P | Edgar Signature Verification | String | Signature verification status |
| Q | External API call status | String | Status of external API calls |
| R | Processor Dedup Marker | String | **Event-processor dedup gate.** GAS handlers scan column G for their event tag and skip rows where column R already has a marker matching their event type. Convention: `PROCESSED:<EVENT_TYPE_KEY>`. Examples: `PROCESSED:VOTING_RIGHTS_REQUEST`, `PROCESSED:VOTING_RIGHTS_SETTLEMENT`, `PROCESSED:REPACKAGING_SETTLEMENT`. **Do NOT reuse this column for other purposes** — it is the single source of truth for whether a downstream GAS processor has already handled a Telegram Chat Logs row. Legacy note: column was previously labeled "External API call response" but this is no longer accurate.
| S | Governor | String | **`YES`** / **`NO`** / blank — signer matched **Main Ledger** tab **`Governors`** column **A** at ingest (`YES` = global ledger authority for downstream sales / inventory / expense parsers). See **Recent Changes (2026-04-21)**. |
| T | Is Sentinel | String | **`TRUE`** / blank — signer's contributor row has `TRUE` in **Contributors contact information** column **W** (`Is Sentinel`). Sentinels (AI agents) get governor-equivalent operational privileges (inventory, sales, QR ops) without governance authority (proposals, votes). Populated by Edgar (`dao_protocol`) at ingest. |

**Note (DApp / Edgar ingest):** For `POST /dao/submit_contribution`, column **P** is populated by Edgar as `success` / `failed` / `no_signature_format` / `error` (and similar). Downstream processors (for example Agroverse QR generation) treat `success` (case-insensitive) as cryptographically verified at ingest. Email onboarding events (`[EMAIL REGISTERED EVENT]`, `[EMAIL VERIFICATION EVENT]`) follow the same ingest path and column **P** semantics.

**Note (Governor column S):** Cryptographic verification (**P**) is independent of **Governor** (**S**). **`YES`** uses **ACTIVE** **Contributors Digital Signatures** **Contributor Name** vs **`Governors`!A:A** on the Main Ledger workbook (`1GE7PUq-UT6x2rBN-Q2ksogbWpgyuh2SaxJyG_uEK6PU`).

**Used by:**
- [`tdg_expenses_processing.gs`](https://github.com/TrueSightDAO/tokenomics/blob/main/google_app_scripts/tdg_asset_management/tdg_expenses_processing.gs) - Processes expense submissions
- [`process_sales_telegram_logs.gs`](https://github.com/TrueSightDAO/tokenomics/blob/main/google_app_scripts/tdg_inventory_management/process_sales_telegram_logs.gs) - Processes sales from Telegram
- [`process_movement_telegram_logs.gs`](https://github.com/TrueSightDAO/tokenomics/blob/main/google_app_scripts/tdg_inventory_management/process_movement_telegram_logs.gs) - Processes inventory movements
- [`importer_telegram_chatlogs_to_google_sheet.gs`](https://github.com/TrueSightDAO/tokenomics/blob/main/google_app_scripts/tdg_telegram_chatlog_importer/importer_telegram_chatlogs_to_google_sheet.gs) - Imports raw Telegram logs

---

##### Sheet: `Scored Expense Submissions`
**Purpose:** Processed and validated expense submissions

**Sheet URL:** https://docs.google.com/spreadsheets/d/1qbZZhf-_7xzmDTriaJVWj6OZshyQsFkdsAV8-pyzASQ/edit#gid=452226667

**Header Row:** 1

| Column | Name | Type | Description |
|--------|------|------|-------------|
| A | Telegram Update ID | Number | Source Telegram update ID |
| B | Telegram Chatroom ID | Number | Source chat ID |
| C | Telegram Chatroom Name | String | Source chatroom name |
| D | Telegram Message ID | Number | Source message ID |
| E | Reporter Name | String | Actual contributor name (from digital signature) |
| F | Expense Reported | String | Full expense message |
| G | Status date | Date | Date of expense (YYYYMMDD) |
| H | Contributor Name | String | DAO member who incurred expense |
| I | Currency | String | Clean currency/inventory type only (e.g., "USD"). Must NOT include ledger prefix `[ledger name]` — ledger is in Column M |
| J | Amount | Number | Quantity (negative for expenses) |
| K | Scoring Hash Key | String | Unique identifier for deduplication |
| L | Ledger Lines Number | String | Row number in destination ledger |
| M | Target Ledger | String | Target ledger name (e.g., "AGL15", "AGL10", "offchain"). Set explicitly in expense form or derived from Inventory Type when embedded as `[ledger] currency` |
| N | Processing Status | String | **`authorized`** — ledger insert allowed; **`unauthorized`** — audit row only (reporter ≠ DAO Member for selected inventory and **Telegram Chat Logs** `Governor` ≠ **YES**). Blank on legacy rows (**A–M** only) = treat as authorized for backward compatibility. |

**Used by:**
- [`tdg_expenses_processing.gs`](https://github.com/TrueSightDAO/tokenomics/blob/main/google_app_scripts/tdg_asset_management/tdg_expenses_processing.gs) - Inserts scored expenses into ledgers. Reads ledger configurations from "Shipment Ledger Listing" sheet (Column A: name, Column L: URL) instead of Wix API. Processes only rows from the last 30 days to prevent timeouts.

---

##### Sheet: `Capital Injection`
**Purpose:** Capital injection submissions for managed AGL ledgers. Records equity investments that increase both assets (cash) and equity through double-entry accounting.

**Sheet URL:** https://docs.google.com/spreadsheets/d/1qbZZhf-_7xzmDTriaJVWj6OZshyQsFkdsAV8-pyzASQ/edit#gid=1159222428

**Header Row:** 1

| Column | Name | Type | Description |
|--------|------|------|-------------|
| A | Telegram Update ID | Number | Source Telegram update ID |
| B | Telegram Message ID | Number | Source message ID |
| C | Capital Injection Log Message | String | Full submission message including all details |
| D | Reporter Name | String | Person who reported (validated via digital signature) |
| E | Ledger Name | String | Target managed ledger (e.g., "AGL1", "SEF1") |
| F | Amount\tNumber | Number | Capital injection amount (positive, always USD) (note: header contains tab character and type annotation) |
| G | Ledger URL | String | Resolved URL to target managed ledger |
| H | Injection Date | Date | Date of capital injection (YYYYMMDD) |
| I | Description | String | Description of capital injection |
| J | Status | String | Processing status: "NEW", "PROCESSED", "FAILED" |
| K | Ledger Lines Number | String | Comma-separated row numbers (e.g., "245,246" for Assets & Equity) |

**Key Features:**
- **Double-Entry Accounting:** Each capital injection creates TWO transactions in the target ledger:
  1. **Assets transaction** (Category: "Assets") - increases cash
  2. **Equity transaction** (Category: "Equity") - increases owner's equity
- **Managed Ledgers Only:** Only processes capital injections for managed AGL ledgers (not offchain)
- **Digital Signature Required:** No fallback - reporter must have valid ACTIVE digital signature
- **Currency:** Always USD (no currency column needed)
- **Supporting Documentation:** File attachments stored in GitHub, referenced in log message

**Used by:**
- [`capital_injection_processing.gs`](https://github.com/TrueSightDAO/tokenomics/blob/main/google_app_scripts/tdg_asset_management/capital_injection_processing.gs) - Parses submissions and inserts double-entry transactions into managed ledgers

---

##### Sheet: `Currency Conversion`
**Purpose:** Currency-conversion submissions for managed AGL ledgers (e.g. USD→BRL via Wise/Rendimento). Records each conversion as a double-entry pair (source debit + target credit) on the target ledger's `Transactions` tab so multi-currency `Balance` aggregates resolve correctly.

**Sheet URL:** https://docs.google.com/spreadsheets/d/1qbZZhf-_7xzmDTriaJVWj6OZshyQsFkdsAV8-pyzASQ/edit (tab: `Currency Conversion` — created on first run; tab gid not yet assigned)

**Header Row:** 1

| Column | Name | Type | Description |
|--------|------|------|-------------|
| A | Telegram Update ID | Number | Source Telegram update ID |
| B | Telegram Message ID | Number | Source message ID |
| C | Currency Conversion Log Message | String | Full submission message including all details |
| D | Reporter Name | String | Person who reported (validated via digital signature) |
| E | Warehouse Manager | String | Person whose source-currency balance is debited and target-currency balance is credited; used as `Entity` (col C) for both Tx rows on the target ledger. Defaults to Reporter Name if missing. |
| F | Ledger Name | String | Target managed ledger (e.g., "AGL16", "TRIBO_MIRIM_BAHIA") |
| G | Ledger URL | String | Resolved URL to target managed ledger |
| H | Source Currency | String | ISO-style code for the currency being spent (e.g. "USD") |
| I | Source Amount | Number | Positive amount that LEFT the source-currency account (includes any provider fee) |
| J | Target Currency | String | ISO-style code for the currency received (e.g. "BRL") |
| K | Target Amount | Number | Positive amount that ARRIVED in the target-currency account |
| L | Conversion Date | Date | Date funds settled in target account (YYYYMMDD) |
| M | Description | String | Free-text description (e.g. "Wise transfer USD→BRL to Rendimento for May payout") |
| N | Status | String | Processing status: "NEW", "PROCESSED", "FAILED" |
| O | Ledger Lines Number | String | Comma-separated row numbers (e.g., "245,246" for source-debit + target-credit) |

**Key Features:**
- **Double-Entry Accounting:** Each currency conversion creates TWO transactions in the target ledger's `Transactions` tab:
  1. **Source debit** — `-source_amount` with Type=source_currency, Category="Assets", Entity=Warehouse Manager (asset reduction)
  2. **Target credit** — `+target_amount` with Type=target_currency, Category="Assets", Entity=Warehouse Manager (asset increase)
- **Warehouse Manager vs Reporter:** Reporter (validated via signature) is who SUBMITTED the event. Warehouse Manager is whose balance ACTUALLY changed. They're often the same person but don't have to be (e.g. Gary submits a conversion that records inflow against a partner's balance). Reporter stays on the intake row for audit; Warehouse Manager is what lands in the ledger Entity column.
- **Signed-amount convention:** matches `tdg_expenses_processing.gs` (asset reduction = negative amount in column D); `Balance` aggregates remain correct via `SUM(amount) GROUP BY (currency, manager)`.
- **Fee handling:** any provider fee or FX gain/loss is absorbed silently in the difference between source/target amounts at the receipt's implied rate. Add a third row by hand if explicit fee accounting is needed.
- **Routing — managed AGL OR offchain Main Ledger:** non-empty `Ledger URL` validated against the `Shipment Ledger Listing` registry (same source as Capital Injection) and the pair lands in the matched managed AGL ledger's 6-col `Transactions` tab. Empty `Ledger URL` (with `Ledger Name` = `offchain`, the default option in the DApp picker) routes the pair to the Main Ledger's **`offchain transactions`** tab instead — 5 cols (Date | Description | Fund Handler | Amount | Inventory Type), no Category column. Matches the offchain branch in `tdg_expenses_processing.gs`.
- **Digital Signature Required:** no fallback — reporter must have valid ACTIVE digital signature.
- **Currencies:** must differ; written in upper-case as supplied. Common codes: USD, BRL, EUR, GBP, AUD, SGD, MYR (datalist on the DApp page).
- **Supporting Documentation:** Wise/Rendimento/bank receipt attached to the submission and uploaded to `TrueSightDAO/.github/assets/` by Edgar.
- **Edgar immediate trigger:** `sentiment_importer/app/controllers/dao_controller.rb#trigger_immediate_processing` matches `[CURRENCY CONVERSION EVENT]` and fires `?action=parseAndProcessCurrencyConversionLogs` against `config.currency_conversion_processing_webhook_url` so the ledger reflects the conversion in seconds; if the webhook URL isn't set, the GAS time trigger picks it up within ~10 min.

**Used by:**
- [`currency_conversion_processing.gs`](https://github.com/TrueSightDAO/tokenomics/blob/main/google_app_scripts/tdg_asset_management/currency_conversion_processing.gs) - Parses `[CURRENCY CONVERSION EVENT]` submissions and writes the source-debit + target-credit pair into the target ledger's `Transactions` tab.

**Front-end:** [`dapp/currency_conversion.html`](https://github.com/TrueSightDAO/dapp/blob/main/currency_conversion.html)

---

##### Sheet: `QR Code Sales`
**Purpose:** Sales transactions from QR code scans

**Sheet URL:** https://docs.google.com/spreadsheets/d/1qbZZhf-_7xzmDTriaJVWj6OZshyQsFkdsAV8-pyzASQ/edit#gid=1003674539

**Header Row:** 1

| Column | Name | Type | Description |
|--------|------|------|-------------|
| A | Telegram Update ID | Number | Source Telegram update ID |
| B | Telegram Message ID | Number | Source message ID |
| C | Sales Report Log Message | String | Full sale message (includes `[SALES EVENT]` lines: Sold by, Cash proceeds collected by, Stripe, etc.) |
| D | Reporter Name | String | Legacy “reporter” / display name; **`[SALES EVENT]`** may still spell out sold-by vs cash in **C**; explicit attribution for ledgers is **P** / **Q**. |
| E | QR Code value | String | Scanned QR code |
| F | Sale Price | Number | Amount of sale |
| G | AGL Ledger URL | String | URL to ledger |
| H | Sales Date | Date | Date of sale (YYYYMMDD) |
| I | Currency | String | Product sold |
| J | Status | String | **`TOKENIZED`**, **`ACCOUNTED`**, **`PROCESSING`**, **`BLOCKED`**, **`DUPLICATE`**, **`IGNORED`**, **`UNAUTHORIZED`**, or **empty** — see *Column J status lifecycle* below for who writes each and how to unblock. (empty = pending ledger processing; **`IGNORED`** = parsed Telegram candidate with no sale appended—see **R**) |
| K | Ledger Lines Number | String | Comma-separated ledger row numbers on success. When column **J** is **`BLOCKED`**, this cell instead holds `BLOCKED: <cause>` — the reason the row could not be routed. Stored as text (`@`) so a cause is never coerced into a date or number. |
| L | Owner email | String | From **`[SALES EVENT]`** when present (DApp **report_sales** / list flow); empty for legacy rows |
| M | Stripe Session ID | String | Parsed from same message; aligns with Stripe checkout column C |
| N | Shipping Provider | String | EasyPost USPS label text (e.g. `GroundAdvantage - USPS`) when submitted |
| O | Tracking Number | String | Carrier tracking when submitted |
| P | Sold by | String | Resolved display name for **inventory** ledger line (`sales_update_*`: 0-based column **15**) |
| Q | Cash Collected By | String | Resolved display name for **cash proceeds** ledger line (`sales_update_*`: 0-based column **16**) |
| R | Remarks | String | Parser / Stripe notes (e.g. why **IGNORED**); **`sentiment_importer`** Stripe rows use `Stripe checkout (online)` |

**Used by:**
- [`process_sales_telegram_logs.gs`](https://github.com/TrueSightDAO/tokenomics/blob/main/google_app_scripts/tdg_inventory_management/process_sales_telegram_logs.gs) - Parses and validates sales from Telegram
- [`sales_update_managed_agl_ledgers.gs`](https://github.com/TrueSightDAO/tokenomics/blob/main/google_app_scripts/tdg_inventory_management/sales_update_managed_agl_ledgers.gs) - Updates AGL ledgers with sales
- [`sales_update_main_dao_offchain_ledger.gs`](https://github.com/TrueSightDAO/tokenomics/blob/main/google_app_scripts/tdg_inventory_management/sales_update_main_dao_offchain_ledger.gs) - Updates main DAO ledger
- [`sentiment_importer` `QrCodeCheckController`](https://github.com/TrueSightDAO/sentiment_importer/blob/master/app/controllers/qr_code_check_controller.rb) - Appends Stripe checkout rows (**18** columns **A–R**)

#### Column J status lifecycle (the sale-tokenizer state machine)

Column **J** is the idempotency gate for both sale tokenizers: a row is only picked up when **J is empty**
(`!tokenizedStatus || tokenizedStatus === ''`). Every value below therefore means *"already looked at"*.

| Status | Written by | Retried next run? | Meaning |
|---|---|---|---|
| *(empty)* | parser; also the AGL tokenizer when a leg write fails and is rolled back | **yes** | Not yet processed, or a transient failure was reset so it can be retried |
| `PROCESSING` | offchain tokenizer, before writing legs | no | In flight. Inert if the run dies mid-row — investigate, do not bulk-clear |
| `ACCOUNTED` | either tokenizer, after legs are written | no — **terminal** | Booked successfully; **K** holds the created row numbers |
| `BLOCKED` | AGL tokenizer, when it cannot route the row | **no — by design** | Looked at, **cannot** be booked; **K** holds the cause |
| `IGNORED` | Telegram parser | no | Candidate matched heuristics but no sale row was written (see **R**) |
| `DUPLICATE` / `UNAUTHORIZED` | manual / parser | no | Out-of-band outcomes; not written by the tokenizers |

**Why `BLOCKED` exists (KAN-208 acceptance criterion 3).** An unroutable row used to be a bare
`Logger.log(...); continue;` — the row stayed **blank forever** while its sibling codes booked, so a
permanently dead sale was indistinguishable from ordinary lag. That is exactly how
`2025_20261025_8` sat unbooked for three days. A blocked row now records its cause in **K** as
`BLOCKED: <reason>`, and **one Telegram alert per run** lists every blocked row with the explicit
statement that they will not retry on their own.

The four causes the AGL tokenizer flags:

1. column **G** does not name a routable ledger (e.g. the `…/shipments/agl13/index.html` deep-link form)
2. the ledger URL does not redirect to a Google Sheet
3. the `Transactions` tab is missing in the destination ledger
4. the destination ledger is unreachable

`BLOCKED` is deliberately **sticky** — retrying a malformed row just fails again, so silence would
hide it. To **unblock** a row: fix the cause (usually column **G**, or `Currencies` col **F**), then
**clear column J to empty**; the next run picks it up as a fresh candidate.

**Guard:** `blockRow_()` refuses to overwrite `ACCOUNTED` or `PROCESSING`, so a booked row can never
be silently un-booked.

> **`States` tab (added 2026-12-05).** `BLOCKED` was appended to the live **`States`** tab at `States!A7`
> with its description, so it is now selectable in the column **J** dropdown without tripping validation.
> The dropdown is range-bound (`States!$A$2:$A$1000`), so appending inside that range needed no rule change.
>
> ⚠️ **Pre-existing gap, not fixed:** `PROCESSING` is **also** absent from the `States` tab even though the
> offchain tokenizer writes it to column **J**, so setting it by hand trips validation today. Flagged rather
> than silently widened, since only `BLOCKED` was in scope.
>
> `all_sheets_structure.json` does **not** need regenerating for this: `get_all_sheets.py` records the sheet's
> *header row* (row **2** = `TOKENIZED` + description) via `find_header_row`'s most-text-cells heuristic, not
> the full value list, so appending a value below it is invisible to that file.

---

##### Sheet: `Inventory Movement`
**Purpose:** Inventory transfers between contributors

| Column | Name | Type | Description |
|--------|------|------|-------------|
| A | Telegram Update ID | Number | Source update ID |
| B | Telegram Chatroom ID | Number | Source chat ID |
| C | Telegram Chatroom Name | String | Source chatroom |
| D | Telegram Message ID | Number | Source message ID |
| E | Contributor Name | String | Person reporting movement |
| F | Contribution Made | String | Full movement message |
| G | Status Date | Date | Date of movement |
| H | SENDER NAME | String | Person sending inventory (note: header is uppercase) |
| I | RECIPIENT NAME | String | Person receiving inventory (note: header is uppercase) |
| J | CURRENCY | String | Inventory type (without ledger prefix) (note: header is uppercase) |
| K | AMOUNT | Number | Quantity transferred (note: header is uppercase) |
| L | LEDGER_NAME | String | Source ledger name (e.g., "AGL#25" or "offchain") (note: header is uppercase with underscore) |
| M | LEDGER_URL | String | Resolved spreadsheet URL (note: header is uppercase) |
| N | STATUS | String | **`NEW`** (authorized — ledger processing), **`unauthorized`** (signer is not warehouse manager and **Telegram Chat Logs** `Governor` ≠ **YES**), **`PROCESSED`**, or **`ERROR:`…** (note: header is uppercase) |
| O | RECORD ROWS | String | Comma-separated destination row numbers (note: renamed from "Row Numbers") |

**Used by:**
- [`process_movement_telegram_logs.gs`](https://github.com/TrueSightDAO/tokenomics/blob/main/google_app_scripts/tdg_inventory_management/process_movement_telegram_logs.gs) - Processes inventory transfers between contributors

---

##### Sheet: `QR Code Generation`
**Purpose:** Tracks QR code generation requests from Telegram / DApp batch flow

**Sheet URL:** https://docs.google.com/spreadsheets/d/1qbZZhf-_7xzmDTriaJVWj6OZshyQsFkdsAV8-pyzASQ/edit#gid=1703901725

**Header Row:** 1

| Column | Name | Type | Description |
|--------|------|------|-------------|
| A | Telegram Update ID | Number | Source update ID |
| B | Telegram Chatroom ID | Number | Telegram chat ID |
| C | Telegram Chatroom Name | String | Telegram chatroom name |
| D | Telegram Message ID | Number | Telegram message ID |
| E | Contributor Name | String | Name resolved from **Contributors Digital Signatures** for the signer’s public key |
| F | Contribution Made | String | Full signed request message |
| G | Status date | Date | Date of request (from Telegram log) |
| H | Agroverse QR starting line | Number | First row written in **Agroverse QR codes** for this batch |
| I | Agroverse QR ending line | Number | Last row written for this batch |
| J | Zip file download URL | String | Raw download URL when available (`raw.githubusercontent.com/.../batch_files/...`) |
| K | Zip file name | String | Expected zip basename (matches signed `- Expected Zip File:`) |
| L | Status | String | Short status: PENDING, PROCESSING, PROCESSED, FAILED, etc. |
| M | Download Location | String | From signed `- Download Location:`; may mirror raw zip when complete |
| N | Processing Notes | String | Details, errors, or GitHub commit URL when synced |
| O | Manager Name | String | From signed `- Manager Name:` (DApp); defaults to **Contributor Name** when omitted |

**Used by:**
- [`process_qr_code_generation_telegram_logs.gs`](https://github.com/TrueSightDAO/tokenomics/blob/main/google_app_scripts/agroverse_qr_codes/process_qr_code_generation_telegram_logs.gs) — ingest Telegram → **QR Code Generation** → **Agroverse QR codes**; GitHub zip sync

---

##### Sheet: `Proposal Submissions`
**Purpose:** Tracks DAO proposal submissions from Telegram

**Sheet URL:** https://docs.google.com/spreadsheets/d/1qbZZhf-_7xzmDTriaJVWj6OZshyQsFkdsAV8-pyzASQ/edit#gid=837974573

**Header Row:** 1

| Column | Name | Type | Description |
|--------|------|------|-------------|
| A | Message ID | Number | Telegram message ID |
| B | Timestamp | String | Submission timestamp |
| C | Username | String | Telegram username |
| D | Message Text | String | Full proposal message |
| E | Processed | String | Processing status |
| F | Proposal Title | String | Extracted proposal title |
| G | Proposal Content | String | Full proposal content |
| H | Digital Signature | String | Digital signature for authentication |
| I | Transaction ID | String | Blockchain transaction ID (if applicable) |
| J | Pull Request Number | String | GitHub PR number (if applicable) |
| K | Status | String | Proposal status |
| L | Created Date | Date | Creation date |
| M | Updated Date | Date | Last update date |
| N | Submission Type | String | Type of submission |

**Used by:**
- [`proposal_manager.gs`](https://github.com/TrueSightDAO/tokenomics/blob/main/google_app_scripts/tdg_proposal/proposal_manager.gs) - Manages proposal submissions

---

##### Sheet: `SunMint Tree Planting`
**Purpose:** Tracks tree planting submissions for SunMint program

**Sheet URL:** https://docs.google.com/spreadsheets/d/1qbZZhf-_7xzmDTriaJVWj6OZshyQsFkdsAV8-pyzASQ/edit#gid=176124122

**Header Row:** 1

| Column | Name | Type | Description |
|--------|------|------|-------------|
| A | Telegram Update ID | Number | Source Telegram update ID |
| B | Telegram Chatroom ID | Number | Telegram chat ID |
| C | Telegram Chatroom Name | String | Telegram chatroom name |
| D | Telegram Message ID | Number | Telegram message ID |
| E | Contributor Name | String | Person who planted the tree |
| F | Contribution Made | String | Full submission message |
| G | Status date | Date | Date of planting (YYYYMMDD) |
| H | Telegram File IDs | String | Comma-separated file IDs |
| I | Photo of Tree Planted | String | Photo URL |
| J | Submitted Name | String | Name submitted for the tree |
| K | Latitude | String | GPS latitude |
| L | Longitude | String | GPS longitude |
| M | Status | String | Processing status: `NEW` (default on ingest) → `LINKED` (governor linked to a sold QR via `[TREE PLANTING LINK EVENT]`, see column R/S below) or `INVALID` (governor rejected the submission via `[TREE PLANTING REJECT EVENT]`) |
| N | Specie | String | Tree species |
| O | GitHub Commit URL | String | Commit URL for the photo mirrored to `TrueSightDAO/sunmint` `images/` (corrected 2026-08-18 — previously documented as "Notarization URL"; the actual `appendRow` order in `process_tree_planting_telegram_logs.gs` writes the GitHub commit URL here) |
| P | Cost of Tree | Number | Cost per tree |
| Q | Tree Planting Time | String | Time of planting |
| R | Linked QR Code | String | QR code this submission was linked to (NEW - added 2026-08-18). Written by `process_tree_planting_link.gs` on `[TREE PLANTING LINK EVENT]`; presence = idempotency marker (rows with R set are skipped on re-run). |
| S | Linked At | String | ISO 8601 UTC timestamp of the link (NEW - added 2026-08-18). Written alongside column R. |
| T | Plot ID | String | Plot this submission's tree belongs to (live since before 2026-09-20; formally documented here 2026-09-20). Upstream of the tree-planting-link work — confirms plots are already tracked per-submission. |
| U | Payment Event Ref | String | References the `[TREE PURCHASE EVENT]` / `[FARMER PAYMENT EVENT]` that funded this confirmed tree — its Telegram Update ID or `Asset Receipts` / `payouts` row reference (NEW - added 2026-09-20). `Cost of Tree` (col P) records an amount, not a reference. Written by plan PR3's reconciliation. |

**Used by:**
- [`process_tree_planting_telegram_logs.gs`](https://github.com/TrueSightDAO/tokenomics/blob/main/google_app_scripts/sunmint_tree_planting/process_tree_planting_telegram_logs.gs) - Processes tree planting submissions from `[TREE PLANTING EVENT]`; also serves the governor-only read endpoint `?list_new=true&governor_key=...` (added 2026-08-18 — this project had no `doGet` at all before)
- [`process_tree_planting_link.gs`](https://github.com/TrueSightDAO/tokenomics/blob/main/google_app_scripts/agroverse_qr_codes/process_tree_planting_link.gs) - Reads `Status=NEW` rows and writes columns M/R/S on `[TREE PLANTING LINK EVENT]` (lives in a different GAS project — the `Agroverse QR codes` mirror — since it needs to write both sheets in one execution)

---

##### Sheet: `SunMint Registered Farms`
**Purpose:** Tracks registered farms for SunMint program

**Sheet URL:** https://docs.google.com/spreadsheets/d/1qbZZhf-_7xzmDTriaJVWj6OZshyQsFkdsAV8-pyzASQ/edit#gid=2011737890

**Header Row:** 1

| Column | Name | Type | Description |
|--------|------|------|-------------|
| A | Telegram Update ID | Number | Source Telegram update ID |
| B | Telegram Chatroom ID | Number | Telegram chat ID |
| C | Telegram Chatroom Name | String | Telegram chatroom name |
| D | Telegram Message ID | Number | Telegram message ID |
| E | Contributor Name | String | Farm owner/manager |
| F | Contribution Made | String | Full registration message |
| G | Status date | Date | Registration date (YYYYMMDD) |
| H | Telegram File IDs | String | Comma-separated file IDs |

**Used by:**
- SunMint farm registration processes

---

##### Sheet: `SunMint Plots`
**Purpose:** Registry of SunMint plots (each plot groups many trees; the join target for plot-level links)

**Sheet URL:** https://docs.google.com/spreadsheets/d/1qbZZhf-_7xzmDTriaJVWj6OZshyQsFkdsAV8-pyzASQ/edit#gid=526449180

**Header Row:** 1

| Column | Name | Type | Description |
|--------|------|------|-------------|
| A | Plot ID | String | Stable plot identifier (matches `sunmint/plots/index.geojson`) |
| B | Farm ID | String | Owning farm (→ `SunMint Registered Farms`) |
| C | Plot Name | String | Display name |
| D | Hectares | Number | Plot area |
| E | Status | String | Plot lifecycle status |
| F | Boundary Authority | String | Who attested the boundary |
| G | Plot Type | String | Plot classification |
| H | Owner | String | Plot owner |
| I | Region | String | Region |
| J | Verified At | Date | Boundary verification timestamp |
| K | Media | String | Media reference(s) for the plot |
| L | Notes | String | Free-text notes |
| M | Coordinates | String | Boundary geometry |
| N | Latitude | String | Centroid latitude |
| O | Longitude | String | Centroid longitude |
| P | Invalidated By | String | Who invalidated the plot |
| Q | (blank) | - | Reserved / currently unused |
| R | Invalidated At | Date | When invalidated |
| S | Invalidated Reason | String | Why invalidated |
| T | Farmer | String | Registry-held **farmer identity** (a MAIN-ledger `Fund Handler` account name) for the plot — the farmer a plot-level link pays, resolved server-side from this cell (never asserted in the event payload). Populated by the proximity-computed backfill (see `OPEN_FOLLOWUPS.md`). A plot-level link (`process_tree_planting_link.js`) requires this cell to be non-blank **and** `Status` (col E) to not be `invalid`; otherwise the link **fails CLOSED** (`REJECTED`, no writes). Added by `SUNMINT_FARMER_SETTLEMENT_AND_BATCH_LINK_PLAN.md` PR6; the invalidated-plot eligibility filter is PR6.2. |

**Used by:**
- `SUNMINT_FARMER_SETTLEMENT_AND_BATCH_LINK_PLAN.md` PR6 (plot-level link + representative image resolution)

---

##### Sheet: `Plot Financing`
**Purpose:** Audit + idempotency ledger for `[PLOT FINANCING EVENT]` — the cash **advance** the DAO pays to finance **N** trees on a SunMint plot (the **opposite direction** to `[PAYOUT EVENT]`: an advance leaves main *before* any sale exists)

**Sheet URL:** https://docs.google.com/spreadsheets/d/1qbZZhf-_7xzmDTriaJVWj6OZshyQsFkdsAV8-pyzASQ/ (tab auto-created on first processing by the handler)

**Header Row:** 1

| Column | Name | Type | Description |
|--------|------|------|-------------|
| A | Submitted At | String | ISO 8601 processing timestamp |
| B | Telegram Update ID | Number | Source Telegram update ID (dedup key) |
| C | Telegram Message ID | Number | Source Telegram message ID |
| D | Plot ID | String | Target plot (col A of `SunMint Plots`) |
| E | Farmer | String | Farmer named on the event (must resolve to a live plot row) |
| F | Tree Count | Number | N trees financed; must be strictly positive |
| G | Amount | Number | Cash advanced; must be strictly positive |
| H | Currency | String | Advance currency |
| I | Bank Ref | String | Payment reference |
| J | Receipt URL | String | Payment receipt |
| K | Status | String | Outcome (`BOOKED` / `REJECTED` / `FAILED`) |
| L | Error Message | String | Fail-closed reason when not booked |

**Notes:** Written by `process_plot_financing_event_telegram_logs.js` (GAS project `1MnAsIQAxcSfZO_hALOtMFJ4y1k4OnqeXKMwYs6xev600rPNUYepqcXsT`; PR10b). An advance books exactly **two legs on the MAIN ledger** — cash OUT `-amount` (Is Revenue **blank**, matching PR4's cash-out convention) and a pool mint `+N \`Cacao Tree Planted - Unassigned\`` (Is Revenue `N`, matching PR3's settlement rows) — and it **seeds `SunMint Plots` col T `Farmer`** with the farmer, which is what makes a downstream plot-level link bookable (a plot link **fails closed** while col T is blank). Financing is **per plot** — a farmer may hold many plots (Decision 0.14). **FAIL-CLOSED**: an unresolved plot row, a non-positive amount / tree count, or a leg write that does not land books **nothing** and flags the tracking row — a wrong booking is worse than no booking. The per-tree infrastructure charge (`Currencies` col **U `Tree Charge`**) that a downstream `[TREE PLANTING LINK EVENT]` transfers off a managed ledger is a **separate** number — never conflated with this advance (see §8.5 / Q7v5).

**Used by:**
- `[PLOT FINANCING EVENT]` (`process_plot_financing_event_telegram_logs.js`, PR10b)
- `SUNMINT_FARMER_SETTLEMENT_AND_BATCH_LINK_PLAN.md` (Decisions 0.14 / 0.15)

---

##### Sheet: `Asset Receipts`
**Purpose:** Offchain asset receipts — pay cash, book an offchain asset row (reused by `[TREE PURCHASE EVENT]`)

**Sheet URL:** https://docs.google.com/spreadsheets/d/1qbZZhf-_7xzmDTriaJVWj6OZshyQsFkdsAV8-pyzASQ/edit#gid=77510441

**Header Row:** 1

| Column | Name | Type | Description |
|--------|------|------|-------------|
| A | Telegram Update ID | Number | Source Telegram update ID |
| B | Processed At (ISO) | String | ISO 8601 processing timestamp |
| C | Currency Name | String | Asset literal booked (`[TREE PURCHASE EVENT]` submits `Cacao Tree Purchased - Not Planted`) |
| D | Amount | Number | Quantity received |
| E | Fund Handler | String | Who paid / handled funds |
| F | Offchain Row | String | Row reference in the main ledger `offchain transactions` tab |
| G | Status | String | Processing status |

**Notes:** Target tab of the `asset_receipt_ingest` GAS project (`Code.gs`); CLI is `dao_client`'s
`report_asset_receipt.py`. `Offchain Row` confirms it books to the single **main** offchain tab —
it cannot target a specific managed ledger (relevant to `SUNMINT_FARMER_SETTLEMENT_AND_BATCH_LINK_PLAN.md` §0.9).

**Used by:**
- `asset_receipt_ingest` GAS project (`1o2lzpdTZBYTTFdXzWJoATxznbqL959b_O7_no2Gd-OV4ryOPZOsqxtpU`)
- `[ASSET RECEIPT EVENT]` / `[TREE PURCHASE EVENT]`

---

##### Sheet: `payouts`
**Purpose:** Payout records to recipients (reuse target for `[FARMER PAYMENT EVENT]`)

**Sheet URL:** https://docs.google.com/spreadsheets/d/1qbZZhf-_7xzmDTriaJVWj6OZshyQsFkdsAV8-pyzASQ/edit#gid=606329241

**Header Row:** 1

| Column | Name | Type | Description |
|--------|------|------|-------------|
| A | created_at_utc | String | Row creation timestamp (UTC) |
| B | telegram_update_id | Number | Source Telegram update ID |
| C | program_slug | String | Program (e.g. `cfr`, `sunmint`) |
| D | submission_source | String | Which surface submitted the payout |
| E | recipient_pk_hash | String | Recipient public-key hash |
| F | amount | Number | Payout amount |
| G | currency | String | Payout currency |
| H | tree_planting_id | String | Join key → `SunMint Tree Planting` submission |
| I | bank_ref_type | String | Bank reference type |
| J | bank_ref | String | Bank reference |
| K | paid_at | String | Payment timestamp |
| L | receipt_url | String | Receipt URL |
| M | status | String | Payout status |
| N | supersedes_row | String | Row this payout supersedes |
| O | error_message | String | Error detail, if any |

**Notes:** Carries `tree_planting_id` (the join key the farmer-payment event needs) but **no**
ledger/offchain-row reference field — so it may currently be log-only, pending the plan-PR4 `clasp`
source check (`SUNMINT_FARMER_SETTLEMENT_AND_BATCH_LINK_PLAN.md` §0.10).

**Used by:**
- `qr_code_web_service.js` GAS project (`processPayoutEventsFromTelegramChatLogs`)
- `SUNMINT_FARMER_SETTLEMENT_AND_BATCH_LINK_PLAN.md` PR4 (`[FARMER PAYMENT EVENT]`)

---

##### Sheet: `Document Notarizations`
**Purpose:** Tracks document notarization submissions

**Sheet URL:** https://docs.google.com/spreadsheets/d/1qbZZhf-_7xzmDTriaJVWj6OZshyQsFkdsAV8-pyzASQ/edit#gid=520413576

**Header Row:** 1

| Column | Name | Type | Description |
|--------|------|------|-------------|
| A | Telegram Update ID | Number | Source Telegram update ID |
| B | Telegram Chatroom ID | Number | Telegram chat ID |
| C | Telegram Chatroom Name | String | Telegram chatroom name |
| D | Telegram Message ID | Number | Telegram message ID |
| E | Contributor Name | String | Person submitting document |
| F | Contribution Made | String | Full submission message |
| G | Status date | Date | Submission date (YYYYMMDD) |
| H | Telegram File IDs | String | Comma-separated file IDs |
| I | GitHub RAW url | String | GitHub raw file URL |
| J | Submitter Name | String | Name of submitter |
| K | Latitude | String | GPS latitude |
| L | Longitude | String | GPS longitude |
| M | Document Type | String | Type of document |
| N | Description | String | Document description |
| O | Git Commit Hash | String | GitHub commit hash |
| P | Status | String | Processing status |

**Used by:**
- [`process_notarization_telegram_logs.gs`](https://github.com/TrueSightDAO/tokenomics/blob/main/google_app_scripts/agroverse_notarizations/process_notarization_telegram_logs.gs) - Processes document notarizations

---

##### Sheet: `Currency Creation`
**Purpose:** Processing audit log for the repackaging planner flow. One row per **output Currency** created when a `[REPACKAGING BATCH EVENT]` row from `Telegram Chat Logs` is consumed by the `repackaging-currency-ingest` Apps Script. A single batch of N outputs produces N rows here, keyed `{request_id}#{index}` so each output is independently traceable while still grouped by the parent batch. Dedup for reprocessing is performed by scanning column **B** for `{request_id}` (exact) or `{request_id}#` (prefix).

**Sheet URL:** https://docs.google.com/spreadsheets/d/1qbZZhf-_7xzmDTriaJVWj6OZshyQsFkdsAV8-pyzASQ/edit#gid=2120959876

**Header Row:** 1

| Column | Name | Type | Description |
|--------|------|------|-------------|
| A | Created At | String (ISO 8601) | Server-side timestamp when the row was appended. |
| B | Request Sub-ID | String | `{request_id}#{output_index}` — the parent batch `request_id` (UUID from the DApp) suffixed with the zero-based output index. Used for dedup — the GAS treats a request as processed if any row in column B matches `{request_id}` or starts with `{request_id}#`. |
| C | Suggested Currency | String | The new Currency string this output created on the Main Ledger `Currencies` tab (column A). Already has the `\| YYYYMMDD` collision-avoidance suffix if needed. |
| D | Unit Cost (USD) | Number | Per-output USD cost = (batch total input cost ÷ batch total output weight in grams) × this output's per-unit weight in grams. Also written verbatim to `Currencies` column B. |
| E | Holder | String | `holder_label` or `holder_key` from the DApp payload (typically the Main Ledger manager name). |
| F | Payload JSON | String | Per-output JSON `{ request_id, output_index, output, holder, totals }` — the exact structured data for that output plus the batch totals. Large base64 proof attachments are stripped (stored only in the composition JSON on GitHub). |

**Used by:**
- [`agroverse-inventory/gas/repackaging-currency-ingest/Code.gs`](https://github.com/TrueSightDAO/agroverse-inventory/blob/main/gas/repackaging-currency-ingest/Code.gs) - `processBatchData_()` appends rows here from both the `doGet(?action=processRepackagingBatchesFromTelegramChatLogs)` (Edgar-driven) path and the legacy token-authenticated `doPost` path.

---

##### Sheet: `States`
**Purpose:** Reference sheet for status values — the **dropdown authority** for `QR Code Sales` column **J** and other status columns on this spreadsheet

**Sheet URL:** https://docs.google.com/spreadsheets/d/1qbZZhf-_7xzmDTriaJVWj6OZshyQsFkdsAV8-pyzASQ/edit#gid=225494713

**Header Row:** 1 (the single label `Scoring States` in **A1**)

| Column | Name | Type | Description |
|--------|------|------|-------------|
| A | Status value | String | One status literal per row (from **A2** down). No column header — **A1** holds the section label `Scoring States` |
| B | Description | String | Plain-English meaning of the status in **A** on the same row |

**Values (as at 2026-12-05):** `TOKENIZED` (A2), `ACCOUNTED` (A3), `DUPLICATE` (A4), `IGNORED` (A5),
`UNAUTHORIZED` (A6), **`BLOCKED` (A7 — added 2026-12-05)**.

> ⚠️ **This is a live dropdown source, not just documentation.** `QR Code Sales` column **J** carries a
> data-validation rule pointing at the **range** `States!$A$2:$A$1000`, so any status value appended
> inside rows 2–1000 becomes selectable with **no rule change**. That is why `BLOCKED` was appended
> rather than a validation rule being edited. Other sheets on this spreadsheet use their own
> `States!$A$…` ranges, so **appending a value widens every one of those lists** — only add a value
> that is meaningful to all consumers.
>
> ⚠️ **Pre-existing gap:** `PROCESSING` is written to column **J** by the offchain sale tokenizer but is
> **not** present in this tab, so selecting it by hand trips validation. Flagged, not silently added —
> it was out of scope for the `BLOCKED` change.

**Note:** this section previously documented row 2 as the "header row" and `TOKENIZED` / its
description sentence as column names. That was a migration artefact of the structure scrape — row 2 is
the first **data** row, not a header.

---

### 2. Main TrueSight DAO Ledger & Operations Spreadsheet
**Spreadsheet ID:** `1GE7PUq-UT6x2rBN-Q2ksogbWpgyuh2SaxJyG_uEK6PU`

**URL:** https://docs.google.com/spreadsheets/d/1GE7PUq-UT6x2rBN-Q2ksogbWpgyuh2SaxJyG_uEK6PU/edit

**Purpose:** Main ledger for financial transactions, assets, contributors, and voting rights

#### Sheets:

##### Sheet: `offchain transactions`
**Purpose:** Default ledger for all offchain financial transactions

**Sheet URL:** https://docs.google.com/spreadsheets/d/1GE7PUq-UT6x2rBN-Q2ksogbWpgyuh2SaxJyG_uEK6PU/edit#gid=995916231

**Header Row:** 4

| Column | Name | Type | Description |
|--------|------|------|-------------|
| A | Transaction Date | Date | Transaction date (YYYYMMDD) |
| B | Description | String | Transaction description |
| C | Fund Handler | String | Person handling funds |
| D | Amount | Number | Transaction amount (negative for debits) |
| E | Currency | String | Asset/currency type |
| F | Ledger Line | Number | Row number (auto-populated) |
| G | Is Revenue | String | Revenue flag (optional) |

**Used by:**
- [`tdg_expenses_processing.gs`](https://github.com/TrueSightDAO/tokenomics/blob/main/google_app_scripts/tdg_asset_management/tdg_expenses_processing.gs) - Records expense transactions
- [`process_movement_telegram_logs.gs`](https://github.com/TrueSightDAO/tokenomics/blob/main/google_app_scripts/tdg_inventory_management/process_movement_telegram_logs.gs) - Records inventory movements
- [`sales_update_main_dao_offchain_ledger.gs`](https://github.com/TrueSightDAO/tokenomics/blob/main/google_app_scripts/tdg_inventory_management/sales_update_main_dao_offchain_ledger.gs) - Records sales revenue

---

##### Sheet: `offchain asset location`
**Purpose:** Tracks physical inventory locations and managers

| Column | Name | Type | Description |
|--------|------|------|-------------|
| A | Currency | String | Asset/currency type |
| B | Location | String | Physical location of asset |
| C | Amount Managed | Number | Quantity managed at this location |
| D | Unit Cost | Number | Cost per unit |
| E | Total Value | Number | Total value (Amount Managed × Unit Cost) |

**Used by:**
- [`web_app.gs`](https://github.com/TrueSightDAO/tokenomics/blob/main/google_app_scripts/tdg_inventory_management/web_app.gs) - API for inventory queries and management
- [`process_movement_telegram_logs.gs`](https://github.com/TrueSightDAO/tokenomics/blob/main/google_app_scripts/tdg_inventory_management/process_movement_telegram_logs.gs) - Updates location after movements

---

##### Sheet: `Contributors contact information`
**Purpose:** Master list of DAO contributors

**Sheet URL:** https://docs.google.com/spreadsheets/d/1GE7PUq-UT6x2rBN-Q2ksogbWpgyuh2SaxJyG_uEK6PU/edit#gid=1460794618

**Header Row:** 3

| Column | Name | Type | Description |
|--------|------|------|-------------|
| A | Name | String | Contributor's full name |
| B | TRUESIGHT Wallet Address (Solana mainnet) | String | Solana wallet address (note: updated to specify "mainnet") |
| C | Ethereum Wallet Address | String | Ethereum wallet address |
| D | Email | String | Email address |
| E | Address | String | Physical address |
| F | Phone / WhatsApp | String | Phone number |
| G | Discord ID | String | Discord username |
| H | Telegram Handle | String | Telegram handle |
| I | Twitter | String | Twitter handle |
| J | Projects  | String | Associated projects (note trailing space) |
| K | LinkedIn | String | LinkedIn profile |
| L | Facebook | String | Facebook profile |
| M | Github | String | GitHub username |
| N | Instagram | String | Instagram handle |
| O | Website | String | Personal website |
| P | Taxation ID | String | Tax ID |
| Q | WhatsApp Chat Log ID | String | WhatsApp log ID |
| R | Digital Signature | String | Public key (legacy location) |
| S | TikTok | String | TikTok handle (NEW - added 2025-12-26) |
| T | Is Store Manager | String | Store manager flag (NEW - added 2025-12-26) |
| U | Mailing Address | String | Postal / mailing address |
| V | Venmo | String | Venmo handle |
| W | Is Sentinel | String | **`TRUE`** / blank — marks a sentinel (AI agent) contributor. Referenced by the ledger's column T (`Is Sentinel`), which caches this flag at ingest. |
| X | Telegram ID | String | Numeric Telegram ID (distinct from the handle in column H) |
| Y | Notes | String | Free-text notes |
| Z | JIRA ID | String | **Atlassian `accountId`** of the contributor (e.g. `712020:eda65df9-72f8-46e0-85ba-ea2246463069`), the join key used to assign Jira tickets. **Added 2026-11-25.** One accountId per cell — the contributor *is* that Atlassian user (1:1); do not comma-separate a list (it breaks programmatic joins) — use a cell comment instead. **Never infer this from a display name:** display names bear no resemblance to this tab's `Name` column, so name search silently returns nothing. Live examples — `ewong` (Elizabeth Wong), `jerry9b` (Jerrie Huang), `陈超达` (Peter Da), `admin+sophia` (Sophia Truesight). Resolve by **email** at invite time and store the returned accountId. Blank = no Atlassian account: only **4 contributor** accounts existed at backfill time (all other Atlassian accounts in the tenant are integration bots, which must not be added here). |

**Used by:**
- [`grok_scoring_for_telegram_and_whatsapp_logs.gs`](https://github.com/TrueSightDAO/tokenomics/blob/main/google_app_scripts/tdg_grok_scoring/grok_scoring_for_telegram_and_whatsapp_logs.gs) - Validates contributors when scoring
- [`process_sales_telegram_logs.gs`](https://github.com/TrueSightDAO/tokenomics/blob/main/google_app_scripts/tdg_inventory_management/process_sales_telegram_logs.gs) - Validates sales reporters
- [`tdg_expenses_processing.gs`](https://github.com/TrueSightDAO/tokenomics/blob/main/google_app_scripts/tdg_asset_management/tdg_expenses_processing.gs) - Validates expense reporters
- All scripts - For contributor name validation

---

##### Sheet: `Contributors Digital Signatures`
**Purpose:** Active digital signatures for authentication

**Example (Python demo):** [`TrueSightDAO/dao_client` — `dapp_digital_signature_onboarding/`](https://github.com/TrueSightDAO/dao_client/tree/main/dapp_digital_signature_onboarding).

**Sheet URL:** https://docs.google.com/spreadsheets/d/1GE7PUq-UT6x2rBN-Q2ksogbWpgyuh2SaxJyG_uEK6PU/edit#gid=577022511

**Header Row:** 1

| Column | Name | Type | Description |
|--------|------|------|-------------|
| A | Contributor Name | String | Full name of contributor |
| B | Created \nTime Stamp | String | Format: "YYYY-MM-DD HH:MM:SS" (note: header contains line break) |
| C | Last Active \nTime Stamp | String | Format: "YYYYMMDD HH:MM:SS" (note: header contains line break) |
| D | Status | String | `ACTIVE`, `INACTIVE`, `VERIFYING` (email onboarding), etc. |
| E | Digital Signature | String | Public key for authentication (DApp base64 SPKI) |
| F | Contributor Email Address | String | Email address (used for email-based onboarding) |
| G | Verification Key | String | Random single-use key for browser email verification (DApp onboarding; blank for legacy rows) |
| H | Verification Key Consumed | String | Timestamp (`YYYY-MM-DD HH:MM:SS` UTC) when the `Verification Key` was first redeemed. Blank = unredeemed. Presence makes the row immutable to further `[EMAIL VERIFICATION EVENT]` submissions (same-key retries are idempotent; submissions from a different public key are rejected as replay attempts). |

**DApp email onboarding (2026-04):**

1. Contributor submits a signed `[EMAIL REGISTERED EVENT]` payload to Edgar (`POST /dao/submit_contribution`). After cryptographic verification succeeds, Edgar appends a **`VERIFYING`** row here (columns **E–G** populated) and triggers a Google Apps Script web app to email a link containing `em` + `vk` query parameters.
2. Contributor opens the link on the **same browser** that holds the private key and submits a signed `[EMAIL VERIFICATION EVENT]` payload referencing the **`Verification Key`**. Edgar then flips **D** from **`VERIFYING`** → **`ACTIVE`** when the key matches.

**Used by:**
- [`tdg_expenses_processing.gs`](https://github.com/TrueSightDAO/tokenomics/blob/main/google_app_scripts/tdg_asset_management/tdg_expenses_processing.gs) - Authenticates expense submitters via signature
- [`process_qr_code_generation_telegram_logs.gs`](https://github.com/TrueSightDAO/tokenomics/blob/main/google_app_scripts/tdg_inventory_management/process_qr_code_generation_telegram_logs.gs) - Authenticates QR generation requests
- [`register_member_digital_signatures_telegram.gs`](https://github.com/TrueSightDAO/tokenomics/blob/main/google_app_scripts/tdg_identity_management/register_member_digital_signatures_telegram.gs) - Registers new signatures from Telegram (`processDigitalSignatureEvents` web app)
- [`register_member_digital_signatures_email.gs`](https://github.com/TrueSightDAO/tokenomics/blob/main/google_app_scripts/tdg_identity_management/register_member_digital_signatures_email.gs) - Registers new signatures from Gmail
- [`edgar_send_email_verification.gs`](https://github.com/TrueSightDAO/tokenomics/blob/main/google_app_scripts/tdg_identity_management/edgar_send_email_verification.gs) - Web app invoked by **Edgar** to send DApp verification email (script `1m8IZ…`; deploy as admin sender)
- **Edgar (production contribution server)** — maintains `VERIFYING` / `ACTIVE` for the DApp `create_signature.html` flow (server code is not open source). Public operator reference: [`TrueSightDAO/dao_client` — `dapp_digital_signature_onboarding/`](https://github.com/TrueSightDAO/dao_client/tree/main/dapp_digital_signature_onboarding); GAS wiring notes: `email_verification_from_edgar.gs`.

---

##### Sheet: `Contributors voting weight`
**Purpose:** Tracks voting rights for DAO governance

**Sheet URL:** https://docs.google.com/spreadsheets/d/1GE7PUq-UT6x2rBN-Q2ksogbWpgyuh2SaxJyG_uEK6PU/edit#gid=950541536

**Header Row:** 4

| Column | Name | Type | Description |
|--------|------|------|-------------|
| A | Ownership Rank - Controlled | Number | Ownership ranking |
| B | Voting Weightage Rank | Number | Voting ranking |
| C | Contributors | String | Full name |
| D | Solana Wallet Address | String | Wallet address |
| E | Quadratic Voting Power | String | Quadratic voting percentage |
| F | Total TDG in registered wallet | String | TDG in wallet |
| G | Total TDG unissued | Number | Unissued TDG |
| H | Total TDG controlled (legacy) | Number | Legacy controlled TDG |
| I | Total TDG controlled | Number | Total controlled TDG |
| J | Total Percentage Controlled | String | Percentage controlled |
| K | Total Voting Power | String | Total voting percentage |
| L | Ranking | Number | Overall ranking |
| M | Quadratic Votes | Number | Quadratic vote count |
| N | Sold | Number | TDG sold |

**Used by:**
- [`web_app.gs`](https://github.com/TrueSightDAO/tokenomics/blob/main/google_app_scripts/tdg_inventory_management/web_app.gs) - API endpoint for querying voting rights and governance data

---

##### Sheet: `Ledger history`
**Purpose:** Complete historical record of all DAO member contributions and TDG token awards. This sheet serves as the authoritative source for contribution tracking, governance token distribution, and member reference/testimonial generation.

**Sheet URL:** https://docs.google.com/spreadsheets/d/1GE7PUq-UT6x2rBN-Q2ksogbWpgyuh2SaxJyG_uEK6PU/edit#gid=0

**Header Row:** 4

| Column | Name | Type | Description |
|--------|------|------|-------------|
| A | Contributor Name | String | DAO member name (matches Contributors contact information) |
| B | Project Name | String | Associated project or initiative |
| C | Contribution Made | String | Detailed description of contribution |
| D | Rubric classification | String | Classification category with TDG award formula |
| E | TDGs Provisioned | Number | Provisioned TDG amount (proposed award) |
| F | Status | String | Contribution status (e.g., "Successfully Completed / Full Provision Awarded") |
| G | TDGs Issued | Number | Actual TDG tokens issued to member |
| H | Status date | Date | Completion/status date (YYYYMMDD format) |
| I | Solana Transfer Hash | String | Blockchain transaction hash (if airdropped) |
| J | TDGs yet Air Dropped | Number | TDG tokens pending airdrop |
| K | Discord ID | String | Discord identifier for member |
| L | Within past 90 days | String | Recent 90-day activity indicator |
| M | Within past 90 days vesting | String | 90-day vesting status |
| N | Within past 180 days | String | Recent 180-day activity indicator |
| O | Within past 180 days vesting | Number | 180-day vesting amount |
| P | Scoring Hash Key | String | Durable dedup key — copied from the origin `Scored Chatlogs` column K at transfer time. Unlike column I (`Solana Transfer Hash`, overwritten by airdrop), this column is never overwritten, so the transfer GAS can make ledger appends idempotent. |

**Special Cells:**
- **Cell E1:** Contains `voting_rights_circulated` total (sum of all TDG tokens issued)
- **Cell B1:** "Total TDG tokens Issued" label
- **Row 2:** Description of the ledger's purpose and submission methods

**Key Features:**
- **Comprehensive History:** Records contributions from 2017 to present (10,000+ entries)
- **Merit-Based Recognition:** TDG awards based on contribution rubric classifications
- **Verifiable Record:** All contributions timestamped and categorized
- **Multi-Project Tracking:** Covers TrueSight DAO, Agroverse, MoonShot, FORK, and other initiatives
- **Reference Source:** Primary data source for generating member references and testimonials

**Used by:**
- [`grok_scoring_for_telegram_and_whatsapp_logs.gs`](https://github.com/TrueSightDAO/tokenomics/blob/main/google_app_scripts/tdg_grok_scoring/grok_scoring_for_telegram_and_whatsapp_logs.gs) - Scores contributions and prepares for ledger entry
- [`transfer_scored_contributions_to_main_ledger.gs`](https://github.com/TrueSightDAO/tokenomics/blob/main/google_app_scripts/tdg_grok_scoring/transfer_scored_contributions_to_main_ledger.gs) - Transfers scored contributions to this historical ledger
- [`fetch_contributions.py`](https://github.com/TrueSightDAO/tokenomics/blob/main/python_scripts/reference_and_testimonials/fetch_contributions.py) - Retrieves member contribution history for references and testimonials

---

##### Sheet: `off chain asset balance`
**Purpose:** Summary of offchain asset valuations

**Sheet URL:** https://docs.google.com/spreadsheets/d/1GE7PUq-UT6x2rBN-Q2ksogbWpgyuh2SaxJyG_uEK6PU/edit#gid=2083442561

**Header Row:** 4

| Column | Name | Type | Description |
|--------|------|------|-------------|
| A | Asset Type | String | Type of physical asset |
| B | Balance | Number | Quantity of asset |
| C | Unit Value | Number | Value per unit |
| D | Value (USD) | Number | Total USD value |

**Cell D1:** Total USD value of all offchain assets

**Used by:**
- [`web_app.gs`](https://github.com/TrueSightDAO/tokenomics/blob/main/google_app_scripts/tdg_inventory_management/web_app.gs) - API endpoint for asset valuation queries and dashboard metrics

---

##### Sheet: `Agroverse QR codes`
**Purpose:** Master list of all generated QR codes

**Sheet URL:** https://docs.google.com/spreadsheets/d/1GE7PUq-UT6x2rBN-Q2ksogbWpgyuh2SaxJyG_uEK6PU/edit#gid=472328231

**Header Row:** 1

| Column | Name | Type | Description |
|--------|------|------|-------------|
| A | qr_code | String | QR code identifier |
| B | landing_page | String | Landing page URL |
| C | ledger | String | Associated ledger URL |
| D | status | String | "ACTIVE", "SOLD", etc. |
| E | farm name | String | Name of farm |
| F | state | String | State/region |
| G | country | String | Country |
| H | Year | String | Year |
| I | Currency | String | Canonical inventory / **`Currency`** label; **must match** a row in tab **`Currencies` column A** (same workbook). The sheet often pulls this via **cross-sheet reference** / **`IMPORTRANGE`** so **I** displays the exact **`Currencies`!A** string (required for sales validation and ledger lookups—not arbitrary free text). |
| J | QR code creation date (YYYYMMDD) | String | Creation date |
| K | QR code location | String | Storage location URL |
| L | Owner Email | String | Owner email |
| M | Onboarding Email \nSent Date | String | Onboarding date (note: header contains line break) |
| N | Tree Planting Date\n(YYYYMMDD) | String | Planting date (note: header contains line break) |
| O | Latitude | String | GPS latitude |
| P | Longitude | String | GPS longitude |
| Q | Planting Video URL | String | Video URL |
| R | Tree Seedling Photo URL | String | Photo URL |
| S | Product Image | String | Product image URL |
| T | Price | Number | Price |
| U | Manager \nName | String | Manager / operator name for serialized labels; batch generation sets this from signed **Manager Name** (defaults to signer when omitted) |
| V | Ledger Name | String | Associated ledger name (NEW - added 2025-12-26) |
| W | Review Email \nSent Date | Date | Retailer review-follow-up workflow (owned by the go_to_market email-agent scripts). NOT the Sold Date — see AA. |
| X | Review Click Through Date | Date | Retailer review-follow-up workflow. NOT the tree notification — see AB. |
| Y | Review Submit Date | Date | Retailer review-follow-up workflow. |
| Z | Stripe Session ID | String | **PRIMARY link** to `Stripe Social Media Checkout ID` column C for this purchase. Multi-item-safe: one Stripe session → many QR codes, so the FK lives on the "many" side (each QR row). Written by `process_qr_code_updates.gs` on `[QR CODE UPDATE EVENT]` with a Stripe block. Preferred over legacy `Stripe Social Media Checkout ID` column P for lookups. |
| AA | Sold Date | Date | Stamped whenever **status** transitions to `SOLD` (moved to AA 2026-08-20 — previously documented as W, but live col W is the review workflow's "Review Email Sent Date"; grid max is 28 cols so AA=27 is safe). Written by `process_qr_code_updates.gs`'s New Status branch and by the sale-processing scripts (`process_sales_telegram_logs.gs` / its identical `Parse Telegram ChatLogs.gs` pair). Source of the chronological ordering for the tree-planting-link governor picker. |
| AB | Tree Planted Notification Sent Date | Date | Stamped by `process_tree_planting_link.gs` after emailing the QR owner that their tree has been planted (moved to AB 2026-08-20 — previously documented as X, but live col X is the review workflow's "Review Click Through Date"). Mirrors column M's onboarding-email pattern, kept as a separate column since it's a different email. |
| AC | Linked Plot ID | String | Plot-fallback link target (NEW - added 2026-09-20). Set by `process_tree_planting_link.gs` when a governor links a sold QR to a **plot** rather than an individual tree submission (see `SUNMINT_FARMER_SETTLEMENT_AND_BATCH_LINK_PLAN.md` §1.6 / PR6). Blank for the standard tree-level link. |
| AD | Tree Guardian Name | String | **The name printed on the "Certificate of Tree Guardianship" for this QR code** — i.e. the Tree Guardian (NEW - added 2026-11-17; **header renamed from `Recipient Name` on 2026-11-27** because "recipient" did not say what was received — a bag, a bar, or a tree). One role, not two: the same person before and after a tree is linked. Distinct from `Manager Name` (U, the supply-chain custodian), from `Owner Email` (L, an address rather than a name), and from the planter/submitter (`SunMint Tree Planting` "Submitted Name") — row 29 `2024PF_20250505_28` has guardian Kirsten Ritschel while that tree was submitted by Sophia Truesight. **Hand-written only - no automation may populate it.** Populate AD **only** from a source document that explicitly names the recipient (currently the printed SunMint "Certificate of Tree Guardianship"); never from `Owner Email`, a registry join, or a Stripe customer name. The one script that tried the email→name join (`python_scripts/agroverse_qr_code_generator/populate_recipient_name.py`) was **retired, not fixed**, on 2026-11-27 (#637): its `--commit` path calls `values().update()` over `AD1:AD<n>`, overwriting the **whole column wholesale**, and a single run replaced 14 certificate-backed names with 172 inferred ones (undone twice); it also contradicted the printed certificates (row 980 `Green Gulch Farm Zen Center` → "Milena - green gulch"; row 176 `Nora Haron` → "Nora - Kopi Bar & Bakery"), and one account email can hold several recipients (`ewong@gogreatop.com` → Elizabeth Wong, Gaia Lu, Aria Lu). Because no process writes it, values sit outside the automation and its audit trail and will not survive a regenerate-the-sheet run. **Known false claim — do not act on it:** the retired script's own notice says this column is written at issue time by `process_qr_code_updates.js` from a `[QR CODE UPDATE EVENT]` carrying a `Recipient Name:` line. That handler reads no `Recipient` label at all and never writes AD (it writes D, L, U, Z, AA), so such a submission is **silently discarded** — recording a name that then does not exist. Do not confuse AD with **AC `Linked Plot ID`**, a different field written by `process_tree_planting_link.gs`. First live values entered 2026-11-27 on two plain-`SOLD` rows (`2024_20261027_31` → Josh Scott, `2025_20261025_40` → Cheetarah), The column carries **one meaning at two lifecycle stages — not two meanings**: on `SOLD` rows the guardian is *designated* (named, tree not yet linked; naming legitimately happens at or after sale), and on `ASSIGNED_TO_TREE` rows the guardian is *confirmed* (a tree is linked — verified 16/16 `ASSIGNED_TO_TREE` codes appear in `SunMint Tree Planting` column `Linked QR Code`). Status (D) therefore tells you whether a name is **pending or final**, not what the column means. **No guardian-name field will be added to `[SALES EVENT]`** (governor decision 2026-11-27): a buyer may hold un-gifted QR codes for an extended period, so the recipient is often genuinely unknown at sale time and naming legitimately happens later, when the certificate is issued. Deferred naming is expected, not a gap - do not "fix" it by adding a sale-time buyer-name field. |

**Status enum (column D):** `SCHEDULED_FOR_MINTING`, `MINTED`, `WAREHOUSED`, `ON CONSIGNMENT`, `CACAO CIRCLE`, `LOST`, `SOLD`, `RESERVED`, `TREE_PLANTING_FUNDS_TRANSFERRED`, `EXPENSED`, `ASSIGNED_TO_TREE`, `GIFT`, `INVALIDATED` (validated in `process_qr_code_updates.gs`). `RESERVED` (added for the reservation feature) marks a bag whose sale is booked (cash leg) but not yet collected/delivered — set at `RESERVATION EVENT` and cleared to `SOLD` at `RESERVATION SETTLEMENT EVENT`. It is excluded from the `list=true` / `list_with_members=true` availability pickers (a held bag must not be re-sellable) and is terminal-until-collected: no auto-expiry, no reversal (see `RESERVATION_EVENT_SPEC.md` Ruled #4). `ASSIGNED_TO_TREE` is set by `process_tree_planting_link.gs` when a governor links a sold QR to a planted-tree submission (see `SUNMINT_TREE_QR_LINKING_PLAN.md`) — treated as "sold" everywhere `SOLD` is (landing-page tree count, `list=true`/`list_with_members=true` availability pickers) so it neither regresses the public count nor becomes re-sellable. `INVALIDATED` (added 2026-08-22) marks a QR row as permanently void — used for synthetic/test QR codes created for end-to-end testing (see `SUNMINT_TREE_QR_LINKING_PLAN.md` §10) once verification is complete, so test artifacts are clearly excluded from real sales/inventory reporting without being deleted from the audit trail. Excluded from every "available"/"sold" picker and count the same way a real void would be — treat it as a terminal, non-actionable state.

**Used by:**
- [`process_sales_telegram_logs.gs`](https://github.com/TrueSightDAO/tokenomics/blob/main/google_app_scripts/tdg_inventory_management/process_sales_telegram_logs.gs) - Validates QR codes during sales processing; stamps column W on sale
- [`web_app.gs`](https://github.com/TrueSightDAO/tokenomics/blob/main/google_app_scripts/tdg_inventory_management/web_app.gs) - API for QR code queries and management
- [`process_qr_code_generation_telegram_logs.gs`](https://github.com/TrueSightDAO/tokenomics/blob/main/google_app_scripts/tdg_inventory_management/process_qr_code_generation_telegram_logs.gs) - Creates and registers new QR codes
- [`process_qr_code_updates.gs`](https://github.com/TrueSightDAO/tokenomics/blob/main/google_app_scripts/agroverse_qr_codes/process_qr_code_updates.gs) - Writes column Z (Stripe Session ID) on `[QR CODE UPDATE EVENT]`; uses `QR Code Update` tracking tab (gid=408450426) for dedup — does **not** read/write column J of `Telegram Chat Logs`. Also stamps column W on `New Status: SOLD`.
- [`process_tree_planting_link.gs`](https://github.com/TrueSightDAO/tokenomics/blob/main/google_app_scripts/agroverse_qr_codes/process_tree_planting_link.gs) - Processes `[TREE PLANTING LINK EVENT]`: writes columns D/N/O/P/R/X on link, reads column C (ledger) to resolve the managed ledger for the fulfillment entry, column V (Ledger Name) is not used for resolution (column C's `truesight.me/sunmint/<name>` URL is — see `Shipment Ledger Listing` below)

---

##### Sheet: `Outstanding Airdrops`
**Purpose:** Tracks TDG tokens pending airdrop to contributors

**Sheet URL:** https://docs.google.com/spreadsheets/d/1GE7PUq-UT6x2rBN-Q2ksogbWpgyuh2SaxJyG_uEK6PU/edit#gid=1569170936

**Header Row:** 4

| Column | Name | Type | Description |
|--------|------|------|-------------|
| A | Contributor Name | String | Full name of contributor |
| B | TDG Amount | Number | Amount of TDG tokens to airdrop |
| C | Solana Wallet Address | String | Recipient wallet address |
| D | Status | String | Airdrop status |

**Used by:**
- Airdrop processing scripts

---

##### Sheet: `Recurring Transactions`
**Purpose:** Tracks recurring financial transactions for tokenization

**Sheet URL:** https://docs.google.com/spreadsheets/d/1GE7PUq-UT6x2rBN-Q2ksogbWpgyuh2SaxJyG_uEK6PU/edit#gid=33812003

**Header Row:** 4

| Column | Name | Type | Description |
|--------|------|------|-------------|
| A | Description | String | Transaction description |
| B | Source | String | Source of transaction |
| C | Transaction Type | String | Type of recurring transaction |
| D | Amount (USD) | Number | Transaction amount in USD |
| E | Billing Period | String | Billing frequency |
| F | Most Recent Tokenization Date | Date | Last tokenization date |
| G | Start Date | Date | Transaction start date |
| H | Edgar AWS \nBilling Automation \nSecurity Key Identifier | String | Security key for automation (note: header contains line breaks) |
| I | Automation Remarks | String | Automation notes |

**Used by:**
- Recurring tokenization scripts

---

##### Sheet: `offchain assets in transit`
**Purpose:** Tracks physical assets being shipped between locations

**Sheet URL:** https://docs.google.com/spreadsheets/d/1GE7PUq-UT6x2rBN-Q2ksogbWpgyuh2SaxJyG_uEK6PU/edit#gid=1888711771

**Header Row:** 1

| Column | Name | Type | Description |
|--------|------|------|-------------|
| A | Destination DAO member | String | Recipient member name |
| B | Origin Asset Name | String | Asset being shipped |
| C | Unit Value | Number | Value per unit |
| D | Destination Address | String | Shipping destination |
| E | Origin DAO member | String | Sender member name |
| F | Origin Address | String | Shipping origin |
| G | Recipient Tax ID | String | Tax ID of recipient |
| H | Phone Number | String | Contact phone number |
| I | *(empty)* | - | Reserved column |
| J | Courier Service | String | Shipping company |
| K | Tracking Number | String | Package tracking number |
| L | Expected Arrival Date\n(YYYYMMDD) | Date | Expected delivery date (note: header contains line break) |
| M | Destination Asset Name | String | Asset name at destination |
| N | Ledger Location | String | Ledger reference |
| O | Ledger Line Number | Number | Ledger row number |
| P | Status | String | Shipping status |
| Q | NF-e Chave | String | 44-digit Brazilian NF-e access key (*chave de acesso*) linking the register line to its fiscal invoice in `shipment_nfe`. Blank when the parcel has no NF-e. One NF-e may span multiple register lines (1:N). Stored as TEXT to preserve all 44 digits. |

**Used by:**
- Shipping and logistics tracking

---

##### Sheet: `Consignments`
**Purpose:** Tracks consignment inventory at retail locations

**Sheet URL:** https://docs.google.com/spreadsheets/d/1GE7PUq-UT6x2rBN-Q2ksogbWpgyuh2SaxJyG_uEK6PU/edit#gid=1401078120

**Header Row:** 1

| Column | Name | Type | Description |
|--------|------|------|-------------|
| A | Store Name | String | Retail store name |
| B | Status Date | Date | Last status update |
| C | Last Visit | Date | Last visit date |
| D | Units | Number | Units on consignment |
| E | Asset Type | String | Product type |
| F | Retail Price | Number | Retail price per unit |
| G | Settlement Price | Number | Settlement price per unit |
| H | Person In Charge | String | Store contact person |
| I | Job Title | String | Contact person's title |
| J | Email | String | Contact email |
| K | Physical Address | String | Store physical address |
| L | USPS Mailing Address | String | Mailing address |
| M | Phone | String | Contact phone |
| N | Remarks | String | Additional notes |

**Used by:**
- Consignment management

---

##### Sheet: `Contribution submission`
**Purpose:** Web form submissions for contributions

**Sheet URL:** https://docs.google.com/spreadsheets/d/1GE7PUq-UT6x2rBN-Q2ksogbWpgyuh2SaxJyG_uEK6PU/edit#gid=322675155

**Header Row:** 4

| Column | Name | Type | Description |
|--------|------|------|-------------|
| A | Timestamp | String | Submission timestamp |
| B | Contributor Name \nMember whom you observed made a valuable contribution to our DAO. | String | Contributor name (note: header contains line break and description) |
| C | Description of the Contribution\nMore details on the contribution made? Provide links to resources that were contributed if applicable. \n\nThis might include links to tweets, google docs or artwork that were uploaded | String | Contribution description (note: header contains line breaks and instructions) |
| D | What kind of contribution it is \nnumber on the left shows the amount of governance tokens it should be worth | String | Contribution category (note: header contains line break and instructions) |
| E | Email Address | String | Submitter email |
| F | Project Name\nWhich project did you observed received a contribution? | String | Associated project (note: header contains line break) |
| G | Governance tokens to be awarded\nThe amount should be informed by the amount associated with the category selected above | Number | TDG tokens to award (note: header contains line breaks and instructions) |
| H | *(empty)* | - | Reserved column |
| I | Notarizing Governor | String | Governor who notarized |
| J | Notarization Status | String | Notarization status |
| K | Ledger Line Number | Number | Reference to ledger |

**Used by:**
- Contribution submission web forms

---

##### Sheet: `Governors`
**Purpose:** Tracks DAO governors and their terms

**Sheet URL:** https://docs.google.com/spreadsheets/d/1GE7PUq-UT6x2rBN-Q2ksogbWpgyuh2SaxJyG_uEK6PU/edit#gid=842148543

**Header Row:** 7

| Column | Name | Type | Description |
|--------|------|------|-------------|
| A | End Period | String | Period end date |
| B | 20251229 | String | Specific date value |
| C | *(empty)* | - | Reserved column |
| D | Vernal Equinox | String | Seasonal marker |
| E | 20th March | String | Date value |

**Note:** This sheet appears to be a calendar/reference sheet with specific formatting.

---

##### Sheet: `Intiatives Scoring Rubric`
**Purpose:** Scoring rubric for contribution categories

**Sheet URL:** https://docs.google.com/spreadsheets/d/1GE7PUq-UT6x2rBN-Q2ksogbWpgyuh2SaxJyG_uEK6PU/edit#gid=129025382

**Header Row:** 4

| Column | Name | Type | Description |
|--------|------|------|-------------|
| A | Category of Contributions | String | Contribution category |
| B | Type of contribution | String | Contribution type |
| C | TDG Tokens Awarded | Number | TDG tokens for this category |
| D | *(empty)* | - | Reserved column |
| E | *(empty)* | - | Reserved column |
| F | States | String | Status values |

**Used by:**
- Scoring and tokenization scripts

---

##### Sheet: `TRUESIGHT token details`
**Purpose:** Master list of TRUESIGHT token wallets

**Sheet URL:** https://docs.google.com/spreadsheets/d/1GE7PUq-UT6x2rBN-Q2ksogbWpgyuh2SaxJyG_uEK6PU/edit#gid=257194538

**Header Row:** 1

| Column | Name | Type | Description |
|--------|------|------|-------------|
| A | Wallet Type | String | Type of wallet |
| B | Wallet Address | String | Wallet address |
| C | Managers | String | Wallet managers |
| D | Total TDG | Number | Total TDG in wallet |

**Used by:**
- Wallet management scripts

---

##### Sheet: `Agroverse Active Contributors`
**Purpose:** Tracks active contributors in Agroverse project

**Sheet URL:** https://docs.google.com/spreadsheets/d/1GE7PUq-UT6x2rBN-Q2ksogbWpgyuh2SaxJyG_uEK6PU/edit#gid=1053818602

**Header Row:** 1

| Column | Name | Type | Description |
|--------|------|------|-------------|
| A | Contributor Name | String | Contributor name |
| B | Total Contributions - past 90 days | Number | Contribution count |

**Used by:**
- Contributor activity tracking

---

##### Sheet: `States`
**Purpose:** Reference sheet for all status values and enums

**Sheet URL:** https://docs.google.com/spreadsheets/d/1GE7PUq-UT6x2rBN-Q2ksogbWpgyuh2SaxJyG_uEK6PU/edit#gid=1250222719

**Header Row:** 1

| Column | Name | Type | Description |
|--------|------|------|-------------|
| A | Initiative States | String | Initiative status values |
| B | *(empty)* | - | Reserved column |
| C | Proposal States | String | Proposal status values |
| D | *(empty)* | - | Reserved column |
| E | Betting Pool States | String | Betting pool status |
| F | Betting Direction | String | Betting direction values |
| G | *(empty)* | - | Reserved column |
| H | Contribution Submission States | String | Contribution submission status |
| I | *(empty)* | - | Reserved column |
| J | Scope | String | Scope values |
| K | Project Tokenization Status | String | Tokenization status |
| L | Project Activity Status | String | Activity status |
| M | *(empty)* | - | Reserved column |
| N | Currencies | String | Currency names |
| O | Price in USD | Number | Currency prices |
| P | *(empty)* | - | Reserved column |
| Q | Recurring Transaction Type | String | Transaction types |
| R | *(empty)* | - | Reserved column |
| S | Physica Asset Transition Status | String | Asset transition status (note: typo in header "Physica") |
| T | *(empty)* | - | Reserved column |
| U | QR code states | String | QR code status values (includes `TREE_PLANTING_FUNDS_TRANSFERRED`) |
| V | *(empty)* | - | Reserved column |
| W | Digital Signature Status | String | Signature status values |
| X | Inventory Type | String | **Allowed values (operator-defined):** `Cacao Bean`, `Cacao Nib`, `Cacao Mass`, `Packaging Material`, `Retail Ready`. Describes **what the line is** (commodity family / inputs). Canonical **dropdown source** for **`Currencies`!P**. |
| Y | Unit format | String | **Allowed values:** **`Bulk`**, **`Retail ready`** — **how the SKU is traded / packed**. Canonical **dropdown source** for **`Currencies`!Q**. Replaces legacy **`Sale Type`** column. |
| Z | Partner Type | String | **Allowed values:** **`Wholesale`**, **`Consignment`**, **`Operator`**, **`Supplier`**, **`Manufacturer`**. Describes the **commercial relationship** with an Agroverse partner. Canonical **dropdown source** for **`Agroverse Partners`!I**. Used by `partners-velocity.json` tooling to pick the right velocity field — **`Consignment`** partners report sales back via **`[SALES EVENT]`** (so `QR Code Sales` rows are accurate sell-through), **`Wholesale`** partners do not report individual sales (only **`Inventory Movement`** restock cadence is reliable). **`Operator` / `Supplier` / `Manufacturer`** are upstream / production roles, not retail stockists. |

**Used by:**
- All scripts for status validation
- **`Currencies`** tab — Data validation on **Inventory Type** / **Unit format** (cols **P** / **Q**) by referencing **`States`** cols **X** / **Y**
- **`Agroverse Partners`** tab — Data validation on **Partner Type** (col **I**) by referencing **`States`** col **Z**

---

##### Sheet: `Agroverse Partners`
**Purpose:** Maps DAO contributors (`Contributors contact information`) to one or more retail / partner identifiers used by `agroverse-inventory/partners-inventory.json` and downstream velocity tooling.

**Sheet URL:** https://docs.google.com/spreadsheets/d/1GE7PUq-UT6x2rBN-Q2ksogbWpgyuh2SaxJyG_uEK6PU/edit#gid=1983902109

**Header Row:** 1

| Column | Name | Type | Description |
|--------|------|------|-------------|
| A | partner_id | String | Slug-style identifier (e.g. `edge-and-node-house-of-web3`, `go-ask-alice`, `the-way-home-shop`). **Canonical key** for `agroverse-inventory/partners-inventory.json` and `partners-velocity.json`. |
| B | partner_name | String | Human-readable shop / partner name (e.g. `The Way Home Shop`). |
| C | partner_page_url | String | Public partner page URL (e.g. `https://agroverse.shop/partners/the-way-home-shop`). Used by `agroverse_shop/partners/index.html` and the cacao-journeys pages. |
| D | status | String | Lifecycle (e.g. `active`, `inactive`). Read by `read_partners_by_contributor` in `market_research/scripts/sync_agroverse_store_inventory.py` — `inactive` rows are filtered out. |
| E | contributor_contact_id | String | Name on `Contributors contact information` (column **A**) that maps this partner to a DAO contributor / store manager. **Join key** for matching `QR Code Sales`!P (`Sold by`) and `Inventory Movement`!I (`RECIPIENT NAME`) back to a partner_id. |
| F | location | String | Free-text locale (e.g. `Santa Cruz, California`, `Portland, Oregon`). Drives the `cacao-journeys/pacific-west-coast-path/` filter (matches `Washington` / `Oregon` / `California` / `Arizona`). |
| G | notes | String | Free-form operator notes (onboarding context, contact preferences, etc.). |
| H | last_synced_at | Datetime (ISO 8601) | Auto-updated by `sync_agroverse_store_inventory.py` when the inventory snapshot last ran for this partner. |
| I | partner_type | String | One of: **`Wholesale`**, **`Consignment`**, **`Operator`**, **`Supplier`**, **`Manufacturer`**. Validated against **`States`** column **Z**. Determines which velocity field downstream tooling should trust — see **`States`!Z** description and `partners-velocity.json` design in `agentic_ai_context/PARTNER_VELOCITY_PROPOSAL.md`. **Default for retail partners onboarded before 2026-04-27:** treat as `Consignment` (the wholesale-bought retail-pack path was added that date; zero `Wholesale`-type partners existed before). **Sheet header reads exactly `partner type`** (with a space) — code that reads it should match case-insensitively. |
| J | address | String (free‑form) | Partner’s physical ship‑to address as a single line (recommended pattern: `street1, city, STATE ZIP, country`). This is the canonical source for the Restock Recommender’s address lookups. The Shipping Planner API parses this into `{street1, city, state, zip, country}`. If omitted or unparsable, it falls back to the legacy `Partner addresses` sheet. |

**Used by:**
- [`market_research/scripts/sync_agroverse_store_inventory.py`](https://github.com/TrueSightDAO/go_to_market/blob/main/scripts/sync_agroverse_store_inventory.py) — `read_partners_by_contributor` for partner_id ↔ contributor_contact_id mapping; emits `agroverse-inventory/partners-inventory.json`.
- [`market_research/scripts/sync_partners_velocity.py`](https://github.com/TrueSightDAO/go_to_market/blob/main/scripts/sync_partners_velocity.py) — same join + `partner_type` to emit `agroverse-inventory/partners-velocity.json` weekly.
- [`dapp/restock_recommender.html`](https://github.com/TrueSightDAO/dapp/blob/main/restock_recommender.html) — populates the partner dropdown from `partners-velocity.json` (which carries `partner_type` from this sheet's column **I**).

---

##### Sheet: `Partner Check-ins`
**Purpose:** Signed audit trail of periodic check-ins with Agroverse retail partners. Each row is one `[PARTNER CHECK-IN EVENT]` submitted via the DApp (`partner_check_in.html`) or CLI (`dao_client check_in_partner`), verified by Edgar, and appended by the GAS scanner `processPartnerCheckInsFromTelegramChatLogs`.

**Sheet URL:** https://docs.google.com/spreadsheets/d/1GE7PUq-UT6x2rBN-Q2ksogbWpgyuh2SaxJyG_uEK6PU/edit

**Header Row:** 1

| Column | Name | Type | Description |
|--------|------|------|-------------|
| A | `Submitted At` | ISO 8601 datetime | When the scanner appended the row. |
| B | `Partner ID` | String | Slug from `Agroverse Partners`!A. |
| C | `Contributor Name` | String | From `Contributors contact information`!A. |
| D | `Check-in Date` | Date (`YYYY-MM-DD`) | When the check-in happened. |
| E | `Method` | String | Dropdown: `Text`, `WhatsApp`, `Instagram`, `Facebook Messenger`, `Phone`, `Email`, `In Person`, `Other`. Canonical source: `States`!AA on Main Ledger. |
| F | `Stock Status` | String | Dropdown: `Low`, `Out`, `OK`, `Unknown`. |
| G | `Restock Needed` | String | Dropdown: `Yes`, `No`, `Maybe`. |
| H | `Restock Quantity` | Number | Integer (nullable). Only meaningful when `Restock Needed = Yes`. |
| I | `Next Check-in Date` | Date (`YYYY-MM-DD`) | Operator's scheduled follow-up (nullable). |
| J | `Notes` | String | Free-form remark, capped at 2000 chars by scanner. |
| K | `Update ID` | String | `PCI_…` — dedup key. Unique per event (scanner-enforced). |
| L | `Digital Signature` | String | Public key (first 64 chars) of the signer. |
| M | `Submitted By` | String | Resolved contributor name from signature lookup. |
| N | `Restock SKU` | String | SKU slug the partner asked to restock (e.g. `8-ounce-organic-cacao-nibs`), drawn from `partners-velocity.json` items. `Other` if the partner asked for a SKU they don't currently carry — disambiguate in `Notes`. Only meaningful when `Restock Needed = Yes`. Nullable. |

**Used by:**
- [`dapp/partner_check_in.html`](https://github.com/TrueSightDAO/dapp/blob/main/partner_check_in.html) — reads history via Shipping Planner `?action=get_partner_check_ins`.
- [`tokenomics/google_app_scripts/tdg_shipping_planner/shipping_planner_api.gs`](https://github.com/TrueSightDAO/tokenomics/blob/main/google_app_scripts/tdg_shipping_planner/shipping_planner_api.gs) — `getPartnerCheckIns` and `listPartnersNeedingAttention` helpers.
- [`tokenomics/google_app_scripts/find_nearby_stores/process_partner_check_in_telegram_logs.gs`](https://github.com/TrueSightDAO/tokenomics/blob/main/google_app_scripts/find_nearby_stores/process_partner_check_in_telegram_logs.gs) — scanner that writes rows here.

---

##### Sheet: `Currencies`
**Purpose:** Master list of currencies and product metadata

**Sheet URL:** https://docs.google.com/spreadsheets/d/1GE7PUq-UT6x2rBN-Q2ksogbWpgyuh2SaxJyG_uEK6PU/edit#gid=1552160318

**Header Row:** 1

| Column | Name | Type | Description |
|--------|------|------|-------------|
| A | Currencies | String | Currency/product name |
| B | Price in USD | Number | Price per unit |
| C | Serializable | String | Whether product is serialized |
| D | Product Image | String | Product image URL |
| E | landing_page | String | Landing page URL |
| F | ledger | String | Associated ledger URL |
| G | farm name | String | Farm name |
| H | state | String | State/region |
| I | country | String | Country |
| J | Year | String | Year |
| K | Unit Weight (grams) | Number | Weight in grams |
| L | Unit Weight (ounces) | Number | Weight in ounces |
| M | SKU Product ID | String | SKU identifier |
| N | Raw Request Text | String | Plain-text dump of the original repackaging batch request (holder, all inputs with qty/unit/ext, all outputs with label/M/weight/unit-cost/line-total, totals). Populated by the `repackaging-currency-ingest` Apps Script when this Currency was created from a `[REPACKAGING BATCH EVENT]` submission. Configurable via script property `CURRENCIES_RAW_REQUEST_COLUMN` (default 14); set to `0` to disable. |
| O | Composition JSON | String | Raw GitHub URL for the per-batch composition file (`https://raw.githubusercontent.com/TrueSightDAO/agroverse-inventory/main/currency-compositions/{request_id}.json`). Every Currency row from the same batch shares the same URL — one composition file documents the whole batch of N outputs. Populated by the `repackaging-currency-ingest` Apps Script. Configurable via script property `CURRENCIES_COMPOSITION_JSON_URL_COLUMN` (default 15); set to `0` to disable. If configured to the same column as `CURRENCIES_RAW_REQUEST_COLUMN`, the URL write is skipped (raw text wins). |
| P | Inventory Type | String | **Allowed values (operator-defined):** `Cacao Bean`, `Cacao Nib`, `Cacao Mass`, `Packaging Material`, `Retail Ready`. Describes **what the line is** (commodity family / inputs). Dropdown sourced from **`States`** col **X**. |
| Q | Sale Type | String | **Allowed values:** `Bulk`, `Retail ready` — **how the SKU is traded / packed**. Dropdown sourced from **`States`** col **Y**. (Header still reads `Sale Type` on the Main Ledger; `States`!Y labels the concept `Unit format`.) |
| R | GTIN | String | Barcode / GTIN identifier for the SKU, when assigned. |
| S | HS Code | String | Harmonized System (HS) tariff heading for the SKU, e.g. `1801` (cocoa beans), `1803.1` (cocoa paste/mass), `1804` (cocoa butter, fat & oil), `1806.32` (chocolate bars), `2106.9` (other food preparations, e.g. cacao tea). Stored as **text** to preserve dotted subheadings. For Brazil-source lines the heading follows the NF-e's NCM (e.g. `NCM 1804.00.00` → HS `1804`). Use for customs/export docs. **Not** auto-populated by any ingest — set by hand / write. |
| U | Tree Charge | Number | **Tree infra charge** — the per-tree amount charged to a managed ledger when one of its QRs is linked to a tree (the "cost to infrastructure users", plan Q7v5; **distinct** from col **B `Price in USD`** = retail/AUM price, and from `SunMint Tree Planting` col **P `Cost of Tree`** = what the DAO pays the farmer). Keyed by the tree literals (`Cacao Tree To Be Planted` / `Cacao Tree Planted`). Read by `process_tree_planting_link.js` (`tplResolveTreeCharge_`) at link time, which books `-U` on the QR's own ledger + `+U` on main when the QR is **not** already on main; **fails CLOSED** if the cell is absent or unparseable. Introduced by `SUNMINT_FARMER_SETTLEMENT_AND_BATCH_LINK_PLAN.md` PR5.3a/b; booked for both tree-level and (PR6.2) plot-level links. |
| T | Source Documents | String | Provenance links for the SKU — the purchase/customs documents backing its cost. Either a single URL or a JSON array of URLs (e.g. purchase NF-e PDF, purchase agreement), using the same repo-URL style as col **O**. Sits **after** HS Code. **Not** auto-populated by any ingest today — populated by write (e.g. the `agroverse-ledger-manager` service account). Example — the Coopercabruca cacao-butter line (row 108) carries its purchase NF-e here. |
| V | FDA Product Code | String | **FDA product code** used for U.S. FDA Prior Notice / border crossing (e.g. `34BHN05`). Taken from the filed Prior Notice's article codes (e.g. Prior Notice `F26X30142399`, shipment AWB `047-3175-3223`). Enables customs/FDA paperwork to be reproducible from the ledger. **Not** auto-populated by any ingest — set by hand / write (now writable via the `[CURRENCY DEFINITION EVENT]` `- FDA Product Code:` field). |

**Used by:**
- Product and pricing management
- [`tdg_inventory_management/web_app.gs`](https://github.com/TrueSightDAO/tokenomics/blob/main/google_app_scripts/tdg_inventory_management/web_app.gs) — `getCurrenciesUnitCostMap_()` reads column A + column B to enrich AGL `Balance` rows with unit costs (the AGL sheets don't carry cost columns; the main `Currencies` tab is the authoritative catalog). Lookup tries the prefixed name (`[AGLn] <asset>`) first, then falls back to the bare `<asset>`.
- Column **T `Source Documents`** — per-SKU provenance links (e.g. purchase NF-e) for customs / cost audit. Read-only consumers may resolve these URLs; no ingest writes this column yet.
- [`agroverse-inventory/gas/repackaging-currency-ingest/Code.gs`](https://github.com/TrueSightDAO/agroverse-inventory/blob/main/gas/repackaging-currency-ingest/Code.gs) — `appendCurrencyRowsAndSort_()` appends one row per output (col A name, col B USD unit cost, col N raw request text, col O composition JSON URL), then sorts rows 2..last by col A ascending.

---

##### Sheet: `Contributor Staking`
**Purpose:** Tracks TDG staking by contributors

**Sheet URL:** https://docs.google.com/spreadsheets/d/1GE7PUq-UT6x2rBN-Q2ksogbWpgyuh2SaxJyG_uEK6PU/edit#gid=734074565

**Header Row:** 1

| Column | Name | Type | Description |
|--------|------|------|-------------|
| A | Contributor Name | String | Contributor name |
| B | Milestones achieved | String | Milestones completed |
| C | Status | String | Staking status |
| D | TDGs staked | Number | Amount of TDG staked |
| E | Status date | Date | Status update date |

**Used by:**
- Staking management

---

##### Sheet: `Recent Contributions - 180`
**Purpose:** Summary of contributions in the last 180 days

**Sheet URL:** https://docs.google.com/spreadsheets/d/1GE7PUq-UT6x2rBN-Q2ksogbWpgyuh2SaxJyG_uEK6PU/edit#gid=2001293596

**Header Row:** 6

**Note:** This appears to be a summary/report sheet with dynamic data.

---

##### Sheet: `Commodity Prices Exchange Rate`
**Purpose:** Tracks commodity prices and exchange rates

**Sheet URL:** https://docs.google.com/spreadsheets/d/1GE7PUq-UT6x2rBN-Q2ksogbWpgyuh2SaxJyG_uEK6PU/edit#gid=398142035

**Header Row:** 1

| Column | Name | Type | Description |
|--------|------|------|-------------|
| A | company symbol | String | Company/ticker symbol |
| B | company name | String | Company name |
| C | company page | String | Company page URL |
| D | close | Number | Closing price |
| E | high | Number | High price |
| F | low | Number | Low price |
| G | volume | Number | Trading volume |
| H | origin_pattern | String | Data source pattern |
| I | origin_url | String | Data source URL |
| J | createdAt | Date | Creation timestamp |
| K | updatedAt | Date | Update timestamp |
| L | pingedAt | Date | Last ping timestamp |

**Used by:**
- Price tracking and exchange rate calculations

---

##### Sheet: `Agroverse Price Components`
**Purpose:** Price component breakdown for Agroverse products

**Sheet URL:** https://docs.google.com/spreadsheets/d/1GE7PUq-UT6x2rBN-Q2ksogbWpgyuh2SaxJyG_uEK6PU/edit#gid=1311453882

**Header Row:** 1

| Column | Name | Type | Description |
|--------|------|------|-------------|
| A | Description | String | Price component description |
| B | Amount | Number | Component amount |

**Used by:**
- Pricing calculations

---

##### Sheet: `Agroverse Cacao Category Pricing`
**Purpose:** Pricing multipliers by cacao category

**Sheet URL:** https://docs.google.com/spreadsheets/d/1GE7PUq-UT6x2rBN-Q2ksogbWpgyuh2SaxJyG_uEK6PU/edit#gid=1760569208

**Header Row:** 1

| Column | Name | Type | Description |
|--------|------|------|-------------|
| A | Type | String | Cacao category type |
| B | Multiplier | Number | Price multiplier |

**Used by:**
- Category-based pricing

---

##### Sheet: `Agroverse Cacao Processing Cost`
**Purpose:** Tracks processing costs for cacao

**Sheet URL:** https://docs.google.com/spreadsheets/d/1GE7PUq-UT6x2rBN-Q2ksogbWpgyuh2SaxJyG_uEK6PU/edit#gid=603759787

**Header Row:** 1

| Column | Name | Type | Description |
|--------|------|------|-------------|
| A | Facility Name | String | Processing facility |
| B | Process name | String | Process type |
| C | Cost | Number | Processing cost |
| D | Currency | String | Cost currency |
| E | Status Date | Date | Status update date |
| F | Contact Information / Whats App | String | Contact details |
| G | Alibaba | String | Alibaba reference |
| H | CNPJ | String | Brazilian company tax ID (Cadastro Nacional da Pessoa Juridica), e.g. 53.508.643/0001-07 |
| I | Physical Address | String | Street address of the facility / supplier |

**Used by:**
- Cost tracking and pricing

---

##### Sheet: `Stripe Social Media Checkout ID`
**Purpose:** Tracks Stripe checkout sessions and orders

**Sheet URL:** https://docs.google.com/spreadsheets/d/1GE7PUq-UT6x2rBN-Q2ksogbWpgyuh2SaxJyG_uEK6PU/edit#gid=1787371190

**Header Row:** 1

| Column | Name | Type | Description |
|--------|------|------|-------------|
| A | Timestamp | String | Order timestamp |
| B | Customer Name | String | Customer name |
| C | Stripe Session ID | String | Stripe checkout session ID |
| D | Wix Order Number | String | Wix order number |
| E | Wix Order ID | String | Wix order ID |
| F | Items Purchased | String | Purchased items |
| G | Total Quantity | Number | Total item quantity |
| H | Amount | Number | Order amount |
| I | Currency | String | Order currency |
| J | Shipping Address | String | Shipping destination |
| K | Shipping Cost | Number | Shipping cost |
| L | Stripe Transaction Fee | Number | Stripe processing fee |
| M | Shipping Provider | String | Shipping carrier |
| N | Tracking Number | String | Package tracking number |
| O | Tracking Notification Sent | String | Email notification status ("Yes" when sent) |
| P | Ledger Routed | String | Ledger routing status |
| Q | Environment | String | Environment (production/development) |
| R | Invoice ID | String | Stripe invoice ID for subscription renewals (`in_xxx`) |
| S | Payment Intent ID | String | Stripe payment intent ID for subscription renewals (`pi_xxx`) |
| T | Payment Type | String | `one_time`, `subscription_renewal`, or blank (legacy) |

**Used by:**
- Stripe order processing and tracking
- DApp Sales Reporter and `agroverse_qr_codes` web app: list sessions with **P** empty, link **P** and refresh **N** from sale submissions via GAS

---

##### Sheet: `Shipment Ledger Listing`
**Purpose:** Master list of all shipments and their associated ledgers

**Sheet URL:** https://docs.google.com/spreadsheets/d/1GE7PUq-UT6x2rBN-Q2ksogbWpgyuh2SaxJyG_uEK6PU/edit#gid=483234653

**Header Row:** 1

| Column | Name | Type | Description |
|--------|------|------|-------------|
| A | Ledger ID | String | Short ledger identifier (e.g. AGL4, SEF1, PP1, TBM). The first row where Column A is empty marks the end of the active list — append new ledgers there. |
| B | Shipment Date | Date | Shipment date |
| C | Status | String | Shipment status |
| D | Description | String | Shipment description |
| E | Shipment Image | String | Image URL |
| F | Cargo Size | String | Cargo size |
| G | Cacao (kg) | Number | Cacao weight in kg |
| H | Transaction Type | String | Transaction type |
| I | Investment ROI | Number | Return on investment |
| J | Capital Injection | Number | Capital injection amount |
| K | Total Revenue | Number | Total revenue |
| L | Ledger URL | String | Ledger spreadsheet URL |
| M | Contract URL | String | Contract document URL |
| N | FDA Prior Notice | String | FDA notice URL |
| O | Invoice URL | String | Invoice document URL |
| P | Purchase Order URL | String | PO document URL |
| Q | Lab Report | String | Lab report URL |
| R | Video Reel | String | Video URL |
| S | TrueSight DAO URL | String | DAO page URL |
| T | Trees to be Planted | Number | Tree planting commitment |
| U | Google Maps URL | String | Location map URL |
| V | Latitude | String | GPS latitude |
| W | Longitude | String | GPS longitude |
| X | Is Cacao Shipment | String | Cacao shipment flag |
| Y | Serialized | String | Serialization status |
| Z | Created Date | Date | Creation date |
| AA | Updated Date | Date | Last update date |
| AB | Resolved URL | String | Resolved ledger URL |

**Used by:**
- Shipment and ledger management

---

##### Sheet: `Agroverse SKUs`
**Purpose:** Master list of product SKUs

**Sheet URL:** https://docs.google.com/spreadsheets/d/1GE7PUq-UT6x2rBN-Q2ksogbWpgyuh2SaxJyG_uEK6PU/edit#gid=98293503

**Header Row:** 1

| Column | Name | Type | Description |
|--------|------|------|-------------|
| A | Product ID | String | Product identifier |
| B | Product Name | String | Product name |
| C | Price (USD) | Number | Product price |
| D | Weight (oz) | Number | Product weight |
| E | Category | String | Product category |
| F | Shipment | String | Associated shipment |
| G | Farm | String | Source farm |
| H | Image Path | String | Product image URL |
| I | Store inventory | Number | Store inventory count |

**Used by:**
- Product and inventory management

---

##### Sheet: `Agroverse News Letter Subscribers`
**Purpose:** Newsletter subscriber list

**Sheet URL:** https://docs.google.com/spreadsheets/d/1GE7PUq-UT6x2rBN-Q2ksogbWpgyuh2SaxJyG_uEK6PU/edit#gid=1078776582

**Header Row:** 1

| Column | Name | Type | Description |
|--------|------|------|-------------|
| A | Email | String | Subscriber email |
| B | Status | String | Subscription status |
| C | Created Date | Date | Subscription date |
| D | Imported Date | Date | Import date |

**Used by:**
- Newsletter management

---

##### Sheet: `Performance Statistics`
**Purpose:** Performance metrics and statistics

**Sheet URL:** https://docs.google.com/spreadsheets/d/1GE7PUq-UT6x2rBN-Q2ksogbWpgyuh2SaxJyG_uEK6PU/edit#gid=560310588

**Header Row:** 1

| Column | Name | Type | Description |
|--------|------|------|-------------|
| A | 12/7/2025 | Date | Date column (format varies) |
| B | Description | String | Metric description |
| C | Exchange Rate / Value | Number | Metric value |
| D | Currency | String | Currency code |
| E | Updated Date | Date | Last update date |

**Used by:**
- Performance tracking

---

##### Sheet: `Monthly Statistics`
**Purpose:** Monthly sales and revenue statistics

**Sheet URL:** https://docs.google.com/spreadsheets/d/1GE7PUq-UT6x2rBN-Q2ksogbWpgyuh2SaxJyG_uEK6PU/edit#gid=1026348250

**Header Row:** 1

| Column | Name | Type | Description |
|--------|------|------|-------------|
| A | Year-Month | String | Year and month (YYYY-MM) |
| B | Monthly Sales Volume (USD) | Number | Monthly sales amount |
| C | Cumulative Sales Volume (USD) | Number | Cumulative sales total |
| D | Last Updated | Date | Last update timestamp |

**Used by:**
- Sales reporting and analytics

---

## 🔗 Managed AGL Ledgers (Dynamic)

### Structure: Individual Shipment/Contract Ledgers
**Source:** Fetched dynamically from Wix AgroverseShipments collection

**Naming Convention:** e.g., "AGL#1", "AGL#25", "Sacred Earth Farms", etc.

**Purpose:** Track inventory and transactions for specific shipments/contracts

---

### 📋 Active Managed Ledgers

> **Note:** This list is dynamically managed via Wix and may change. To get the current list, query the `AgroverseShipments` collection or run the schema validation script.

**Agroverse Ledgers:**
- **[AGL1](https://agroverse.shop/agl1)** - Agroverse Ledger #1
- **[AGL2](https://agroverse.shop/agl2)** - Agroverse Ledger #2
- **[AGL3](https://agroverse.shop/agl3)** - Agroverse Ledger #3
- **[AGL4](https://agroverse.shop/agl4)** - Agroverse Ledger #4
- **[AGL5](https://agroverse.shop/agl5)** - Agroverse Ledger #5
- **[AGL6](https://agroverse.shop/agl6)** - Agroverse Ledger #6
- **[AGL7](https://agroverse.shop/agl7)** - Agroverse Ledger #7
- **[AGL8](https://agroverse.shop/agl8)** - Agroverse Ledger #8
- **[AGL10](https://agroverse.shop/agl10)** - Agroverse Ledger #10
- **[AGL13](https://agroverse.shop/agl13)** - Agroverse Ledger #13
- **[AGL14](https://agroverse.shop/agl14)** - Agroverse Ledger #14

**Partner Program Ledgers:**
- **[SEF1](https://truesight.me/sunmint/sef1)** - Sacred Earth Farms
- **[PP1](https://truesight.me/sunmint/pp1)** - Partner Program

**How to Query Current Ledgers:**
```javascript
// In Google Apps Script
function getLedgerConfigsFromWix() {
  const response = UrlFetchApp.fetch(
    'https://www.wixapis.com/wix-data/v2/items/query?dataCollectionId=AgroverseShipments',
    { /* headers */ }
  );
  return JSON.parse(response.getContentText()).dataItems;
}
```

---

#### Sheet: `Transactions`
**Purpose:** All financial transactions for the specific ledger

| Column | Name | Type | Description |
|--------|------|------|-------------|
| A | Date | Date | Transaction date |
| B | Description | String | Transaction description |
| C | Entity | String | Person/organization involved |
| D | Amount | Number | Transaction amount |
| E | Type/Currency | String | Asset or currency type |
| F | Category | String | "Assets" or "Liability" |

**Used by:**
- `tdg_expenses_processing.gs`
- `sales_update_managed_agl_ledgers.gs`
- `process_movement_telegram_logs.gs`

---

#### Sheet: `Balance`
**Purpose:** Current balance/inventory status for ledger

| Column | Name | Type | Description |
|--------|------|------|-------------|
| A-G | *(varies)* | - | - |
| H | Manager Names | String | Inventory manager |
| I | Asset Quantity | Number | Current quantity |
| J | Asset Name | String | Name of asset |

**Row 6+:** Data starts at row 6

**Used by:**
- [`web_app.gs`](https://github.com/TrueSightDAO/tokenomics/blob/main/google_app_scripts/tdg_inventory_management/web_app.gs) - API for querying ledger balances
- [`sales_update_managed_agl_ledgers.gs`](https://github.com/TrueSightDAO/tokenomics/blob/main/google_app_scripts/tdg_inventory_management/sales_update_managed_agl_ledgers.gs) - Updates balance after sales
- [`process_movement_telegram_logs.gs`](https://github.com/TrueSightDAO/tokenomics/blob/main/google_app_scripts/tdg_inventory_management/process_movement_telegram_logs.gs) - Updates balance after movements

---

## 📋 Additional Reference Spreadsheets

### 3. Grok Scored Contributions Origin
**Spreadsheet ID:** `1Tbj7H5ur_egQLRugdXUaSIhEYIKp0vvVv2IZ7WTLCUo`

**URL:** https://docs.google.com/spreadsheets/d/1Tbj7H5ur_egQLRugdXUaSIhEYIKp0vvVv2IZ7WTLCUo/edit

**Purpose:** Origin spreadsheet for AI-scored contributions from Telegram and WhatsApp before transfer to main ledger

#### Sheets:

##### Sheet: `Scored Chatlogs`
**Purpose:** Grok AI scored contributions from chat logs

**Sheet URL:** https://docs.google.com/spreadsheets/d/1Tbj7H5ur_egQLRugdXUaSIhEYIKp0vvVv2IZ7WTLCUo/edit#gid=0

**Header Row:** 3

| Column | Name | Type | Description |
|--------|------|------|-------------|
| A | Contributor Name | String | Person who contributed |
| B | Project Name | String | Associated project (e.g., "telegram_chatlog") |
| C | Contribution Made | String | Full description of contribution |
| D | Rubric classification | String | Scoring category or "Unknown" |
| E | TDGs Provisioned | Number | Amount of TDG tokens provisioned |
| F | Status | String | Processing status |
| G | TDGs Issued | Number | Amount of TDG tokens issued |
| H | Status date | Date | Date processed (YYYYMMDD) |
| I | Existing Contributor | Boolean | TRUE/FALSE if contributor exists |
| J | Reporter Name | String | Person who reported this contribution |
| K | Scoring Hash Key | String | Unique hash for deduplication |
| L | Main Ledger Row Number | Number | Reference to main ledger |
| M | Reviewer Email | String | Email of reviewer (if any) |

**Cell A1:** Contains total TDG contributions to be tokenized  
**Cell E1:** Contains submissions left to score count

**Used by:**
- [`grok_scoring_for_telegram_and_whatsapp_logs.gs`](https://github.com/TrueSightDAO/tokenomics/blob/main/google_app_scripts/tdg_grok_scoring/grok_scoring_for_telegram_and_whatsapp_logs.gs) - AI scoring of chat contributions from Telegram/WhatsApp
- [`transfer_scored_contributions_to_main_ledger.gs`](https://github.com/TrueSightDAO/tokenomics/blob/main/google_app_scripts/tdg_grok_scoring/transfer_scored_contributions_to_main_ledger.gs) - Transfers approved scores to main ledger history

---

##### Other Sheets Available

**Additional Sheets in This Spreadsheet:**
- **Dashboard** - Overview and summary metrics
- **WhatsApp Chatlog status** - Status tracking for WhatsApp logs
- **To Be Airdropped** - Pending token distributions
- **Unregistered Contributors** - Contributors not yet registered
- **Registered Contributors** - Registered contributor list
- **States** - State/status tracking
- **Initiatives Scoring Rubric** - Scoring guidelines and rubric

---

### 4. Holistic wellness Hit List (Stores Nearby + pipeline)
**Spreadsheet ID:** `1eiqZr3LW-qEI6Hmy0Vrur_8flbRwxwA7jXVrbUnHbvc`

**URL:** https://docs.google.com/spreadsheets/d/1eiqZr3LW-qEI6Hmy0Vrur_8flbRwxwA7jXVrbUnHbvc/edit

**Purpose:** Physical-store outreach **Hit List** (primary tab **`Hit List`**). This entry documents the **field agent location** extension: contributors on the DApp log a lat/lng ping; automation may append **Research** rows via Google Places.

#### Sheet: `Recent Field Agent Location`

**Sheet URL:** https://docs.google.com/spreadsheets/d/1eiqZr3LW-qEI6Hmy0Vrur_8flbRwxwA7jXVrbUnHbvc/edit?gid=881847228#gid=881847228

**Header row (row 1):**

| Column | Name | Type | Description |
|--------|------|------|-------------|
| A | Logged At | DateTime | When GAS recorded the ping |
| B | Latitude | Number | Agent / device latitude |
| C | Longitude | Number | Agent / device longitude |
| D | Digital Signature | String | DApp public key (submitted with `save_location`) |
| E | Location ID | String | UUID for idempotency / logs |
| F | Status | String | `pending` (GAS) → `pulled` or `ignored because already pulled` (Python) |

**Written by:**

- **Google Apps Script — Stores Nearby** (`tokenomics/clasp_mirrors/1NpHrKJW8Q4suu6-f5gXQcbjHqUZtGOG-KcIf81M1GG8lDShm5-fLphD2/Code.js`): `doGet` with `save_location=true` + `digital_signature` on the same `GET` as the store search; returns JSON field `field_agent_location`.

**Read / updated by:**

- **`market_research/scripts/field_agent_location_places_pull.py`** — processes pending rows; Places Nearby + Hit List append; updates **Status**; appends automation rows to **DApp Remarks**.
- **GitHub Actions:** `market_research/.github/workflows/field_agent_location_places_pull.yml` (same secrets pattern as other Hit List jobs: `GOOGLE_CREDENTIALS_JSON`, `GOOGLE_MAPS_API_KEY`).

**DApp:** `dapp/stores_nearby.html` — `localStorage` throttle (~24h per key) and optional `?save_location=true` on the page URL for testing; see **`agentic_ai_context/DAPP_PAGE_CONVENTIONS.md` §14**.

---

### 5. Content Marketing Schedule (Instagram / Blog / LinkedIn / Newsletter)
**Spreadsheet ID:** `1ghZXeMqFq97Vl6yLKrtDmMQdQkd-4EN5yQs34NA_sBQ`

**URL:** https://docs.google.com/spreadsheets/d/1ghZXeMqFq97Vl6yLKrtDmMQdQkd-4EN5yQs34NA_sBQ/edit

**Title:** `20250924 - Instagram Content Marketing Schedule`

**Purpose:** The multi-channel **content marketing calendar** — one row per scheduled post/article, forward-planned to Jul 2027. It is the *demand* side of the content pipeline: it says what content should exist and when. The Media Archives Pipeline (`agentic_ai_context/MEDIA_ARCHIVE_PIPELINE.md`) is the *supply* side (what real media we hold); `agentic_ai_context/sops/GENERATED_MEDIA_SOP.md` governs generating derivatives from that supply.

**Custodian / service account:** **`agroverse_ledger_manager`** — key on the autopilot box at `/opt/truesight_autopilot/config/google/agroverse_ledger_manager_gdrive_key.json`. ⚠️ This SA is **not** in the `read_google_sheet` tool's `service_account_name` list (tool gap — see `agentic_ai_context/OPEN_FOLLOWUPS.md`); read it over `ssh_run` with the key path above, or via the box's venv + `googleapiclient`.

#### Tabs

| Tab | gid | Header? | Purpose |
|-----|-----|---------|---------|
| `Instagram Content Schedule` | 1682511679 | yes | Primary tab — 314 data rows, 14 cols (A–N) |
| `Agroverse Blog Content Schedule` | 1735486924 | yes | 16 data rows, 16 cols (Wix Draft IDs) |
| `TrueSight Blog Content Schedule` | 534758277 | yes | 2 data rows, 17 cols (adds Markdown Source) |
| `Linkedin Content Schedule` | 480257671 | **no (empty)** | Reserved — header not yet written |
| `Email Newsletter` | 1613728523 | **no (empty)** | Reserved — header not yet written |
| `Feedback on Content` | 497764730 | yes | 18 rows — community feedback on published content |
| `Hashtag suggestions` | 0 | yes | Hashtag database tab |
| `Sample target profiles` | 1457421718 | yes | Audience research |
| `Configuration` | 814523764 | yes (9 frozen rows) | Status vocabulary + companion URLs |

#### Sheet: `Instagram Content Schedule` — header row (row 1)

Frozen: 1 row, 2 cols.

| Col | Name | Type | Description |
|-----|------|------|-------------|
| A | `primary_key` | String | 8-hex content hash — the **stable row identity**; `sync_content_schedule.py` matches on this and never overwrites B |
| B | `status` | Enum | `PLANNED` → `CRAFTING` → `SCHEDULED` (per the `Configuration` tab) |
| C | `Week` | String | `Week 61` — monotonic counter, not ISO week |
| D | `Date Range` | String | `Nov 05-Nov 11, 2026` — display only |
| E | `Theme Focus` | String | Weekly umbrella theme (e.g. `Sustainable Cacao & Community`) |
| F | `Post Day` | String | **`YYYYMMDD`** — e.g. `20261110` (**not** a date type; sort/compare as string) |
| G | `Day of Week` | String | `Tuesday` — denormalised from F |
| H | `Post Type` | Enum | `Reel` (235) · `Carousel` (79) |
| I | `Theme` | Enum | `Behind-the-Scenes` · `Recipes & Rituals` · `Regenerative Farming` · `Cacao Education` · `Community Impact` |
| J | `Description` | String | Post brief — ⚠️ largely templated (112 unique of 314; top 3 templates repeat 51× each) |
| K | `Caption` | String | Draft caption (314/314 populated) |
| L | `Hashtags` | String | Space-separated tag block |
| M | `CTA` | String | Call to action |
| N | `Tool Suggestions` | String | **Pre-generation vocabulary** — uniformly `CapCut…; Canva…; Instagram Native for scheduling`. Predates `GENERATED_MEDIA_SOP.md`; does not yet name Seedance/Seedream |

**No media column exists.** Columns O+ are unused. This is the single largest structural gap between the calendar and MAP — see *Media linkage* below.

#### Sheet: `Agroverse Blog Content Schedule` — 16 cols

A `primary_key` · B `status` · C `Wix Draft ID` · D `Week` · E `Date Range` · F `Publish Date` · G `Day of Week` · H `Blog Title` · I `Theme` · J `Target Word Count` · K `SEO Keywords` · L `Content Outline` · M `Instagram Tie-In` · N `CTA` · O `Internal Links` · P `Tool Suggestions`

`Wix Draft ID` (col C) is the publish-side binding — the blog analogue of MAP's `yt_id`.

#### Sheet: `TrueSight Blog Content Schedule` — 17 cols

As above shifted by one (A `primary_key` · B `Wix Draft ID` · C `status` …) plus **Q `Markdown Source`** — the in-repo source path for the `truesight.me/blog` render.

#### Sheet: `Feedback on Content` — 4 cols

A `Feedback` · B `Status` · C `Time Submitted` · D `Submitter's Digital Siganture` *(sic — misspelling is in the real header; do not "fix" it without migrating rows)*

Note D is a **DApp public key**, not a free-text name — same signed-feedback pattern as other GAS endpoints.

#### `Configuration` tab — status vocabulary & companion URLs

| Key | Value |
|-----|-------|
| `Grok Context` | Grok conversation URL used to seed generation |
| `Automation` | `https://agroverse.shop/content-schedule/bot` |
| `Schedule` | `https://agroverse.shop/content-schedule/` |
| `Usage recommendations` | General `3 - 5` / Targeted `7 - 10` (hashtags per post) |
| `Instagram Reel Status` | `PLANNED` · `CRAFTING` · `SCHEDULED` |

#### Written by

- **`go_to_market/online_content/agroverse_shop/social_media/sync_content_schedule.py`** — one-way CSV → sheet sync. Source of record on the repo side: `online_content/agroverse_shop/social_media/agroverse_schedule_till_easter_cleaned.csv` (741 lines). Matches rows on `primary_key` and **preserves column B** so manual status edits survive a re-sync.
- Companion scripts in the same directory: `sync_hashtags.py`, `sync_feedback.py`, `schedule_post.py`, `process_feedback.py`, `content_creator.py`, `grok_content_generator.py`, `hybrid_content_workflow.py`, plus `voice_feedback_capture.gs` (Google Apps Script, voice feedback capture).
- The `sync_content_schedule.py` script expects `google_credentials.json` **in that directory**; the autopilot-side equivalent is the `agroverse_ledger_manager` key above. Do not confuse the two.

#### Media linkage — how the calendar should consume MAP (proposed, not yet built)

Per `agentic_ai_context/MEDIA_ARCHIVE_PIPELINE.md`: *"Distribution ≠ archive — Instagram/TikTok/shop-page posting are **consumers of the archive**, not the pipeline itself."* This spreadsheet **is** that consumer, but the seam is currently a human with `CapCut`/`Canva` (col N).

Proposed additive columns (O–T) so a row names its source media instead of describing an intention:

| Col | Name | Values |
|-----|------|--------|
| O | `media_ref` | MAP manifest item — `<entity-id>§<basename>` or manifest item `sha256` |
| P | `lane` | `A` / `B` / *(blank = real capture, no generation)* |
| Q | `derived_from` | sha256 of the source frame/photo (Lane A only) |
| R | `asset_class` | `photo` · `ai_edit` · `illustration` |
| S | `gate_result` | `PASS` / `WARN` / `FAIL` — output of `verify_newsletter_images.py` logic |
| T | `cost_usd` | Per-generation cost, so the calendar can show a monthly spend roll-up |

Constraint that makes this worth doing: **the calendar must not be able to schedule a Reel whose media does not exist.** With `media_ref` populated, a pre-flight check can fail a row rather than let it reach its publish date unbacked.

#### Supply reality check (as of 2026-11-10)

Verified against `farm_media_manifests`: **21 manifests, 1,107 items, but only 108 items carry a `preview_url` and 80 carry `s3_url` + `duration_s`** — i.e. only ~10% of the archive yields the hot-S3 preview frame that Lane A image-to-video needs as input. 18 of 21 manifests are legacy and also lack `entity_type` (noted as a known gap in `MEDIA_ARCHIVE_PIPELINE.md`). The three modern ones: `fazenda-clara-bahia` (58 items), `facility-black-king-warehouse` (40), `founderhaus` (10, `entity_type: partner`).

**Consequence:** generation is *not* the binding constraint on this calendar — **preview-frame coverage is**. 117 future rows (87 Reels + 30 Carousels) vs 108 usable preview frames is ~1:1 only by luck, and the frames are not distributed across the four future themes (`Recipes & Rituals` ×30, `Community Impact` ×29, `Regenerative Farming` ×29, `Cacao Education` ×29). Backfilling `preview_url` on the 18 legacy manifests is a higher-leverage task than adding any image/video model.

#### Cross-references

- `agentic_ai_context/MEDIA_ARCHIVE_PIPELINE.md` — MAP (supply; preview frames; manifests; `yt_id` binding)
- `agentic_ai_context/sops/GENERATED_MEDIA_SOP.md` — Lane A/B policy for Seedance/Seedream derivatives
- `agentic_ai_context/sops/AGROVERSE_NEWSLETTER_WORKFLOW.md` — the email channel's workflow
- `agentic_ai_context/conventions/EDITORIAL_TONE.md` — voice for cols K/L/M
- `go_to_market/online_content/agroverse_shop/social_media/README.md` — social-media tooling overview

---

## 🔍 Common Patterns & Constants

### Column Index Patterns (0-based)
```javascript
// Telegram Chat Logs
TELEGRAM_UPDATE_ID_COL = 0    // Column A
CHAT_ID_COL = 1               // Column B
CHAT_NAME_COL = 2             // Column C
TELEGRAM_MESSAGE_ID_COL = 3   // Column D
CONTRIBUTOR_NAME_COL = 4      // Column E
MESSAGE_COL = 6               // Column G
SALES_DATE_COL = 11           // Column L
HASH_KEY_COL = 13             // Column N
TELEGRAM_FILE_ID_COL = 14     // Column O
```

### Status Values
- **NEW** - Newly created, pending processing
- **PROCESSING** - Currently being processed
- **PROCESSED** - Successfully processed
- **ACCOUNTED** - Recorded in final ledger
- **IGNORED** - `QR Code Sales` column **J**: Telegram sale heuristics matched but no sale row was written (see column **R**); dedupes repeat processing
- **BLOCKED** - `QR Code Sales` column **J**: the tokenizer could not route the row to a ledger, so it was **not** booked; the cause is recorded in column **K**. Not retried automatically — see *Column J status lifecycle*
- **TOKENIZED** - `QR Code Sales` column **J**: the sales record was updated directly on the main ledger
- **DUPLICATE** / **UNAUTHORIZED** - `QR Code Sales` column **J**: out-of-band outcomes; listed on the **`States`** tab
- **ACTIVE** - Active/enabled (for signatures, QR codes)
- **INACTIVE** - Disabled/archived
- **COMPLETED** - Finished processing

### Ledger Types
1. **offchain** - Default main DAO ledger (5 columns)
2. **Managed AGL** - Individual shipment ledgers (6 columns)
3. **Balance sheets** - Inventory tracking for AGL ledgers

### Tree-Planting Ledger Literals

Tree-planting accounting uses **plain string literals** in the ledger `Currency` column
(`offchain transactions` col E) / `Type/Currency` column (managed AGL `Transactions` col E). A party's
balance on a literal is simply the sum of its `+`/`-` rows on that literal (the same per-currency
balance pattern used elsewhere in the ledger).

⚠️ **Correction 2026-09-20 (PR9):** this note previously said the literals are **"never** a row in the
`Currencies` tab." That is **not accurate for the two tree-charge literals** — `Cacao Tree To Be Planted`
(booked `+1` at sale) and its mirror `Cacao Tree Planted` **are** legitimate `Currencies` tab rows: they
carry the retail/AUM price in col B **and** the per-tree infra charge in the new col **U `Tree Charge`**
(plan Q7v5). The three **line-item** literals below (`Purchased - Not Planted`, `To Be Paid For`,
`Planted - Unassigned`) remain plain ledger strings with **no** `Currencies` row.
Introduced/tracked by `SUNMINT_FARMER_SETTLEMENT_AND_BATCH_LINK_PLAN.md`.

| Literal | Category | Meaning |
|---------|----------|---------|
| `Cacao Tree To Be Planted` | Liability (customer) | Existing — booked `+1` at sale time by `sales_update_managed_agl_ledgers.js`; discharged `-1` by `process_tree_planting_link.gs` at link time. |
| `Cacao Tree Purchased - Not Planted` | Asset | DAO paid a farmer for a tree not yet confirmed planted (prepaid). Consumed `-1` when a planting confirmation matches it. |
| `Cacao Tree - To Be Paid For` | Liability | A planting confirmed before payment was made (accrued obligation). **Always sits on the main ledger.** Discharged `-1` by `[FARMER PAYMENT EVENT]`. |
| `Cacao Tree Planted - Unassigned` | Asset (settled pool) | Confirmed tree with no QR claimed yet — the pool the link event draws from. |

**Where the pool unit is minted vs consumed.** `Cacao Tree Planted - Unassigned` is **created** by a reconciliation match (PR3, Path A), by a `[FARMER PAYMENT EVENT]` settlement of an uncommitted unit (PR4, Path B), and by a **`[PLOT FINANCING EVENT]` advance** (PR10b) — the DAO financing N trees up front (`-amount` cash + `+N Planted - Unassigned`, both on **main**). It is **consumed** `-1` when a `[TREE PLANTING LINK EVENT]` draws on it. A `[PLOT FINANCING EVENT]` additionally seeds the `SunMint Plots` col T `Farmer` registry (see the `Plot Financing` sheet section).

---

## 🔐 Access & Authentication

### Digital Signature Validation
- Primary authentication method
- Stored in: `Contributors Digital Signatures` sheet, Column E
- Status must be "ACTIVE" (Column D)
- Matched contributor from Column A

### Telegram Handle Validation
- Fallback authentication method
- Stored in: `Contributors contact information` sheet, Column H
- With or without "@" prefix

### Hash Key Deduplication
- Format: SHA-256 hash (16 characters)
- Input: `{messageId}-{contributorName}-{date}`
- Prevents duplicate processing

---

### Service Account → Sheet Access Matrix

**Last verified:** 2026-10-16 (via Drive `permissions.list` + Sheets `protectedRanges`).

DAOs service accounts (SAs) hold **Drive-level** roles on each workbook, and many tabs additionally
carry a **range-level protection** whose editor list is the *authoritative* per-tab allowlist. Two rules:

- **Drive `writer` ≠ tab write.** A protected range with an explicit editor list overrides the workbook
  role — an SA that is a workbook `writer` but *not* in that range's editor list **cannot** write the tab
  via API (`HTTP 400: protected cell`).
- **Protected range with an empty editor list** = **owner-only** (no SA writes; governors other than the
  owner also cannot write it via API).

#### Main Ledger — `1GE7PUq-UT6x2rBN-Q2ksogbWpgyuh2SaxJyG_uEK6PU`

Workbook-level SA grants:

| SA | Drive role |
|----|-----------|
| `cypher-defense@get-data-io.iam.gserviceaccount.com` | writer |
| `tokenomics-schema@get-data-io.iam.gserviceaccount.com` | writer |
| `agroverse-qr-code-manager@get-data-io.iam.gserviceaccount.com` | writer |
| `agroverse-market-research@get-data-io.iam.gserviceaccount.com` | writer |
| `agroverse-ledger-manager@get-data-io.iam.gserviceaccount.com` | writer |
| `sunmint-ledger-manager@get-data-io.iam.gserviceaccount.com` | writer |
| `sophia-truesight@get-data-io.iam.gserviceaccount.com` | writer |
| `edgar-dapp-listener@get-data-io.iam.gserviceaccount.com` | writer |
| `edgar-aws-billing-automation@get-data-io.iam.gserviceaccount.com` | writer |
| `tdg-scoring-peer-reviewer@get-data-io.iam.gserviceaccount.com` | reader |
| `butterfly-effect-club@get-data-io.iam.gserviceaccount.com` | reader |
| `onaya-bionpack@get-data-io.iam.gserviceaccount.com` | reader |

Per-tab protected ranges **with SA editors** (these SAs can write the tab):

| Tab | SA editors |
|-----|-----------|
| `Contributors contact information` | `tokenomics-schema`, `agroverse-market-research`, `edgar-dapp-listener`, `edgar-aws-billing-automation`, `agroverse-ledger-manager`, `agroverse-qr-code-manager`, `sophia-truesight`, `cypher-defense` |
| `Agroverse QR codes` | `tokenomics-schema`, `agroverse-market-research`, `edgar-dapp-listener`, `edgar-aws-billing-automation`, `agroverse-qr-code-manager`, `sophia-truesight`, `cypher-defense` |

Protected tabs with an **empty editor list** (owner-only — no SA writes): `Contributors voting weight`,
`Outstanding Airdrops`, `Contributors Digital Signatures`, `offchain asset location`,
`off chain asset balance`, `Recurring Transactions`, `Governors`, `Intiatives Scoring Rubric`,
`TRUESIGHT token details`, `Agroverse Active Contributors`, `States`, `Currencies`,
`Recent Contributions - 180`, `Stripe Social Media Checkout ID`, `Shipment Ledger Listing`,
`Agroverse SKUs`, `Agroverse News Letter Subscribers`, `Performance Statistics`,
`Monthly Statistics`, `offchain assets in transit`.

Unprotected tabs (any workbook `writer` can write): `Ledger history`, `offchain transactions`,
`Consignments`, `Contribution submission`, `DAO Partners`, `Contributor Staking`,
`Commodity Prices Exchange Rate`, `Agroverse Price Components`, `Agroverse Cacao Category Pricing`,
`Agroverse Cacao Processing Cost`, `Agroverse News Letter Emails`, `Sheet51`, `Partner Check-ins`,
`Subscription Fulfillment Queue`, `shipment_nfe`, `Governor Sync Log`.

> **Note:** the offchain substrate (`offchain transactions`) is unprotected, but the **`offchain asset location`** / **`off chain asset balance`** tabs it feeds are **owner-only protected array-formula views** — book to the substrate, never the views.

#### Telegram & Submissions — `1qbZZhf-_7xzmDTriaJVWj6OZshyQsFkdsAV8-pyzASQ`

Workbook-level SA grants:

| SA | Drive role |
|----|-----------|
| `agroverse-qr-code-manager@get-data-io.iam.gserviceaccount.com` | writer |
| `edgar-dapp-listener@get-data-io.iam.gserviceaccount.com` | writer |
| `agroverse-market-research@get-data-io.iam.gserviceaccount.com` | writer |
| `agroverse-ledger-manager@get-data-io.iam.gserviceaccount.com` | writer |
| `sunmint-ledger-manager@get-data-io.iam.gserviceaccount.com` | writer |

All 37 tabs are **unprotected** — any workbook `writer` SA can append. Representative tabs:
`Telegram Chat Logs`, `Inventory Movement`, `QR Code Sales`, `QR Code Generation`, `Asset Receipts`,
`Currency Creation`, `Currency Conversion`, `Repackaging Settlement`, `Scored Expense Submissions`,
`Warmup Sends`, `payouts`, `SunMint Tree Planting`, `SunMint Plots`, `Plot Financing`. (Full per-tab
list is in the sheet sections above.)

> **Maintenance:** regenerate this table with two calls —
> `drive.permissions().list(fileId=…)` (workbook roles) and
> `spreadsheets().get(fields='sheets(protectedRanges)')` (per-tab editor lists) — whenever an SA is
> added/removed. Do **not** hand-maintain it.

---

## 📝 Usage Notes

### When Adding New Scripts:
1. **Declare sheet constants** at the top of your script
2. **Use column constants** instead of hardcoded numbers
3. **Document new columns** in this SCHEMA.md
4. **Follow naming conventions** (e.g., `SHEET_NAME`, `SHEET_URL`, `COL`)

### When Modifying Schemas:
1. **Update this documentation** immediately
2. **Check all dependent scripts** (use search)
3. **Test with existing data** before deploying
4. **Maintain backward compatibility** when possible

### For Future Reference:
- Always reference this SCHEMA.md instead of asking about column structures
- Keep this file updated when adding/removing sheets
- Document special cells (like E1 for voting_rights_circulated)
- Note any calculated columns or formulas

---

## 🔄 Wix Data Collections

### Wix Account & Site Information
**Account ID:** `0e2cde5f-b353-468b-9f4e-36835fc60a0e`  
**Site IDs:**
- [TrueSight DAO](https://truesight.me): `d45a189f-d0cc-48de-95ee-30635a95385f`
- [Agroverse](https://agroverse.shop): *(varies by site)*

**API Base URL:** `https://www.wixapis.com/wix-data/v2`  
**API Documentation:** [Wix Data API Docs](https://dev.wix.com/docs/rest/api-reference/wix-data/wix-data)

---

### Collection: `AgroverseShipments`
**Purpose:** Tracks shipment contracts and their ledger URLs

**API Endpoint:** [`https://www.wixapis.com/wix-data/v2/items/query?dataCollectionId=AgroverseShipments`](https://www.wixapis.com/wix-data/v2/items/query?dataCollectionId=AgroverseShipments)

**Fields:**
- `title` - Ledger name (e.g., "AGL#25", "Sacred Earth Farms")
- `contract_url` - URL to ledger spreadsheet (may redirect)

**Used by:**
- `tdg_expenses_processing.gs` - `getLedgerConfigsFromSheet()` (reads from "Shipment Ledger Listing" Google Sheet instead of Wix API - updated 2025-01-XX)
- `process_movement_telegram_logs.gs` - `getLedgerConfigsFromWix()`
- `web_app.gs` - Multiple inventory functions
- `tdg_wix_dashboard.gs` - Dashboard updates

---

### Collection: `ExchangeRate`
**Purpose:** Stores financial metrics and exchange rates for TrueSight DAO dashboard

**API Endpoint:** [`https://www.wixapis.com/wix-data/v2/items/{dataItemId}?dataCollectionId=ExchangeRate`](https://www.wixapis.com/wix-data/v2/items/)

**Data Structure:**
```javascript
{
  "dataCollectionId": "ExchangeRate",
  "dataItem": {
    "data": {
      "_id": "{dataItemId}",
      "description": "{METRIC_NAME}",
      "exchangeRate": {value},
      "currency": "{CURRENCY_CODE}"
    }
  }
}
```

**Data Items:**

| Description | Data Item ID | Currency | Purpose |
|-------------|--------------|----------|---------|
| `USD_TREASURY_BALANCE` | `a0e7364c-716d-49f3-a795-647d2686a22b` | USD | Total DAO asset balance |
| `TDG_ISSUED` | `4088e994-2c06-42a8-a1cf-8cd77ee73203` | TDG | Total TDG tokens issued |
| `ASSET_PER_TDG_ISSUED` | `9b04879b-f06a-419a-9ad3-520ad60ea972` | USD | USD value per TDG token |
| `30_DAYS_SALES` | `956fdb46-bc8d-4c71-8e67-79813effbab3` | USD | Rolling 30-day sales total |
| `TDG_USDC_PRICE` | `8edde502-ac79-4e66-ab2d-8ebb99108665` | USDC | TDG to USDC exchange rate |

**Used by:**
- `tdg_wix_dashboard.gs` - Updates all metrics
- `buyback_sol_to_tdg.ts` - Reads buyback budget
- Market making scripts

---

### Collection: `Statistics`
**Purpose:** Tracks website statistics for Agroverse and TrueSight sites

**API Endpoint:** [`https://www.wixapis.com/wix-data/v2/items/{dataItemId}?dataCollectionId=Statistics`](https://www.wixapis.com/wix-data/v2/items/)

**Used by:**
- `agroverse_wix_site_updates.gs` - Updates site statistics

---

## 🔑 Wix Authentication

All Wix API requests require these headers:

```javascript
{
  'Content-Type': 'application/json',
  'Authorization': WIX_ACCESS_TOKEN,  // From credentials
  'wix-account-id': '0e2cde5f-b353-468b-9f4e-36835fc60a0e',
  'wix-site-id': 'd45a189f-d0cc-48de-95ee-30635a95385f'
}
```

**Common Operations:**
- GET: Read item - [`/wix-data/v2/items/{dataItemId}`](https://dev.wix.com/docs/rest/api-reference/wix-data/wix-data/items/get-data-item)
- POST: Query collection - [`/wix-data/v2/items/query`](https://dev.wix.com/docs/rest/api-reference/wix-data/wix-data/items/query-data-items)
- PUT: Update item - [`/wix-data/v2/items/{dataItemId}`](https://dev.wix.com/docs/rest/api-reference/wix-data/wix-data/items/update-data-item)
- POST: Trigger event - [`/events/v1/events`](https://dev.wix.com/docs/rest/api-reference/wix-events/wix-events/events/create-event)

---

**Maintained by:** TrueSight DAO Development Team  
**Questions?** Check the corresponding `.gs` files for implementation details
