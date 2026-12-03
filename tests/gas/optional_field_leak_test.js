// Run: node tests/gas/optional_field_leak_test.js
// Regression tests for the optional-field LABEL LEAK (fixed 2026-12-03).
//
// The bug: a regex separator using \s* swallows the newline, so an EMPTY field
// captures the FOLLOWING label line. Real production damage:
//   QR 2024PAULO_20251012   Agroverse QR codes col L = "- Stripe Session ID:"
//   rows 402 / 1830 / 1987  col L = "- Submission Source: dao_client / cash sale..."
//
// Plain `node`, no deps. Lives OUTSIDE the GAS project dir so clasp never pushes it.
//
// NOTE: these GAS files have top-level side effects (setApiKeys(), getCredentials()),
// so we extract ONLY the functions under test by brace-matching rather than loading
// the module. Both helpers are dependency-free, so no GAS globals are needed.
const fs = require('fs');
const vm = require('vm');
const path = require('path');

const DIR = path.join(__dirname, '..', '..', 'google_app_scripts',
  '1dsWecVwbN0dOvilIz9r8DNt7LD3Ay13V8G9qliow4tZtF5LHsvQOFpF7');
const PARSE_SRC = fs.readFileSync(path.join(DIR, 'Parse Telegram ChatLogs.js'), 'utf8');
const RSV_SRC = fs.readFileSync(path.join(DIR, 'Reservation Telegram Logs.js'), 'utf8');

function extractFn(src, name) {
  const m = src.match(new RegExp('function\\s+' + name + '\\s*\\('));
  if (!m) throw new Error('function not found: ' + name);
  let i = src.indexOf('{', m.index + m[0].length);
  let depth = 0;
  for (let j = i; j < src.length; j++) {
    if (src[j] === '{') depth++;
    else if (src[j] === '}') { depth--; if (depth === 0) return src.slice(m.index, j + 1); }
  }
  throw new Error('unbalanced braces in ' + name);
}

const ctx = vm.createContext({ console, Logger: { log() {} } });
const body = [
  extractFn(PARSE_SRC, 'normalizeSalesEventOptionalField'),
  extractFn(PARSE_SRC, 'looksLikeLabelLeak_'),
  extractFn(PARSE_SRC, 'matchOptionalSalesField_'),
  extractFn(PARSE_SRC, 'updateAgroverseQrOwnerEmail'),
  extractFn(RSV_SRC, 'rsvParseField_')
].join('\n\n');
vm.runInContext(body, ctx);
const run = (expr) => vm.runInContext(expr, ctx);

let fails = 0, passes = 0;
function ok(cond, name, extra) {
  if (cond) { passes++; console.log('  PASS  ' + name); }
  else { fails++; console.log('  FAIL  ' + name + (extra !== undefined ? '  -> ' + JSON.stringify(extra) : '')); }
}

// ---- the exact production message (AGL8 Transactions row 6434) ----
const REAL = [
  '[SALES EVENT]',
  '- Item: 2024PAULO_20251012',
  '- Sales price: 30',
  '- Sold by: Gary Teh',
  '- Cash proceeds collected by: Gary Teh',
  '- Owner email: ',
  '- Stripe Session ID: ',
  '- Shipping Provider: ',
  '- Tracking number: ',
  '- Attached Filename: 149b1ae531ef49df9a22937e4adacdd8.jpg'
].join('\n');
ctx.REAL = REAL;

console.log('=== 0) the OLD buggy regex really does reproduce the leak (test is not vacuous) ===');
const OLD = new RegExp('-\\s*Owner email\\s*:\\s*([^\\n]+)', 'i');
const oldM = OLD.exec(REAL);
ok(!!oldM && oldM[1].trim() === '- Stripe Session ID:',
   'old regex captures "- Stripe Session ID:"', oldM ? oldM[1] : null);

console.log('\n=== 1) empty fields must NOT capture the next label ===');
ok(run("matchOptionalSalesField_(REAL,'Owner email')") === '',
   'Owner email empty -> ""', run("matchOptionalSalesField_(REAL,'Owner email')"));
ok(run("matchOptionalSalesField_(REAL,'Stripe Session ID')") === '',
   'Stripe Session ID empty -> ""', run("matchOptionalSalesField_(REAL,'Stripe Session ID')"));
ok(run("matchOptionalSalesField_(REAL,'Shipping Provider')") === '',
   'Shipping Provider empty -> ""', run("matchOptionalSalesField_(REAL,'Shipping Provider')"));

console.log('\n=== 2) the Reservation path (rsvParseField_) is guarded too ===');
ok(run("rsvParseField_(REAL,'Owner email')") === '',
   'rsv Owner email empty -> ""', run("rsvParseField_(REAL,'Owner email')"));
ok(run("rsvParseField_(REAL,'Buyer Email')") === '',
   'rsv absent field -> ""', run("rsvParseField_(REAL,'Buyer Email')"));

console.log('\n=== 3) legitimate values still parse (no over-blocking) ===');
ctx.WITH_EMAIL = REAL.replace('- Owner email: ', '- Owner email: buyer@example.com ');
ok(run("matchOptionalSalesField_(WITH_EMAIL,'Owner email')") === 'buyer@example.com',
   'real email extracted', run("matchOptionalSalesField_(WITH_EMAIL,'Owner email')"));
ok(run("rsvParseField_(WITH_EMAIL,'Owner email')") === 'buyer@example.com',
   'rsv real email extracted', run("rsvParseField_(WITH_EMAIL,'Owner email')"));

ctx.ANON = REAL.replace('- Owner email: ', '- Owner email: anonymous cash sale - no customer email ');
ok(run("matchOptionalSalesField_(ANON,'Owner email')") === 'anonymous cash sale - no customer email',
   'legit anonymous marker NOT stripped', run("matchOptionalSalesField_(ANON,'Owner email')"));

console.log('\n=== 4) the guard itself ===');
ok(run("looksLikeLabelLeak_('- Stripe Session ID:')") === true, 'flags "- Stripe Session ID:"');
ok(run("looksLikeLabelLeak_('- Submission Source: dao_client / cash sale, local pickup')") === true,
   'flags the Submission Source leak');
ok(run("looksLikeLabelLeak_('')") === false, 'empty is not a leak');
ok(run("looksLikeLabelLeak_('buyer@example.com')") === false, 'email is not a leak');
ok(run("looksLikeLabelLeak_('anonymous cash sale - no customer email')") === false,
   'anonymous marker is not a leak');
ok(run("looksLikeLabelLeak_('Cynde Nozawa Watson')") === false, 'guardian name is not a leak');

console.log('\n=== 5) write site refuses a leak (fails before touching the sheet) ===');
ok(run("updateAgroverseQrOwnerEmail('2024PAULO_20251012','- Stripe Session ID:')") === false,
   'refuses to write "- Stripe Session ID:"');

console.log('\n' + (fails === 0
  ? 'ALL ' + passes + ' TESTS PASSED'
  : fails + ' FAILED, ' + passes + ' passed'));
process.exit(fails === 0 ? 0 : 1);
