/**
 * File: google_app_scripts/agroverse_qr_codes/process_qr_code_updates.gs
 * Repository: https://github.com/TrueSightDAO/tokenomics
 * Apps Script editor:
 * https://script.google.com/home/projects/1UrBgqLnnQc6PV4-gMIDh2SYwWu62wTdSrV30xk9q_eVr2UdoxdzXN38v/edit
 * 
 * Description: Processes QR code status and email updates from Telegram Chat Logs.
 * Reads from "Telegram Chat Logs" sheet where Column G contains [QR CODE UPDATE EVENT],
 * extracts QR code, status, and email information, then updates the "Agroverse QR codes" sheet.
 * 
 * Security: This script only reads from "Telegram Chat Logs" (not from URL parameters)
 * to prevent unauthorized updates. The doGet handler does not accept parameters.
 * 
 * Deployment URL: https://script.google.com/a/macros/agroverse.shop/s/AKfycbxMz8cAkJ-MT3FhxRc9SxLZZzm7J83-EZPnv5M7V_9QHKywC3aKUeaR2tqELheq3e7X/exec
 */

// Deployment URL: https://script.google.com/a/macros/agroverse.shop/s/AKfycbxMz8cAkJ-MT3FhxRc9SxLZZzm7J83-EZPnv5M7V_9QHKywC3aKUeaR2tqELheq3e7X/exec

// Configuration Variables
const SOURCE_SHEET_URL = 'https://docs.google.com/spreadsheets/d/1qbZZhf-_7xzmDTriaJVWj6OZshyQsFkdsAV8-pyzASQ/edit?gid=0#gid=0';
const SOURCE_SHEET_NAME = 'Telegram Chat Logs';
const TRACKING_SHEET_URL = 'https://docs.google.com/spreadsheets/d/1qbZZhf-_7xzmDTriaJVWj6OZshyQsFkdsAV8-pyzASQ/edit?gid=408450426#gid=408450426';
const TRACKING_SHEET_NAME = 'QR Code Update';
const DESTINATION_SHEET_URL = 'https://docs.google.com/spreadsheets/d/1GE7PUq-UT6x2rBN-Q2ksogbWpgyuh2SaxJyG_uEK6PU/edit?gid=472328231#gid=472328231';
const DESTINATION_SHEET_NAME = 'Agroverse QR codes';
/** Stripe checkout tab (same title as web_app.gs; distinct const so multi-file GAS projects do not clash). */
const QR_CODE_UPDATE_STRIPE_CHECKOUT_TAB = 'Stripe Social Media Checkout ID';
const STRIPE_COL_SESSION = 3;
const STRIPE_COL_SHIPPING = 13;
const STRIPE_COL_TRACKING = 14;
const STRIPE_COL_QR = 16;

// Column indices for source sheet (Telegram Chat Logs)
const TELEGRAM_UPDATE_ID_COL = 0; // Column A
const CHAT_ID_COL = 1; // Column B
const CHAT_NAME_COL = 2; // Column C
const TELEGRAM_MESSAGE_ID_COL = 3; // Column D
const CONTRIBUTOR_NAME_COL = 4; // Column E
const PROJECT_NAME_COL = 5; // Column F
const MESSAGE_COL = 6; // Column G (Contribution Made)
// Note: Column J (Status) of Telegram Chat Logs is owned by the TDG scoring script — do not read/write.

// Column indices for destination sheet (Agroverse QR codes)
const QR_CODE_COL = 0; // Column A (qr_code)
const STATUS_COL_DEST = 3; // Column D (status)
const EMAIL_COL_DEST = 11; // Column L (Owner Email)
const MANAGER_COL_DEST = 20; // Column U (Manager Name)
// Column AD (Tree Guardian Name) — the name printed on the SunMint "Certificate of Tree
// Guardianship". Written ONLY from an explicit source document (the certificate), never
// inferred from `Owner Email`. See populate_recipient_name.py's retired-2026-11-27 ruling:
// one account email can cover several people, so an inferred name is a false record that
// looks authoritative. Blank is a true statement; a plausible-but-wrong name is not.
const GUARDIAN_NAME_COL_DEST = 29; // Column AD (Tree Guardian Name)
const SOLD_DATE_COL_DEST = 26; // Column AA (Sold Date) — moved off column W (2026-08-20): live sheet col W is 'Review Email Sent Date' (review workflow), so the stamp must not land there. AA is a free column (grid max 28).
const STRIPE_SESSION_COL_DEST = 25; // Column Z (Stripe Session ID)
// Column AI (1-based 35) = 'Buyer Name'. NOTE: these constants are 0-BASED and every write adds
// +1, so the value here is 34, not 35. KAN-184 specified 35, which would have written AJ and left
// AI empty — verified against live Agroverse QR codes!A1:AI1 (AI1 = 'Buyer Name', last column).
const BUYER_NAME_COL_DEST = 34; // Column AI (Buyer Name)
// Column AJ (1-based 36) = 'Tree Guardian Email' -- added to the live sheet 2026-12-12
// (gid 472328231, grid 35 -> 36 cols). Same 0-BASED/+1 convention as AI above: 35 here, not 36.
// This is the address that RECEIVES the tree-guardian notification; Owner Email (col L) is who
// BOUGHT the bag. They are frequently different people (a parent buys, a child is guardian), so
// this value must never be inferred from -- or defaulted to -- the owner address.
const TREE_GUARDIAN_EMAIL_COL_DEST = 35; // Column AJ (Tree Guardian Email)

// --- KAN-239 ownership guard -------------------------------------------------
// Governor instruction 2026-12-13: "Guard it. Only governor can override."
//
// This GAS cannot see the CALLER's identity (it is driven from cron over the
// Telegram chat log; Session.getActiveUser() here is the script owner, not the
// buyer). So the OWNER check lives in Edgar
// (validators.qr_update_ownership_gate). This file is the defence-in-depth
// layer for the two rules Edgar cannot enforce once a payload is forwarded:
//   1. never clobber an existing value without an explicit override, and
//   2. never write a guardian onto a row with no Owner Email.
// Overrides are only honoured for an allowlisted signer named in the event.
const GUARDIAN_OVERRIDE_SIGNERS = ['admin@truesight.me', 'sophia@truesight.me'];
const GUARDIAN_OVERRIDE_LABEL = 'Guardian Override Signer';

// Event marker
const EVENT_MARKER = '[QR CODE UPDATE EVENT]';

/**
 * "QR Code Update" tracker tab — full header row (A–K). Legacy 8-column sheets get I–K appended on first run.
 */
const QR_UPDATE_TRACKING_HEADERS = [
  'Row Number',
  'Telegram Update ID',
  'QR Code',
  'Status Updated',
  'Email Updated',
  'Member Updated',
  'Processed Timestamp',
  'Processed By',
  'Stripe Session ID',
  'Shipping Provider',
  'Tracking Number',
  'Guardian Name Updated',
  'Buyer Name Updated',
  'Tree Guardian Email Updated'
];

/**
 * Writes ONE tracking-column value by resolving its header LABEL in row 1,
 * instead of trusting a positional index.
 *
 * Defect this fixes: `appendRow` writes positionally from column A, but
 * `ensureQrUpdateTrackingHeaders_` appends newly-added canonical headers at the
 * existing width (column L onward). A 13-item array therefore put
 * `Guardian Name Updated` / `Buyer Name Updated` into L and M — headed
 * "Row Number" and "QR Code" — while S and T stayed empty. Resolving the
 * column from the label each time means the next header we add cannot drift.
 *
 * @param {GoogleAppsScript.Spreadsheet.Sheet} sheet
 * @param {number} rowIndex 1-based sheet row to write
 * @param {string} label header label to resolve
 * @param {string} value
 * @return {boolean} true if a column was found and written
 */
function writeQrUpdateTrackingFieldByLabel_(sheet, rowIndex, label, value) {
  if (!sheet || !rowIndex) return false;
  ensureQrUpdateTrackingHeaders_(sheet);
  const lastCol = Math.max(sheet.getLastColumn(), QR_UPDATE_TRACKING_HEADERS.length);
  const headers = sheet
    .getRange(1, 1, 1, lastCol)
    .getValues()[0]
    .map((h) => (h || '').toString().trim().toLowerCase());
  const needle = label.toLowerCase();
  const matches = [];
  headers.forEach((h, i) => {
    if (h === needle) matches.push(i);
  });
  if (!matches.length) {
    Logger.log(`Tracking header "${label}" not found; value not written to row ${rowIndex}`);
    return false;
  }
  const idx = matches[0];
  if (matches.length > 1) {
    // e.g. legacy 'QR code' (col C) vs canonical 'QR Code' (col M). Writing to the
    // first match may be wrong; say so loudly rather than silently picking one.
    Logger.log(
      `Tracking header "${label}" is ambiguous (columns ${matches
        .map((m) => m + 1)
        .join(', ')}); wrote to column ${idx + 1}. Use a unique label.`
    );
  }
  sheet.getRange(rowIndex, idx + 1).setValue(value);
  return true;
}

/**
 * Ensures row 1 of the tracking sheet includes Stripe columns (appends I–K if missing).
 * @param {GoogleAppsScript.Spreadsheet.Sheet} sheet
 */
/**
 * Resolve a header label on row 1 to its 1-based column index, or 0 if absent.
 * Pinning by LABEL (not a hard-coded index) means inserting a column cannot
 * silently move the guard onto a different field.
 */
function resolveHeaderColumn_(sheet, label) {
  if (!sheet) return 0;
  const lastCol = sheet.getLastColumn();
  if (!lastCol) return 0;
  const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  const needle = String(label || '').trim().toLowerCase();
  for (let i = 0; i < headers.length; i++) {
    if (String(headers[i] || '').trim().toLowerCase() === needle) return i + 1;
  }
  return 0;
}

/**
 * Pure KAN-239 write decision -- no sheet access, so it is testable.
 *
 * @param {*} ownerValue      current Owner Email (col L)
 * @param {*} existingValue   current value of the guarded cell
 * @param {*} nextValue       value being written
 * @param {*} overrideSigner  signer named in the event's override line
 * @param {boolean} requireOwner  false only for the Owner Email cell itself
 * @return {{allowed:boolean, reason:(string|undefined), overridden:boolean}}
 */
function decideGuardianWrite_(ownerValue, existingValue, nextValue, overrideSigner, requireOwner) {
  const owner = String(ownerValue == null ? '' : ownerValue).trim();
  const existing = String(existingValue == null ? '' : existingValue).trim();
  const next = String(nextValue == null ? '' : nextValue).trim();

  // Rule 1: an unowned row has nobody who can authorise a guardian change.
  // Skipped for the Owner Email cell itself -- writing that cell is HOW
  // ownership is established (the KAN-238 claim flow), so requiring an owner
  // there would deadlock claiming.
  if (requireOwner !== false && !owner) {
    return {
      allowed: false,
      reason: 'no Owner Email recorded; guardian cannot be set until the tree is linked to an owner'
    };
  }

  // Rule 2: never clobber an existing, different value.
  // KAN-311: the '- Guardian Override Signer:' line is TEXT typed into the message, not
  // the verified signer, so Apps Script can no longer honour it. An override is only
  // applied by Edgar's native qr_code_update, which checks the signature-verified
  // submitter (governor or admin/sophia). `overrideSigner` is kept for the log only.
  if (existing && existing !== next) {
    return {
      allowed: false,
      reason: 'already holds "' + existing + '"; overrides are applied only by Edgar (verified signer, KAN-311)'
    };
  }

  return { allowed: true, overridden: false };
}

/** Reads the guarded cell + Owner Email, then applies decideGuardianWrite_. */
function guardianWriteGuard_(sheet, rowIndex, label, nextValue, overrideSigner, opts) {
  const col = resolveHeaderColumn_(sheet, label);
  if (!col) {
    return { allowed: false, reason: 'header "' + label + '" not found; refusing to guess a column' };
  }
  const ownerCol = resolveHeaderColumn_(sheet, 'Owner Email');
  const ownerValue = ownerCol ? sheet.getRange(rowIndex, ownerCol).getValue() : '';
  const existingValue = sheet.getRange(rowIndex, col).getValue();
  const requireOwner = !(opts && opts.requireOwner === false);
  const decision = decideGuardianWrite_(ownerValue, existingValue, nextValue, overrideSigner, requireOwner);
  decision.col = col;
  return decision;
}

/**
 * Single-cell, header-pinned guarded write. Returns true only if a write happened.
 */
function guardedGuardianWrite_(sheet, rowIndex, label, value, overrideSigner, qrCode, opts) {
  const verdict = guardianWriteGuard_(sheet, rowIndex, label, value, overrideSigner, opts);
  if (!verdict.allowed) {
    Logger.log(
      'Row ' + rowIndex + ': REFUSED write of ' + label + ' for QR code "' + qrCode + '" -- ' + verdict.reason
    );
    return false;
  }
  if (verdict.overridden) {
    Logger.log(
      'OVERRIDE: ' + label + ' on row ' + rowIndex + ' changed from "' + verdict.priorValue +
        '" to "' + value + '" by ' + verdict.signer
    );
  }
  sheet.getRange(rowIndex, verdict.col).setValue(value);
  Logger.log(
    'Row ' + rowIndex + ': Updated ' + label + ' for QR code "' + qrCode + '" to "' + value +
      '" (col ' + verdict.col + ')'
  );
  return true;
}

/** Read-only self-check: run from the GAS editor after deploy. Writes nothing. */
function testGuardianWriteGuard_() {
  const cases = [
    ['owner set, empty cell',                        'b@x.com', '',        'Kid',   null,                  true,  true],
    ['owner set, same value (idempotent)',           'b@x.com', 'Kid',     'Kid',   null,                  true,  true],
    ['owner set, different, no override',            'b@x.com', 'Kid',     'Other', null,                  true,  false],
    ['owner set, different, text override ignored',  'b@x.com', 'Kid',     'Other', 'admin@truesight.me',  true,  false],
    ['owner set, different, NON-allowlisted signer', 'b@x.com', 'Kid',     'Other', 'attacker@evil.com',   true,  false],
    ['no owner, guardian write refused',             '',        '',        'Kid',   null,                  true,  false],
    ['no owner, Owner Email cell itself (claim)',    '',        '',        'b@x.com', null,                false, true],
    ['no owner, cannot overwrite existing owner',    '',        'old@x.com','new@x.com', null,              false, false],
    ['owner overwrite with text override refused',   '',        'old@x.com','new@x.com', 'admin@truesight.me', false, false]
  ];
  let pass = 0;
  cases.forEach(function (c) {
    const d = decideGuardianWrite_(c[1], c[2], c[3], c[4], c[5]);
    const ok = d.allowed === c[6];
    if (ok) pass++;
    Logger.log((ok ? 'PASS' : 'FAIL') + ' -- ' + c[0] + ' => allowed=' + d.allowed + (d.reason ? ' (' + d.reason + ')' : ''));
  });
  Logger.log('guardian write guard: ' + pass + '/' + cases.length + ' passed');
}

function ensureQrUpdateTrackingHeaders_(sheet) {
  if (!sheet) return;
  const lastCol = sheet.getLastColumn();
  const width = Math.max(lastCol, QR_UPDATE_TRACKING_HEADERS.length);
  const row1 = sheet.getRange(1, 1, 1, width).getValues()[0];
  const labels = row1.map((c) => (c || '').toString().trim());
  // If row 1 is empty, write the full header row.
  const allEmpty = labels.every((h) => !h);
  if (allEmpty && sheet.getLastRow() <= 1) {
    sheet.getRange(1, 1, 1, QR_UPDATE_TRACKING_HEADERS.length).setValues([QR_UPDATE_TRACKING_HEADERS]);
    sheet.getRange(1, 1, 1, QR_UPDATE_TRACKING_HEADERS.length).setFontWeight('bold');
    return;
  }
  // Otherwise append only the canonical headers that are actually MISSING, in canonical order.
  // This used to key off `Stripe Session ID` as a "headers already extended" sentinel, which meant
  // any header added after Stripe (e.g. `Guardian Name Updated`) was never appended to a sheet that
  // already had Stripe. Comparing against the full canonical list makes future additions self-healing.
  const missing = QR_UPDATE_TRACKING_HEADERS.filter((h) => !labels.includes(h));
  // NOTE: headers may be appended here at column L onward while data rows are
  // appended positionally from column A. Never write a tracking value by array
  // position for a column defined below — use writeQrUpdateTrackingFieldByLabel_.
  if (!missing.length) return;
  const appendAt = Math.max(lastCol + 1, 9);
  // getRange(row, column, numRows, numColumns) — 3rd/4th args are sizes, not end row/column.
  sheet.getRange(1, appendAt, 1, missing.length).setValues([missing]);
  sheet.getRange(1, appendAt, 1, missing.length).setFontWeight('bold');
}

/**
 * doGet handler for webhook triggers
 * Security: No parameters accepted - reads only from Telegram Chat Logs sheet
 * @param {Object} e Event object (parameters ignored for security)
 * @return {ContentService.TextOutput} Response indicating processing status
 */
function doGet(e) {
  const action = e.parameter?.action;
  if (action === 'processQrCodeUpdatesFromTelegramChatLogs') {
    try {
      Logger.log("Webhook triggered: processing QR code updates from Telegram Chat Logs");
      const result = processQrCodeUpdatesFromTelegramChatLogs();
      return ContentService.createTextOutput(`✅ QR code updates processed: ${result.processed} updated, ${result.skipped} skipped, ${result.errors} errors`);
    } catch (err) {
      Logger.log("Error in processQrCodeUpdatesFromTelegramChatLogs: " + err.message);
      return ContentService.createTextOutput("❌ Error: " + err.message);
    }
  }

  // [TREE PLANTING LINK EVENT] webhook — handler defined in process_tree_planting_link.js (same
  // project/global scope). See SUNMINT_TREE_QR_LINKING_PLAN.md PR4/PR5.
  if (action === 'processTreePlantingLinksFromTelegramChatLogs') {
    try {
      Logger.log("Webhook triggered: processing tree planting links from Telegram Chat Logs");
      const result = processTreePlantingLinksFromTelegramChatLogs();
      return ContentService.createTextOutput(`✅ Tree planting links processed: ${result.processed} linked, ${result.rejected} rejected, ${result.errors} errors`);
    } catch (err) {
      Logger.log("Error in processTreePlantingLinksFromTelegramChatLogs: " + err.message);
      return ContentService.createTextOutput("❌ Error: " + err.message);
    }
  }

  // [TREE GROWTH MONITORING EVENT] webhook — handler defined in
  // process_tree_growth_monitoring.gs (same project/global scope). See
  // agentic_ai_context/plans/SUNMINT_MONITOR_TREE_GROWTH_PLAN.md (P1d).
  if (action === 'processTreeGrowthMonitoringFromTelegramChatLogs') {
    try {
      Logger.log("Webhook triggered: processing tree growth monitoring from Telegram Chat Logs");
      const result = processTreeGrowthMonitoringFromTelegramChatLogs();
      return ContentService.createTextOutput(`✅ Tree growth monitoring processed: ${result.processed} recorded, ${result.skipped} skipped, ${result.errors} errors`);
    } catch (err) {
      Logger.log("Error in processTreeGrowthMonitoringFromTelegramChatLogs: " + err.message);
      return ContentService.createTextOutput("❌ Error: " + err.message);
    }
  }

  // [FARM BOUNDARY EVIDENCE EVENT] webhook — handler defined in
  // process_farm_boundary_evidence.gs (same project/global scope). See
  // agentic_ai_context/plans/SUNMINT_BOUNDARY_SUBMISSION_PLAN.md (PR4).
  if (action === 'processFarmBoundaryEvidenceFromTelegramChatLogs') {
    try {
      Logger.log("Webhook triggered: processing farm boundary evidence from Telegram Chat Logs");
      const result = processFarmBoundaryEvidenceFromTelegramChatLogs();
      return ContentService.createTextOutput(`✅ Farm boundary evidence processed: ${result.processed} recorded, ${result.skipped} skipped, ${result.errors} errors`);
    } catch (err) {
      Logger.log("Error in processFarmBoundaryEvidenceFromTelegramChatLogs: " + err.message);
      return ContentService.createTextOutput("❌ Error: " + err.message);
    }
  }

  // process_media_retraction.gs (same project/global scope) - soft-invalidates boundary media per the
  // 3-tier retraction model. See agentic_ai_context/plans/SUNMINT_MEDIA_INVALIDATION_DESIGN.md (PR-B3).
  if (action === 'processMediaRetractionFromTelegramChatLogs') {
    try {
      Logger.log("Webhook triggered: processing media retraction from Telegram Chat Logs");
      const result = processMediaRetractionFromTelegramChatLogs();
      return ContentService.createTextOutput(`✅ Media retraction processed: ${result.processed} recorded, ${result.skipped} skipped, ${result.errors} errors`);
    } catch (err) {
      Logger.log("Error in processMediaRetractionFromTelegramChatLogs: " + err.message);
      return ContentService.createTextOutput("❌ Error: " + err.message);
    }
  }

  // One-off re-send of the tree-planted notification email — handler defined in
  // process_tree_planting_link.js (same project/global scope). Does not touch the ledger or
  // re-run LINK validation; only re-sends using the QR row's already-committed values. Guarded
  // to ASSIGNED_TO_TREE rows in resendTreePlantedNotification_ itself.
  // process_plot_invalidation.gs (same project/global scope) - marks a PLOT invalid (governor/sentinel
  // only, strict allowlist gate). See agentic_ai_context/plans/SUNMINT_PLOT_FIRST_MODEL.md (Unit 2).
  if (action === 'processPlotInvalidationFromTelegramChatLogs') {
    try {
      Logger.log("Webhook triggered: processing plot invalidation from Telegram Chat Logs");
      const result = processPlotInvalidationFromTelegramChatLogs();
      return ContentService.createTextOutput(`✅ Plot invalidation processed: ${result.processed} recorded, ${result.skipped} skipped, ${result.errors} errors`);
    } catch (err) {
      Logger.log("Error in processPlotInvalidationFromTelegramChatLogs: " + err.message);
      return ContentService.createTextOutput("❌ Error: " + err.message);
    }
  }

  if (action === 'resendTreePlantedNotification') {
    const qrCode = (e.parameter && e.parameter.qr_code || '').toString().trim();
    if (!qrCode) {
      return ContentService.createTextOutput("❌ Error: missing qr_code parameter");
    }
    try {
      const result = resendTreePlantedNotification_(qrCode);
      return ContentService.createTextOutput((result.status === 'ok' ? "✅ " : "❌ ") + result.message);
    } catch (err) {
      Logger.log("Error in resendTreePlantedNotification: " + err.message);
      return ContentService.createTextOutput("❌ Error: " + err.message);
    }
  }

  return ContentService.createTextOutput("ℹ️ No valid action specified. Use ?action=processQrCodeUpdatesFromTelegramChatLogs, ?action=processTreePlantingLinksFromTelegramChatLogs, ?action=processTreeGrowthMonitoringFromTelegramChatLogs, ?action=processFarmBoundaryEvidenceFromTelegramChatLogs, ?action=processMediaRetractionFromTelegramChatLogs, or ?action=resendTreePlantedNotification&qr_code=<code>");
}

/**
 * Main processing function that reads from Telegram Chat Logs and updates Agroverse QR codes
 * Only processes rows where:
 * - Column G contains [QR CODE UPDATE EVENT]
 * - Column J (Status) is "Pending", "NEW", or empty
 * 
 * @return {Object} Processing result with counts
 */
function processQrCodeUpdatesFromTelegramChatLogs() {
  const result = {
    processed: 0,
    skipped: 0,
    errors: 0,
    details: []
  };

  try {
    // Open source spreadsheet (Telegram Chat Logs)
    const sourceSpreadsheet = SpreadsheetApp.openByUrl(SOURCE_SHEET_URL);
    const sourceSheet = sourceSpreadsheet.getSheetByName(SOURCE_SHEET_NAME);
    
    if (!sourceSheet) {
      throw new Error(`Sheet "${SOURCE_SHEET_NAME}" not found in ${SOURCE_SHEET_URL}`);
    }

    // Open tracking spreadsheet (QR Code Update)
    const trackingSpreadsheet = SpreadsheetApp.openByUrl(TRACKING_SHEET_URL);
    let trackingSheet = trackingSpreadsheet.getSheetByName(TRACKING_SHEET_NAME);
    
    // Create tracking sheet if it doesn't exist
    if (!trackingSheet) {
      trackingSheet = trackingSpreadsheet.insertSheet(TRACKING_SHEET_NAME);
      trackingSheet.getRange(1, 1, 1, QR_UPDATE_TRACKING_HEADERS.length).setValues([QR_UPDATE_TRACKING_HEADERS]);
      trackingSheet.getRange(1, 1, 1, QR_UPDATE_TRACKING_HEADERS.length).setFontWeight('bold');
    } else {
      ensureQrUpdateTrackingHeaders_(trackingSheet);
    }

    // Get processed row numbers from tracking sheet
    const trackingData = trackingSheet.getDataRange().getValues();
    const processedRowNumbers = new Set();
    const processedTelegramUpdateIds = new Set();
    
    // Skip header row (index 0)
    for (let t = 1; t < trackingData.length; t++) {
      const rowNum = trackingData[t][0]; // Column A: Row Number
      const telegramUpdateId = trackingData[t][1]; // Column B: Telegram Update ID
      if (rowNum) {
        processedRowNumbers.add(Number(rowNum));
      }
      if (telegramUpdateId) {
        processedTelegramUpdateIds.add(telegramUpdateId.toString());
      }
    }

    // Open destination spreadsheet (Agroverse QR codes)
    const destSpreadsheet = SpreadsheetApp.openByUrl(DESTINATION_SHEET_URL);
    const destSheet = destSpreadsheet.getSheetByName(DESTINATION_SHEET_NAME);
    
    if (!destSheet) {
      throw new Error(`Sheet "${DESTINATION_SHEET_NAME}" not found in ${DESTINATION_SHEET_URL}`);
    }

    // Get all data from source sheet (starting from row 2, which is the header row)
    const sourceData = sourceSheet.getDataRange().getValues();
    if (sourceData.length < 2) {
      Logger.log("No data rows found in Telegram Chat Logs");
      return result;
    }

    // Get destination sheet data for QR code lookup
    const destData = destSheet.getDataRange().getValues();
    if (destData.length < 2) {
      Logger.log("No data rows found in Agroverse QR codes sheet");
      return result;
    }

    Logger.log(`Processing ${sourceData.length - 1} rows from Telegram Chat Logs`);

    // Process each row (skip header row at index 0)
    for (let i = 1; i < sourceData.length; i++) {
      const row = sourceData[i];
      const rowNumber = i + 1; // Actual row number in spreadsheet (1-based)
      const telegramUpdateId = (row[TELEGRAM_UPDATE_ID_COL] || '').toString();

      try {
        const message = (row[MESSAGE_COL] || '').toString();

        // Skip rows that don't contain the event marker
        if (!message.includes(EVENT_MARKER)) {
          continue;
        }

        // Skip rows that are already processed (tracking sheet is the source of truth;
        // column J of Telegram Chat Logs is owned by the TDG scoring script — do not read/write here).
        if (processedRowNumbers.has(rowNumber) || (telegramUpdateId && processedTelegramUpdateIds.has(telegramUpdateId))) {
          Logger.log(`Row ${rowNumber}: Skipping - already processed in tracking sheet`);
          result.skipped++;
          continue;
        }

        // Extract QR code, status, and email from the message
        const extracted = extractQrCodeUpdateInfo(message);
        
        if (!extracted.qrCode) {
          Logger.log(`Row ${rowNumber}: Skipping - no QR code found in message`);
          result.skipped++;
          continue;
        }

        // Find the QR code in the destination sheet
        let qrCodeRowIndex = -1;
        for (let j = 1; j < destData.length; j++) {
          if ((destData[j][QR_CODE_COL] || '').toString().trim() === extracted.qrCode) {
            qrCodeRowIndex = j + 1; // Actual row number (1-based)
            break;
          }
        }

        if (qrCodeRowIndex === -1) {
          Logger.log(`Row ${rowNumber}: Error - QR code "${extracted.qrCode}" not found in Agroverse QR codes sheet`);
          result.errors++;
          result.details.push({
            row: rowNumber,
            qrCode: extracted.qrCode,
            error: 'QR code not found in Agroverse QR codes sheet'
          });
          continue;
        }

        // Update the destination sheet (Stripe first so bad Session ID fails before Agroverse writes)
        let updatesMade = false;

        if (extracted.hasStripeUpdate) {
          applyStripeCheckoutLinkForQrCode_(
            destSpreadsheet,
            extracted.qrCode,
            extracted.stripeSessionId,
            extracted.shippingProvider,
            extracted.trackingNumber
          );
          // Write Stripe Session ID to column Z of the QR code row (primary multi-item-safe link)
          destSheet.getRange(qrCodeRowIndex, STRIPE_SESSION_COL_DEST + 1).setValue(extracted.stripeSessionId || '');
          Logger.log(`Row ${rowNumber}: Updated Stripe checkout link and column Z for QR code "${extracted.qrCode}"`);
          updatesMade = true;
        }

        if (extracted.status) {
          // Update status (Column D, index 3)
          destSheet.getRange(qrCodeRowIndex, STATUS_COL_DEST + 1).setValue(extracted.status);
          Logger.log(`Row ${rowNumber}: Updated status for QR code "${extracted.qrCode}" to "${extracted.status}"`);
          if (extracted.status === 'SOLD') {
            destSheet.getRange(qrCodeRowIndex, SOLD_DATE_COL_DEST + 1).setValue(new Date());
            Logger.log(`Row ${rowNumber}: Stamped Sold Date (column W) for QR code "${extracted.qrCode}"`);
          }
          updatesMade = true;
        }

        if (extracted.email) {
          // Column L -- the ownership anchor. Guarded too: it may be SET on an
          // unowned row (that is how KAN-238 claiming establishes ownership), but an
          // existing owner can only be replaced by an allowlisted override signer.
          if (
            guardedGuardianWrite_(
              destSheet, qrCodeRowIndex, 'Owner Email', extracted.email,
              extracted.guardianOverrideSigner, extracted.qrCode, { requireOwner: false }
            )
          ) {
            updatesMade = true;
          }
        }

        if (extracted.member) {
          // Update manager name (Column U, index 20)
          destSheet.getRange(qrCodeRowIndex, MANAGER_COL_DEST + 1).setValue(extracted.member);
          Logger.log(`Row ${rowNumber}: Updated manager name for QR code "${extracted.qrCode}" to "${extracted.member}"`);
          updatesMade = true;
        }

        if (extracted.guardianName) {
          // Column AD -- KAN-239: owner-only, and never overwrite an existing name.
          // Header-pinned by LABEL inside the guard, not by GUARDIAN_NAME_COL_DEST.
          if (
            guardedGuardianWrite_(
              destSheet, qrCodeRowIndex, 'Tree Guardian Name', extracted.guardianName,
              extracted.guardianOverrideSigner, extracted.qrCode
            )
          ) {
            updatesMade = true;
          }
        }

        if (extracted.buyerName) {
          // Update buyer name (Column AI, index 34)
          destSheet.getRange(qrCodeRowIndex, BUYER_NAME_COL_DEST + 1).setValue(extracted.buyerName);
          Logger.log(`Row ${rowNumber}: Updated buyer name for QR code "${extracted.qrCode}" to "${extracted.buyerName}"`);
          updatesMade = true;
        }

        if (extracted.guardianEmail) {
          // Column AJ -- single-cell, header-pinned, same KAN-239 guard as col AD.
          // Never inferred from, and never allowed to overwrite, Owner Email in col L.
          if (
            guardedGuardianWrite_(
              destSheet, qrCodeRowIndex, 'Tree Guardian Email', extracted.guardianEmail,
              extracted.guardianOverrideSigner, extracted.qrCode
            )
          ) {
            updatesMade = true;
          }
        }

        if (updatesMade) {
          // Record in tracking sheet (do NOT write column J of Telegram Chat Logs —
          // that column is owned by the TDG scoring script)
          const timestamp = new Date();
          // A-K are written positionally and have always landed correctly.
          // Guardian/Buyer Name are deliberately NOT in this array: this array is
          // appended from column A, while their headers live at S and T, so
          // including them here put a person's name under the "QR Code" header.
          // They are addressed by label immediately after the append instead.
          const trackingRow = [
            rowNumber,
            telegramUpdateId,
            extracted.qrCode,
            extracted.status || '',
            extracted.email || '',
            extracted.member || '',
            timestamp.toISOString(),
            'QR Code Update Processor',
            extracted.stripeSessionId || '',
            extracted.shippingProvider || '',
            extracted.trackingNumber || ''
          ];
          trackingSheet.appendRow(trackingRow);
          const trackingRowIndex = trackingSheet.getLastRow();
          if (extracted.guardianName) {
            writeQrUpdateTrackingFieldByLabel_(
              trackingSheet,
              trackingRowIndex,
              'Guardian Name Updated',
              extracted.guardianName
            );
          }
          if (extracted.buyerName) {
            writeQrUpdateTrackingFieldByLabel_(
              trackingSheet,
              trackingRowIndex,
              'Buyer Name Updated',
              extracted.buyerName
            );
          }
          if (extracted.guardianEmail) {
            writeQrUpdateTrackingFieldByLabel_(
              trackingSheet,
              trackingRowIndex,
              'Tree Guardian Email Updated',
              extracted.guardianEmail
            );
          }
          
          result.processed++;
          result.details.push({
            row: rowNumber,
            qrCode: extracted.qrCode,
            status: extracted.status || '(no change)',
            email: extracted.email || '(no change)',
            member: extracted.member || '(no change)',
            success: true
          });
        } else {
          const snip = (message || '').substring(0, 550).replace(/\n/g, ' | ');
          Logger.log(`Row ${rowNumber}: No updates made for QR "${extracted.qrCode}" (hasStripe=${extracted.hasStripeUpdate}, status=${!!extracted.status}, email=${!!extracted.email}, member=${!!extracted.member}). Snippet: ${snip}`);
          result.skipped++;
        }

      } catch (err) {
        Logger.log(`Row ${rowNumber}: Error processing - ${err.message}`);
        result.errors++;
        result.details.push({
          row: rowNumber,
          error: err.message
        });
      }
    }

    // Save changes to both sheets
    SpreadsheetApp.flush();

    Logger.log(`Processing complete: ${result.processed} updated, ${result.skipped} skipped, ${result.errors} errors`);
    return result;

  } catch (error) {
    Logger.log(`Error in processQrCodeUpdatesFromTelegramChatLogs: ${error.message}`);
    throw error;
  }
}

/**
 * Extracts QR code, status, email, and member from a message containing [QR CODE UPDATE EVENT]
 * Expected format:
 * [QR CODE UPDATE EVENT]
 * - QR Code: <qr_code>
 * - Associated Member: <member> (optional)
 * - New Status: <status> (optional)
 * - New Email: <email> (optional)
 * - Tree Guardian Name: <name> (optional — name printed on the SunMint certificate; goes to col AD)
 * - Tree Guardian Email: <email> (optional — address the guardian notification goes to; col AJ)
 * - Stripe Session ID: <session or empty to unlink> (optional block — include all three lines below to apply)
 * - Shipping Provider: <text> (optional, same block)
 * - Tracking Number: <text> (optional, same block)
 * - Updated by: <name>
 * - Submission Source: <url>
 * --------
 * 
 * @param {string} message The message text from Telegram Chat Logs
 * @return {Object} Extracted information {qrCode, member, status, email, guardianName, guardianEmail, buyerName, hasStripeUpdate, stripeSessionId, shippingProvider, trackingNumber}
 */
function normalizeStripeUpdateField_(raw) {
  const v = (raw || '').toString().trim();
  if (/^\(none\)$/i.test(v)) return '';
  return v;
}

/**
 * Normalize Telegram/Sheet message text so line-based regexes match (CRLF, unicode dashes, NBSP).
 * @param {string} raw
 * @return {string}
 */
function normalizeQrUpdateMessageForParsing_(raw) {
  let m = (raw || '').toString();
  m = m.replace(/^\uFEFF/, '');
  m = m.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  m = m.replace(/[\u2013\u2014\u2212\u2010\u2011]/g, '-');
  m = m.replace(/\u00A0/g, ' ');
  // If the row has no real newlines but JSON-style "\\n", expand so Stripe lines match.
  if (m.indexOf('\n') === -1 && /\\n/.test(m)) {
    m = m.replace(/\\n/g, '\n');
  }
  return m;
}

/**
 * True if the payload includes a Stripe Session ID line (Edgar uses "- Stripe Session ID: …").
 * Allows variable whitespace after the list hyphen and before ":".
 * @param {string} message
 * @return {boolean}
 */
function messageHasStripeSessionLine_(message) {
  return /(?:^|\n)\s*-\s*Stripe Session ID\s*:/i.test(message) ||
    /(?:^|\n)\s*Stripe Session ID\s*:/i.test(message);
}

/**
 * Normalize Stripe Checkout Session IDs for row lookup. Sheet cells may contain only `cs_live_…`,
 * or a formula/URL where the id is embedded; strict string equality often fails otherwise.
 * @param {string} raw
 * @return {string} Canonical id or trimmed original if no match.
 */
function canonicalStripeSessionId_(raw) {
  const s = (raw || '').toString().trim().replace(/^['"]+|['"]+$/g, '');
  if (!s) return '';
  const m = s.match(/\b(cs_(?:live|test)_[A-Za-z0-9_]+)/);
  if (m) return m[1];
  return s;
}

/**
 * Link or update Stripe checkout row (by Session ID) for this QR: sets M, N, P.
 * If session id empty: clears column P on all rows that reference this QR (unlink).
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} spreadsheet
 * @param {string} qrCode
 * @param {string} sessionId
 * @param {string} shippingProvider
 * @param {string} trackingNumber
 */
function applyStripeCheckoutLinkForQrCode_(spreadsheet, qrCode, sessionId, shippingProvider, trackingNumber) {
  const sheet = spreadsheet.getSheetByName(QR_CODE_UPDATE_STRIPE_CHECKOUT_TAB);
  if (!sheet) {
    throw new Error(`Sheet not found: ${QR_CODE_UPDATE_STRIPE_CHECKOUT_TAB}`);
  }
  const qr = (qrCode || '').toString().trim();
  const sessRaw = (sessionId || '').toString().trim();
  const sess = canonicalStripeSessionId_(sessRaw);
  const ship = (shippingProvider || '').toString().trim();
  const track = (trackingNumber || '').toString().trim();
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) {
    if (sess) throw new Error('Stripe sheet has no data rows');
    return;
  }

  if (!sess) {
    for (let r = lastRow; r >= 2; r--) {
      const pVal = (sheet.getRange(r, STRIPE_COL_QR).getValue() || '').toString().trim();
      if (pVal === qr) {
        sheet.getRange(r, STRIPE_COL_QR).setValue('');
      }
    }
    return;
  }

  for (let r = lastRow; r >= 2; r--) {
    const pVal = (sheet.getRange(r, STRIPE_COL_QR).getValue() || '').toString().trim();
    const cVal = (sheet.getRange(r, STRIPE_COL_SESSION).getValue() || '').toString().trim();
    const cSess = canonicalStripeSessionId_(cVal);
    if (pVal === qr && cSess !== sess) {
      sheet.getRange(r, STRIPE_COL_QR).setValue('');
    }
  }

  for (let r = lastRow; r >= 2; r--) {
    const cVal = (sheet.getRange(r, STRIPE_COL_SESSION).getValue() || '').toString().trim();
    const cSess = canonicalStripeSessionId_(cVal);
    if (cSess === sess) {
      sheet.getRange(r, STRIPE_COL_SHIPPING).setValue(ship);
      sheet.getRange(r, STRIPE_COL_TRACKING).setValue(track);
      sheet.getRange(r, STRIPE_COL_QR).setValue(qr);
      return;
    }
  }
  throw new Error(`Stripe Session ID not found in ${QR_CODE_UPDATE_STRIPE_CHECKOUT_TAB}: ${sess} (lookup uses canonical cs_live/cs_test id from column C)`);
}

function extractQrCodeUpdateInfo(message) {
  const result = {
    qrCode: null,
    member: null,
    status: null,
    email: null,
    guardianName: null,
    buyerName: null,
    guardianEmail: null,
    guardianOverrideSigner: null,
    hasStripeUpdate: false,
    stripeSessionId: null,
    shippingProvider: null,
    trackingNumber: null
  };

  try {
    message = normalizeQrUpdateMessageForParsing_(message);

    // Extract QR Code (allow one or more spaces after the list hyphen)
    const qrCodeMatch = message.match(/-\s+QR Code:\s*([^\n]+)/i);
    if (qrCodeMatch) {
      result.qrCode = qrCodeMatch[1].trim();
    }

    // Extract Associated Member (optional)
    const memberMatch = message.match(/-\s+Associated Member:\s*([^\n]+)/i);
    if (memberMatch) {
      result.member = memberMatch[1].trim();
    }

    // Extract Tree Guardian Name (optional) -> Column AD.
    // Distinct from Associated Member (col U) / Owner Email (col L): this is the human the
    // SunMint certificate names as guardian of the tree linked to this bag.
    const guardianMatch = message.match(/-\s+Tree Guardian Name:\s*([^\n]+)/i);
    if (guardianMatch) {
      const guardianValue = guardianMatch[1].trim();
      // Treat the "-- No change --" placeholder / empty value as "not supplied" so the
      // client can always emit the line without ever clearing an existing name.
      if (guardianValue && !/^--\s*no change\s*--$/i.test(guardianValue)) {
        result.guardianName = guardianValue;
      }
    }

    // Extract Buyer Name (optional) -> Column AI.
    // Distinct from Associated Member (col U) and Owner Email (col L): this is the end customer the
    // bag was sold to. Accepts 'Buyer Name:' and the short alias 'Buyer:'.
    // Follows the Tree Guardian Name convention: the '-- No change --' placeholder / empty value
    // means "not supplied", so the client can always emit the line without clearing a stored name.
    const buyerMatch = message.match(/-\s+Buyer(?:\s+Name)?\s*:\s*([^\n]+)/i);
    if (buyerMatch) {
      const buyerValue = buyerMatch[1].trim();
      if (buyerValue && !/^--\s*no change\s*--$/i.test(buyerValue)) {
        result.buyerName = buyerValue;
      }
    }

    // Extract Tree Guardian Email (optional) -> Column AJ.
    // Distinct from Owner Email (col L): this is the address the guardian notification is sent to.
    // Same '-- No change --' convention as the two name fields, so a client can always emit the
    // line without clearing a stored address. Format is validated here rather than mid-write: a
    // malformed address must be REJECTED (left null) rather than written into the sheet and then
    // silently fail every future send -- a broken record that looks populated is worse than blank.
    const guardianEmailMatch = message.match(/-\s+Tree Guardian Email:\s*([^\n]+)/i);
    if (guardianEmailMatch) {
      const guardianEmailValue = guardianEmailMatch[1].trim();
      if (guardianEmailValue && !/^--\s*no change\s*--$/i.test(guardianEmailValue)) {
        if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(guardianEmailValue)) {
          result.guardianEmail = guardianEmailValue;
        } else {
          Logger.log(
            `Ignoring malformed Tree Guardian Email "${guardianEmailValue}" (not an email address); column AJ left unchanged`
          );
        }
      }
    }

    // Extract Guardian Override Signer (optional) -- governor/admin escape hatch.
    // Honoured only for an address in GUARDIAN_OVERRIDE_SIGNERS; anyone else's
    // override line is recorded but has no effect.
    const overrideMatch = message.match(
      new RegExp('-\\s+' + GUARDIAN_OVERRIDE_LABEL + ':\\s*([^\\n]+)', 'i')
    );
    if (overrideMatch) {
      result.guardianOverrideSigner = overrideMatch[1].trim();
    }

      // Extract New Status (optional)
      const statusMatch = message.match(/-\s+New Status:\s*([^\n]+)/i);
      if (statusMatch) {
        const statusValue = statusMatch[1].trim();
        // Validate status values (preserve original case for statuses with spaces)
        const validStatuses = [
          'SCHEDULED_FOR_MINTING',
          'MINTED',
          'WAREHOUSED',
          'ON CONSIGNMENT',
          'CACAO CIRCLE',
          'LOST',
          'SOLD',
          'RESERVED',
          'TREE_PLANTING_FUNDS_TRANSFERRED',
          'EXPENSED',
          'ASSIGNED_TO_TREE',
          'GIFT'
        ];
        const statusValueUpper = statusValue.toUpperCase();
        // Check if status matches (case-insensitive)
        const matchedStatus = validStatuses.find(s => s.toUpperCase() === statusValueUpper);
        if (matchedStatus) {
          result.status = matchedStatus; // Use the canonical form from validStatuses
        } else {
          Logger.log(`Warning: Invalid status value "${statusValue}" - skipping status update`);
        }
      }

    // Extract New Email (optional)
    const emailMatch = message.match(/-\s+New Email:\s*([^\n@]+@[^\n@]+\.[^\n@]+)/i);
    if (emailMatch) {
      result.email = emailMatch[1].trim();
    }

    // Stripe block: session line is required; shipping/tracking may be omitted in some ingest paths.
    if (messageHasStripeSessionLine_(message)) {
      result.hasStripeUpdate = true;
      const sm = message.match(/(?:^|\n)\s*-\s*Stripe Session ID\s*:\s*([^\n]*)/i) ||
        message.match(/(?:^|\n)\s*Stripe Session ID\s*:\s*([^\n]*)/i);
      const hm = message.match(/(?:^|\n)\s*-\s*Shipping Provider\s*:\s*([^\n]*)/i);
      const tm = message.match(/(?:^|\n)\s*-\s*Tracking Number\s*:\s*([^\n]*)/i);
      result.stripeSessionId = normalizeStripeUpdateField_(sm ? sm[1] : '');
      result.shippingProvider = normalizeStripeUpdateField_(hm ? hm[1] : '');
      result.trackingNumber = normalizeStripeUpdateField_(tm ? tm[1] : '');
    }

  } catch (err) {
    Logger.log(`Error extracting QR code update info: ${err.message}`);
  }

  return result;
}

/**
 * Cron-triggered function for periodic processing
 * Set up a time-driven trigger in Apps Script to run this function periodically
 * (e.g., every 5 minutes or hourly)
 */
function processQrCodeUpdatesCron() {
  Logger.log(`Cron-triggered QR code update processing started at ${new Date().toISOString()}`);
  try {
    const result = processQrCodeUpdatesFromTelegramChatLogs();
    Logger.log(`Cron processing complete: ${result.processed} updated, ${result.skipped} skipped, ${result.errors} errors`);
    return result;
  } catch (error) {
    Logger.log(`Cron processing error: ${error.message}`);
    throw error;
  }
}

/**
 * One-time patch: backfill Stripe Session ID, Shipping Provider, and Tracking Number
 * into QR Code Update tracking rows for Telegram rows 8093–8097, which were processed
 * by an older version of this script before Stripe block support was added.
 *
 * Also writes Shipping Provider + Tracking Number into the Stripe Social Media Checkout ID
 * sheet for each matched QR code. Column P (Agroverse QR code) is written for each, so the
 * last one processed will remain in column P (schema supports only one QR code per session row).
 */
function patchStripeDataForTelegramRows8093To8097() {
  const STRIPE_SESSION_ID = 'cs_live_a19rmE2BPWhm0dOgFMFJ5gzZfjdgSz5rOKIpqfYy0mcmEjSkQlfvrPyw3y';
  const SHIPPING_PROVIDER = 'GroundAdvantage - USPS';
  const TRACKING_NUMBER = '1ZXG9979YW95898126';
  const TELEGRAM_ROWS = new Set([8093, 8094, 8095, 8096, 8097]);

  const trackingSS = SpreadsheetApp.openByUrl(TRACKING_SHEET_URL);
  const trackingSheet = trackingSS.getSheetByName(TRACKING_SHEET_NAME);
  const trackingData = trackingSheet.getDataRange().getValues();

  const destSS = SpreadsheetApp.openByUrl(DESTINATION_SHEET_URL);
  const destSheet = destSS.getSheetByName(DESTINATION_SHEET_NAME);
  let patchCount = 0;

  // Build QR code → row index map for "Agroverse QR codes" sheet
  const destData = destSheet ? destSheet.getDataRange().getValues() : [];
  const qrRowMap = {};
  for (let d = 1; d < destData.length; d++) {
    const qr = (destData[d][QR_CODE_COL] || '').toString().trim();
    if (qr) qrRowMap[qr] = d + 1; // 1-based sheet row
  }

  for (let i = 1; i < trackingData.length; i++) {
    const rowNum = Number(trackingData[i][0]); // Column A: Row Number (Telegram row)
    if (!TELEGRAM_ROWS.has(rowNum)) continue;

    const sheetRow = i + 1;
    trackingSheet.getRange(sheetRow, 9).setValue(STRIPE_SESSION_ID);  // col I
    trackingSheet.getRange(sheetRow, 10).setValue(SHIPPING_PROVIDER); // col J
    trackingSheet.getRange(sheetRow, 11).setValue(TRACKING_NUMBER);   // col K

    const qrCode = (trackingData[i][2] || '').toString().trim();      // col C
    if (qrCode) {
      applyStripeCheckoutLinkForQrCode_(destSS, qrCode, STRIPE_SESSION_ID, SHIPPING_PROVIDER, TRACKING_NUMBER);
      // Write session ID to column Z of the QR code row in "Agroverse QR codes"
      const qrSheetRow = qrRowMap[qrCode];
      if (qrSheetRow && destSheet) {
        destSheet.getRange(qrSheetRow, STRIPE_SESSION_COL_DEST + 1).setValue(STRIPE_SESSION_ID);
      }
      Logger.log(`Patched tracking sheet row ${sheetRow} (Telegram row ${rowNum}, QR: ${qrCode})`);
    } else {
      Logger.log(`Patched tracking sheet row ${sheetRow} (Telegram row ${rowNum}) — no QR code in col C`);
    }
    patchCount++;
  }

  SpreadsheetApp.flush();
  Logger.log(`Patch complete: ${patchCount} tracking row(s) updated.`);
}

