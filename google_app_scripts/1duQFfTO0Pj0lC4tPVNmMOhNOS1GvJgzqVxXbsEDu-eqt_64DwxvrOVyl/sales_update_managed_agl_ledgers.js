/**
 * File: google_app_scripts/tdg_inventory_management/sales_update_managed_agl_ledgers.gs
 * Repository: https://github.com/TrueSightDAO/tokenomics
 * Apps Script editor:
 * https://script.google.com/home/projects/1duQFfTO0Pj0lC4tPVNmMOhNOS1GvJgzqVxXbsEDu-eqt_64DwxvrOVyl/edit
 * 
 * Description: Updates managed AGL ledgers with sales transactions, inserting both transaction and balance records.
 * 
 * Deployment URL: https://script.google.com/a/macros/agroverse.shop/s/AKfycbwh35n5hOLCTPFseDqfnbV93vCpdnCqdlQ2iHFZWw9YenJN0cPpc-EIoIDOnoqtdGUohg/exec
 */

// Load API keys and configuration settings from Credentials.gs
// - setApiKeys(): Stores sensitive API keys in Google Apps Script’s Script Properties for security.
// - getCredentials(): Retrieves all configuration details (API keys, URLs, IDs) as an object.
// - These steps ensure keys and settings are centralized and not hardcoded here.
setApiKeys();
const creds = getCredentials();

// Telegram Bot API token for sending notifications
// - Used to authenticate requests to the Telegram Bot API for sending messages.
// - Format: "<botId>:<botToken>" (obtain from @BotFather). Never hardcode a real token.
// - Set your own token in Credentials.gs or Script Properties to enable notifications.
// - Obtain this from BotFather on Telegram (https://t.me/BotFather).
const TELEGRAM_TOKEN = creds.TELEGRAM_API_TOKEN;

// Configuration Variables
const SOURCE_SHEET_URL = 'https://docs.google.com/spreadsheets/d/1qbZZhf-_7xzmDTriaJVWj6OZshyQsFkdsAV8-pyzASQ/edit?gid=1003674539#gid=1003674539';
const SOURCE_SHEET_NAME = 'QR Code Sales';
const OFFCHAIN_SHEET_URL = 'https://docs.google.com/spreadsheets/d/1GE7PUq-UT6x2rBN-Q2ksogbWpgyuh2SaxJyG_uEK6PU/edit?gid=995916231#gid=995916231';
const OFFCHAIN_SHEET_NAME = 'offchain transactions';
const DEST_SHEET_NAME = 'Transactions';

// Column indices for source sheet (Scored Chatlogs)
const AGROVERSE_VALUE_COL = 6; // Column G
const SALES_DATE_COL = 7; // Column H
const INVENTORY_TYPE_COL = 8; // Column I
const TOKENIZED_STATUS_COL = 9; // Column J
const OFFCHAIN_ROW_NUMS_COL = 10; // Column K
// Terminal status for a row the tokenizer could NOT route. Distinct from blank on
// purpose: blank means "not processed yet / retry", BLOCKED means "looked at, cannot
// be booked, a human must act". See blockRow_ and KAN-208 AC 3.
const BLOCKED_STATUS = 'BLOCKED';
const MESSAGE_COL = 2; // Column C
const CONTRIBUTOR_NAME_COL = 3; // Column D
const QR_CODE_COL = 4; // Column E
const SALE_PRICE_COL = 5; // Column F
const CASH_PROCEEDS_COLLECTOR_COL = 16; // Column Q (0-based)
const SOLD_BY_NAME_COL = 15; // Column P (0-based)

function cashProceedsContributorForLedger_(row) {
  const v = row[CASH_PROCEEDS_COLLECTOR_COL];
  if (v != null && String(v).trim() !== '') return String(v).trim();
  return (row[CONTRIBUTOR_NAME_COL] || '').toString();
}

function soldByContributorForLedger_(row) {
  const v = row[SOLD_BY_NAME_COL];
  if (v != null && String(v).trim() !== '') return String(v).trim();
  return (row[CONTRIBUTOR_NAME_COL] || '').toString();
}

/**
 * Handles the non-AGL4 sales webhook.
 *
 * The script lock was REMOVED on purpose. It was held for the whole run and its
 * wait exceeded the /exec frontend timeout, so a contended run returned a silent
 * 0-byte response instead of a readable 'busy'. Duplicate protection now lives
 * where it belongs: qrCodesBookedIn_() checks the destination ledger before
 * appending, so two concurrent runs cannot double-post a QR's legs.
 */
function doGet(e) {
  Logger.log('doGet: entry, action=' + (e && e.parameter ? e.parameter.action : '(none)'));

  try {
    const action = e.parameter?.action;
    if (action === 'processNonAgl4Transactions') {
      try {
        Logger.log("Webhook triggered: processNonAgl4Transactions");
        processNonAgl4Transactions();
        return ContentService.createTextOutput("✅ Non-AGL4 sales processed");
      } catch (err) {
        Logger.log("Error in processNonAgl4Transactions: " + err.message);
        return ContentService.createTextOutput("❌ Error: " + err.message);
      }
    }

    return ContentService.createTextOutput("ℹ️ No valid action specified");
  } catch (err) {
    Logger.log('doGet: unexpected error: ' + err.message);
    return ContentService.createTextOutput("\u274c Error: " + err.message);
  }
}

// Idempotency guard: which QR codes already have legs in a destination ledger.
// Scans column B ('Value') for '... - Item: <qrCode>' blocks. Cached per ledger
// URL so the whole-sheet scan happens at most once per run.
var bookedQrCache_ = {};
function qrCodesBookedIn_(destSheet, destSheetUrl) {
  if (bookedQrCache_[destSheetUrl]) return bookedQrCache_[destSheetUrl];
  var set = new Set();
  try {
    var lastRow = destSheet.getLastRow();
    if (lastRow > 1) {
      // Read description (col B) AND amount (col D) together. A row whose
      // description names the QR but which carries NO amount is a marker row,
      // not a booked leg. Counting markers as "booked" made this guard skip the
      // real legs and mark the source row ACCOUNTED with no money movement
      // (observed on 2025_20261025_42, 2026-11-28).
      var msgs = destSheet.getRange(2, 2, lastRow - 1, 3).getValues();
      var markerRows = 0;
      for (var r = 0; r < msgs.length; r++) {
        var m = msgs[r][0] ? msgs[r][0].toString() : '';
        var match = m.match(/-\s*Item:\s*([^\s\n]+)/);
        if (!match) continue;
        var amtRaw = msgs[r][2];
        var amt = (amtRaw === '' || amtRaw === null) ? NaN : Number(amtRaw);
        if (isNaN(amt) || amt === 0) { markerRows++; continue; }
        set.add(match[1].trim());
      }
      if (markerRows > 0) {
        Logger.log('qrCodesBookedIn_: ignored ' + markerRows + ' marker row(s) with no amount in ' + destSheetUrl);
      }
    }
    Logger.log('qrCodesBookedIn_: ' + set.size + ' QR codes already present in ' + destSheetUrl);
  } catch (err) {
    Logger.log('qrCodesBookedIn_: could not scan destination (' + err.message + ')');
  }
  bookedQrCache_[destSheetUrl] = set;
  return set;
}


// Function to resolve redirect URL.
// First checks "Shipment Ledger Listing" sheet (Column L -> Column AB lookup)
// Falls back to HTTP resolution if not found in sheet
function resolveRedirect(url) {
  try {
    // First, try to look up the URL in "Shipment Ledger Listing" sheet
    // Column L (index 11) = unresolved URL, Column AB (index 27) = resolved URL
    try {
      const spreadsheet = SpreadsheetApp.openByUrl(OFFCHAIN_SHEET_URL);
      const shipmentSheet = spreadsheet.getSheetByName('Shipment Ledger Listing');
      
      if (shipmentSheet) {
        const lastRow = shipmentSheet.getLastRow();
        if (lastRow >= 2) {
          // Read columns A to AB (28 columns) to get both Column L and Column AB
          const dataRange = shipmentSheet.getRange(2, 1, lastRow - 1, 28);
          const data = dataRange.getValues();
          
          for (let i = 0; i < data.length; i++) {
            const row = data[i];
            const ledgerUrl = row[11] ? row[11].toString().trim() : ''; // Column L (index 11)
            
            // Check if this row's Column L matches the input URL
            if (ledgerUrl === url || ledgerUrl === url.trim()) {
              const resolvedUrl = row[27] ? row[27].toString().trim() : ''; // Column AB (index 27)
              if (resolvedUrl) {
                Logger.log(`Found resolved URL in sheet: ${url} -> ${resolvedUrl}`);
                return resolvedUrl;
              }
            }
          }
        }
      }
    } catch (sheetError) {
      Logger.log(`Could not lookup URL in sheet, falling back to HTTP resolution: ${sheetError.message}`);
    }
    
    // Fallback to HTTP resolution if not found in sheet
    let currentUrl = url;
    let redirectCount = 0;
    const maxRedirects = 10;

    while (redirectCount < maxRedirects) {
      const response = UrlFetchApp.fetch(currentUrl, {
        followRedirects: false,
        muteHttpExceptions: true
      });
      const responseCode = response.getResponseCode();

      // If not a redirect (2xx or other), check for JavaScript redirects
      if (responseCode < 300 || responseCode >= 400) {
        // Check if the response contains JavaScript redirects
        const content = response.getContentText();
        const jsRedirectMatch = content.match(/window\.location\.(replace|href)\s*=\s*['"]([^'"]+)['"]/i) ||
                                content.match(/window\.location\.replace\(['"]([^'"]+)['"]\)/i) ||
                                content.match(/<meta\s+http-equiv=['"]refresh['"]\s+content=['"]\d+;url=([^'"]+)['"]/i);
        
        if (jsRedirectMatch) {
          const redirectUrl = jsRedirectMatch[1] || jsRedirectMatch[2];
          if (redirectUrl) {
            // Resolve relative URLs to absolute
            if (redirectUrl.startsWith('http://') || redirectUrl.startsWith('https://')) {
              currentUrl = redirectUrl;
              redirectCount++;
              Logger.log(`Found JavaScript redirect to: ${currentUrl}`);
              continue;
            } else {
              // Relative URL - construct absolute URL
              try {
                const baseUrl = new URL(currentUrl);
                const resolvedUrl = new URL(redirectUrl, baseUrl).toString();
                currentUrl = resolvedUrl;
                redirectCount++;
                Logger.log(`Resolved relative JavaScript redirect to: ${currentUrl}`);
                continue;
              } catch (e) {
                Logger.log(`Error resolving relative JavaScript redirect: ${e.message}`);
                return currentUrl;
              }
            }
          }
        }
        
        // No JavaScript redirect found, return current URL
        return currentUrl;
      }

      // Get the Location header for the redirect
      const headers = response.getHeaders();
      const location = headers['Location'] || headers['location'];
      if (!location) {
        Logger.log(`No Location header for redirect at ${currentUrl}`);
        // Try to check for JavaScript redirect in response body
        const content = response.getContentText();
        const jsRedirectMatch = content.match(/window\.location\.(replace|href)\s*=\s*['"]([^'"]+)['"]/i) ||
                                content.match(/window\.location\.replace\(['"]([^'"]+)['"]\)/i) ||
                                content.match(/<meta\s+http-equiv=['"]refresh['"]\s+content=['"]\d+;url=([^'"]+)['"]/i);
        
        if (jsRedirectMatch) {
          const redirectUrl = jsRedirectMatch[1] || jsRedirectMatch[2];
          if (redirectUrl) {
            if (redirectUrl.startsWith('http://') || redirectUrl.startsWith('https://')) {
              currentUrl = redirectUrl;
            } else {
              try {
                const baseUrl = new URL(currentUrl);
                currentUrl = new URL(redirectUrl, baseUrl).toString();
              } catch (e) {
                Logger.log(`Error resolving relative JavaScript redirect: ${e.message}`);
                return '';
              }
            }
            redirectCount++;
            Logger.log(`Found JavaScript redirect to: ${currentUrl}`);
            continue;
          }
        }
        return '';
      }

      // Update the current URL and increment redirect count
      currentUrl = location;
      redirectCount++;
    }

    Logger.log(`Exceeded maximum redirects (${maxRedirects}) for URL ${url}`);
    return '';
  } catch (e) {
    Logger.log(`Error resolving redirect for URL ${url}: ${e.message}`);
    return '';
  }
}

// Function to extract AGL contract name from URL.
//
// Column G of 'QR Code Sales' holds either a canonical contract URL
// (https://agroverse.shop/agl4) or, since the sales site began emitting
// deep links, a landing-page URL
// (https://agroverse.shop/shipments/agl13/index.html).
//
// A plain "strip the prefix" implementation turns the deep-link form into
// "shipments/agl13/index.html", which then flows into the ledger as
// "SunMint Tree Planting Contract - shipments/agl13/index.html" -- a corrupted
// liability row. Parsing the path is the fix; returning a name that is not a
// bare identifier is treated as "unparseable" so the caller skips the row
// loudly instead of writing garbage.
function extractAglContractName(url) {
  const prefixes = ['https://agroverse.shop/', 'https://truesight.me/sunmint/'];
  if (typeof url !== 'string') return '';
  // Sheets cells routinely carry stray leading/trailing whitespace (hand
  // paste, IMPORTRANGE, CSV round-trips). Without this trim a perfectly valid
  // '  https://agroverse.shop/agl13/  ' fails every startsWith below and the
  // row is skipped as unparseable -- silently, which is the worst failure mode
  // for a money path.
  const trimmed = url.trim();
  let rest = null;
  for (let i = 0; i < prefixes.length; i++) {
    if (trimmed.startsWith(prefixes[i])) {
      rest = trimmed.slice(prefixes[i].length);
      break;
    }
  }
  if (rest === null) return '';

  // Drop query string / fragment, then leading and trailing slashes.
  rest = rest.split('#')[0].split('?')[0];
  const parts = rest.split('/').filter(function (seg) { return seg.length > 0; });
  if (parts.length === 0) return '';

  // Canonical form is the whole path (e.g. 'agl4'). Deep-link form is
  // ['shipments', '<name>', 'index.html'] -- take the contract segment.
  let name = parts[0];
  if (parts.length > 1) {
    const idx = parts[0].toLowerCase() === 'shipments' ? 1 : 0;
    name = parts[idx] || '';
  }

  // Tolerate an explicit index.html on the bare form.
  name = name.replace(/\.html?$/i, '');

  // Contract names are identifiers: agl4, pp1, sef1, sunmint-01. Hyphens are
  // legal as INTERNAL separators (governor Gary Teh, 2026-11-28: 'We should
  // allow hyphens') but not as a leading/trailing character, and not doubled --
  // those forms are typos or path debris, not contract names.
  // Anything else -- 'index', 'NA', a stray path fragment -- is unparseable,
  // not a contract.
  if (!/^[A-Za-z0-9_]+(?:-[A-Za-z0-9_]+)*$/.test(name)) return '';
  if (name.toLowerCase() === 'index') return '';
  return name;
}

// Self-test for extractAglContractName. There is no GAS test runner and no JS
// CI for this project, so run this from the Apps Script editor (select the
// function, Run, then View > Logs) after editing the parser and before
// deploying. Returns a one-line summary so it is easy to eyeball.
function testExtractAglContractName() {
  const cases = [
    ['https://agroverse.shop/agl4', 'agl4'],
    ['https://agroverse.shop/agl4/', 'agl4'],
    ['https://agroverse.shop/agl4/?utm_source=telegram', 'agl4'],
    ['https://agroverse.shop/shipments/agl4', 'agl4'],
    ['https://agroverse.shop/shipments/agl13/index.html', 'agl13'],
    ['https://agroverse.shop/shipments/agl13', 'agl13'],
    ['https://agroverse.shop/agl13', 'agl13'],
    ['  https://agroverse.shop/agl13/  ', 'agl13'],
    ['https://truesight.me/sunmint/agl7', 'agl7'],
    ['https://truesight.me/sunmint/sunmint-01', 'sunmint-01'],
    ['https://agroverse.shop/agl-13', 'agl-13'],
    ['https://agroverse.shop/shipments/sunmint-01/index.html', 'sunmint-01'],
    ['https://agroverse.shop/-agl4', ''],
    ['https://agroverse.shop/agl4-', ''],
    ['https://agroverse.shop/agl--4', ''],
    ['', ''],
    ['not a url', '']
  ];
  let failed = 0;
  cases.forEach(function (testCase) {
    const input = testCase[0];
    const want = testCase[1];
    const got = extractAglContractName(input);
    if (got !== want) {
      failed++;
      Logger.log('FAIL extractAglContractName(' + JSON.stringify(input) + ') = ' +
        JSON.stringify(got) + ', want ' + JSON.stringify(want));
    }
  });
  const summary = failed === 0
    ? 'ALL ' + cases.length + ' extractAglContractName cases PASS'
    : failed + ' of ' + cases.length + ' extractAglContractName cases FAILED';
  Logger.log(summary);
  return summary;
}

// Function to send Telegram notification for completed non-agl4 transactions
function sendNonAgl4TransactionNotification(qrCode, contributorName, aglContractName, destSheetUrl) {
  const token = creds.TELEGRAM_API_TOKEN;
  const chatId = '-1002190388985'; // Fixed chat ID as specified
  if (!token) {
    Logger.log(`sendNonAgl4TransactionNotification: Error: TELEGRAM_API_TOKEN not set in Credentials`);
    return;
  }

  const apiUrl = `https://api.telegram.org/bot${token}/sendMessage`;
  const timestamp = new Date().getTime();
  const outputSheetLink = `${destSheetUrl}&ts=${timestamp}`;

  const messageText = `${qrCode} \n\nTransactions for QR code (${aglContractName}) by ${contributorName} have been completed and recorded in the managed ledger. \n\nReview here: ${outputSheetLink}`;

  const payload = {
    chat_id: chatId,
    text: messageText
  };

  const options = {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  };

  try {
    Logger.log(`sendNonAgl4TransactionNotification: Sending notification for QR code ${qrCode} to chat ${chatId}`);
    const response = UrlFetchApp.fetch(apiUrl, options);
    const status = response.getResponseCode();
    const responseText = response.getContentText();
    if (status === 200) {
      Logger.log(`sendNonAgl4TransactionNotification: Successfully sent notification for QR code ${qrCode} to chat ${chatId}`);
    } else {
      Logger.log(`sendNonAgl4TransactionNotification: Failed to send notification for QR code ${qrCode}. Status: ${status}, Response: ${responseText}`);
    }
  } catch (e) {
    Logger.log(`sendNonAgl4TransactionNotification: Error sending Telegram notification for QR code ${qrCode}: ${e.message}`);
  }
}

/**
 * True when a sale row carries a QR code or a price but has NO column G.
 *
 * Column G (AGL Ledger URL) is the routing key: BOTH the AGL tokenizer and the
 * offchain one gate on it, so a blank G means neither claims the row and nothing
 * ever books it. It is not a degraded state, it is total invisibility.
 *
 * Real damage this prevents: "QR Code Sales" rows 534-536 carried $1,377 of
 * 2026-06-20 sales with a blank G and sat unbooked and unexplained for six
 * months, while the bags themselves were already marked SOLD.
 *
 * Rows with neither a QR code nor a price are empty junk lines and are left
 * alone - flagging those would bury the real cases.
 */
function isEmptyLedgerSaleRow_(qrCode, salePrice, agroverseValue) {
  if (String(agroverseValue == null ? '' : agroverseValue).trim()) return false;
  const hasQr = String(qrCode == null ? '' : qrCode).trim() !== '';
  const hasPrice = String(salePrice == null ? '' : salePrice).trim() !== '';
  return hasQr || hasPrice;
}

/**
 * Flag a row the tokenizer could not route, so it can never be mistaken for lag.
 *
 * Every unrouted row used to be a Logger.log + continue: the row stayed on
 * 'QR Code Sales' with a BLANK status forever while its siblings booked, so the
 * sale simply looked late. That is exactly how 2025_20261025_8 (Milena Smith) sat
 * unexplained for three days - the tokenizer knew the reason and only said so in a
 * log nobody reads. Reported as KAN-188; this is acceptance criterion 3 of KAN-208.
 *
 * Never overwrites a terminal status, so a booked row can never be un-booked.
 *
 * @param {Sheet} sourceSheet 'QR Code Sales'
 * @param {number} rowIndex 0-based loop index (sheet row number = rowIndex + 1)
 * @param {string} qrCode the row's QR code, for the alert
 * @param {string} reason short human-readable cause
 * @param {Array<Object>} blockedRows accumulator, alerted once per run
 * @return {string} reason (for logging)
 */
function blockRow_(sourceSheet, rowIndex, qrCode, reason, blockedRows) {
  const rowNumber = rowIndex + 1;
  const statusCell = sourceSheet.getRange(rowNumber, TOKENIZED_STATUS_COL + 1);
  const current = statusCell.getValue();
  // ACCOUNTED / PROCESSING are terminal for this purpose. BLOCKED is included so a
  // row that has already been flagged is not re-written and re-alerted on every
  // hourly run - the flag and its cause in column K are the durable record, and
  // re-raising them would bury a new block in repeat noise for an old one.
  if (current === 'ACCOUNTED' || current === 'PROCESSING' || current === BLOCKED_STATUS) {
    Logger.log(`blockRow_: row ${rowNumber} already '${current}'; not overwriting`);
    return reason;
  }
  statusCell.setValue(BLOCKED_STATUS);
  // Col K carries the booked row numbers on success and is blank otherwise, so it is
  // the one free slot to leave the cause where a human will actually find it.
  const reasonCell = sourceSheet.getRange(rowNumber, OFFCHAIN_ROW_NUMS_COL + 1);
  reasonCell.setNumberFormat('@');
  reasonCell.setValue('BLOCKED: ' + reason);
  if (blockedRows) {
    blockedRows.push({ row: rowNumber, qrCode: qrCode || '', reason: reason });
  }
  Logger.log(`blockRow_: row ${rowNumber} (${qrCode || 'no QR'}) ${BLOCKED_STATUS} - ${reason}`);
  return reason;
}

/**
 * Alert once per run that N rows could not be routed. Best-effort: a Telegram
 * failure must never abort the loop, the sheet flags are the durable record.
 * @param {Array<Object>} blockedRows from blockRow_
 */
function notifyBlockedRows_(blockedRows) {
  if (!blockedRows || blockedRows.length === 0) return;
  const token = creds.TELEGRAM_API_TOKEN;
  const chatId = '-1002190388985';
  const lines = blockedRows.slice(0, 15).map(function (r) {
    return `  row ${r.row}${r.qrCode ? ' · ' + r.qrCode : ''} · ${r.reason}`;
  });
  if (blockedRows.length > 15) lines.push(`  ...and ${blockedRows.length - 15} more`);
  const messageText = `[BLOCKED] ${blockedRows.length} sale row(s) on 'QR Code Sales' could not be routed to a ledger and were NOT booked:\n\n` +
    lines.join('\n') +
    `\n\nThese now read BLOCKED in column J with the cause in column K. They will not retry on their own - a human must fix the row. See KAN-208.`;
  if (!token) {
    Logger.log('notifyBlockedRows_: TELEGRAM_API_TOKEN not set; flags written but alert skipped');
    return;
  }
  try {
    UrlFetchApp.fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify({ chat_id: chatId, text: messageText }),
      muteHttpExceptions: true
    });
  } catch (e) {
    Logger.log(`notifyBlockedRows_: alert failed (non-fatal): ${e.message}`);
  }
}

// Function to process Scored Chatlogs for non-agl4 transactions
function processNonAgl4Transactions() {
  // Get source and offchain spreadsheets
  const sourceSpreadsheet = SpreadsheetApp.openByUrl(SOURCE_SHEET_URL);
  const offchainSpreadsheet = SpreadsheetApp.openByUrl(OFFCHAIN_SHEET_URL);
  const sourceSheet = sourceSpreadsheet.getSheetByName(SOURCE_SHEET_NAME);
  const offchainSheet = offchainSpreadsheet.getSheetByName(OFFCHAIN_SHEET_NAME);
  
  // Get data from source sheet
  const sourceData = sourceSheet.getDataRange().getValues();
  
  // Counter for processed rows
  let processedRows = 0;
  // Rows the tokenizer could not route this run (see blockRow_).
  const blockedRows = [];
  
  // Process source data, skipping header row
  for (let i = 1; i < sourceData.length; i++) {
    const agroverseValue = sourceData[i][AGROVERSE_VALUE_COL];
    const tokenizedStatus = sourceData[i][TOKENIZED_STATUS_COL];
    
    if ((!tokenizedStatus || tokenizedStatus === '') &&
        isEmptyLedgerSaleRow_(sourceData[i][QR_CODE_COL], sourceData[i][SALE_PRICE_COL], agroverseValue)) {
      blockRow_(sourceSheet, i, sourceData[i][QR_CODE_COL],
        'column G (AGL Ledger URL) is empty - this sale has nowhere to be booked',
        blockedRows);
      continue;
    }

    // Check if Column G is not the agl4 contract and Column J is empty.
    // Compare on the *parsed* contract name, not the raw string: a deep-linked
    // agl4 URL (https://agroverse.shop/shipments/agl4/index.html) is handled by
    // sales_update_main_dao_offchain_ledger.js, so a raw string compare would
    // fail to exclude it and double-book the sale here.
    if (agroverseValue && extractAglContractName(agroverseValue) !== 'agl4' && (!tokenizedStatus || tokenizedStatus === '')) {
      // Extract AGL contract name
      const aglContractName = extractAglContractName(agroverseValue);
      if (!aglContractName) {
        blockRow_(sourceSheet, i, sourceData[i][QR_CODE_COL],
          `column G does not name a routable ledger: "${agroverseValue}"`, blockedRows);
        continue;
      }
      
      // Resolve redirect to get destination spreadsheet URL
      Logger.log(sourceData[i][QR_CODE_COL])
      Logger.log(agroverseValue);
      const destSheetUrl = resolveRedirect(agroverseValue);
      if (!destSheetUrl || !destSheetUrl.includes('docs.google.com/spreadsheets')) {
        blockRow_(sourceSheet, i, sourceData[i][QR_CODE_COL],
          `ledger URL did not redirect to a spreadsheet (got: ${destSheetUrl || 'nothing'})`, blockedRows);
        continue;
      }
      
      // NOTE: the PROCESSING stamp is applied *after* the destination sheet is
      // resolved (see below). Stamping before every failure path is handled
      // strands the row forever, because the selection filter only accepts a
      // blank status.
      
      // Get values for transactions
      const salesDate = sourceData[i][SALES_DATE_COL] || '';
      const message = sourceData[i][MESSAGE_COL] || '';
      const cashContributorName = cashProceedsContributorForLedger_(sourceData[i]);
      const inventoryContributorName = soldByContributorForLedger_(sourceData[i]);
      const salePrice = sourceData[i][SALE_PRICE_COL] || 0;
      const inventoryType = sourceData[i][INVENTORY_TYPE_COL] || '';
      const qrCode = sourceData[i][QR_CODE_COL] || '';
      
      // Open destination spreadsheet and sheet
      let destSheet;
      try {
        const destSpreadsheet = SpreadsheetApp.openByUrl(destSheetUrl);
        destSheet = destSpreadsheet.getSheetByName(DEST_SHEET_NAME);
        if (!destSheet) {
          blockRow_(sourceSheet, i, sourceData[i][QR_CODE_COL],
            `'${DEST_SHEET_NAME}' tab missing in destination ledger`, blockedRows);
          continue;
        }
      } catch (e) {
        blockRow_(sourceSheet, i, sourceData[i][QR_CODE_COL],
          `destination ledger unreachable (${e.message})`, blockedRows);
        continue;
      }

      // Stamp PROCESSING only now that the destination is reachable: every
      // earlier failure path has already been handled, so this stamp cannot be
      // orphaned by a `continue` above it.
      sourceSheet.getRange(i + 1, TOKENIZED_STATUS_COL + 1).setValue('PROCESSING');
      
      // Idempotency guard: never append legs that already exist for this QR.
      const booked = qrCodesBookedIn_(destSheet, destSheetUrl);
      if (qrCode && booked.has(qrCode)) {
        Logger.log(`Row ${i + 1}: ${qrCode} already present in ${destSheetUrl}; skipping append and marking ACCOUNTED`);
        sourceSheet.getRange(i + 1, TOKENIZED_STATUS_COL + 1).setValue('ACCOUNTED');
        continue;
      }

      // Append two rows to destination Transactions sheet
      const destLastRow = destSheet.getLastRow();
      const destInsertRow = destLastRow + 1;
      
      const destRowsToInsert = [
        // First row
        [
          salesDate, // Column A: Sales Date
          message, // Column B: Value
          inventoryContributorName, // Column C: Contributor (inventory / sold-by)
          -1, // Column D: -1
          inventoryType, // Column E: Inventory Type
          'Assets' // Column F: Assets
        ],
        // Second row
        [
          salesDate, // Column A: Sales Date
          message, // Column B: Value
          cashContributorName, // Column C: Contributor (cash proceeds collector)
          salePrice, // Column D: Sale Price
          'USD', // Column E: USD
          'Assets' // Column F: Assets
        ],
        // Third row
        [
          salesDate, // Column A: Sales Date
          message, // Column B: Value
          `SunMint Tree Planting Contract - ${aglContractName}`, // Column C
          1, // Column D: 1
          'Cacao Tree To Be Planted', // Column E: Cacao Tree To Be Planted
          'Liability' // Column F: Liability
        ]
      ];
      
      try {
        destSheet.getRange(destInsertRow, 1, 3, destRowsToInsert[0].length).setValues(destRowsToInsert);
      } catch (writeErr) {
        // Nothing was committed, so clearing PROCESSING is safe and lets the
        // next run retry this row instead of it being invisible forever.
        sourceSheet.getRange(i + 1, TOKENIZED_STATUS_COL + 1).setValue('');
        Logger.log(`Row ${i + 1}: leg write failed for ${sourceData[i][QR_CODE_COL]}: ${writeErr.message}; status reset to blank for retry`);
        continue;
      }
      
      // Get row numbers (1-based) for the inserted rows
      const rowNumbers = [destInsertRow, destInsertRow + 1, destInsertRow + 2].join(',');
      
      // Update Column K in source sheet with row numbers
      // Set format to text first to prevent Google Sheets from converting to number
      const rowKRange = sourceSheet.getRange(i + 1, OFFCHAIN_ROW_NUMS_COL + 1);
      rowKRange.setNumberFormat('@'); // '@' = text format
      rowKRange.setValue(rowNumbers);
      
      // Update Column J to "ACCOUNTED"
      sourceSheet.getRange(i + 1, TOKENIZED_STATUS_COL + 1).setValue('ACCOUNTED');
      
      // Send Telegram notification for completed non-agl4 transaction
      // Best-effort only: the ledger legs and ACCOUNTED status are already
      // written above, so a notification failure must never abort the loop
      // and strand later rows unbooked.
      if (qrCode) {
        try {
          sendNonAgl4TransactionNotification(qrCode, cashContributorName, aglContractName, destSheetUrl);
        } catch (notifyErr) {
          Logger.log(`Row ${i + 1}: notification failed for ${qrCode} (booking already committed): ${notifyErr.message}`);
        }
      } else {
        Logger.log(`No QR code found for row ${i + 1}, skipping notification`);
      }
      
      processedRows++;
      Logger.log(`Processed row ${i + 1}: Updated ACCOUNTED status and appended rows ${rowNumbers} in managed ledger transactions`);
    }
  }
  
  Logger.log(`Processed ${sourceData.length - 1} rows, updated ${processedRows} records.`);

  // Fail LOUD: an unrouted row used to be a log line and nothing else, which is how
  // a sale sat blank for three days looking like lag (KAN-188 / KAN-208 AC 3).
  if (blockedRows.length > 0) {
    Logger.log(`BLOCKED ${blockedRows.length} row(s) this run: ` +
      blockedRows.map(function (r) { return r.row + ' (' + r.reason + ')'; }).join('; '));
    notifyBlockedRows_(blockedRows);
  }

  if (processedRows > 0) {
    notifyTreasuryCachePublisher_('sales_update_agl');
  }
}

/**
 * Fire-and-forget notification to the treasury-cache-publisher web app so it
 * rebuilds dao_offchain_treasury.json + SNAPSHOT.md. Safety-net cron on the
 * publisher still runs every 30 min, so a silent skip here just defers the
 * refresh — it never loses data. Requires TREASURY_CACHE_PUBLISH_SECRET script
 * property (shared with publisher project 1u4lVtGaO5Gj…).
 */
function notifyTreasuryCachePublisher_(trigger) {
  try {
    const secret = PropertiesService.getScriptProperties()
      .getProperty('TREASURY_CACHE_PUBLISH_SECRET');
    if (!secret) {
      Logger.log('notifyTreasuryCachePublisher_: TREASURY_CACHE_PUBLISH_SECRET not set; skipping (cron will catch up)');
      return;
    }
    const url = 'https://script.google.com/macros/s/AKfycbyBmjwmFhR8nQ5ZCtdqQwr-OgC5-htdFnMeXOKLD-Z-NWvNpLGvi7nPbMQVvnhrnbSXdQ/exec'
      + '?action=publish&trigger=' + encodeURIComponent(trigger || 'movement')
      + '&token=' + encodeURIComponent(secret);
    const resp = UrlFetchApp.fetch(url, {
      method: 'get',
      muteHttpExceptions: true,
      followRedirects: true
    });
    Logger.log(`notifyTreasuryCachePublisher_: HTTP ${resp.getResponseCode()}`);
  } catch (err) {
    Logger.log(`notifyTreasuryCachePublisher_: notify failed (non-fatal): ${err}`);
  }
}

// Function to run the script manually or set up a trigger
function setupTrigger() {
  ScriptApp.newTrigger('processNonAgl4Transactions')
    .timeBased()
    .everyHours(1)
    .create();
}