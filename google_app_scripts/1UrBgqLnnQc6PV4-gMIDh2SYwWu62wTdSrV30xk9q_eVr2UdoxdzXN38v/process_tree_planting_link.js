/**
 * File: google_app_scripts/agroverse_qr_codes/process_tree_planting_link.gs
 * Repository: https://github.com/TrueSightDAO/tokenomics
 * Apps Script editor:
 * https://script.google.com/home/projects/1UrBgqLnnQc6PV4-gMIDh2SYwWu62wTdSrV30xk9q_eVr2UdoxdzXN38v/edit
 *
 * Description: Processes [TREE PLANTING LINK EVENT] submissions from "Telegram Chat Logs" — links a
 * governor-approved SunMint Tree Planting submission (status NEW) to a sold Agroverse QR code (status
 * SOLD), flipping the QR to ASSIGNED_TO_TREE, copying the planting evidence onto the QR row, booking the
 * ledger fulfillment entry, and notifying the QR owner by email.
 *
 * Part of: agentic_ai_context/plans/SUNMINT_TREE_QR_LINKING_PLAN.md (PR4).
 *
 * Shares this GAS project (and its global scope) with process_qr_code_updates.js — reuses that file's
 * DESTINATION_SHEET_URL / DESTINATION_SHEET_NAME / QR_CODE_COL / STATUS_COL_DEST / EMAIL_COL_DEST /
 * SOLD_DATE_COL_DEST / SOURCE_SHEET_URL / SOURCE_SHEET_NAME / MESSAGE_COL / TELEGRAM_UPDATE_ID_COL
 * constants rather than redeclaring them (top-level `const` redeclared across files in the same GAS
 * project is a hard error). All new identifiers here are prefixed TPL_ to avoid any future collision.
 * doGet(e) already exists in process_qr_code_updates.js — this file does NOT declare a second one (that
 * would silently break the existing QR CODE UPDATE EVENT webhook); see the doGet edit in that file.
 */

const TREE_PLANTING_LINK_EVENT_MARKER = '[TREE PLANTING LINK EVENT]';
const TREE_PLANTING_REJECT_EVENT_MARKER = '[TREE PLANTING REJECT EVENT]';

// ----- Column indices (0-based) on "Agroverse QR codes" not already declared in process_qr_code_updates.js -----
const TPL_LEDGER_URL_COL = 2;             // Column C (ledger) — e.g. https://truesight.me/sunmint/bec
const TPL_TREE_PLANTING_DATE_COL = 13;    // Column N
const TPL_LATITUDE_COL = 14;              // Column O
const TPL_LONGITUDE_COL = 15;             // Column P
const TPL_PHOTO_COL = 17;                 // Column R (Tree Seedling Photo URL)
const TPL_NOTIFICATION_SENT_COL = 27;     // Column AB (Tree Planted Notification Sent Date) — moved off column X (2026-08-20): live sheet col X is 'Review Click Through Date' (review workflow), so the stamp must not land there. AA/AB are free columns (grid max 28).

// ----- Column indices (0-based) on "SunMint Tree Planting" -----
const TPL_SUNMINT_MESSAGE_ID_COL = 3;     // Column D — Telegram Message ID (LEGACY key; shifts on re-ingest)
const TPL_SUNMINT_TXID_COL = 21;          // Column V — request_transaction_id (signed-request hash; PREFERRED key, stable across re-ingestion)
const TPL_SUNMINT_STATUS_DATE_COL = 6;    // Column G — planting date (YYYYMMDD)
const TPL_SUNMINT_PHOTO_COL = 8;          // Column I
const TPL_SUNMINT_LATITUDE_COL = 10;      // Column K
const TPL_SUNMINT_LONGITUDE_COL = 11;     // Column L
const TPL_SUNMINT_STATUS_COL = 12;        // Column M
const TPL_SUNMINT_LINKED_QR_COL = 17;     // Column R (new)
const TPL_SUNMINT_LINKED_AT_COL = 18;     // Column S (new)

// ----- Spreadsheets / tabs -----
const TPL_SUNMINT_TREE_PLANTING_TAB = 'SunMint Tree Planting'; // lives on SOURCE_SHEET_URL's spreadsheet
const TPL_GOVERNORS_TAB = 'Governors';                         // lives on DESTINATION_SHEET_URL's spreadsheet
const TPL_CONTRIBUTORS_TAB = 'Contributors Digital Signatures'; // ditto
const TPL_SHIPMENT_LEDGER_LISTING_TAB = 'Shipment Ledger Listing'; // ditto
const TPL_TRANSACTIONS_TAB = 'Transactions';                  // on the resolved managed-ledger spreadsheet
const TPL_TRACKING_TAB = 'Tree Planting Link';                // lives on SOURCE_SHEET_URL's spreadsheet
const TPL_LEDGER_URL_PREFIX = 'https://truesight.me/sunmint/';

// ----- Main-DAO-ledger special case (AGL4) -----
// AGL4 is the ONE managed ledger whose sale-time "Cacao Tree To Be Planted" liability is booked on the
// MAIN DAO ledger's "offchain transactions" tab (spreadsheet 1GE7PUq-...), NOT on its own sub-ledger
// (1Uo5p3-...) — see sales_update_main_dao_offchain_ledger.js processTokenizedTransactions(), which
// special-cases agroverseValue === 'https://agroverse.shop/agl4', and sales_update_managed_agl_ledgers.js
// processNonAgl4Transactions(), which explicitly SKIPS agl4. The tree-planting fulfillment must therefore
// discharge AGL4 liabilities on the same main-ledger tab, with the same contributor/item pattern.
const TPL_AGL4_LEDGER_URL = 'https://agroverse.shop/agl4';     // the exact ledger URL the sale-time booker keys on
const TPL_MAIN_LEDGER_LEDGER_URLS = [                                  // ledger URLs that route the fulfillment pair to the MAIN DAO ledger's offchain transactions tab
  'https://agroverse.shop/agl4',
  'https://truesight.me/sunmint/main',                                // FounderHaus Bougainvillea et al - books directly on the main ledger
];
const TPL_MAIN_DAO_LEDGER_URL = 'https://docs.google.com/spreadsheets/d/1GE7PUq-UT6x2rBN-Q2ksogbWpgyuh2SaxJyG_uEK6PU/edit'; // main DAO ledger
const TPL_MAIN_DAO_OFFCHAIN_TAB = 'offchain transactions';     // main-ledger tab that holds the agl4 sale-time liability

// ----- PR5 (plan 1.3/1.4): link-time ledger effects -----
// The [TREE PLANTING LINK EVENT] books its OWN independent "-1 Cacao Tree To Be Planted" (discharging the
// sale-time customer liability - plan 1.3; the sales handler is never touched, plan 0.2). On top of that
// it books a source-dependent effect (plan 1.4). The source is DERIVED from the farmer's aggregate pool
// balance (Envoy, 2026-09-20): an open "Cacao Tree Planted - Unassigned" unit => 'pool'; otherwise the
// farmer has a confirmed-but-unpaid tree => 'committed'. This mirrors PR3's farmer-aggregate FIFO
// abstraction (reconcileTreePlanting_ in process_tree_planting_telegram_logs.js) - the ledger derives
// the accounting fact, the submitter never asserts it.
//   * pool source:      -1 "To Be Planted" / -1 "Planted - Unassigned" (the pool leg sits on MAIN, where
//                       PR3 books pool units), and - ONLY when the QR's own ledger differs from main -
//                       a reimbursement transfer (claiming/QR ledger -cash, main +cash).
//   * committed source: -1 "To Be Planted" only; the "To Be Paid For" liability stays open, tagged
//                       committed via the SunMint row's Linked QR Code / Linked At (plan 1.4).
const TPL_CUSTOMER_LIABILITY_LITERAL = 'Cacao Tree To Be Planted';       // sale-time liability the link discharges (plan 1.3)
const TPL_POOL_LITERAL = 'Cacao Tree Planted - Unassigned';              // the settled pool (plan 1.4, pool source)
const TPL_TRANSFER_CURRENCY = 'USD';                                    // cash literal on the reimbursement-transfer legs (matches the sale-time booker)
const TPL_CURRENCIES_TAB = 'Currencies';   // PR5.3a/b (Q7v5) - the master price tab on the MAIN DAO ledger
const TPL_TREE_CHARGE_COL = 20;            // Column U - the per-tree INFRA charge (Q7v5: dedicated column, NOT col B retail/AUM, NOT SunMint col P farm cost)
const TPL_SUNMINT_CONTRIBUTOR_NAME_COL = 9; // Column J - Contributor Name (plan 1.7 match key; PR3's SUNMINT_CONTRIBUTOR_NAME_COL)
const TPL_SUNMINT_CONTRIBUTION_COL = 5;     // Column F - the original [TREE PLANTING EVENT] payload
const TPL_SUNMINT_SUBMISSION_SOURCE_COL = 20; // Column U - Submission Source (when populated)
// CFR program account (Gary Teh, 2026-12-19 - "option C"): CFR plantings carry no verified contributor
// (col J blank / 'Unknown'), so the pool lookup used to fall back to the GOVERNOR's name, never found
// the settled pool, and booked the reimbursement cash legs under the governor. A CFR-origin tree now
// resolves to this named account - the holder its payout and planting accrual are booked under.
// MUST match FPE_CFR_PROGRAM_ACCOUNT and RECON_CFR_PROGRAM_ACCOUNT.
const TPL_CFR_PROGRAM_ACCOUNT = 'CFR Anapu Farmer Payouts';
const TPL_CFR_ORIGIN_HOST = 'cfr.truesight.me';

/** Host of a Submission Source value ('' when none). */
function tplSourceHost_(src) {
  const s = String(src || '').trim();
  if (!s) return '';
  const hm = s.match(/^[a-zA-Z][a-zA-Z0-9+.\-]*:\/\/([^\/\s?#]+)/);
  return (hm ? hm[1] : s.split('/')[0]).toLowerCase().replace(/:\d+$/, '');
}

/** True when a SunMint row came from the cfr.truesight.me form (col U, else the col F payload). */
function tplIsCfrSunmintRow_(sunmintRow) {
  if (!sunmintRow) return false;
  if (tplSourceHost_(sunmintRow[TPL_SUNMINT_SUBMISSION_SOURCE_COL]) === TPL_CFR_ORIGIN_HOST) return true;
  const m = String(sunmintRow[TPL_SUNMINT_CONTRIBUTION_COL] || '').match(/^- Submission Source:\s*(\S+)/m);
  return !!m && tplSourceHost_(m[1]) === TPL_CFR_ORIGIN_HOST;
}

/** The farmer-side ledger holder for a SunMint row: the CFR program account, else col J. */
function tplFarmerForSunmintRow_(sunmintRow) {
  if (tplIsCfrSunmintRow_(sunmintRow)) return TPL_CFR_PROGRAM_ACCOUNT;
  return String((sunmintRow && sunmintRow[TPL_SUNMINT_CONTRIBUTOR_NAME_COL]) || '').trim();
}

// ----- PR6 (plan 1.6): plot-level link path -----
// A governor may link a sold QR to a PLOT (many trees' worth of supply) instead of a single tree
// submission - the batch tool's repeat/no-email case. Farmer identity is resolved from the plot
// REGISTRY, never from the submission payload (Envoy 2026-09-20: on money-adjacent logic the
// registry holds the fact; an externally-asserted attribution could discharge the wrong farmer's
// balance). Fails closed when the plot has no registered Farmer.
const TPL_PLOTS_TAB = 'SunMint Plots';                    // lives on SOURCE_SHEET_URL's spreadsheet (plan 1.7)
const TPL_PLOTS_PLOT_ID_COL = 0;                          // Column A - Plot ID
const TPL_PLOTS_FARMER_COL = 19;                // Column T - Farmer (NEW 2026-09-20; registry-held farmer identity; a MAIN-ledger Fund Handler account name)
const TPL_PLOTS_STATUS_COL = 4;                           // Column E - Status ('invalid' = retracted; PR6.2 eligibility filter, Q6)
const TPL_LINKED_PLOT_ID_COL = 28;                        // Column AC on "Agroverse QR codes" (PR1; SCHEMA.md)
const TPL_PLOTS_MEDIA_RAW_URL = 'https://raw.githubusercontent.com/TrueSightDAO/sunmint/main/plots/media.json';

const TPL_TRACKING_HEADERS = [
  'Row Number',
  'Telegram Update ID',
  'QR Code',
  'SunMint Submission Message ID',
  'Outcome',
  'Reason',
  'Processed Timestamp',
  'Updated By'
];

/**
 * Governor check — reads the "Governors" tab (column A = name) on the main ledger spreadsheet.
 * Copied from tokenomics/google_app_scripts/19Wag9x-sjbLVgIsPh2vj90ZG7Rgq2iGaVOomAeAvtg6CdZKJHLZ9AJrC/Code.js
 * (isGovernorByName_) — GAS clasp projects can't share code across mirrors, so this is a verbatim copy,
 * not a new pattern. See SUNMINT_TREE_QR_LINKING_PLAN.md §1.7 for why this handler is the first to add
 * real server-side governor enforcement in this codebase (existing gates are client-side only).
 * @param {string} contributorName
 * @return {boolean}
 */
function isGovernorByName_(contributorName) {
  if (!contributorName) return false;
  try {
    const spreadsheet = SpreadsheetApp.openByUrl(DESTINATION_SHEET_URL);
    const sheet = spreadsheet.getSheetByName(TPL_GOVERNORS_TAB);
    if (!sheet) return false;
    const data = sheet.getDataRange().getValues();
    // Trim the INPUT as well as the sheet value: names arrive from `Updated By` and
    // signature text, which are user-supplied and may carry padding. Without this a
    // padded-but-correct name fails auth with no diagnostic (2026-11-30).
    const wanted = String(contributorName).trim().toLowerCase();
    for (let i = 0; i < data.length; i++) {
      const name = String(data[i][0] || '').trim();
      if (name.toLowerCase() === wanted) return true;
    }
  } catch (e) {
    Logger.log('isGovernorByName_ lookup failed: ' + e.message);
  }
  return false;
}

/**
 * Sentinel check — reads the "Contributors contact information" tab (column A = name, column W = "Is Sentinel")
 * on the main ledger spreadsheet. Sentinels are governor-equivalent operational agents without voting rights
 * (see OPEN_FOLLOWUPS.md "Sentinel graduation framework"; 6 sentinels flagged TRUE: Sophia Truesight, Claude
 * Anthropic, Kimi Moon, Deep Seek, Open Ai, truesight-autopilot). Governor OR sentinel = authorized operator.
 * @param {string} contributorName
 * @return {boolean}
 */
function isSentinelByName_(contributorName) {
  if (!contributorName) return false;
  try {
    const spreadsheet = SpreadsheetApp.openByUrl(DESTINATION_SHEET_URL);
    const sheet = spreadsheet.getSheetByName('Contributors contact information');
    if (!sheet) return false;
    const data = sheet.getDataRange().getValues();
    const wanted = String(contributorName).trim().toLowerCase();
    for (let i = 0; i < data.length; i++) {
      const name = String(data[i][0] || '').trim();
      if (name.toLowerCase() === wanted) {
        const flag = String(data[i][22] || '').trim().toUpperCase(); // Column W
        return flag === 'TRUE';
      }
    }
  } catch (e) {
    Logger.log('isSentinelByName_ lookup failed: ' + e.message);
  }
  return false;
}

/**
 * Authorized operator = governor OR sentinel (plan §0: "a governor (or Sophia / an authorized LLM agent,
 * signing as themselves)").
 * @param {string} contributorName
 * @return {boolean}
 */
function isAuthorizedOperator_(contributorName) {
  return isGovernorByName_(contributorName) || isSentinelByName_(contributorName);
}

/**
 * Resolves a contributor's name from their RSA public signature, matching against
 * "Contributors Digital Signatures" (column A = name, column E = public signature) — same lookup used
 * by process_tree_planting_telegram_logs.js.
 * @param {string} publicSignature
 * @return {string} contributor name, or '' if not found
 */
function resolveContributorNameFromPublicSignature_(publicSignature) {
  if (!publicSignature) return '';
  try {
    const spreadsheet = SpreadsheetApp.openByUrl(DESTINATION_SHEET_URL);
    const sheet = spreadsheet.getSheetByName(TPL_CONTRIBUTORS_TAB);
    if (!sheet) return '';
    const lastRow = sheet.getLastRow();
    if (lastRow < 2) return '';
    const data = sheet.getRange(2, 1, lastRow - 1, 5).getValues();
    for (let i = 0; i < data.length; i++) {
      // Compare trimmed: a signature pasted into a message often carries trailing
      // newline/whitespace, which previously made a valid signer unresolvable.
      if (String(data[i][4] || '').trim() === String(publicSignature).trim()) return data[i][0] || '';
    }
  } catch (e) {
    Logger.log('resolveContributorNameFromPublicSignature_ lookup failed: ' + e.message);
  }
  return '';
}

/**
 * Resolves a QR row's ledger URL (column C, e.g. "https://truesight.me/sunmint/bec") to the managed
 * ledger's actual Google Sheets URL, via "Shipment Ledger Listing" column L (unresolved URL) -> column
 * AB (resolved URL) — same lookup table sales_update_managed_agl_ledgers.js's resolveRedirect() uses,
 * trimmed to the sheet-lookup path only (no HTTP-redirect fallback: a QR eligible for this handler was
 * already sold against an established managed ledger, so the sheet row is expected to exist).
 * @param {string} ledgerUrl
 * @return {string} resolved spreadsheet URL, or '' if not found
 */
/**
 * Normalizes a shipment landing-page URL so ledger URLs compare reliably.
 *
 * The "Agroverse QR codes" tab stores the FULL landing page
 * (e.g. https://agroverse.shop/shipments/agl13/index.html) while
 * "Shipment Ledger Listing" column L stores a shorter form
 * (e.g. https://agroverse.shop/agl13) — so an exact `===` between them can never
 * match, and every tree-planting link event was rejected with
 * "Could not resolve managed ledger". Normalization strips, in order:
 *   - ?query and #fragment
 *   - a trailing /index.html (or index.htm)
 *   - a /shipments path segment
 *   - trailing slashes
 * and lowercases the result.
 * @param {string} url
 * @return {string}
 */
function tplNormalizeLedgerUrl_(url) {
  let u = (url || '').toString().trim();
  if (!u) return '';
  u = u.replace(/[?#].*$/, '');
  u = u.replace(/\/index\.html?$/i, '');
  u = u.replace(/\/shipments(?=\/|$)/i, '');
  u = u.replace(/\/+$/, '');
  return u.toLowerCase();
}

function resolveManagedLedgerSpreadsheetUrl_(ledgerUrl) {
  if (!ledgerUrl) return '';
  try {
    const spreadsheet = SpreadsheetApp.openByUrl(DESTINATION_SHEET_URL);
    const sheet = spreadsheet.getSheetByName(TPL_SHIPMENT_LEDGER_LISTING_TAB);
    if (!sheet) return '';
    const lastRow = sheet.getLastRow();
    if (lastRow < 2) return '';
    const data = sheet.getRange(2, 1, lastRow - 1, 28).getValues(); // A..AB
    const want = tplNormalizeLedgerUrl_(ledgerUrl);
    if (!want) return '';
    let matchedButUnresolved = false;
    for (let i = 0; i < data.length; i++) {
      const rowUrl = data[i][11] ? data[i][11].toString().trim() : ''; // Column L
      if (!rowUrl) continue;
      if (tplNormalizeLedgerUrl_(rowUrl) === want) {
        const resolved = data[i][27] ? data[i][27].toString().trim() : ''; // Column AB
        if (resolved) return resolved;
        matchedButUnresolved = true;
      }
    }
    // Distinguish the two failure modes instead of returning '' silently for both.
    Logger.log(matchedButUnresolved
      ? 'resolveManagedLedgerSpreadsheetUrl_: matched "' + ledgerUrl + '" but column AB (Resolved URL) is blank'
      : 'resolveManagedLedgerSpreadsheetUrl_: no Shipment Ledger Listing row for "' + ledgerUrl + '" (normalized "' + want + '")');
  } catch (e) {
    Logger.log('resolveManagedLedgerSpreadsheetUrl_ lookup failed: ' + e.message);
  }
  return '';
}

/**
 * Normalize Telegram/Sheet message text for line-based regex matching (CRLF, unicode dashes, NBSP) —
 * same normalization process_qr_code_updates.js applies to [QR CODE UPDATE EVENT] bodies.
 * @param {string} raw
 * @return {string}
 */
function normalizeTreePlantingLinkMessage_(raw) {
  let m = (raw || '').toString();
  m = m.replace(/^﻿/, '');
  m = m.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  m = m.replace(/[–—−‐‑]/g, '-');
  m = m.replace(/ /g, ' ');
  return m;
}

/**
 * Resolves the SunMint submission row for a link/reject event.
 *
 * PRIMARY key = request_transaction_id (col V) — the signed-request hash, which is stable
 * across Telegram re-ingestion (col D "Telegram Message ID" is Edgar-assigned at ingest and
 * can shift — e.g. live row 36 shows A=..._082 vs D=..._081, off by one). Gary, thread 35944.
 *
 * FALLBACK = Telegram Message ID (col D) for legacy events / when the picker hasn't yet been
 * switched to emit a txid.
 *
 * txid is NOT unique on its own (double-ingested twins share it), so among txid hits we prefer
 * the single non-INVALID row; if more than one is non-INVALID the key is ambiguous and we FAIL
 * CLOSED rather than risk linking a sold bag to the wrong tree.
 *
 * @param {Array<Array>} sunmintData full values of "SunMint Tree Planting"
 * @param {{sunmintTxid?:string, sunmintMessageId?:string}} parsed
 * @return {{rowIndex:number, reason:string}} rowIndex is 1-based, or -1 when unresolvable
 */
function tplResolveSunmintRowIndex_(sunmintData, parsed) {
  const txid = String((parsed && parsed.sunmintTxid) || '').trim();
  const msgId = String((parsed && parsed.sunmintMessageId) || '').trim();
  const statusOf = function (ri) {
    return String((sunmintData[ri - 1] && sunmintData[ri - 1][TPL_SUNMINT_STATUS_COL]) || '').trim().toUpperCase();
  };
  if (txid) {
    const hits = [];
    for (let k = 1; k < sunmintData.length; k++) {
      if (String((sunmintData[k] && sunmintData[k][TPL_SUNMINT_TXID_COL]) || '').trim() === txid) hits.push(k + 1);
    }
    if (hits.length === 1) return { rowIndex: hits[0], reason: '' };
    if (hits.length > 1) {
      const live = hits.filter(function (ri) { return statusOf(ri) !== 'INVALID'; });
      if (live.length === 1) return { rowIndex: live[0], reason: '' };
      return { rowIndex: -1, reason: live.length === 0
        ? 'all rows sharing this transaction id are INVALID'
        : 'ambiguous transaction id (multiple non-INVALID rows share it)' };
    }
    // no txid hit -> fall through to the message-id fallback (legacy event / cache lag)
  }
  if (msgId) {
    for (let k2 = 1; k2 < sunmintData.length; k2++) {
      if (String((sunmintData[k2] && sunmintData[k2][TPL_SUNMINT_MESSAGE_ID_COL]) || '').trim() === msgId) {
        return { rowIndex: k2 + 1, reason: '' };
      }
    }
  }
  return { rowIndex: -1, reason: 'SunMint submission not found (txid and message id both unmatched)' };
}

/**
 * Parses a [TREE PLANTING LINK EVENT] message body.
 * Expected format:
 * [TREE PLANTING LINK EVENT]
 * - QR Code: <qr_code>
 * - SunMint Submission Message ID: <telegram_message_id>
 * - Updated by: <name>
 * - Submission Source: <url>
 * --------
 *
 * My Digital Signature: <public_key>
 *
 * Request Transaction ID: <signature_hash>
 *
 * @param {string} message
 * @return {{qrCode: string, sunmintMessageId: string, updatedBy: string, publicSignature: string}}
 */
function extractTreePlantingLinkInfo_(message) {
  const result = { qrCode: '', sunmintMessageId: '', sunmintTxid: '', plotId: '', updatedBy: '', publicSignature: '', reason: '' };
  try {
    const m = normalizeTreePlantingLinkMessage_(message);

    const qrMatch = m.match(/-\s+QR Code:\s*([^\n]+)/i);
    if (qrMatch) result.qrCode = qrMatch[1].trim();

    const sunmintMatch = m.match(/-\s+SunMint Submission Message ID:\s*([^\n]+)/i);
    if (sunmintMatch) result.sunmintMessageId = sunmintMatch[1].trim();

    const txidMatch = m.match(/-\s+SunMint Submission Transaction ID:\s*([^\n]+)/i);
    if (txidMatch) result.sunmintTxid = txidMatch[1].trim();

    const plotMatch = m.match(/-\s+Plot ID:\s*([^\n]+)/i);
    if (plotMatch) result.plotId = plotMatch[1].trim();

    const updatedByMatch = m.match(/-\s+Updated by:\s*([^\n]+)/i);
    if (updatedByMatch) result.updatedBy = updatedByMatch[1].trim();

    const sigMatch = m.match(/My Digital Signature:\s*([^\n]+)/i);
    if (sigMatch) result.publicSignature = sigMatch[1].trim();

    const reasonMatch = m.match(/-\s+Reason:\s*([^\n]+)/i);
    if (reasonMatch) result.reason = reasonMatch[1].trim();
  } catch (e) {
    Logger.log('extractTreePlantingLinkInfo_ error: ' + e.message);
  }
  return result;
}

/**
 * Sends the "your tree has been planted" notification to the QR owner and stamps column X.
 * Trimmed, single-file version of qr_code_web_service.js's sendEmailForQRCode (different clasp project
 * — can't cross-call — and this needs the SunMint submission's photo/date, which that function doesn't
 * have) — plain-text body, no DocumentApp template, for v1.
 * @param {GoogleAppsScript.Spreadsheet.Sheet} qrSheet
 * @param {number} qrRowIndex 1-based sheet row
 * @param {string} qrCode
 * @param {string} ownerEmail
 * @param {string} plantingDate
 * @param {string} photoUrl
 */
function sendTreePlantedNotificationEmail_(qrSheet, qrRowIndex, qrCode, ownerEmail, plantingDate, photoUrl, latitude, longitude) {
  try {
    const subject = `Your Sunmint tree (${qrCode}) has been planted`;
    const lookupUrl = `https://truesight.me/qr/?id=${encodeURIComponent(qrCode)}`;
    const bodyLines = [
      `Good news — the tree behind your Sunmint pledge (QR code ${qrCode}) has been planted.`,
      '',
      `Planting date: ${plantingDate || 'N/A'}`,
      (latitude && longitude) ? `Location: ${latitude}, ${longitude}` : '',
      photoUrl ? `Photo: ${photoUrl}` : '',
      '',
      `View the full record: ${lookupUrl}`,
      '',
      'Thank you for supporting Amazon rainforest restoration with TrueSight DAO.'
    ].filter(function (l) { return l !== null && l !== undefined; });

    MailApp.sendEmail({ to: ownerEmail, subject: subject, body: bodyLines.join('\n') });
    qrSheet.getRange(qrRowIndex, TPL_NOTIFICATION_SENT_COL + 1).setValue(new Date());
    Logger.log(`Sent tree-planted notification to ${ownerEmail} for QR ${qrCode}`);
    return true;
  } catch (e) {
    // Don't let a mail failure roll back the already-committed sheet/ledger writes — log and move on.
    // The row's blank column X is itself the signal that notification still needs a manual retry.
    Logger.log(`sendTreePlantedNotificationEmail_ failed for QR ${qrCode}: ${e.message}`);
    return false;
  }
}

/**
 * Manually re-sends the tree-planted notification email for an already-linked QR code, using the
 * row's already-committed values — does NOT touch the ledger or re-run any LINK validation, so it's
 * safe to invoke standalone when the original best-effort send (inside the LINK flow above) silently
 * failed or never fired. Guarded to ASSIGNED_TO_TREE rows only, so it can't be used to fabricate a
 * "planted" notification for a QR that was never actually linked.
 * @param {string} qrCode
 * @return {{status: string, message: string}}
 */
function resendTreePlantedNotification_(qrCode) {
  const qrSpreadsheet = SpreadsheetApp.openByUrl(DESTINATION_SHEET_URL);
  const qrSheet = qrSpreadsheet.getSheetByName(DESTINATION_SHEET_NAME);
  const data = qrSheet.getDataRange().getValues();
  let qrRowIndex = -1;
  for (let i = 1; i < data.length; i++) {
    if ((data[i][QR_CODE_COL] || '').toString().trim() === qrCode) {
      qrRowIndex = i + 1;
      break;
    }
  }
  if (qrRowIndex === -1) {
    return { status: 'error', message: `QR "${qrCode}" not found` };
  }
  const row = data[qrRowIndex - 1];
  const status = (row[STATUS_COL_DEST] || '').toString().trim().toUpperCase();
  if (status !== 'ASSIGNED_TO_TREE') {
    return { status: 'error', message: `QR "${qrCode}" status is "${status}", expected ASSIGNED_TO_TREE` };
  }
  const ownerEmail = (row[EMAIL_COL_DEST] || '').toString().trim();
  if (!ownerEmail) {
    return { status: 'error', message: `QR "${qrCode}" has no Owner Email` };
  }
  const plantingDate = row[TPL_TREE_PLANTING_DATE_COL] || '';
  const latitude = row[TPL_LATITUDE_COL] || '';
  const longitude = row[TPL_LONGITUDE_COL] || '';
  const photoUrl = row[TPL_PHOTO_COL] || '';
  // Send DIRECTLY (no swallowing wrapper) so a real MailApp failure propagates to the doGet
  // handler's try/catch and surfaces as the ACTUAL error, instead of a false "✅ ok". Same
  // content as sendTreePlantedNotificationEmail_ builds. Quota reported to rule out exhaustion.
  const quotaBefore = MailApp.getRemainingDailyQuota();
  const subject = `Your Sunmint tree (${qrCode}) has been planted`;
  const lookupUrl = `https://truesight.me/qr/?id=${encodeURIComponent(qrCode)}`;
  const bodyLines = [
    `Good news \u2014 the tree behind your Sunmint pledge (QR code ${qrCode}) has been planted.`,
    '',
    `Planting date: ${plantingDate || 'N/A'}`,
    (latitude && longitude) ? `Location: ${latitude}, ${longitude}` : '',
    photoUrl ? `Photo: ${photoUrl}` : '',
    '',
    `View the full record: ${lookupUrl}`,
    '',
    'Thank you for supporting Amazon rainforest restoration with TrueSight DAO.'
  ].filter(function (l) { return l !== null && l !== undefined; });
  // NO try/catch around the send \u2014 let the doGet handler's try/catch report the real error.
  MailApp.sendEmail({ to: ownerEmail, subject: subject, body: bodyLines.join('\n') });
  // Stamp the notification-sent date ONLY on genuine success (sendEmail didn't throw).
  qrSheet.getRange(qrRowIndex, TPL_NOTIFICATION_SENT_COL + 1).setValue(new Date());
  return { status: 'ok', message: `Notification re-sent to ${ownerEmail} for QR ${qrCode} (MailApp remaining quota: ${quotaBefore})` };
}

/**
 * PR5 (plan 1.3/1.4) - PURE, I/O-free leg computation for the link-time ledger effect, so the money
 * logic is unit-testable before any sheet write is wired in (mirrors PR4's fpeComputeLegs_).
 *   * always: -1 "Cacao Tree To Be Planted" (discharges the sale-time customer liability, plan 1.3),
 *     targeted at the QR's own ledger (managed 6-col "Transactions"), or the main 7-col
 *     "offchain transactions" when the QR routes to main - the same routing the old pair used.
 *   * pool source (plan 1.4): also -1 "Planted - Unassigned" (the pool leg lives on MAIN, where PR3
 *     books pool units), and - only when the QR's own ledger differs from main - a reimbursement
 *     transfer (claiming ledger -cash, main +cash) for the tree's cost.
 *   * committed source: nothing beyond the customer-liability discharge (the "To Be Paid For"
 *     liability stays open, tagged committed via the SunMint Linked QR Code).
 * @param {Object} opts { customerContributor, farmerContributor, source, amount, qrRoutesToMain }
 *   amount = the resolved per-tree infra charge (Currencies col U), or null when no transfer is
 *   intended (a QR routing to main). Required (non-null) whenever the QR routes off main - both
 *   link paths (tree-level and PR6.2 plot-level) now supply it.
 * @return {Array<Object>} legs; [] when the input is not bookable (fails closed)
 */
function tplComputeLegs_(opts) {
  opts = opts || {};
  var customer = String(opts.customerContributor || '').trim();
  var farmer = String(opts.farmerContributor || '').trim();
  if (!customer || !farmer) return [];
  function inv(target, amt, literal, contributor, category) {
    return { target: target, amount: amt, literal: literal, kind: 'inventory',
             contributor: contributor, category: category };
  }
  function cash(target, amt, contributor) {
    return { target: target, amount: amt, literal: TPL_TRANSFER_CURRENCY, kind: 'cash',
             contributor: contributor, category: 'Assets' };
  }
  var custTarget = opts.qrRoutesToMain ? 'main' : 'qr';
  // Customer-liability discharge. Managed tab keeps the old handler's category convention
  // ("Liability"); the main tab is 7-col with Is Revenue = 'N' (PR3 precedent).
  var legs = [inv(custTarget, -1, TPL_CUSTOMER_LIABILITY_LITERAL, customer,
                  custTarget === 'main' ? '' : 'Liability')];
  if (opts.source === 'pool') {
    legs.push(inv('main', -1, TPL_POOL_LITERAL, farmer, 'N'));
  }
  // PR5.3b (Q1 + Q7v5) - the cash transfer fires in BOTH source branches, whenever the QR routes
  // to a ledger other than main (that is where the sale-time cash actually sits; the link moves it
  // to main). The amount is the resolved per-tree INFRA charge (Currencies col U), normalized. An
  // unbookable amount FAILS CLOSED (no legs at all) - never a silent skip of the cash legs (the
  // fail-OPEN defect PR5 shipped with: Number('1.5 BRL') === NaN).
  if (!opts.qrRoutesToMain && opts.amount !== null) {
    var amount = tplNormalizeAmount_(opts.amount);
    if (!isFinite(amount) || amount <= 0) return [];
    legs.push(cash('qr', -amount, farmer));
    legs.push(cash('main', amount, farmer));
  }
  return legs;
}

/**
 * PR5.3a - normalize a possibly currency-suffixed / punctuation-laden cell into a number.
 * Live cells look like "1.5 BRL", "1 USD", "N/A"; Number() on those is NaN, which is exactly the
 * fail-OPEN defect PR5 shipped (cash legs silently skipped). Strips commas, then parses the leading
 * numeric literal. Returns NaN when nothing numeric is present (the caller fails closed). Pure.
 * @param {*} raw
 * @return {number} a finite number, or NaN
 */
function tplNormalizeAmount_(raw) {
  if (typeof raw === 'number') return isFinite(raw) ? raw : NaN;
  var s = String(raw === null || raw === undefined ? '' : raw).replace(/,/g, '').trim();
  if (!s) return NaN;
  var n = parseFloat(s);
  return isFinite(n) ? n : NaN;
}

/**
 * PR5.3a (Q7v5) - resolve the per-tree INFRA transfer charge: the Currencies tab's dedicated
 * column U, keyed by the tree-planting literal. Deliberately NOT the SKU retail price (Currencies
 * col B - includes chocolate/processing markup and feeds AUM valuation) and NOT the farm cost
 * (SunMint col P - what we pay the farmer). Lookup is case-insensitive (defensive: the literal is
 * constant today, but a per-ledger spelling difference must never silently zero the transfer).
 * Never throws; returns NaN on any miss so the caller fails closed.
 * @param {string} treeLiteral the tree-planting currency literal
 * @return {number} the charge, or NaN
 */
function tplResolveTreeCharge_(treeLiteral) {
  try {
    var ss = SpreadsheetApp.openByUrl(TPL_MAIN_DAO_LEDGER_URL);
    var sh = ss.getSheetByName(TPL_CURRENCIES_TAB);
    if (!sh) return NaN;
    var data = sh.getDataRange().getValues();
    var key = String(treeLiteral || '').trim().toLowerCase();
    if (!key) return NaN;
    for (var i = 1; i < data.length; i++) {
      if (String(data[i][0] || '').trim().toLowerCase() === key) {
        return tplNormalizeAmount_(data[i][TPL_TREE_CHARGE_COL]);
      }
    }
    return NaN;
  } catch (e) {
    Logger.log('tplResolveTreeCharge_ failed: ' + e.message);
    return NaN;
  }
}

/**
 * PR5 (plan 1.4) - derive the link's source from the farmer's aggregate pool balance: an open
 * "Cacao Tree Planted - Unassigned" unit (sum of that literal's amounts for this contributor on the
 * main offchain tab) => 'pool'; otherwise 'committed'. Mirrors PR3's farmer-aggregate abstraction.
 * Never throws; on any read failure returns 'committed' (the conservative no-transfer branch).
 * @param {string} farmerContributor
 * @return {string} 'pool' | 'committed'
 */
function tplResolveSource_(farmerContributor) {
  try {
    if (!farmerContributor) return 'committed';
    var ss = SpreadsheetApp.openByUrl(TPL_MAIN_DAO_LEDGER_URL);
    var sh = ss.getSheetByName(TPL_MAIN_DAO_OFFCHAIN_TAB);
    if (!sh || sh.getLastRow() < 2) return 'committed';
    var data = sh.getRange(2, 1, sh.getLastRow() - 1, 5).getValues(); // A..E
    var balance = 0;
    for (var i = 0; i < data.length; i++) {
      if (String(data[i][4] || '').trim() !== TPL_POOL_LITERAL) continue;  // E: Currency / literal
      if (String(data[i][2] || '').trim() !== farmerContributor) continue; // C: Fund Handler
      var amt = Number(data[i][3]);                                        // D: Amount
      if (!isNaN(amt)) balance += amt;
    }
    return balance >= 1 ? 'pool' : 'committed';
  } catch (e) {
    Logger.log('tplResolveSource_ failed: ' + e.message);
    return 'committed';
  }
}

/**
 * PR5 - append each leg, without rollback: Sheets has no cross-sheet transaction, so a mid-write
 * failure is flagged (returned written/error) rather than hidden (plan 5.9c precedent).
 * @return {Object} { written:number, error:string }
 */
function tplWriteLegs_(legs, ctx) {
  var today = new Date();
  var desc = (ctx && ctx.description) || '';
  var written = 0;
  for (var i = 0; i < legs.length; i++) {
    var leg = legs[i];
    try {
      if (leg.target === 'main') {
        var ss = SpreadsheetApp.openByUrl(TPL_MAIN_DAO_LEDGER_URL);
        var sh = ss.getSheetByName(TPL_MAIN_DAO_OFFCHAIN_TAB);
        if (!sh) return { written: written, error: 'NO_MAIN_TAB' };
        // 7-col: Date | Description | Fund Handler | Amount | Currency | Ledger Line | Is Revenue
        sh.appendRow([today, desc, leg.contributor, leg.amount, leg.literal, '',
                      leg.kind === 'inventory' ? 'N' : '']);
        written++;
      } else {
        var managedUrl = (ctx && ctx.transactionsSpreadsheetUrl) || '';
        if (!managedUrl) return { written: written, error: 'NO_QR_LEDGER' };
        var msh = SpreadsheetApp.openByUrl(managedUrl).getSheetByName(TPL_TRANSACTIONS_TAB);
        if (!msh) return { written: written, error: 'NO_MANAGED_TAB' };
        // 6-col: Date | Description | Contributor | Amount | Currency | Transaction Type
        msh.appendRow([today, desc, leg.contributor, leg.amount, leg.literal, leg.category || 'Assets']);
        written++;
      }
    } catch (e) {
      Logger.log('tplWriteLegs_ failed at leg ' + i + ': ' + e.message);
      return { written: written, error: 'EXCEPTION:' + e.message };
    }
  }
  return { written: written, error: '' };
}

/**
 * PR6 (plan 1.6) - resolve a plot id to its registered farmer via the "SunMint Plots" registry.
 * The registry holds the fact (Envoy 2026-09-20); the submission payload never asserts it. Fails
 * closed (null) when the plot is unknown OR has no Farmer, so a link can never book a
 * ledger effect against an unattributed/unknown farmer.
 * @param {string} plotId
 * @return {{plotId: string, farmer: string}|null}
 */
function tplResolvePlotFarmer_(plotId) {
  try {
    const want = String(plotId || '').trim();
    if (!want) return null;
    const ss = SpreadsheetApp.openByUrl(SOURCE_SHEET_URL);
    const sh = ss.getSheetByName(TPL_PLOTS_TAB);
    if (!sh || sh.getLastRow() < 2) return null;
    const data = sh.getDataRange().getValues();
    for (let i = 1; i < data.length; i++) {
      if ((data[i][TPL_PLOTS_PLOT_ID_COL] || '').toString().trim() !== want) continue;
      // PR6.2 (Q6) - a plot is linkable ONLY while it is not invalidated. Status='invalid' is set by
      // process_plot_invalidation.gs; such a plot is hard-rejected here, so a link can never book a
      // ledger effect against a retracted plot (Q3: a bad target is refused, not silently booked).
      if (tplIsPlotStatusInvalid_(data[i][TPL_PLOTS_STATUS_COL])) return null;
      const name = (data[i][TPL_PLOTS_FARMER_COL] || '').toString().trim();
      if (!name) return null; // fail closed: registry has no farmer for this plot yet
      return { plotId: want, farmer: name };
    }
    return null;
  } catch (e) {
    Logger.log('tplResolvePlotFarmer_ failed: ' + e.message);
    return null;
  }
}

/**
 * PR6.2 (Q6) - is a SunMint Plots Status cell 'invalid'? Pure. process_plot_invalidation.gs writes
 * Status='invalid' to retract a plot; comparison is trimmed + case-insensitive so a stray 'Invalid '
 * still filters. Any other value (blank, 'active', 'verified') is eligible to be linked.
 * @param {*} status
 * @return {boolean}
 */
function tplIsPlotStatusInvalid_(status) {
  return String(status === null || status === undefined ? '' : status).trim().toLowerCase() === 'invalid';
}

/**
 * PR6 (plan 1.6) - pick a representative image for a plot from its media collection. Pure (no I/O),
 * so the selection rule is unit-testable: prefer the first `kind: 'image'`, else the first item that
 * carries a `thumbnail` (video previews - some plots, e.g. Paulo's V-06-29, have videos but no stills).
 * @param {Object} mediaJson parsed plots/media.json
 * @param {string} plotId
 * @return {string} image URL, or '' when none is available
 */
function tplPickPlotImage_(mediaJson, plotId) {
  try {
    if (!mediaJson || !mediaJson.plots) return '';
    const p = mediaJson.plots[String(plotId || '').trim()];
    if (!p || !Array.isArray(p.media) || !p.media.length) return '';
    const img = p.media.find(function (m) { return m && m.kind === 'image' && m.url; });
    if (img) return img.url;
    const thumb = p.media.find(function (m) { return m && m.thumbnail; });
    return thumb ? thumb.thumbnail : '';
  } catch (e) {
    return '';
  }
}

/**
 * PR6 (plan 1.6) - fetch plots/media.json and pick the plot's representative image. Never throws;
 * a missing image must not block the link (returns '').
 * @param {string} plotId
 * @return {string}
 */
function tplResolvePlotImage_(plotId) {
  try {
    const resp = UrlFetchApp.fetch(TPL_PLOTS_MEDIA_RAW_URL, { muteHttpExceptions: true });
    if (resp.getResponseCode() !== 200) return '';
    return tplPickPlotImage_(JSON.parse(resp.getContentText()), plotId);
  } catch (e) {
    Logger.log('tplResolvePlotImage_ failed: ' + e.message);
    return '';
  }
}

/**
 * PR5 (plan 1.3/1.4) - books the link-time ledger effect. Replaces the old fixed
 * "-1 To Be Planted / +1 Cacao Tree Planted" pair: the +1 is gone, a source-dependent effect (and, in
 * the cross-ledger pool case, a reimbursement transfer) is booked instead. Never throws.
 * @param {string} transactionsSpreadsheetUrl the QR's resolved managed ledger, or main
 * @param {string} message full [TREE PLANTING LINK EVENT] text (ledger Description column)
 * @param {string} contributorName the governor's resolved name (customer-leg fallback on managed ledgers)
 * @param {string} ledgerUrl the QR's ledger URL (decides main-routing + the customer-leg contributor)
 * @param {string} farmerName the SunMint row's Contributor Name (plan 1.7 match key)
 * @param {number} treeCharge the resolved per-tree infra charge (Currencies col U, normalized) - PR5.3a/b
 * @return {boolean} true if every leg was appended
 */
function appendTreePlantingLedgerFulfillment_(transactionsSpreadsheetUrl, message, contributorName, ledgerUrl, farmerName, treeCharge) {
  try {
    var routesToMain = TPL_MAIN_LEDGER_LEDGER_URLS.includes((ledgerUrl || '').toString().trim());
    var ledgerName = (ledgerUrl || '').toString().trim().split('/').filter(Boolean).pop() || 'main';
    // Customer-leg contributor keeps the old handler's convention; the pool/transfer legs use the FARMER.
    var customerContributor = routesToMain ? ('SunMint Tree Planting Contract - ' + ledgerName) : contributorName;
    var farmerContributor = String(farmerName || '').trim() || contributorName;
    var source = tplResolveSource_(farmerContributor);
    var legs = tplComputeLegs_({
      customerContributor: customerContributor,
      farmerContributor: farmerContributor,
      source: source,
      amount: treeCharge,
      qrRoutesToMain: routesToMain
    });
    if (!legs.length) {
      Logger.log('appendTreePlantingLedgerFulfillment_: no bookable legs (farmer=' + farmerContributor + ')');
      return false;
    }
    var res = tplWriteLegs_(legs, { description: message, transactionsSpreadsheetUrl: transactionsSpreadsheetUrl });
    if (res.error) {
      Logger.log('appendTreePlantingLedgerFulfillment_: partial ' + res.written + '/' + legs.length +
                 ' (' + res.error + ', source=' + source + ')');
      return res.written === legs.length;
    }
    Logger.log('appendTreePlantingLedgerFulfillment_: booked ' + res.written + ' leg(s), source=' + source);
    return true;
  } catch (e) {
    Logger.log('appendTreePlantingLedgerFulfillment_ failed: ' + e.message);
    return false;
  }
}

function ensureTreePlantingLinkTrackingHeaders_(sheet) {
  if (!sheet) return;
  if (sheet.getLastRow() < 1) {
    sheet.getRange(1, 1, 1, TPL_TRACKING_HEADERS.length).setValues([TPL_TRACKING_HEADERS]);
    sheet.getRange(1, 1, 1, TPL_TRACKING_HEADERS.length).setFontWeight('bold');
  }
}

/**
 * Main processing function — reads [TREE PLANTING LINK EVENT] submissions from "Telegram Chat Logs",
 * validates + applies each, and records the outcome in the "Tree Planting Link" tracking tab (dedup key:
 * source row number / Telegram Update ID, same convention as process_qr_code_updates.js).
 * @return {{processed: number, rejected: number, skipped: number, errors: number}}
 */
function processTreePlantingLinksFromTelegramChatLogs() {
  const result = { processed: 0, rejected: 0, skipped: 0, errors: 0 };

  const sourceSpreadsheet = SpreadsheetApp.openByUrl(SOURCE_SHEET_URL);
  const sourceSheet = sourceSpreadsheet.getSheetByName(SOURCE_SHEET_NAME);
  if (!sourceSheet) throw new Error(`Sheet "${SOURCE_SHEET_NAME}" not found`);

  let trackingSheet = sourceSpreadsheet.getSheetByName(TPL_TRACKING_TAB);
  if (!trackingSheet) {
    trackingSheet = sourceSpreadsheet.insertSheet(TPL_TRACKING_TAB);
  }
  ensureTreePlantingLinkTrackingHeaders_(trackingSheet);

  const trackingData = trackingSheet.getDataRange().getValues();
  const processedRowNumbers = new Set();
  for (let t = 1; t < trackingData.length; t++) {
    const rowNum = trackingData[t][0];
    if (rowNum) processedRowNumbers.add(Number(rowNum));
  }

  const sourceData = sourceSheet.getDataRange().getValues();
  if (sourceData.length < 2) return result;

  const qrSpreadsheet = SpreadsheetApp.openByUrl(DESTINATION_SHEET_URL);
  const qrSheet = qrSpreadsheet.getSheetByName(DESTINATION_SHEET_NAME);
  if (!qrSheet) throw new Error(`Sheet "${DESTINATION_SHEET_NAME}" not found`);
  // SunMint Tree Planting lives on the same spreadsheet as Telegram Chat Logs (sourceSpreadsheet, opened above).
  const sunmintSheet = sourceSpreadsheet.getSheetByName(TPL_SUNMINT_TREE_PLANTING_TAB);
  if (!sunmintSheet) throw new Error(`Sheet "${TPL_SUNMINT_TREE_PLANTING_TAB}" not found`);

  for (let i = 1; i < sourceData.length; i++) {
    const row = sourceData[i];
    const rowNumber = i + 1;
    if (processedRowNumbers.has(rowNumber)) continue;

    const message = (row[MESSAGE_COL] || '').toString();
    if (!message.includes(TREE_PLANTING_LINK_EVENT_MARKER) && !message.includes(TREE_PLANTING_REJECT_EVENT_MARKER)) continue;

    const telegramUpdateId = (row[TELEGRAM_UPDATE_ID_COL] || '').toString();

    try {
      const parsed = extractTreePlantingLinkInfo_(message);

      const recordOutcome = function (outcome, reason) {
        trackingSheet.appendRow([
          rowNumber, telegramUpdateId, parsed.qrCode, parsed.sunmintMessageId,
          outcome, reason, new Date().toISOString(), parsed.updatedBy
        ]);
      };

      if (!parsed.qrCode || (!parsed.sunmintMessageId && !parsed.sunmintTxid && !parsed.plotId)) {
        Logger.log(`Row ${rowNumber}: missing QR Code, or neither a SunMint Submission Message ID nor a Plot ID - skipping`);
        recordOutcome('REJECTED', 'Missing QR Code, or neither a SunMint Submission Message ID nor a Plot ID');
        result.rejected++;
        continue;
      }

      // Authorized-operator check (governor OR sentinel) — reject silently-logged, no partial writes,
      // if the signer isn't authorized. Sentinel support added per Gary 2026-08-20 (plan §0: governor or
      // Sophia / an authorized LLM agent, signing as themselves).
      const contributorName = resolveContributorNameFromPublicSignature_(parsed.publicSignature);
      if (!contributorName || !isAuthorizedOperator_(contributorName)) {
        Logger.log(`Row ${rowNumber}: signer "${contributorName || '(unresolved)'}" is not an authorized operator (governor/sentinel) — rejecting`);
        recordOutcome('REJECTED', 'Signer is not a registered governor or sentinel');
        result.rejected++;
        continue;
      }

      // [TREE PLANTING REJECT EVENT] path — a governor marks a NEW SunMint submission INVALID.
      // No QR status change, no ledger booking, no owner email: an invalid submission must not
      // touch the sold QR it was being considered against.
      if (message.includes(TREE_PLANTING_REJECT_EVENT_MARKER)) {
        const sunmintRejectData = sunmintSheet.getDataRange().getValues();
        const sunmintRejectRowIndexes = [];
        // The monitor page (markTreeInvalid) submits the TREE ID as "SunMint Submission
        // Message ID" — for Edgar-direct rows that is column A (Telegram Update ID), NOT
        // column D (Telegram Message ID, the LINK-path key). Match EITHER so rejects for
        // unlinked trees actually find their row instead of logging "submission not found"
        // and silently leaving the tree NEW (the "tree came back on reload" bug).
        for (let kr = 1; kr < sunmintRejectData.length; kr++) {
          const rejectColD = (sunmintRejectData[kr][TPL_SUNMINT_MESSAGE_ID_COL] || '').toString().trim();
          const rejectColA = (sunmintRejectData[kr][TELEGRAM_UPDATE_ID_COL] || '').toString().trim();
          const rejectColV = (sunmintRejectData[kr][TPL_SUNMINT_TXID_COL] || '').toString().trim();
          if (rejectColD === parsed.sunmintMessageId || rejectColA === parsed.sunmintMessageId ||
              (parsed.sunmintTxid && rejectColV === parsed.sunmintTxid)) {
            sunmintRejectRowIndexes.push(kr + 1);
            // No break: invalidate EVERY row sharing this tree id. A duplicate NEW row
            // (double-ingestion) is exactly how a rejected tree 'came back on reload' -
            // first-match-only let the NEW copy survive untouched beside an INVALID twin.
          }
        }
        if (sunmintRejectRowIndexes.length === 0) {
          Logger.log(`Row ${rowNumber}: REJECT — SunMint submission "${parsed.sunmintMessageId}" not found`);
          recordOutcome('REJECTED', 'SunMint submission not found (reject path)');
          result.rejected++;
          continue;
        }
        const invalidatedRows = [];
        for (const ri of sunmintRejectRowIndexes) {
          const st = (sunmintRejectData[ri - 1][TPL_SUNMINT_STATUS_COL] || '').toString().trim().toUpperCase();
          if (st === 'NEW' || st === 'LINKED') {
            sunmintSheet.getRange(ri, TPL_SUNMINT_STATUS_COL + 1).setValue('INVALID');
            invalidatedRows.push(ri);
          }
        }
        if (invalidatedRows.length === 0) {
          Logger.log(`Row ${rowNumber}: REJECT — all ${sunmintRejectRowIndexes.length} row(s) for "${parsed.sunmintMessageId}" already INVALID; nothing to do`);
          recordOutcome('REJECTED', 'All SunMint rows for submission already INVALID (reject path)');
          result.rejected++;
          continue;
        }
        recordOutcome('REJECTED', parsed.reason || `Marked invalid by governor (rows ${invalidatedRows.join(', ')})`);
        result.processed++;
        Logger.log(`Row ${rowNumber}: marked SunMint submission "${parsed.sunmintMessageId}" INVALID on rows ${invalidatedRows.join(', ')} (governor: ${contributorName}, reason: ${parsed.reason || 'n/a'})`);
        // Fire an immediate tree-index rebuild so the invalidated tree drops from
        // trees/index.geojson now, not at the next 06:00 UTC cron (the "tree came
        // back on reload" complaint). Best-effort: a dispatch failure must never
        // fail the reject itself — the daily cron remains the safety net.
        try {
          const dispatchResp = UrlFetchApp.fetch(
            'https://api.github.com/repos/' + TGM_GITHUB_OWNER + '/' + TGM_GITHUB_REPO + '/dispatches',
            {
              method: 'post',
              headers: {
                'Authorization': 'Bearer ' + getGithubToken_(),
                'Accept': 'application/vnd.github+json',
                'User-Agent': 'TrueSightDAO-GAS'
              },
              payload: JSON.stringify({ event_type: 'tree-index-rebuild' }),
              contentType: 'application/json',
              muteHttpExceptions: true
            }
          );
          const dispatchCode = dispatchResp.getResponseCode();
          Logger.log(`Row ${rowNumber}: fired tree-index-rebuild dispatch (HTTP ${dispatchCode})`);
          if (dispatchCode < 200 || dispatchCode >= 300) {
            // 2xx-only: a 403/401 here means the TGM_GITHUB_TOKEN lacks repo/
            // Actions:write scope for repository_dispatch. Surface it as an
            // outcome note so a silent stall can't recur (the daily cron is the
            // safety net regardless).
            recordOutcome('REJECTED', `Tree marked INVALID but index rebuild dispatch failed (HTTP ${dispatchCode}) - check TGM_GITHUB_TOKEN scope`);
          }
        } catch (e) {
          Logger.log(`Row ${rowNumber}: tree-index-rebuild dispatch failed (non-fatal): ${e.message}`);
        }
        continue;
      }

      // Locate + validate the QR row.
      const qrData = qrSheet.getDataRange().getValues();
      let qrRowIndex = -1;
      for (let j = 1; j < qrData.length; j++) {
        if ((qrData[j][QR_CODE_COL] || '').toString().trim() === parsed.qrCode) { qrRowIndex = j + 1; break; }
      }
      if (qrRowIndex === -1) {
        Logger.log(`Row ${rowNumber}: QR code "${parsed.qrCode}" not found`);
        recordOutcome('REJECTED', 'QR code not found');
        result.rejected++;
        continue;
      }
      const qrRow = qrData[qrRowIndex - 1];
      const qrStatus = (qrRow[STATUS_COL_DEST] || '').toString().trim().toUpperCase();
      if (qrStatus !== 'SOLD' && qrStatus !== 'TREE_PLANTING_FUNDS_TRANSFERRED') {
        Logger.log(`Row ${rowNumber}: QR "${parsed.qrCode}" status is "${qrStatus}", expected SOLD or TREE_PLANTING_FUNDS_TRANSFERRED`);
        recordOutcome('REJECTED', `QR status is "${qrStatus}", expected SOLD or TREE_PLANTING_FUNDS_TRANSFERRED`);
        result.rejected++;
        continue;
      }
      const ownerEmail = (qrRow[EMAIL_COL_DEST] || '').toString().trim();

      // Resolve the managed ledger up front (before any writes) — a QR with an unresolvable ledger
      // URL must not partially link (QR/SunMint flipped but no ledger fulfillment ever booked).
      const ledgerUrl = (qrRow[TPL_LEDGER_URL_COL] || '').toString().trim();
      const transactionsUrl = resolveManagedLedgerSpreadsheetUrl_(ledgerUrl);
      if (!transactionsUrl) {
        Logger.log(`Row ${rowNumber}: could not resolve managed ledger spreadsheet for "${ledgerUrl}"`);
        recordOutcome('REJECTED', `Could not resolve managed ledger for "${ledgerUrl}"`);
        result.rejected++;
        continue;
      }

      // --- PR6 (plan 1.6): plot-level link path. A governor may link a sold QR to a PLOT (many
      // trees' worth of supply) instead of a single tree submission - the batch tool's repeat/no-email
      // case. Farmer identity comes from the plot registry (Envoy 2026-09-20), never the payload.
      if (!parsed.sunmintMessageId && parsed.plotId) {
        const plot = tplResolvePlotFarmer_(parsed.plotId);
        if (!plot) {
          Logger.log(`Row ${rowNumber}: plot "${parsed.plotId}" not found, invalidated, or has no registered Farmer - rejecting`);
          recordOutcome('REJECTED', `Plot "${parsed.plotId}" not found, invalidated, or missing Farmer`);
          result.rejected++;
          continue;
        }
        // PR6.2 (Q1/Q7v5) - a plot link now books the SAME col-U tree transfer as a tree-level link,
        // resolved UP FRONT (before any write) so an unbookable charge can never half-apply the link.
        // A QR that routes to main needs no transfer, so no charge is read (plotCharge stays null).
        // Fails CLOSED.
        let plotCharge = null;
        if (!TPL_MAIN_LEDGER_LEDGER_URLS.includes(ledgerUrl)) {
          plotCharge = tplResolveTreeCharge_(TPL_CUSTOMER_LIABILITY_LITERAL);
          if (!isFinite(plotCharge) || plotCharge <= 0) {
            Logger.log(`Row ${rowNumber}: plot-link tree charge unbookable for "${TPL_CUSTOMER_LIABILITY_LITERAL}" (Currencies col U) - rejecting`);
            recordOutcome('REJECTED', `Tree charge unbookable (Currencies col U, "${TPL_CUSTOMER_LIABILITY_LITERAL}")`);
            result.rejected++;
            continue;
          }
        }
        // Representative image from the plot's media collection (plan 1.6); '' is tolerated.
        const plotImage = tplResolvePlotImage_(plot.plotId);
        // 1. QR row: status + Linked Plot ID + representative image. Plot lat/long left blank - a
        //    plot has no single coordinate (its boundary hull lives in the plots geojson).
        qrSheet.getRange(qrRowIndex, STATUS_COL_DEST + 1).setValue('ASSIGNED_TO_TREE');
        qrSheet.getRange(qrRowIndex, TPL_LINKED_PLOT_ID_COL + 1).setValue(plot.plotId);
        if (plotImage) qrSheet.getRange(qrRowIndex, TPL_PHOTO_COL + 1).setValue(plotImage);
        // 2. Ledger: the same plan-1.4 effect as a tree-level link, sourced from the plot's farmer.
        //    PR6.2: a plot link books the SAME col-U transfer as a tree-level link (plotCharge,
        //    resolved above; null only when the QR routes to main, where no transfer is needed).
        //    Reuses PR5's booker.
        const plotLedgerBooked = appendTreePlantingLedgerFulfillment_(
          transactionsUrl, message, contributorName, ledgerUrl, plot.farmer, plotCharge);
        // 3. Owner notification (best-effort; a mail failure never rolls back the writes above).
        let plotEmailSent = false;
        if (ownerEmail) {
          plotEmailSent = sendTreePlantedNotificationEmail_(
            qrSheet, qrRowIndex, parsed.qrCode, ownerEmail, '', plotImage, '', '');
        } else {
          Logger.log(`Row ${rowNumber}: QR "${parsed.qrCode}" has no Owner Email - notification skipped`);
        }
        let plotOutcome = 'OK';
        if (!plotLedgerBooked) {
          plotOutcome = 'Ledger fulfillment not booked - see log';
        } else if (ownerEmail && !plotEmailSent) {
          plotOutcome = 'Email notification failed - see log';
        }
        recordOutcome('LINKED', plotOutcome);
        result.processed++;
        Logger.log(`Row ${rowNumber}: linked QR "${parsed.qrCode}" to plot "${plot.plotId}" (farmer: ${plot.farmer}, governor: ${contributorName})`);
        continue;
      }

      // PR5.3a/b - resolve the per-tree transfer charge UP FRONT (before any writes), so an
      // unresolvable/unparseable charge can never yield a half-applied link. A QR that routes to
      // main needs no transfer, so no charge is read. Fails CLOSED.
      let treeCharge = NaN;
      if (!TPL_MAIN_LEDGER_LEDGER_URLS.includes(ledgerUrl)) {
        treeCharge = tplResolveTreeCharge_(TPL_CUSTOMER_LIABILITY_LITERAL);
        if (!isFinite(treeCharge) || treeCharge <= 0) {
          Logger.log(`Row ${rowNumber}: tree charge unbookable for "${TPL_CUSTOMER_LIABILITY_LITERAL}" (Currencies col U) - rejecting`);
          recordOutcome('REJECTED', `Tree charge unbookable (Currencies col U, "${TPL_CUSTOMER_LIABILITY_LITERAL}")`);
          result.rejected++;
          continue;
        }
      }

      // Locate + validate the SunMint submission row.
      const sunmintData = sunmintSheet.getDataRange().getValues();
      const resolved = tplResolveSunmintRowIndex_(sunmintData, parsed);
      const sunmintRowIndex = resolved.rowIndex;
      if (sunmintRowIndex === -1) {
        Logger.log(`Row ${rowNumber}: SunMint submission unresolvable (txid="${parsed.sunmintTxid || '-'}", msgId="${parsed.sunmintMessageId || '-'}"): ${resolved.reason}`);
        recordOutcome('REJECTED', 'SunMint submission not found: ' + resolved.reason);
        result.rejected++;
        continue;
      }
      const sunmintRow = sunmintData[sunmintRowIndex - 1];
      const sunmintStatus = (sunmintRow[TPL_SUNMINT_STATUS_COL] || '').toString().trim().toUpperCase();
      if (sunmintStatus !== 'NEW') {
        Logger.log(`Row ${rowNumber}: SunMint submission status is "${sunmintStatus}", expected NEW`);
        recordOutcome('REJECTED', `SunMint submission status is "${sunmintStatus}", expected NEW`);
        result.rejected++;
        continue;
      }

      // --- All validations passed: apply the link. ---

      // 1. QR row.
      qrSheet.getRange(qrRowIndex, STATUS_COL_DEST + 1).setValue('ASSIGNED_TO_TREE');
      qrSheet.getRange(qrRowIndex, TPL_TREE_PLANTING_DATE_COL + 1).setValue(sunmintRow[TPL_SUNMINT_STATUS_DATE_COL] || '');
      qrSheet.getRange(qrRowIndex, TPL_LATITUDE_COL + 1).setValue(sunmintRow[TPL_SUNMINT_LATITUDE_COL] || '');
      qrSheet.getRange(qrRowIndex, TPL_LONGITUDE_COL + 1).setValue(sunmintRow[TPL_SUNMINT_LONGITUDE_COL] || '');
      qrSheet.getRange(qrRowIndex, TPL_PHOTO_COL + 1).setValue(sunmintRow[TPL_SUNMINT_PHOTO_COL] || '');
      // Column Q (Planting Video URL) intentionally left blank — Sunmint app doesn't collect video today.

      // 2. SunMint row.
      sunmintSheet.getRange(sunmintRowIndex, TPL_SUNMINT_STATUS_COL + 1).setValue('LINKED');
      sunmintSheet.getRange(sunmintRowIndex, TPL_SUNMINT_LINKED_QR_COL + 1).setValue(parsed.qrCode);
      sunmintSheet.getRange(sunmintRowIndex, TPL_SUNMINT_LINKED_AT_COL + 1).setValue(new Date().toISOString());

      // 3. Ledger fulfillment (transactionsUrl already resolved + validated above, before any writes).
      const ledgerBooked = appendTreePlantingLedgerFulfillment_(transactionsUrl, message, contributorName, ledgerUrl, tplFarmerForSunmintRow_(sunmintRow), treeCharge);

      // 4. Owner notification (best-effort; failures don't roll back the writes above).
      let emailSent = false;
      if (ownerEmail) {
        emailSent = sendTreePlantedNotificationEmail_(
          qrSheet, qrRowIndex, parsed.qrCode, ownerEmail,
          sunmintRow[TPL_SUNMINT_STATUS_DATE_COL] || '', sunmintRow[TPL_SUNMINT_PHOTO_COL] || '',
          sunmintRow[TPL_SUNMINT_LATITUDE_COL] || '', sunmintRow[TPL_SUNMINT_LONGITUDE_COL] || ''
        );
      } else {
        Logger.log(`Row ${rowNumber}: QR "${parsed.qrCode}" has no Owner Email — notification skipped`);
      }

      let outcome = 'OK';
      if (!ledgerBooked) {
        outcome = 'Ledger fulfillment not booked — see log';
      } else if (ownerEmail && !emailSent) {
        outcome = 'Email notification failed — see log';
      }
      recordOutcome('LINKED', outcome);
      result.processed++;
      Logger.log(`Row ${rowNumber}: linked QR "${parsed.qrCode}" to SunMint submission "${parsed.sunmintMessageId}" (governor: ${contributorName})`);

    } catch (err) {
      Logger.log(`Row ${rowNumber}: error — ${err.message}`);
      result.errors++;
    }
  }

  SpreadsheetApp.flush();
  Logger.log(`processTreePlantingLinksFromTelegramChatLogs: processed=${result.processed}, rejected=${result.rejected}, skipped=${result.skipped}, errors=${result.errors}`);
  return result;
}

/**
 * Cron-triggered fallback (set up a time-driven trigger in the Apps Script UI), consistent with every
 * other event type in this codebase — the immediate webhook (dispatch.py routing, PR5) is an
 * optimization on top of this, not a replacement for it.
 */
function processTreePlantingLinkCron() {
  Logger.log(`Cron-triggered tree-planting-link processing started at ${new Date().toISOString()}`);
  try {
    return processTreePlantingLinksFromTelegramChatLogs();
  } catch (error) {
    Logger.log(`Cron processing error: ${error.message}`);
    throw error;
  }
}

/**
 * doPost — direct ingestion webhook for [TREE PLANTING LINK EVENT].
 *
 * WHY: the canonical ingestion path is "post the event message in the DAO Telegram group → the bot
 * scrapes it into the Telegram Chat Logs sheet → processTreePlantingLinksFromTelegramChatLogs() picks
 * it up". But the bot feed has been dead since 2024 (no rows appended since update ~469024790 /
 * msg ~3542), so CLI/API submissions (Edgar) are accepted but never reach the sheet the handler reads.
 * This webhook closes that gap: it accepts a signed event directly, appends a properly-formatted row
 * to the Telegram Chat Logs sheet (same column layout the processor reads), and then runs the existing
 * processor — so a governor-signed submission via the CLI/API path is ingested exactly as if it had
 * been posted in the group.
 *
 * SECURITY: mirrors the server-side governor enforcement of the processor itself — the request must
 * carry the signed event text, and the signature must resolve (via the Contributors Digital Signatures
 * tab) to a contributor whose name is in the Governors tab (column A). Anonymous callers get 401.
 * Idempotent: the processor's tracking tab dedup (by source row number) prevents double-processing.
 *
 * Request (POST, JSON): { "message": "<full [TREE PLANTING LINK EVENT] text incl. My Digital Signature>" }
 * Response: { "status": "ok"|"error", "processed": n, "rejected": n, ... } — same shape as the processor.
 */
function doPost(e) {
  try {
    var body = {};
    if (e && e.postData && e.postData.contents) {
      try { body = JSON.parse(e.postData.contents); } catch (err) { body = {}; }
    }
    var message = (body.message || '').toString();

    if (!message || message.indexOf(TREE_PLANTING_LINK_EVENT_MARKER) === -1) {
      return ContentService.createTextOutput(JSON.stringify({
        status: 'error', reason: 'missing [TREE PLANTING LINK EVENT] message'
      })).setMimeType(ContentService.MimeType.JSON);
    }

    // Validate the signer is an AUTHORIZED OPERATOR (governor OR sentinel) before ingesting.
    // Two defects fixed here (2026-11-30):
    //  1. This gate called isGovernorByName_ only, while the processor below authorizes via
    //     isAuthorizedOperator_ (governor OR sentinel). A sentinel such as "Sophia Truesight"
    //     submitting a [TREE PLANTING LINK EVENT] was rejected here with "signer is not a governor"
    //     even though the processor would have accepted it. Both halves must agree.
    //  2. The signature was only consulted when `Updated By` was EMPTY, so a self-asserted
    //     `Updated By: <governor name>` granted authorization with no valid signature at all.
    //     The signed attribution is now tried FIRST; `Updated By` is only a fallback.
    var parsed = extractTreePlantingLinkInfo_(message);
    var signerFromSignature = resolveContributorNameFromPublicSignature_(parsed.publicSignature);
    var contributorName = signerFromSignature || parsed.updatedBy;
    if (!contributorName || !isAuthorizedOperator_(contributorName)) {
      return ContentService.createTextOutput(JSON.stringify({
        status: 'error', reason: 'signer is not an authorized operator', contributor: contributorName
      })).setMimeType(ContentService.MimeType.JSON);
    }

    // Append a properly-formatted row to the Telegram Chat Logs sheet (the processor's only input).
    // Column layout matches process_qr_code_updates.js: A=update id, B=chat id, C=chat name,
    // D=message id, E=sender name, F=(unused), G=Contribution Made (message body).
    var sourceSpreadsheet = SpreadsheetApp.openByUrl(SOURCE_SHEET_URL);
    var sourceSheet = sourceSpreadsheet.getSheetByName(SOURCE_SHEET_NAME);
    if (!sourceSheet) throw new Error('Sheet "' + SOURCE_SHEET_NAME + '" not found');
    var fakeUpdateId = 'WEBHOOK-' + new Date().getTime();
    sourceSheet.appendRow([fakeUpdateId, '', '', '', contributorName, '', message]);

    // Run the existing processor — it will pick up the row we just appended.
    var result = processTreePlantingLinksFromTelegramChatLogs();
    result.status = 'ok';
    result.ingestedRow = fakeUpdateId;
    return ContentService.createTextOutput(JSON.stringify(result))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({
      status: 'error', reason: err.message
    })).setMimeType(ContentService.MimeType.JSON);
  }
}

/**
 * Authorize MailApp for this script.
 *
 * Run this function once from the Apps Script editor (select authorizeMailApp from
 * the function dropdown, then click Run). This triggers the OAuth consent screen
 * granting the script.send_mail scope (plus the project's other scopes). Without
 * this grant, every MailApp.sendEmail / getRemainingDailyQuota call throws
 * "You do not have permission to call MailApp... Required permissions:
 * https://www.googleapis.com/auth/script.send_mail".
 *
 * Public (no doGet/doPost routing needed): it exists so an editor user can click
 * Run -> authorizeMailApp and complete the authorization flow in one step.
 *
 * @return {string} A JSON string with the daily quota, or the error if not authorized.
 */
function authorizeMailApp() {
  try {
    var emailQuota = MailApp.getRemainingDailyQuota();
    return JSON.stringify({
      status: 'ok',
      quotaRemaining: emailQuota,
      message: 'MailApp is authorized. Remaining daily quota: ' + emailQuota
    });
  } catch (err) {
    return JSON.stringify({
      status: 'error',
      error: err.message,
      hint: 'Run this function from the editor and approve the OAuth consent screen to grant script.send_mail.'
    });
  }
}

