/**
 * KAN-184 — [QR CODE UPDATE EVENT] Buyer Name -> Agroverse QR codes column AI.
 *
 * Guards three things that can each fail silently:
 *  1. the parse (line present, absent, placeholder, ambiguous neighbours)
 *  2. the 0-based/+1 column convention — the ticket said 35, which writes AJ not AI
 *  3. the tracking-row/header alignment (appendRow is positional, not keyed)
 */
const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, '..', '..',
  'google_app_scripts',
  '1UrBgqLnnQc6PV4-gMIDh2SYwWu62wTdSrV30xk9q_eVr2UdoxdzXN38v',
  'process_qr_code_updates.js');
const src = fs.readFileSync(SRC, 'utf8');

let pass = 0, fail = 0;
function check(name, fn) {
  try { fn(); console.log('  PASS ' + name); pass++; }
  catch (e) { console.log('  FAIL ' + name + ' -> ' + e.message); fail++; }
}
function eq(a, b, label) {
  if (a !== b) throw new Error((label || '') + ' expected ' + JSON.stringify(b) + ' got ' + JSON.stringify(a));
}

// ---- extract a top-level function by brace matching ----
function extractFn(text, name) {
  const start = text.indexOf('function ' + name + '(');
  if (start === -1) throw new Error('function ' + name + ' not found');
  let i = text.indexOf('{', start), depth = 0;
  for (; i < text.length; i++) {
    if (text[i] === '{') depth++;
    else if (text[i] === '}') { depth--; if (depth === 0) return text.slice(start, i + 1); }
  }
  throw new Error('unbalanced braces for ' + name);
}

// GAS globals the parser touches that Node does not provide. Stubbed, not removed:
// the calls are part of the real code path, so the test exercises them.
const GAS_STUBS = `
  const Logger = { log: function () {} };
  const SpreadsheetApp = { openByUrl: function () { throw new Error('no sheet access in test'); } };
`;
const body = extractFn(src, 'normalizeQrUpdateMessageForParsing_') + '\n' +
             extractFn(src, 'extractQrCodeUpdateInfo') + '\n';
const factory = new Function(GAS_STUBS + body + 'return { extractQrCodeUpdateInfo };');
const { extractQrCodeUpdateInfo } = factory();

function msg(extraLines) {
  return ['[QR CODE UPDATE EVENT]', '- QR Code: 2024OSCAR_20260121_12']
    .concat(extraLines || []).join('\n');
}

console.log('buyer_name_col_ai_test');

// ---- parse ----
check('Buyer Name line sets buyerName', () => {
  eq(extractQrCodeUpdateInfo(msg(['- Buyer Name: Jane Doe'])).buyerName, 'Jane Doe');
});
check('short alias "Buyer:" sets buyerName', () => {
  eq(extractQrCodeUpdateInfo(msg(['- Buyer: Jane Doe'])).buyerName, 'Jane Doe');
});
check('case-insensitive', () => {
  eq(extractQrCodeUpdateInfo(msg(['- buyer name: Jane Doe'])).buyerName, 'Jane Doe');
});
check('placeholder "-- No change --" means not supplied', () => {
  eq(extractQrCodeUpdateInfo(msg(['- Buyer Name: -- No change --'])).buyerName, null);
});
check('absent line -> null (never clears a stored name)', () => {
  eq(extractQrCodeUpdateInfo(msg([])).buyerName, null);
});
check('names with apostrophes/commas survive', () => {
  eq(extractQrCodeUpdateInfo(msg(["- Buyer Name: O'Brien, Mary Jane"])).buyerName, "O'Brien, Mary Jane");
});
check('"Associated Member:" does not populate buyerName', () => {
  const r = extractQrCodeUpdateInfo(msg(['- Associated Member: Kirsten']));
  eq(r.buyerName, null);
  eq(r.member, 'Kirsten');
});
check('"New Email:" populates email but not buyerName', () => {
  const r = extractQrCodeUpdateInfo(msg(['- New Email: jane@example.com']));
  eq(r.buyerName, null);
  eq(r.email, 'jane@example.com');
});
check('"Owner Email:" is NOT the input label for col L (pinned footgun)', () => {
  // destination col L is "Owner Email" but the EVENT line is "- New Email:".
  // Pinned so nobody "fixes" the parser to match the column name.
  const r = extractQrCodeUpdateInfo(msg(['- Owner Email: jane@example.com']));
  eq(r.email, null, 'Owner Email must not be parsed as New Email');
  eq(r.buyerName, null);
});
check('buyerName and guardianName stay distinct', () => {
  const r = extractQrCodeUpdateInfo(msg([
    '- Buyer Name: Jane Doe',
    '- Tree Guardian Name: Ana Silva'
  ]));
  eq(r.buyerName, 'Jane Doe');
  eq(r.guardianName, 'Ana Silva');
});

// ---- column convention: 0-based constant + 1 must land on AI ----
function colLetter(n) { // 1-based -> letters
  let s = '';
  while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
  return s;
}
check('BUYER_NAME_COL_DEST is 0-based 34 -> writes column AI', () => {
  const m = src.match(/const BUYER_NAME_COL_DEST\s*=\s*(\d+)/);
  if (!m) throw new Error('constant not found');
  eq(Number(m[1]), 34, 'constant');
  eq(colLetter(Number(m[1]) + 1), 'AI', 'resolved column');
});
check('ticket value 35 would have written AJ (regression note is accurate)', () => {
  eq(colLetter(35 + 1), 'AJ');
});

// ---- tracking alignment ----
check('positional row literal never exceeds the header count', () => {
  // #670 decoupled these on purpose: trackingRow is appended positionally from
  // column A, while later fields are written by header label. So exact equality
  // is NOT the contract — an exact-equality assertion here failed on main the
  // moment a header was added. The real invariant is that the positional values
  // still fit inside the header row, so no positional write can land under a
  // header that does not exist.
  const h = src.match(/const QR_UPDATE_TRACKING_HEADERS = \[([\s\S]*?)\];/)[1];
  const headers = h.match(/'[^']*'/g) || [];
  const rowBlock = src.match(/const trackingRow = \[([\s\S]*?)\];/)[1];
  const values = rowBlock.split('\n').map(l => l.trim()).filter(l => l && l !== '');
  if (values.length > headers.length) {
    throw new Error('positional row (' + values.length + ') overflows headers (' + headers.length + ')');
  }
  // Buyer Name Updated must be reachable as a header (it is label-written).
  if (headers.indexOf("'Buyer Name Updated'") === -1) throw new Error('Buyer Name Updated header missing');
});
check('write path uses BUYER_NAME_COL_DEST + 1', () => {
  if (!/BUYER_NAME_COL_DEST \+ 1\)\.setValue\(extracted\.buyerName\)/.test(src)) {
    throw new Error('buyer write is not using the guarded constant + 1');
  }
});

console.log('\n' + (fail === 0 ? 'PASS' : 'FAIL') + ' (' + pass + ' passed, ' + fail + ' failed)');
process.exit(fail === 0 ? 0 : 1);
