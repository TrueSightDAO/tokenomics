/**
 * File: google_app_scripts/tdg_asset_management/add_google_api_row.js
 * Repository: https://github.com/TrueSightDAO/tokenomics
 * Apps Script editor:
 * https://script.google.com/home/projects/1LxWu9hOs56JZ6Mbxra3eDv74xjpjgkJQW40xjpQBIHObsqiv1D5jr5fK/edit
 *
 * ONE-TIME script that adds the consolidated Google Cloud API expense row to the
 * 'Recurring Transactions' sheet.
 *
 * Context: Governor (Gary Teh) instruction 2026-12-15 — the Google Cloud API spend
 * (Gemini + every other service on billing account 001A60-21EFF0-DF4E32) is Gary's
 * own expense and must be tokenized monthly at 1 TDG per 1 USD, exactly like the
 * two 'Edgar AWS account' rows (rows 11 and 12).
 *
 * WHY THIS ROW CANNOT RIDE THE GENERIC TOKENIZER
 * ----------------------------------------------
 * fetchRecurringTransactions() in tdg_recurring_tokenization_monthly.js keeps a row
 * ONLY when `typeof amount === 'number'`. This expense is variable and is only
 * knowable at run time (it is read out of the Google Cloud FOCUS billing export in
 * BigQuery), so column D is the literal string 'Varies' — the same shape as the two
 * AWS rows. Those two are handled by a PYTHON GitHub Action; this one is handled by
 * the GAS companion in this same project:
 *   tdg_google_api_tokenization_monthly.js  ->  processGoogleApiTokenization()
 * The generic tokenizer already SKIPS a non-numeric column D, so the two paths
 * cannot double-count the same month.
 *
 * QUERY SCOPE — IMPORTANT
 * -----------------------
 * The FOCUS export is BILLING-ACCOUNT scoped, so ONE query covers every project on
 * the billing account. As verified 2026-12-15:
 *   gen-lang-client-0516089173 ("Default Gemini Project")  $33.38  <- Gemini API
 *   get-data-io                                            $0.04   <- Places/Geocoding
 * The Gemini API key does NOT live in get-data-io; it lives in the AI Studio
 * default project. Do NOT narrow the query to get-data-io — that would silently
 * drop 99.9% of the spend.
 *
 * Run this ONCE from the Apps Script editor as the script owner
 * (garyjob@agroverse.shop) — the target sheet is owner-protected, so no service
 * account can write it. Re-running is safe: explicit duplicate guard.
 */

function addGoogleApiRow() {
  const SPREADSHEET_ID = '1GE7PUq-UT6x2rBN-Q2ksogbWpgyuh2SaxJyG_uEK6PU'; // PRODUCTION
  const SHEET_NAME = 'Recurring Transactions';

  const CONTRIBUTOR = 'Gary Teh';
  const DESCRIPTION =
    'Google Cloud API - billing account 001A60-21EFF0-DF4E32 (Gemini / get-data-io)';

  // First billable month = November 2026. October 2026 is deliberately EXCLUDED:
  // the FOCUS export was created 2026-12-07 and its backfill only reached the last
  // sliver of October (7 rows, $0.03 usage) — that is an artefact of the backfill
  // edge, not a real month, so it must never be tokenized.
  const START_DATE = 20261101;

  const AUTOMATION_URL =
    'https://script.google.com/home/projects/' +
    '1LxWu9hOs56JZ6Mbxra3eDv74xjpjgkJQW40xjpQBIHObsqiv1D5jr5fK/edit';

  const sheet = SpreadsheetApp.openById(SPREADSHEET_ID).getSheetByName(SHEET_NAME);
  if (!sheet) {
    Logger.log('Sheet not found: ' + SHEET_NAME);
    return;
  }

  // --- Duplicate guard: the billing-account id is unique to this row
  const data = sheet.getDataRange().getValues();
  for (let i = 0; i < data.length; i++) {
    const desc = data[i][0] ? data[i][0].toString() : '';
    if (desc.indexOf('001A60-21EFF0-DF4E32') !== -1) {
      Logger.log(
        'Google API row already exists at row ' +
          (i + 1) +
          ' (col A=' +
          JSON.stringify(desc) +
          ') — nothing written.'
      );
      return;
    }
  }

  // --- Append. Column D is the literal string 'Varies' ON PURPOSE: it keeps the
  // --- generic tokenizer from touching this row and matches the two AWS rows.
  sheet.appendRow([
    DESCRIPTION, // A: Description
    CONTRIBUTOR, // B: Source — must match Ledger history col A exactly
    'Tokenization', // C: Transaction Type
    'Varies', // D: Amount (USD) — resolved from BigQuery at run time
    'Monthly', // E: Billing Period
    START_DATE, // F: Most Recent Tokenization Date
    START_DATE, // G: Start Date
    '', // H: (blank) — no AWS-style security key; this path uses a Google SA
    'Automation Location\n\n' + AUTOMATION_URL // I: Automation Location
  ]);

  Logger.log('Google API recurring row added successfully.');
  Logger.log('  ' + DESCRIPTION + ' | ' + CONTRIBUTOR + ' | Tokenization | Varies | Monthly');
}

/**
 * Read back the Google API row so the operator can confirm the write landed with
 * the correct types and column positions.
 */
function verifyGoogleApiRow() {
  const SPREADSHEET_ID = '1GE7PUq-UT6x2rBN-Q2ksogbWpgyuh2SaxJyG_uEK6PU';
  const SHEET_NAME = 'Recurring Transactions';

  const sheet = SpreadsheetApp.openById(SPREADSHEET_ID).getSheetByName(SHEET_NAME);
  const data = sheet.getDataRange().getValues();
  let found = 0;

  for (let i = 0; i < data.length; i++) {
    const desc = data[i][0] ? data[i][0].toString() : '';
    if (desc.indexOf('001A60-21EFF0-DF4E32') === -1) continue;
    found++;
    Logger.log('Found at sheet row ' + (i + 1) + ':');
    Logger.log('  A description : ' + JSON.stringify(data[i][0]));
    Logger.log('  B source      : ' + JSON.stringify(data[i][1]));
    Logger.log('  C type        : ' + JSON.stringify(data[i][2]));
    Logger.log(
      '  D amount      : ' +
        JSON.stringify(data[i][3]) +
        '  typeof=' +
        typeof data[i][3] +
        (typeof data[i][3] === 'number'
          ? '  ❌ numeric — the generic tokenizer WOULD pick this up (double-count risk)'
          : '  ✅ non-numeric — generic tokenizer correctly skips it')
    );
    Logger.log('  E frequency   : ' + JSON.stringify(data[i][4]));
    Logger.log('  F last tok    : ' + JSON.stringify(data[i][5]));
    Logger.log('  G start date  : ' + JSON.stringify(data[i][6]));
    Logger.log('  I automation  : ' + JSON.stringify(data[i][8]));
  }

  Logger.log(
    found === 0
      ? 'No Google API row found.'
      : 'Total matching rows: ' + found + ' (expected exactly 1).'
  );
}
