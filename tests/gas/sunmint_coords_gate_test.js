// Run: node tests/gas/sunmint_coords_gate_test.js [path-to-source]
// Plain `node`, no deps, no network. Lives OUTSIDE the GAS project dir so
// `clasp push` never deploys it.
//
// Guards the CRLF "phantom coordinate" defect in
// google_app_scripts/1Jp8qNIBCZaRTlmOmbJoJmYnSFyXtQkUHP2Qv5uqKZpt0Ugo-e25nhASF/
// process_tree_planting_telegram_logs.js
//
// THE BUG (found 2026-12-11, 61 pseudo-trees in the payable set):
// Telegram delivers CRLF. `contributionMade.split('\n')` leaves the '\r' stuck to
// the end of every line, so a message whose Latitude/Longitude lines are EMPTY
// parses to '\r' -- not '' and not 'N/A':
//     '- Latitude: \r'.replace('- Latitude: ', '')  ->  '\r'
// '\r' is truthy and !== 'N/A', so the evidence gate
//     (latitude === 'N/A' || longitude === 'N/A' || photoUrl === 'N/A') ? 'INVALID' : 'NEW'
// passed and the row was stamped NEW with a phantom coordinate. The gate was
// defeated by one invisible byte, and 61 such rows reached the payout schedule.
//
// THE CONTRACT: .trim() must happen BEFORE the 'N/A' fallback.
// Trimming AFTER the fallback does not fix it: the fallback never fires ('\r' is
// truthy), the later trim yields '', and '' !== 'N/A' -- so the gate STILL passes.
// Every sibling extractor in this file (extractSpecies / extractCost /
// extractPlantingTime / extractPlotId) already trims; Latitude/Longitude were the
// only two that did not.
const fs = require('fs');
const vm = require('vm');
const path = require('path');

const SRC = process.argv[2] || path.join(
  __dirname, '..', '..', 'google_app_scripts',
  '1Jp8qNIBCZaRTlmOmbJoJmYnSFyXtQkUHP2Qv5uqKZpt0Ugo-e25nhASF',
  'process_tree_planting_telegram_logs.js');

let fails = 0, passes = 0;
function ok(cond, name, extra) {
  if (cond) { passes++; console.log('  PASS  ' + name); }
  else { fails++; console.log('  FAIL  ' + name + (extra !== undefined ? '  -> ' + JSON.stringify(extra) : '')); }
}

// Load the GAS source in a sandbox. The file has top-level `setApiKeys()` and
// `getCredentials()` calls, so stub them; nothing else executes at load time.
function loadCtx() {
  const ctx = {
    console,
    setApiKeys: () => {},
    getCredentials: () => ({ SHEET_ID: 'SHEET' }),
    Logger: { log: () => {} },
    SpreadsheetApp: { openById: () => ({ getSheetByName: () => null }) },
    UrlFetchApp: { fetch: () => ({}) },
    MailApp: { sendEmail: () => {} },
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => null, setProperty: () => {} }) },
    Utilities: { formatDate: () => '20261211' }
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(SRC, 'utf8'), ctx, { filename: 'process_tree_planting_telegram_logs.js' });
  return ctx;
}

const PHOTO = 'https://github.com/TrueSightDAO/sunmint/images/20261206162844_abc.jpg';

// A real-shaped submission, CRLF line endings, Latitude/Longitude present but EMPTY.
const CRLF_BLANK = [
  '[TREE PLANTING EVENT]',
  '- Species: Cacao - Forestero',
  '- Cost: 5',
  '- Planting Time: 2026-12-06 10:00:00',
  '- Latitude: ',
  '- Longitude: ',
  '- Photo URL: ' + PHOTO,
  '- Plot ID: CR-PA-P2',
  'My Digital Signature: SIG'
].join('\r\n');

// Same message with real coordinates.
const CRLF_VALID = CRLF_BLANK
  .replace('- Latitude: ', '- Latitude: -3.522716 ')
  .replace('- Longitude: ', '- Longitude: -51.574659 ');

// Same message, LF only (must not depend on line-ending style).
const LF_BLANK = CRLF_BLANK.replace(/\r\n/g, '\n');

// Mirrors the OLD inline parser, so the regression is documented, not just fixed.
function oldParse(text, label) {
  const lines = text.split('\n');
  return lines.find(l => l.startsWith('- ' + label + ': '))?.replace('- ' + label + ': ', '') || 'N/A';
}

const c = loadCtx();

// Look a helper up, but FAIL gracefully when the fix is absent. Running this test
// against the pre-fix source must produce FAIL lines, not a TypeError stack --
// otherwise "fails before the fix" is unreadable.
function need(ctx, name) {
  if (typeof ctx[name] !== 'function') {
    ok(false, 'MISSING ' + name + '() in source -- the fix is not applied');
    return () => '__MISSING__';
  }
  return ctx[name];
}
const extractLatitude_ = need(c, 'extractLatitude_');
const extractLongitude_ = need(c, 'extractLongitude_');
const sunmintRowStatus_ = need(c, 'sunmintRowStatus_');

console.log('\n-- the defect: what the OLD parser produced --');
{
  const oldLat = oldParse(CRLF_BLANK, 'Latitude');
  ok(oldLat === '\r', 'old parser yields a bare \\r for an EMPTY Latitude line', oldLat);
  ok(oldLat !== 'N/A', 'old parser does NOT fall back to N/A (so the gate passed)', oldLat);
  // The OLD inline gate, verbatim: '\\r' is truthy and !== 'N/A', so it passes.
  const oldGate = (la, lo, ph) => (la === 'N/A' || lo === 'N/A' || ph === 'N/A') ? 'INVALID' : 'NEW';
  ok(oldGate(oldLat, oldLat, PHOTO) === 'NEW',
    'REGRESSION ROOT CAUSE: the old gate stamps NEW for \\r coordinates',
    oldGate(oldLat, oldLat, PHOTO));
  ok(oldGate('', '', PHOTO) === 'NEW',
    "trim-AFTER-fallback would also pass ('' !== 'N/A') -- why trim must come FIRST");
}

console.log('\n-- the fix: extractors normalise blank to N/A --');
{
  ok(extractLatitude_(CRLF_BLANK) === 'N/A', 'CRLF blank Latitude -> N/A', extractLatitude_(CRLF_BLANK));
  ok(extractLongitude_(CRLF_BLANK) === 'N/A', 'CRLF blank Longitude -> N/A', extractLongitude_(CRLF_BLANK));
  ok(extractLatitude_(LF_BLANK) === 'N/A', 'LF blank Latitude -> N/A (line-ending agnostic)');
  ok(extractLatitude_('no coords here') === 'N/A', 'absent Latitude line -> N/A');
  ok(extractLatitude_(CRLF_VALID) === '-3.522716', 'valid Latitude parses exactly (no trailing \\r)', extractLatitude_(CRLF_VALID));
  ok(extractLongitude_(CRLF_VALID) === '-51.574659', 'valid Longitude parses exactly (no trailing \\r)', extractLongitude_(CRLF_VALID));
  ok(!extractLatitude_(CRLF_VALID).endsWith('\r'), 'no carriage return survives extraction');
  ok(extractLatitude_(CRLF_VALID).indexOf('\r') === -1, 'no interior carriage return either');
}

console.log('\n-- the gate: CRLF blank submission is INVALID --');
{
  const lat = extractLatitude_(CRLF_BLANK), lon = extractLongitude_(CRLF_BLANK);
  ok(sunmintRowStatus_(lat, lon, PHOTO) === 'INVALID',
    'THE REGRESSION: CRLF message with empty Latitude/Longitude -> INVALID',
    sunmintRowStatus_(lat, lon, PHOTO));
  ok(sunmintRowStatus_(lat, lon, PHOTO) !== 'NEW', 'must never be stamped NEW');
  ok(sunmintRowStatus_(extractLatitude_(LF_BLANK), extractLongitude_(LF_BLANK), PHOTO) === 'INVALID',
    'LF variant is INVALID too');
  ok(sunmintRowStatus_(extractLatitude_(''), extractLongitude_(''), PHOTO) === 'INVALID',
    'empty message -> INVALID');
}

console.log('\n-- the gate: valid submissions still pass (no over-blocking) --');
{
  const lat = extractLatitude_(CRLF_VALID), lon = extractLongitude_(CRLF_VALID);
  ok(sunmintRowStatus_(lat, lon, PHOTO) === 'NEW', 'CRLF with real coords -> NEW', sunmintRowStatus_(lat, lon, PHOTO));
  ok(sunmintRowStatus_('-3.52', '-51.57', PHOTO) === 'NEW', 'plain coords -> NEW');
  ok(sunmintRowStatus_('0', '0', PHOTO) === 'NEW',
    "a literal '0' coordinate is NOT treated as missing (respects the equator/prime meridian)", );
  ok(sunmintRowStatus_('-3.52', '-51.57', 'N/A') === 'INVALID', 'missing photo still blocks');
  ok(sunmintRowStatus_('N/A', '-51.57', PHOTO) === 'INVALID', 'missing latitude blocks');
  ok(sunmintRowStatus_('-3.52', 'N/A', PHOTO) === 'INVALID', 'missing longitude blocks');
}

console.log('\n-- sibling extractors keep their existing trim contract --');
{
  ok(c.extractSpecies(CRLF_VALID) === 'Cacao - Forestero', 'extractSpecies trims', c.extractSpecies(CRLF_VALID));
  ok(c.extractCost(CRLF_VALID) === '5', 'extractCost trims', c.extractCost(CRLF_VALID));
  ok(c.extractPlotId(CRLF_VALID) === 'CR-PA-P2', 'extractPlotId trims', c.extractPlotId(CRLF_VALID));
}

console.log('\n-- non-numeric coordinates are rejected, not passed through --');
{
  // KAN-248 item 2: "non-numeric after trim -> N/A". Without this, junk text is
  // truthy and !== 'N/A', so the gate stamps NEW -- the CRLF defect class again.
  const cases = ['abc', '--', 'n/a', 'null', 'Infinity', '-Infinity', 'NaN', '12abc', '   '];
  for (const bad of cases) {
    const gotLat = extractLatitude_('- Latitude: ' + bad + '\r\n- Longitude: -51.57');
    ok(gotLat === 'N/A',
      'non-numeric Latitude ' + JSON.stringify(bad) + ' -> N/A', gotLat);
  }
  ok(extractLongitude_('- Longitude: abc\r\n') === 'N/A', 'non-numeric Longitude -> N/A');
  // The whole point: junk must actually BLOCK the row.
  ok(sunmintRowStatus_(extractLatitude_('- Latitude: abc'), '-51.57', PHOTO) === 'INVALID',
    'THE DEFECT: non-numeric Latitude can no longer stamp NEW');
  ok(sunmintRowStatus_('-3.52', extractLongitude_('- Longitude: xyz'), PHOTO) === 'INVALID',
    'non-numeric Longitude can no longer stamp NEW');
  // Numeric strings must survive byte-for-byte -- no reformatting of live ledger values.
  for (const good of ['-3.522716', '-51.574659', '0', '-0.5', '1e-3', '.5']) {
    ok(extractLatitude_('- Latitude: ' + good) === good,
      'numeric ' + JSON.stringify(good) + ' preserved byte-for-byte',
      extractLatitude_('- Latitude: ' + good));
  }
  ok(sunmintRowStatus_(extractLatitude_('- Latitude: -3.52'), '-51.57', PHOTO) === 'NEW',
    'genuinely valid coords still pass the gate (no over-blocking)');

  // Deliberate trade-off, asserted so the behaviour is intentional not accidental:
  // DMS notation is NOT parsed; it flags INVALID for a human rather than being
  // stored as a partial misparse. The pipeline submits decimal degrees.
  ok(extractLatitude_("- Latitude: -3\u00b030'S") === 'N/A',
    "DMS input -> N/A (documented trade-off: flag, don't misparse)",
    extractLatitude_("- Latitude: -3\u00b030'S"));
}

console.log('\n' + (fails === 0
  ? 'OK (' + passes + ' passed)'
  : 'FAIL (' + passes + ' passed, ' + fails + ' failed)'));
process.exit(fails === 0 ? 0 : 1);
