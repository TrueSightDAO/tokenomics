// Run: node tests/gas/blocked_row_test.js
//
// Guards blockRow_() and notifyBlockedRows_() in
// google_app_scripts/1duQFfTO0Pj0lC4tPVNmMOhNOS1GvJgzqVxXbsEDu-eqt_64DwxvrOVyl/sales_update_managed_agl_ledgers.js
//
// The bug this exists to prevent (KAN-208 acceptance criterion 3):
// every unrouted row in the sales tokenizer was a `Logger.log(...); continue;`.
// The row stayed on 'QR Code Sales' with a BLANK column J forever while its
// siblings booked, so a permanently unbookable sale was indistinguishable from
// ordinary lag. That is exactly how 2025_20261025_8 (Milena Smith) sat
// unexplained for three days: the tokenizer knew the reason and said it only in a
// log nobody reads.
//
// The contract asserted here: an unrouted row is visibly BLOCKED with its cause
// recorded, a terminal row is never clobbered, and one alert per run is raised.

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const SRC = process.argv[2] || path.join(__dirname, '..', '..',
  'google_app_scripts',
  '1duQFfTO0Pj0lC4tPVNmMOhNOS1GvJgzqVxXbsEDu-eqt_64DwxvrOVyl',
  'sales_update_managed_agl_ledgers.js');

const src = fs.readFileSync(SRC, 'utf8');

// Column indices mirrored from the source so the test asserts sheet ADDRESSES,
// not just values: a wrong column would flag the wrong cell and read as fixed.
const TOKENIZED_STATUS_COL = 9;  // column J (0-based) -> sheet col 10
const OFFCHAIN_ROW_NUMS_COL = 10; // column K (0-based) -> sheet col 11

function makeSheet(seed) {
  const cells = seed || {};              // "row:col" -> value
  const writes = [];
  return {
    cells: cells,
    writes: writes,
    getRange: function (row, col) {
      return {
        getValue: function () { return cells[row + ':' + col] || ''; },
        setValue: function (v) { cells[row + ':' + col] = v; writes.push({ row: row, col: col, value: v }); },
        setNumberFormat: function () { return this; },
      };
    },
  };
}

// The source does `const creds = getCredentials();` at module scope, so that
// declaration shadows any `creds` put on the sandbox. Feed the real path instead.
const TEST_CREDS = { TELEGRAM_API_TOKEN: 'test-token' };

let fetchCalls = [];
const sandbox = {
  Logger: { log: function () {} },
  console: console,
  SpreadsheetApp: { openByUrl: function () { return { getSheetByName: function () { return null; } }; },
                    openById: function () { return { getSheetByName: function () { return null; } }; } },
  UrlFetchApp: {
    fetch: function (url, opts) { fetchCalls.push({ url: url, opts: opts }); return { getResponseCode: function () { return 200; }, getContentText: function () { return 'ok'; } }; },
  },
  Utilities: { formatDate: function () { return '20261205'; } },
  Session: { getScriptTimeZone: function () { return 'UTC'; } },
  MailApp: { sendEmail: function () {} },
  ScriptApp: { getProjectTriggers: function () { return []; }, newTrigger: function () { return {}; } },
  PropertiesService: { getScriptProperties: function () { return { getProperty: function () { return null; } }; } },
  getCredentials: function () { return TEST_CREDS; },
  setApiKeys: function () {},
  getApiKeys: function () { return {}; },
};
vm.createContext(sandbox);
vm.runInContext(src, sandbox, { filename: SRC });

let pass = 0, fail = 0;
function eq(a, e, label) {
  if (a === e) { pass++; return; }
  fail++;
  console.error('  FAIL ' + label + '\n    expected ' + JSON.stringify(e) + '\n    actual   ' + JSON.stringify(a));
}
function ok(c, label) { if (c) { pass++; } else { fail++; console.error('  FAIL ' + label); } }

['blockRow_', 'notifyBlockedRows_'].forEach(function (fn) {
  if (typeof sandbox[fn] !== 'function') { fail++; console.error('  FAIL missing helper: ' + fn); }
  else { pass++; }
});
if (fail) { console.error('\nAborting: tokenizer does not export the expected helpers'); process.exit(1); }

// --- a blank (unprocessed) row gets flagged, not left blank ---
let sheet = makeSheet({});
let blocked = [];
const reason = 'column G does not name a routable ledger: "https://agroverse.shop/shipments/agl13/index.html"';
eq(sandbox.blockRow_(sheet, 5, '2025_20261025_8', reason, blocked), reason, 'returns the reason');
eq(sheet.cells['6:10'], 'BLOCKED', 'column J set to BLOCKED (row index 5 -> sheet row 6)');
eq(sheet.cells['6:11'], 'BLOCKED: ' + reason, 'column K records the cause');
eq(blocked.length, 1, 'accumulated for the run alert');
eq(blocked[0].qrCode, '2025_20261025_8', 'alert carries the QR code');
eq(blocked[0].row, 6, 'alert carries the SHEET row number, not the loop index');

// --- the flag lands on the right columns, not a neighbour ---
ok(sheet.writes.some(function (w) { return w.row === 6 && w.col === TOKENIZED_STATUS_COL + 1; }),
   'status written to column J');
ok(sheet.writes.some(function (w) { return w.row === 6 && w.col === OFFCHAIN_ROW_NUMS_COL + 1; }),
   'cause written to column K');

// --- a booked row must NEVER be un-booked ---
sheet = makeSheet({ '7:10': 'ACCOUNTED' });
blocked = [];
sandbox.blockRow_(sheet, 6, 'X1', 'some later problem', blocked);
eq(sheet.cells['7:10'], 'ACCOUNTED', 'ACCOUNTED is not overwritten');
ok(!sheet.cells['7:11'], 'no cause written over a booked row');
eq(blocked.length, 0, 'booked row not reported as blocked');

// --- in-flight row is left alone too (the loop itself owns that stamp) ---
sheet = makeSheet({ '8:10': 'PROCESSING' });
blocked = [];
sandbox.blockRow_(sheet, 7, 'X2', 'transient failure', blocked);
eq(sheet.cells['8:10'], 'PROCESSING', 'PROCESSING is not overwritten');

// --- several unrouted rows accumulate into one report ---
sheet = makeSheet({});
blocked = [];
sandbox.blockRow_(sheet, 1, 'A', 'bad ledger url', blocked);
sandbox.blockRow_(sheet, 2, 'B', 'transactions tab missing', blocked);
sandbox.blockRow_(sheet, 3, '', 'destination ledger unreachable', blocked);
eq(blocked.length, 3, 'three rows accumulated');
eq(sheet.cells['2:10'], 'BLOCKED', 'row 2 flagged');
eq(sheet.cells['4:10'], 'BLOCKED', 'row 4 flagged (row with no QR code still flagged)');

// --- one alert per run, not one per row ---
fetchCalls = [];
sandbox.notifyBlockedRows_(blocked);
eq(fetchCalls.length, 1, 'exactly ONE Telegram call for the whole run');
const body = JSON.parse(fetchCalls[0].opts.payload);
eq(body.chat_id, '-1002190388985', 'alerts to the same chat as the success notification');
ok(/\[BLOCKED\] 3 sale row/.test(body.text), 'alert states the count');
ok(/could not be routed/.test(body.text), 'alert states the consequence');
ok(/will not retry on their own/.test(body.text), 'alert says it needs a human');
ok(body.text.indexOf('row 2') !== -1 && body.text.indexOf('row 4') !== -1, 'alert lists the rows');
ok(/KAN-208/.test(body.text), 'alert cites the ticket');

// --- nothing blocked -> no alert at all ---
fetchCalls = [];
sandbox.notifyBlockedRows_([]);
eq(fetchCalls.length, 0, 'empty list sends nothing');
sandbox.notifyBlockedRows_(null);
eq(fetchCalls.length, 0, 'null sends nothing');

// --- long lists are truncated but still say how many were hidden ---
fetchCalls = [];
const many = [];
for (let i = 0; i < 20; i++) many.push({ row: i + 2, qrCode: 'QR' + i, reason: 'r' + i });
sandbox.notifyBlockedRows_(many);
eq(fetchCalls.length, 1, 'still one call');
const manyBody = JSON.parse(fetchCalls[0].opts.payload);
ok(/\.\.\.and 5 more/.test(manyBody.text), 'truncates to 15 and reports the remainder');
ok(/\[BLOCKED\] 20 sale row/.test(manyBody.text), 'count reflects all 20, not the 15 shown');

// --- missing token must not throw: sheet flags are the durable record ---
const savedToken = TEST_CREDS.TELEGRAM_API_TOKEN;
TEST_CREDS.TELEGRAM_API_TOKEN = '';
fetchCalls = [];
let threw = false;
try { sandbox.notifyBlockedRows_([{ row: 2, qrCode: 'Z', reason: 'r' }]); } catch (e) { threw = true; }
eq(threw, false, 'missing token does not throw');
eq(fetchCalls.length, 0, 'missing token sends nothing');
TEST_CREDS.TELEGRAM_API_TOKEN = savedToken;

// --- the regression itself: no silent `continue` on an unrouted row ---
const routingBlock = src.slice(src.indexOf('function processNonAgl4Transactions'));
ok(routingBlock.indexOf('Skipping row') === -1,
   'regression: no "Skipping row" log-and-continue left in the routing loop');
ok((routingBlock.match(/blockRow_\(/g) || []).length >= 4,
   'all four unrouted paths call blockRow_');

console.log('\nblocked_row_test: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail === 0 ? 0 : 1);
