// Run: node tests/gas/ledger_canonical_url_test.js
//
// Guards canonicalLedgerUrl_(), buildValidLedgerListing_(), buildLedgerIdSet_()
// and the shape check inside validateLedgerUrl_() in
// google_app_scripts/1N6o00N9VtRK_L3e0NQXEsmC6QME1KObZdmdbJgo0Tbgj_7P-ElNL5THn/process_qr_code_generation_telegram_logs.js
//
// The bug this exists to prevent (KAN-188 data defect / KAN-208 code defect):
// the generator wrote Currencies col F into Agroverse QR codes col C verbatim.
// A deep-link value (https://agroverse.shop/shipments/agl13/index.html) resolves
// to the correct ledger id, so the id-presence guard passed and the non-canonical
// string landed in col C. The sales tokenizer then compared it against
// Shipment Ledger Listing col L, failed the compare, routed 'none', and dropped
// the sale with no error. 282 rows were affected; one sale sat blank for 3 days.
//
// The contract asserted here: col C is byte-for-byte the col L string.

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const SRC = process.argv[2] || path.join(__dirname, '..', '..',
  'google_app_scripts',
  '1N6o00N9VtRK_L3e0NQXEsmC6QME1KObZdmdbJgo0Tbgj_7P-ElNL5THn',
  'process_qr_code_generation_telegram_logs.js');

const src = fs.readFileSync(SRC, 'utf8');

// col L of 'Shipment Ledger Listing' as it exists live: mixed contract families,
// one entry carrying a query string, one blank row.
const COL_L = [
  'https://agroverse.shop/agl4',
  'https://agroverse.shop/agl6',
  'https://agroverse.shop/agl8',
  'https://agroverse.shop/agl10',
  'https://agroverse.shop/agl13',
  'https://truesight.me/sunmint/pp1',
  'https://truesight.me/sunmint/sef1',
  'https://ledger.truesight.me/BEC',
  'https://ledger.truesight.me/EDIT?scope=all',
  '',
];

function fakeSpreadsheet(colL) {
  return {
    getSheetByName: function (name) {
      if (name !== 'Shipment Ledger Listing') return null;
      return {
        getLastRow: function () { return colL.length + 1; }, // +1 banner
        getRange: function () {
          return { getValues: function () { return colL.map(function (v) { return [v]; }); } };
        },
      };
    },
  };
}

const sandbox = {
  Logger: { log: function () {} },
  console: console,
  SpreadsheetApp: { openById: function () { return fakeSpreadsheet(COL_L); },
                    openByUrl: function () { return fakeSpreadsheet(COL_L); } },
  Utilities: { formatDate: function () { return '20261205'; } },
  Session: { getScriptTimeZone: function () { return 'UTC'; } },
  UrlFetchApp: { fetch: function () { return { getContentText: function () { return ''; } }; } },
  MailApp: { sendEmail: function () {} },
  ScriptApp: { getProjectTriggers: function () { return []; }, newTrigger: function () { return {}; } },
  PropertiesService: { getScriptProperties: function () { return { getProperty: function () { return null; } }; } },
  getCredentials: function () { return {}; },
  setApiKeys: function () {},
  getApiKeys: function () { return {}; },
};
vm.createContext(sandbox);
vm.runInContext(src, sandbox, { filename: SRC });

let pass = 0, fail = 0;
function eq(actual, expected, label) {
  if (actual === expected) { pass++; return; }
  fail++;
  console.error('  FAIL ' + label + '\n    expected ' + JSON.stringify(expected) +
                '\n    actual   ' + JSON.stringify(actual));
}
function ok(cond, label) { if (cond) { pass++; } else { fail++; console.error('  FAIL ' + label); } }

['canonicalLedgerUrl_', 'buildValidLedgerListing_', 'buildLedgerIdSet_',
 'canonicalLedgerUrlFromListing_', 'validateLedgerUrl_', 'createQRCodeRow'].forEach(function (fn) {
  if (typeof sandbox[fn] !== 'function') {
    fail++;
    console.error('  FAIL missing function in source: ' + fn);
  } else { pass++; }
});
if (fail) { console.error('\nAborting: source does not export the expected helpers'); process.exit(1); }

// --- canonicalLedgerUrl_: every variant collapses to the col L string ---
eq(sandbox.canonicalLedgerUrl_('https://agroverse.shop/agl13'),
   'https://agroverse.shop/agl13', 'canonical passthrough');
eq(sandbox.canonicalLedgerUrl_('https://agroverse.shop/shipments/agl13'),
   'https://agroverse.shop/agl13', 'shipments form');
eq(sandbox.canonicalLedgerUrl_('https://agroverse.shop/shipments/agl13/index.html'),
   'https://agroverse.shop/agl13', 'deep link (the actual regression)');
eq(sandbox.canonicalLedgerUrl_('https://agroverse.shop/shipments/agl13/index.html/'),
   'https://agroverse.shop/agl13', 'deep link trailing slash');
eq(sandbox.canonicalLedgerUrl_('https://agroverse.shop/agl13?ref=x'),
   'https://agroverse.shop/agl13', 'query stripped');
eq(sandbox.canonicalLedgerUrl_('https://agroverse.shop/agl13#top'),
   'https://agroverse.shop/agl13', 'fragment stripped');
eq(sandbox.canonicalLedgerUrl_('  https://agroverse.shop/shipments/agl4/index.html  '),
   'https://agroverse.shop/agl4', 'whitespace + deep link agl4');
// non-AGL and foreign inputs must NOT be rewritten
eq(sandbox.canonicalLedgerUrl_('https://ledger.truesight.me/BEC'),
   'https://ledger.truesight.me/BEC', 'non-AGL untouched');
eq(sandbox.canonicalLedgerUrl_('https://ledger.truesight.me/EDIT?scope=all'),
   'https://ledger.truesight.me/EDIT?scope=all', 'non-AGL with query untouched');
eq(sandbox.canonicalLedgerUrl_('https://example.com/shipments/agl13/index.html'),
   'https://example.com/shipments/agl13/index.html', 'foreign host never rewritten');
eq(sandbox.canonicalLedgerUrl_(''), '', 'empty');
eq(sandbox.canonicalLedgerUrl_(null), '', 'null');

// --- listing map + id set ---
const listing = sandbox.buildValidLedgerListing_(fakeSpreadsheet(COL_L));
ok(listing !== null, 'listing map built (guard enabled)');
// ids are upper-cased by extractLedgerId_ ('AGL13'), matching the validator's own lookup
const A13 = 'AGL13', A4 = 'AGL4';
eq(listing[A13], 'https://agroverse.shop/agl13', 'listing maps AGL13 -> canonical');
eq(listing[A4], 'https://agroverse.shop/agl4', 'listing maps AGL4 -> canonical');
const idSet = sandbox.buildLedgerIdSet_(listing);
ok(idSet[A13] === true && idSet[A4] === true, 'id set contains AGL ids');
ok(!idSet.agl13 && !idSet.agl4, 'id set is upper-cased (no lowercase aliases)');
ok(!idSet[''], 'blank col L row contributes no id');
// guard must fail OPEN (null) when the reference tab is unreachable - pre-existing contract
eq(sandbox.buildValidLedgerListing_({ getSheetByName: function () { return null; } }),
   null, 'missing tab -> guard disabled (null), not an empty map');

// --- validateLedgerUrl_: canonical passes, non-canonical now REJECTED ---
eq(sandbox.validateLedgerUrl_('https://agroverse.shop/agl13', idSet, listing),
   null, 'canonical agl13 accepted');
const deepProblem = sandbox.validateLedgerUrl_(
  'https://agroverse.shop/shipments/agl13/index.html', idSet, listing);
ok(deepProblem !== null, 'deep link REJECTED (was silently accepted before the fix)');
ok(/canonical/i.test(deepProblem || ''), 'rejection names the canonical requirement');
ok(deepProblem.indexOf('https://agroverse.shop/agl13') !== -1, 'rejection shows the expected value');
ok(sandbox.validateLedgerUrl_('https://agroverse.shop/shipments/agl4', idSet, listing) !== null,
   'shipments form also rejected');
eq(sandbox.validateLedgerUrl_('', idSet, listing), 'it is blank', 'blank still reported');
eq(sandbox.validateLedgerUrl_('https://agroverse.shop/agl999', idSet, listing) !== null,
   true, 'unlisted ledger still rejected');
eq(sandbox.validateLedgerUrl_('https://agroverse.shop/agl13', null, null),
   null, 'guard disabled -> accepts (fail-open preserved)');

// --- the write path: col C must equal col L byte-for-byte ---
const currencyData = { landing_page: 'https://agroverse.shop/p/agl13', ledger: 'https://agroverse.shop/agl13' };
const row = sandbox.createQRCodeRow('QR1', currencyData, 'b1', 'z.zip', 'Kirsten', 'm1', 'Gary Teh');
eq(row[2], 'https://agroverse.shop/agl13', 'col C written verbatim from resolved ledger');
eq(row[2], listing[A13], 'col C === col L (the contract)');
// the batch site assigns the normalized value onto currencyData before writing
currencyData.ledger = 'https://agroverse.shop/shipments/agl13/index.html';
currencyData.ledger = sandbox.canonicalLedgerUrlFromListing_(currencyData.ledger, listing) ||
                      sandbox.canonicalLedgerUrl_(currencyData.ledger);
eq(sandbox.createQRCodeRow('QR2', currencyData, 'b2', 'z.zip', 'K', 'm2', 'G')[2],
   'https://agroverse.shop/agl13', 'deep-link input normalizes before reaching col C');
eq(sandbox.createQRCodeRow('QR2', currencyData, 'b2', 'z.zip', 'K', 'm2', 'G')[2],
   listing[A13], 'col C === col L after normalization');

// --- the exact corruption must be impossible ---
ok(sandbox.canonicalLedgerUrl_('https://agroverse.shop/shipments/agl13/index.html')
   !== 'https://agroverse.shop/shipments/agl13/index.html',
   'regression: deep link can no longer survive canonicalization');

console.log('\nledger_canonical_url_test: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail === 0 ? 0 : 1);
