// Run: node tests/gas/no_ledger_row_test.js
//
// Guards the "sale row with nowhere to be booked" path in
// google_app_scripts/1duQFfTO0Pj0lC4tPVNmMOhNOS1GvJgzqVxXbsEDu-eqt_64DwxvrOVyl/sales_update_managed_agl_ledgers.js
//
// Column G (AGL Ledger URL) is the routing key. BOTH tokenizers gate on it:
//   AGL:      if (agroverseValue && extractAglContractName(agroverseValue) !== 'agl4' && ...)
//   offchain: if (normalizeAgroverseUrl_(agroverseValue) === '.../agl4' && ...)
// so a BLANK G is not a degraded state - neither worker claims the row and it is
// never booked, while its siblings book normally.
//
// Real damage: "QR Code Sales" rows 534-536 carried $1,377 of 2026-06-20 sales
// with blank G and sat unbooked and unexplained for six months, bags already SOLD.
// BLOCKED only ever fired for a *malformed* G; an *absent* G skipped the gate
// entirely, so the exact failure class the flag was built for stayed invisible.
//
// Also guards idempotency: flagging is worthless if it re-alerts every hourly run.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const SRC = process.argv[2] || path.join(__dirname, '..', '..',
  'google_app_scripts',
  '1duQFfTO0Pj0lC4tPVNmMOhNOS1GvJgzqVxXbsEDu-eqt_64DwxvrOVyl',
  'sales_update_managed_agl_ledgers.js');
const src = fs.readFileSync(SRC, 'utf8');

const TOKENIZED_STATUS_COL = 9;   // column J (0-based)
const OFFCHAIN_ROW_NUMS_COL = 10; // column K (0-based)
const BLOCKED_STATUS = 'BLOCKED';

function extractFn(source, name) {
  const m = source.match(new RegExp('function\\s+' + name + '\\s*\\('));
  if (!m) throw new Error('function not found: ' + name);
  let i = source.indexOf('{', m.index + m[0].length);
  let depth = 0;
  for (let j = i; j < source.length; j++) {
    if (source[j] === '{') depth++;
    else if (source[j] === '}') { depth--; if (depth === 0) return source.slice(m.index, j + 1); }
  }
  throw new Error('unbalanced braces in ' + name);
}

// Minimal sheet double: asserts sheet ADDRESSES, not just values, so a wrong
// column index would flag the wrong cell and read as passing.
function makeSheet(seed) {
  const cells = seed || {};
  const writes = [];
  return {
    writes: writes,
    getRange: function (row, col) {
      return {
        getValue: function () { return cells[row + ':' + col] || ''; },
        setValue: function (v) { writes.push({ row: row, col: col, value: v }); cells[row + ':' + col] = v; },
        setNumberFormat: function () {}
      };
    }
  };
}

let pass = 0, fail = 0;
function check(label, actual, expected) {
  if (actual === expected) { pass++; console.log('  PASS ' + label); }
  else {
    fail++;
    console.log('  FAIL ' + label);
    console.log('    expected: ' + JSON.stringify(expected));
    console.log('    actual:   ' + JSON.stringify(actual));
  }
}

const ctx = vm.createContext({ console: console, Logger: { log: function () {} } });
// blockRow_ closes over these module-level consts, so the sandbox must define
// them too. Values mirror the source (asserted below) so a drifted index fails.
vm.runInContext(
  'const TOKENIZED_STATUS_COL = ' + TOKENIZED_STATUS_COL + ';' +
  'const OFFCHAIN_ROW_NUMS_COL = ' + OFFCHAIN_ROW_NUMS_COL + ';' +
  'const BLOCKED_STATUS = ' + JSON.stringify(BLOCKED_STATUS) + ';', ctx);
vm.runInContext(extractFn(src, 'isEmptyLedgerSaleRow_'), ctx);
vm.runInContext(extractFn(src, 'blockRow_'), ctx);
const isEmpty = function (qr, price, g) {
  return vm.runInContext('isEmptyLedgerSaleRow_(' + [qr, price, g].map(JSON.stringify).join(',') + ')', ctx);
};

console.log('no_ledger_row_test');

// --- predicate: the four real production rows -------------------------------
check('row 534 bulk line, $680, no G -> flag',
  isEmpty('Ceremonial Cacao Kraft Pouch (40 bags)', '680', ''), true);
check('row 535 40 QR codes, $680, no G -> flag',
  isEmpty('2024OSCAR_20260330_1, 2024OSCAR_20260330_2', '680', ''), true);
check('row 536 bulk line, $17, no G -> flag', isEmpty('Ceremonial Cacao', '17.00', ''), true);
check('row 582 test id, $1, no G -> flag', isEmpty('test-fix-0x654b71b464', '1.00', ''), true);

// --- predicate: must NOT flag ----------------------------------------------
check('truly empty row (no QR, no price, no G) -> leave alone',
  isEmpty('', '', ''), false);
check('nulls everywhere -> leave alone', isEmpty(null, null, null), false);
check('whitespace only -> leave alone', isEmpty('   ', '  ', '  '), false);
check('row HAS a G -> not this path', isEmpty('2024OSCAR_1', '17', 'https://agroverse.shop/agl4'), false);
check('row has G but no QR/price -> not this path', isEmpty('', '', 'https://agroverse.shop/agl13'), false);

// --- blockRow_ flags and records the cause ---------------------------------
{
  const sheet = makeSheet({ '5:10': '' });
  const blocked = [];
  vm.runInContext('blockRow_(__sheet, 4, "Q1", "reason", __acc)', Object.assign(ctx, { __sheet: sheet, __acc: blocked }));
  const statusWrite = sheet.writes.filter(function (w) { return w.col === TOKENIZED_STATUS_COL + 1; })[0];
  const reasonWrite = sheet.writes.filter(function (w) { return w.col === OFFCHAIN_ROW_NUMS_COL + 1; })[0];
  check('writes BLOCKED to column J', statusWrite && statusWrite.value, BLOCKED_STATUS);
  check('writes cause to column K', reasonWrite && reasonWrite.value, 'BLOCKED: reason');
  check('records one blocked row', blocked.length, 1);
}

// --- idempotency: an already-BLOCKED row is not re-written / re-alerted -----
{
  const sheet = makeSheet({ '5:10': BLOCKED_STATUS });
  const blocked = [];
  vm.runInContext('blockRow_(__sheet, 4, "Q1", "reason again", __acc)', Object.assign(ctx, { __sheet: sheet, __acc: blocked }));
  check('already-BLOCKED row: no cell write', sheet.writes.length, 0);
  check('already-BLOCKED row: no new alert entry', blocked.length, 0);
}
for (const terminal of ['ACCOUNTED', 'PROCESSING']) {
  const sheet = makeSheet({ '5:10': terminal });
  const blocked = [];
  vm.runInContext('blockRow_(__sheet, 4, "Q1", "reason", __acc)', Object.assign(ctx, { __sheet: sheet, __acc: blocked }));
  check('already-' + terminal + ' row: not clobbered', sheet.writes.length, 0);
}

// --- wiring guards ----------------------------------------------------------
check('column J index matches source',
  /const TOKENIZED_STATUS_COL = 9;/.test(src), true);
check('column K index matches source',
  /const OFFCHAIN_ROW_NUMS_COL = 10;/.test(src), true);
check('predicate is called in the loop', (src.match(/isEmptyLedgerSaleRow_\(sourceData/g) || []).length, 1);
check('blank-G rows are flagged before the G gate',
  src.indexOf('isEmptyLedgerSaleRow_(sourceData') < src.indexOf("extractAglContractName(agroverseValue) !== 'agl4'"), true);
// 4 pre-existing routing-failure sites plus the new blank-G one = 5.
check('all blockRow_ call sites still present', (src.match(/blockRow_\(sourceSheet, i,/g) || []).length, 5);

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail === 0 ? 0 : 1);
