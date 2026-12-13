/**
 * KAN-251 — [QR CODE UPDATE EVENT] Tree Guardian Email -> Agroverse QR codes column AJ.
 *
 * Guards four things that can each fail SILENTLY:
 *  1. the parse (line present, absent, placeholder, malformed)
 *  2. the 0-based/+1 column convention — the header is AJ (1-based 36), so the
 *     constant must be 35; writing 36 would land column AK and leave AJ blank
 *  3. the tracking-row/header alignment (appendRow is positional, not keyed)
 *  4. the KAN-239 boundary: AJ must never be confused with, or defaulted to,
 *     Owner Email in column L — they are routinely different people.
 */
const fs = require('fs');
const path = require('path');

const SRC = path.join(
  __dirname,
  '..',
  '..',
  'google_app_scripts',
  '1UrBgqLnnQc6PV4-gMIDh2SYwWu62wTdSrV30xk9q_eVr2UdoxdzXN38v',
  'process_qr_code_updates.js'
);
const src = fs.readFileSync(SRC, 'utf8');

let pass = 0,
  fail = 0;
function check(name, fn) {
  try {
    fn();
    console.log('  PASS ' + name);
    pass++;
  } catch (e) {
    console.log('  FAIL ' + name + ' -> ' + e.message);
    fail++;
  }
}
function eq(a, b, label) {
  if (a !== b)
    throw new Error((label || '') + ' expected ' + JSON.stringify(b) + ' got ' + JSON.stringify(a));
}

// ---- extract a top-level function by brace matching ----
function extractFn(text, name) {
  const start = text.indexOf('function ' + name + '(');
  if (start === -1) throw new Error('function ' + name + ' not found');
  let i = text.indexOf('{', start),
    depth = 0;
  for (; i < text.length; i++) {
    if (text[i] === '{') depth++;
    else if (text[i] === '}') {
      depth--;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  throw new Error('unbalanced braces for ' + name);
}

const GAS_STUBS = `
  const Logger = { log: function () {} };
  const SpreadsheetApp = { openByUrl: function () { throw new Error('no sheet access in test'); } };
`;
const body =
  extractFn(src, 'normalizeQrUpdateMessageForParsing_') +
  '\n' +
  extractFn(src, 'extractQrCodeUpdateInfo') +
  '\n';
const factory = new Function(GAS_STUBS + body + 'return { extractQrCodeUpdateInfo };');
const { extractQrCodeUpdateInfo } = factory();

function msg(extraLines) {
  return ['[QR CODE UPDATE EVENT]', '- QR Code: 2024OSCAR_20260121_12']
    .concat(extraLines || [])
    .join('\n');
}

console.log('guardian_email_col_aj_test');

// ---- parse ----
check('Tree Guardian Email line sets guardianEmail', () => {
  eq(
    extractQrCodeUpdateInfo(msg(['- Tree Guardian Email: kid@example.com'])).guardianEmail,
    'kid@example.com'
  );
});
check('case-insensitive', () => {
  eq(
    extractQrCodeUpdateInfo(msg(['- tree guardian email: kid@example.com'])).guardianEmail,
    'kid@example.com'
  );
});
check('leading/trailing whitespace is trimmed', () => {
  eq(
    extractQrCodeUpdateInfo(msg(['- Tree Guardian Email:   kid@example.com  '])).guardianEmail,
    'kid@example.com'
  );
});
check('placeholder "-- No change --" means not supplied', () => {
  eq(extractQrCodeUpdateInfo(msg(['- Tree Guardian Email: -- No change --'])).guardianEmail, null);
});
check('placeholder is case-insensitive', () => {
  eq(extractQrCodeUpdateInfo(msg(['- Tree Guardian Email: -- NO CHANGE --'])).guardianEmail, null);
});
check('absent line -> null (never clears a stored address)', () => {
  eq(extractQrCodeUpdateInfo(msg()).guardianEmail, null);
});
check('empty value -> null', () => {
  eq(extractQrCodeUpdateInfo(msg(['- Tree Guardian Email:   '])).guardianEmail, null);
});

// ---- malformed addresses are REJECTED, not written ----
check('malformed address with no @ -> null', () => {
  eq(extractQrCodeUpdateInfo(msg(['- Tree Guardian Email: not-an-email'])).guardianEmail, null);
});
check('malformed address with no TLD -> null', () => {
  eq(extractQrCodeUpdateInfo(msg(['- Tree Guardian Email: kid@example'])).guardianEmail, null);
});
check('malformed address with spaces -> null', () => {
  eq(extractQrCodeUpdateInfo(msg(['- Tree Guardian Email: kid @example.com'])).guardianEmail, null);
});
check('plus-addressed / subdomain address is accepted', () => {
  eq(
    extractQrCodeUpdateInfo(msg(['- Tree Guardian Email: kid+tree@mail.example.co.uk'])).guardianEmail,
    'kid+tree@mail.example.co.uk'
  );
});

// ---- the two emails are independent (KAN-239 boundary) ----
check('guardian email and owner email parse into DIFFERENT fields', () => {
  const r = extractQrCodeUpdateInfo(
    msg(['- New Email: buyer@example.com', '- Tree Guardian Email: kid@example.com'])
  );
  eq(r.email, 'buyer@example.com');
  eq(r.guardianEmail, 'kid@example.com');
});
check('owner line alone leaves guardianEmail null (no defaulting)', () => {
  const r = extractQrCodeUpdateInfo(msg(['- New Email: buyer@example.com']));
  eq(r.guardianEmail, null);
});
check('guardian line alone leaves owner email null (no cross-write)', () => {
  const r = extractQrCodeUpdateInfo(msg(['- Tree Guardian Email: kid@example.com']));
  eq(r.email, null);
});

// ---- neighbouring fields unaffected by the new line ----
check('Tree Guardian Name still parses when Email line is also present', () => {
  const r = extractQrCodeUpdateInfo(
    msg(['- Tree Guardian Email: kid@example.com', '- Tree Guardian Name: Ada Lovelace'])
  );
  eq(r.guardianName, 'Ada Lovelace');
  eq(r.guardianEmail, 'kid@example.com');
});
check('the Name regex does not swallow the Email value', () => {
  const r = extractQrCodeUpdateInfo(msg(['- Tree Guardian Email: kid@example.com']));
  eq(r.guardianName, null);
});
check('buyer name still parses alongside guardian email', () => {
  const r = extractQrCodeUpdateInfo(
    msg(['- Buyer Name: Jane Doe', '- Tree Guardian Email: kid@example.com'])
  );
  eq(r.buyerName, 'Jane Doe');
  eq(r.guardianEmail, 'kid@example.com');
});

// ---- column constants: 0-based array holds the 1-based column MINUS ONE ----
check('AJ: constant is 35 (0-based) for column 36 (1-based AJ)', () => {
  const m = src.match(/const TREE_GUARDIAN_EMAIL_COL_DEST = (\d+);/);
  if (!m) throw new Error('TREE_GUARDIAN_EMAIL_COL_DEST not declared');
  eq(Number(m[1]), 35, 'TREE_GUARDIAN_EMAIL_COL_DEST');
});
check('AJ constant does not collide with Buyer Name (AI = 34)', () => {
  const g = Number(src.match(/const TREE_GUARDIAN_EMAIL_COL_DEST = (\d+);/)[1]);
  const b = Number(src.match(/const BUYER_NAME_COL_DEST = (\d+);/)[1]);
  eq(b, 34, 'BUYER_NAME_COL_DEST');
  if (g === b) throw new Error('guardian email and buyer name share a column');
  eq(g, b + 1, 'guardian email must sit immediately after buyer name');
});
check('AJ constant does not collide with Owner Email (L = 11)', () => {
  const g = Number(src.match(/const TREE_GUARDIAN_EMAIL_COL_DEST = (\d+);/)[1]);
  const o = Number(src.match(/const EMAIL_COL_DEST = (\d+);/)[1]);
  eq(o, 11, 'EMAIL_COL_DEST');
  if (g === o) throw new Error('guardian email would overwrite Owner Email');
});

// ---- the write itself ----
check('guardian email write uses the +1 convention and a single cell', () => {
  const idx = src.indexOf('if (extracted.guardianEmail) {');
  if (idx === -1) throw new Error('no guardianEmail write block');
  const block = src.slice(idx, src.indexOf('}', idx) + 1);
  if (block.indexOf('TREE_GUARDIAN_EMAIL_COL_DEST + 1') === -1) {
    throw new Error('write does not use TREE_GUARDIAN_EMAIL_COL_DEST + 1');
  }
  if (block.indexOf('getRange(qrCodeRowIndex, TREE_GUARDIAN_EMAIL_COL_DEST + 1).setValue') === -1) {
    throw new Error('not a single-cell setValue write');
  }
  if (block.indexOf('setValues') !== -1) throw new Error('must not use a bulk setValues write');
});

// ---- tracking tab: positional append must NOT carry the new field ----
check('tracking header list includes Tree Guardian Email Updated', () => {
  if (src.indexOf("'Tree Guardian Email Updated'") === -1) {
    throw new Error('tracking header missing');
  }
});
check('guardian email is written to tracking BY LABEL, not by position', () => {
  // Scope to the processing section: the label's FIRST occurrence is its declaration
  // inside QR_UPDATE_TRACKING_HEADERS, which is not a write site at all.
  const from = src.indexOf('const trackingRow = [');
  if (from === -1) throw new Error('trackingRow not found');
  const i = src.indexOf("'Tree Guardian Email Updated'", from);
  if (i === -1) throw new Error('label never used at a write site');
  const call = src.lastIndexOf('writeQrUpdateTrackingFieldByLabel_', i);
  if (call === -1 || call < from) throw new Error('not written via writeQrUpdateTrackingFieldByLabel_');
  const between = src.slice(call, i);
  if (between.indexOf('appendRow') !== -1) throw new Error('label appears after appendRow — positional risk');
  if (between.length > 400) throw new Error('label is too far from its resolver call');
});
check('positional trackingRow array does NOT include guardian email', () => {
  const start = src.indexOf('const trackingRow = [');
  if (start === -1) throw new Error('trackingRow not found');
  const block = src.slice(start, src.indexOf('];', start));
  if (/guardianEmail/.test(block)) {
    throw new Error('guardianEmail in the positional tracking array — it would land under a wrong header');
  }
});

// ---- docstring contract ----
check('format docstring documents the new line', () => {
  if (!/- Tree Guardian Email:/.test(src)) throw new Error('docstring line missing');
});

console.log('');
console.log(fail === 0 ? 'ALL PASS (' + pass + ')' : 'FAILURES: ' + fail + ' / ' + (pass + fail));
process.exit(fail === 0 ? 0 : 1);
