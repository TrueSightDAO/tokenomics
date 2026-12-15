/**
 * File: google_app_scripts/tdg_asset_management/tdg_google_api_tokenization_monthly.js
 * Repository: https://github.com/TrueSightDAO/tokenomics
 * Apps Script editor:
 * https://script.google.com/home/projects/1LxWu9hOs56JZ6Mbxra3eDv74xjpjgkJQW40xjpQBIHObsqiv1D5jr5fK/edit
 *
 * Monthly tokenization of Gary Teh's Google Cloud API expense.
 *
 * WHAT IT DOES
 * ------------
 * For each COMPLETED calendar month since the Recurring Transactions row's start
 * date, it reads that month's total from the Google Cloud FOCUS billing-export
 * table in BigQuery, then appends ONE row to 'Ledger history' at 1 TDG per 1 USD —
 * the same convention as the AWS rows and the rest of the recurring automation.
 *
 * WHY IT DOES NOT USE THE GENERIC TOKENIZER
 * -----------------------------------------
 * tdg_recurring_tokenization_monthly.js keeps a row only when column D is a
 * NUMBER. This expense is variable, so the row carries the literal 'Varies' and is
 * handled here instead. That is deliberate: the generic loop therefore SKIPS this
 * row, so the two paths can never double-count a month.
 *
 * PREREQUISITE — ONE SCRIPT PROPERTY
 * ---------------------------------
 * PropertiesService script property  GOOGLE_SA_KEY_JSON  =  the full JSON of a
 * service account with BigQuery read on get-data-io
 * (edgar-dapp-listener@get-data-io is already verified to work:
 *  `SELECT 1` returns 200 and the FOCUS table is readable).
 * The key is read from Script Properties and never logged.
 *
 * RUN IT
 * ------
 *   1. processGoogleApiTokenization()   — the real run (DRY_RUN gate below)
 *   2. verifyGoogleApiTokenization()    — read back what was written, if anything
 *   3. installGoogleApiMonthlyTrigger() — monthly 5am UTC time-based trigger
 */

var GOOGLE_API_CONFIG = {
  SPREADSHEET_ID: '1GE7PUq-UT6x2rBN-Q2ksogbWpgyuh2SaxJyG_uEK6PU', // PRODUCTION
  RECURRING_SHEET_NAME: 'Recurring Transactions',
  LEDGER_SHEET_NAME: 'Ledger history',

  // Identifies the Recurring Transactions row (col A substring).
  ROW_MATCH: '001A60-21EFF0-DF4E32',

  // Billing-account-scoped FOCUS export. NOTE: it is NOT project-scoped, which is
  // why one query covers the Gemini project AND get-data-io.
  BQ_PROJECT: 'get-data-io',
  BQ_TABLE:
    'get-data-io.gcp_billing_immutable_001A60_21EFF0_DF4E32_us' +
    '.gcp_billing_export_focus_001A60_21EFF0_DF4E32',

  // ChargeCategory filter.
  //   'Usage'            -> $18.88 for Nov 2026 (token consumption only)
  //   null  (all rows)   -> $20.64 for Nov 2026 (Usage + $1.76 Tax)
  // Pick ONE and keep it. 'Usage' matches how this expense was first reported to
  // the governor; switch to null if he wants the tax-inclusive out-of-pocket.
  CHARGE_CATEGORY: 'Usage',

  // Floor: the FOCUS export was created 2026-12-07 and backfill only reached the
  // last sliver of October 2026 (7 rows, $0.03). Never tokenize before this month.
  MIN_MONTH: '2026-11',

  // Safe default — the first run only LOGS what it would write.
  DRY_RUN: true,

  LEDGER_DESCRIPTION: '1TDG For every 1 USD of liquidity injected',
  LEDGER_STATUS: 'Successfully Completed / Full Provision Awarded',
  LEDGER_PROJECT: 'Recurring Tokenizations',

  SA_PROPERTY_KEY: 'GOOGLE_SA_KEY_JSON',
  BQ_SCOPE: 'https://www.googleapis.com/auth/bigquery.readonly'
};

/* ------------------------------------------------------------------ helpers */

function googleApiB64Url_(value) {
  var bytes =
    typeof value === 'string' ? Utilities.newBlob(value).getBytes() : value;
  return Utilities.base64EncodeWebSafe(bytes).replace(/=+$/, '');
}

function googleApiMonthKey_(date) {
  return (
    date.getFullYear() +
    '-' +
    ('0' + (date.getMonth() + 1)).slice(-2)
  );
}

/** Last COMPLETED calendar month, as YYYY-MM (never the in-progress month). */
function googleApiLastCompletedMonth_() {
  var now = new Date();
  return googleApiMonthKey_(new Date(now.getFullYear(), now.getMonth() - 1, 1));
}

/** YYYYMMDD of the tokenization date for a billing month: the 1st of the next month. */
function googleApiTokenizationDate_(monthKey) {
  var parts = monthKey.split('-');
  var d = new Date(Number(parts[0]), Number(parts[1]), 1); // month is already 1-based -> next month
  return (
    d.getFullYear() +
    ('0' + (d.getMonth() + 1)).slice(-2) +
    ('0' + d.getDate()).slice(-2)
  );
}

/** Every YYYY-MM from `fromKey` through `toKey` inclusive. */
function googleApiMonthRange_(fromKey, toKey) {
  var out = [];
  var f = fromKey.split('-');
  var t = toKey.split('-');
  var cur = new Date(Number(f[0]), Number(f[1]) - 1, 1);
  var end = new Date(Number(t[0]), Number(t[1]) - 1, 1);
  while (cur <= end) {
    out.push(googleApiMonthKey_(cur));
    cur = new Date(cur.getFullYear(), cur.getMonth() + 1, 1);
  }
  return out;
}

/* ------------------------------------------------------------ BigQuery auth */

function googleApiAccessToken_() {
  var cache = CacheService.getScriptCache();
  var cached = cache.get('googleApiAccessToken');
  if (cached) return cached;

  var raw = PropertiesService.getScriptProperties().getProperty(
    GOOGLE_API_CONFIG.SA_PROPERTY_KEY
  );
  if (!raw) {
    throw new Error(
      'Script property ' +
        GOOGLE_API_CONFIG.SA_PROPERTY_KEY +
        ' is not set — add the service-account JSON before running.'
    );
  }
  var sa = JSON.parse(raw);
  if (!sa.client_email || !sa.private_key) {
    throw new Error('Service-account JSON is missing client_email / private_key.');
  }

  var now = Math.floor(Date.now() / 1000);
  var header = googleApiB64Url_(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  var claims = googleApiB64Url_(
    JSON.stringify({
      iss: sa.client_email,
      scope: GOOGLE_API_CONFIG.BQ_SCOPE,
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600
    })
  );
  var signingInput = header + '.' + claims;
  var signature = googleApiB64Url_(
    Utilities.computeRsaSha256Signature(signingInput, sa.private_key)
  );
  var jwt = signingInput + '.' + signature;

  var res = UrlFetchApp.fetch('https://oauth2.googleapis.com/token', {
    method: 'post',
    payload: {
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt
    },
    muteHttpExceptions: true
  });
  var body = res.getContentText();
  if (res.getResponseCode() !== 200) {
    // Never log the assertion or the key.
    throw new Error('Token exchange failed (' + res.getResponseCode() + '): ' + body);
  }
  var token = JSON.parse(body).access_token;
  cache.put('googleApiAccessToken', token, 3000);
  return token;
}

/** Total USD for one billing month, straight from the FOCUS export. */
function googleApiMonthlyCost_(monthKey) {
  var filter = '';
  if (GOOGLE_API_CONFIG.CHARGE_CATEGORY) {
    filter = " AND ChargeCategory = '" + GOOGLE_API_CONFIG.CHARGE_CATEGORY + "'";
  }
  var sql =
    "SELECT ROUND(SUM(BilledCost), 2) AS usd, COUNT(*) AS n " +
    'FROM `' +
    GOOGLE_API_CONFIG.BQ_TABLE +
    '` ' +
    "WHERE DATE_TRUNC(DATE(ChargePeriodStart), MONTH) = DATE '" +
    monthKey +
    "-01'" +
    filter;

  var res = UrlFetchApp.fetch(
    'https://bigquery.googleapis.com/bigquery/v2/projects/' +
      GOOGLE_API_CONFIG.BQ_PROJECT +
      '/queries',
    {
      method: 'post',
      contentType: 'application/json',
      headers: { Authorization: 'Bearer ' + googleApiAccessToken_() },
      payload: JSON.stringify({ query: sql, useLegacySql: false, timeoutMs: 60000 }),
      muteHttpExceptions: true
    }
  );
  var code = res.getResponseCode();
  var body = res.getContentText();
  if (code !== 200) {
    throw new Error('BigQuery query failed (' + code + '): ' + body);
  }
  var json = JSON.parse(body);
  var rows = json.rows || [];
  if (rows.length === 0) return { usd: 0, n: 0 };
  var f = rows[0].f;
  return { usd: Number(f[0].v), n: Number(f[1].v) };
}

/* -------------------------------------------------------- ledger read/write */

function googleApiLedger_() {
  var ss = SpreadsheetApp.openById(GOOGLE_API_CONFIG.SPREADSHEET_ID);
  var ledger = ss.getSheetByName(GOOGLE_API_CONFIG.LEDGER_SHEET_NAME);
  if (!ledger) {
    throw new Error('Sheet not found: ' + GOOGLE_API_CONFIG.LEDGER_SHEET_NAME);
  }
  return ledger;
}

function googleApiAlreadyTokenized_(contributor, monthKey) {
  var expectedDate = googleApiTokenizationDate_(monthKey);
  var data = googleApiLedger_().getDataRange().getValues();
  for (var i = 0; i < data.length; i++) {
    var rowDesc = data[i][2] ? data[i][2].toString() : '';
    var rowDate = data[i][7] ? data[i][7].toString().replace(/[^0-9]/g, '') : '';
    var rowContributor = data[i][0] ? data[i][0].toString() : '';
    if (
      rowContributor === contributor &&
      rowDesc.indexOf(GOOGLE_API_CONFIG.ROW_MATCH) !== -1 &&
      rowDate === expectedDate
    ) {
      return i + 1;
    }
  }
  return 0;
}

function googleApiAppendLedger_(record, monthKey, amount) {
  var ledger = googleApiLedger_();
  var data = ledger.getDataRange().getValues();
  var lastNonEmptyRow = 1;
  for (var i = 1; i < data.length; i++) {
    if (data[i][0] !== '') lastNonEmptyRow = i + 1;
  }

  var expectedDate = googleApiTokenizationDate_(monthKey);
  var newRow = [
    record.contributor, // A: Contributor
    GOOGLE_API_CONFIG.LEDGER_PROJECT, // B: Project Name
    record.description + '\n\nBilling month: ' + monthKey, // C: Contribution Made
    GOOGLE_API_CONFIG.LEDGER_DESCRIPTION, // D: Rubric classification
    amount, // E: TDGs Provisioned
    GOOGLE_API_CONFIG.LEDGER_STATUS, // F: Status
    amount, // G: TDGs Issued (1 TDG per 1 USD)
    expectedDate // H: Status date
  ];

  ledger.insertRowAfter(lastNonEmptyRow);
  ledger.getRange(lastNonEmptyRow + 1, 1, 1, newRow.length).setValues([newRow]);
  return lastNonEmptyRow + 1;
}

/* --------------------------------------------------------------- entrypoints */

/** Find the Google API row in 'Recurring Transactions'. Returns null if absent. */
function googleApiFindRecurringRow_() {
  var ss = SpreadsheetApp.openById(GOOGLE_API_CONFIG.SPREADSHEET_ID);
  var sheet = ss.getSheetByName(GOOGLE_API_CONFIG.RECURRING_SHEET_NAME);
  if (!sheet) throw new Error('Sheet not found: ' + GOOGLE_API_CONFIG.RECURRING_SHEET_NAME);
  var data = sheet.getDataRange().getValues();
  for (var i = 0; i < data.length; i++) {
    var desc = data[i][0] ? data[i][0].toString() : '';
    if (desc.indexOf(GOOGLE_API_CONFIG.ROW_MATCH) === -1) continue;
    return {
      rowNumber: i + 1,
      description: desc,
      contributor: data[i][1] ? data[i][1].toString() : '',
      startDate: data[i][6]
    };
  }
  return null;
}

/**
 * THE monthly job. Reads each completed month's Google Cloud cost and appends the
 * matching TDG row to 'Ledger history'.
 */
function processGoogleApiTokenization() {
  var record = googleApiFindRecurringRow_();
  if (!record) {
    Logger.log(
      'No Google API row in ' +
        GOOGLE_API_CONFIG.RECURRING_SHEET_NAME +
        ' (col A must contain ' +
        GOOGLE_API_CONFIG.ROW_MATCH +
        '). Run addGoogleApiRow() first.'
    );
    return;
  }

  var startStr = String(record.startDate).replace(/[^0-9]/g, '');
  if (startStr.length !== 8) {
    Logger.log('Row ' + record.rowNumber + ': start date is not YYYYMMDD -> ' + record.startDate);
    return;
  }
  var startMonth = startStr.substring(0, 4) + '-' + startStr.substring(4, 6);

  var from = startMonth > GOOGLE_API_CONFIG.MIN_MONTH ? startMonth : GOOGLE_API_CONFIG.MIN_MONTH;
  var to = googleApiLastCompletedMonth_();
  if (from > to) {
    Logger.log('Nothing to do: no completed month at/after ' + from + ' (latest completed: ' + to + ').');
    return;
  }

  var months = googleApiMonthRange_(from, to);
  Logger.log(
    'Google API tokenization — months ' + from + ' .. ' + to + ' (' + months.length + ')' +
      (GOOGLE_API_CONFIG.DRY_RUN ? '  [DRY_RUN — nothing will be written]' : '')
  );

  months.forEach(function (monthKey) {
    var already = googleApiAlreadyTokenized_(record.contributor, monthKey);
    if (already) {
      Logger.log('  ' + monthKey + ' — already tokenized at Ledger history row ' + already + ', skipping.');
      return;
    }

    var cost = googleApiMonthlyCost_(monthKey);
    if (cost.usd === null || isNaN(cost.usd)) {
      Logger.log('  ' + monthKey + ' — BigQuery returned no usable cost, skipping.');
      return;
    }
    if (cost.n === 0) {
      Logger.log('  ' + monthKey + ' — no billing rows for this month yet, skipping (will catch up later).');
      return;
    }
    if (cost.usd <= 0) {
      Logger.log('  ' + monthKey + ' — cost is $' + cost.usd + ' -> nothing to tokenize.');
      return;
    }

    var amount = Math.round(cost.usd * 100) / 100;
    if (GOOGLE_API_CONFIG.DRY_RUN) {
      Logger.log(
        '  ' + monthKey + ' — WOULD tokenize ' + amount + ' TDG (cost $' + cost.usd +
          ', ' + cost.n + ' billed rows, date ' + googleApiTokenizationDate_(monthKey) + ')'
      );
      return;
    }

    var rowNumber = googleApiAppendLedger_(record, monthKey, amount);
    Logger.log(
      '  ' + monthKey + ' — tokenized ' + amount + ' TDG (cost $' + cost.usd +
        ', ' + cost.n + ' billed rows) at Ledger history row ' + rowNumber
    );
  });
}

/** Read back every Google API tokenization row already in 'Ledger history'. */
function verifyGoogleApiTokenization() {
  var data = googleApiLedger_().getDataRange().getValues();
  var found = 0;
  for (var i = 0; i < data.length; i++) {
    var desc = data[i][2] ? data[i][2].toString() : '';
    if (desc.indexOf(GOOGLE_API_CONFIG.ROW_MATCH) === -1) continue;
    found++;
    Logger.log('Ledger history row ' + (i + 1) + ':');
    Logger.log('  A contributor : ' + JSON.stringify(data[i][0]));
    Logger.log('  B project     : ' + JSON.stringify(data[i][1]));
    Logger.log('  C description : ' + JSON.stringify(desc).substring(0, 160));
    Logger.log('  E provisioned : ' + JSON.stringify(data[i][4]));
    Logger.log('  F status      : ' + JSON.stringify(data[i][5]));
    Logger.log('  G issued      : ' + JSON.stringify(data[i][6]));
    Logger.log('  H date        : ' + JSON.stringify(data[i][7]));
  }
  Logger.log(found === 0 ? 'No Google API tokenization rows yet.' : 'Total rows: ' + found);
}

/** Preview only: print each month's cost without touching the sheet. */
function previewGoogleApiCosts() {
  var to = googleApiLastCompletedMonth_();
  var from = GOOGLE_API_CONFIG.MIN_MONTH;
  googleApiMonthRange_(from, to).forEach(function (monthKey) {
    try {
      var cost = googleApiMonthlyCost_(monthKey);
      Logger.log(
        monthKey + ' -> $' + cost.usd + '  (' + cost.n + ' rows, ChargeCategory=' +
          (GOOGLE_API_CONFIG.CHARGE_CATEGORY || 'ALL') + ')'
      );
    } catch (e) {
      Logger.log(monthKey + ' -> ERROR ' + e.message);
    }
  });
}

/** Monthly time-based trigger, 5am UTC. Idempotent — re-running does not duplicate. */
function installGoogleApiMonthlyTrigger() {
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === 'processGoogleApiTokenization') {
      Logger.log('Trigger for processGoogleApiTokenization already exists.');
      return;
    }
  }
  ScriptApp.newTrigger('processGoogleApiTokenization')
    .timeBased()
    .onMonthDay(1)
    .atHour(5)
    .create();
  Logger.log('Monthly trigger installed (day 1, 05:00, script timezone).');
}

/** Web-app entry point so the run can be kicked from outside the editor. */
function doGet(e) {
  var action = e && e.parameter ? e.parameter.action : null;
  if (action === 'processGoogleApiTokenization' || action === 'previewGoogleApiCosts') {
    try {
      if (action === 'previewGoogleApiCosts') {
        previewGoogleApiCosts();
      } else {
        processGoogleApiTokenization();
      }
      return ContentService.createTextOutput(JSON.stringify({ ok: true, action: action })).setMimeType(
        ContentService.MimeType.JSON
      );
    } catch (err) {
      return ContentService.createTextOutput(
        JSON.stringify({ ok: false, error: String(err && err.message ? err.message : err) })
      ).setMimeType(ContentService.MimeType.JSON);
    }
  }
  return ContentService.createTextOutput(JSON.stringify({ ok: false, error: 'unknown action' })).setMimeType(
    ContentService.MimeType.JSON
  );
}
