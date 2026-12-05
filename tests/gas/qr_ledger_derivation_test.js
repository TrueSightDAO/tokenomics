// Run: node tests/gas/qr_ledger_derivation_test.js
//
// Regression tests for deriving "QR Code Sales" column G (AGL Ledger URL) from
// the Agroverse QR codes tab (column C) when a sale line names MULTIPLE codes.
//
// The bug: row 535 of "QR Code Sales" (2026-06-20, $680) lists 40 QR codes in a
// single "- Item:" line. getAgroverseValue() resolves ONE code, so the lookup
// missed, column G stayed blank, neither tokenizer claimed the row, and the sale
// was never booked - the same silent-drop shape as the Milena incident.
//
// Plain `node`, no deps. Lives OUTSIDE the GAS project dir so clasp never pushes it.
const fs = require('fs');
const vm = require('vm');
const path = require('path');

const DIR = path.join(__dirname, '..', '..', 'google_app_scripts',
  '1dsWecVwbN0dOvilIz9r8DNt7LD3Ay13V8G9qliow4tZtF5LHsvQOFpF7');
const SRC = fs.readFileSync(path.join(DIR, 'Parse Telegram ChatLogs.js'), 'utf8');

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

let pass = 0;
let fail = 0;
function check(label, actual, expected) {
  if (actual === expected) { pass++; console.log('  PASS ' + label); }
  else {
    fail++;
    console.log('  FAIL ' + label);
    console.log('    expected: ' + JSON.stringify(expected));
    console.log('    actual:   ' + JSON.stringify(actual));
  }
}

const AGL4 = 'https://agroverse.shop/agl4';
const AGL13 = 'https://agroverse.shop/agl13';

// Sandbox: stub the single-code resolver with a fixed registry, mirroring its
// real contract (registered -> ledger URL, unknown -> '').
function resolverFor(registry) {
  const ctx = vm.createContext({
    console: console,
    Logger: { log: function () {} },
    getAgroverseValue: function (code) { return registry[code] || ''; }
  });
  vm.runInContext(extractFn(SRC, 'getAgroverseQrLedgerUrl_'), ctx);
  return function (value) {
    return vm.runInContext('getAgroverseQrLedgerUrl_(' + JSON.stringify(value) + ')', ctx);
  };
}

console.log('qr_ledger_derivation_test');

// 1. single registered code
check('single code -> its ledger',
  resolverFor({ Q1: AGL4 })('Q1'), AGL4);

// 2. the row-535 shape: many codes, all the same ledger
const forty = [];
for (let i = 1; i <= 40; i++) forty.push('Q' + i);
const reg40 = {};
for (let i = 1; i <= 40; i++) reg40['Q' + i] = AGL4;
check('40 codes, all agl4 -> agl4',
  resolverFor(reg40)(forty.join(', ')), AGL4);

// 3. codes spanning two ledgers -> refuse, leave blank
check('codes disagree on ledger -> blank',
  resolverFor({ Q1: AGL4, Q2: AGL13 })('Q1, Q2'), '');

// 4. no code registered -> blank
check('unregistered codes -> blank',
  resolverFor({})('NOPE1, NOPE2'), '');

// 5. empty / blank input -> blank
check('empty string -> blank', resolverFor({ Q1: AGL4 })(''), '');
check('only commas/space -> blank', resolverFor({ Q1: AGL4 })(' , , '), '');

// 6. whitespace and trailing comma tolerated
check('whitespace + trailing comma tolerated',
  resolverFor({ Q1: AGL4, Q2: AGL4 })(' Q1 , Q2 , '), AGL4);

// 7. partially registered codes that still agree -> use the agreed ledger
check('some codes unregistered, rest agree -> agl4',
  resolverFor({ Q1: AGL4, Q2: AGL4 })('Q1, Q2, GHOST'), AGL4);

// 8. structural guard: both sale-row call sites must use the new resolver.
// Count CALL SITES only - the function DEFINITION also reads getAgroverseValue(qrCode).
const staleCalls = SRC.split('\n').filter(function (l) {
  return l.indexOf('getAgroverseValue(qrCode)') !== -1 &&
         l.indexOf('function getAgroverseValue') === -1;
});
check('no sale row still calls getAgroverseValue(qrCode)', staleCalls.length, 0);
check('exactly 2 call sites use getAgroverseQrLedgerUrl_',
  (SRC.match(/getAgroverseQrLedgerUrl_\(qrCode\)/g) || []).length, 2);

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail === 0 ? 0 : 1);
