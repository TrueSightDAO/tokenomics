/**
 * File: google_app_scripts/sunmint_tree_planting/tree_planting_digest.js
 * Repository: https://github.com/TrueSightDAO/tokenomics
 * Apps Script editor:
 * https://script.google.com/home/projects/1Jp8qNIBCZaRTlmOmbJoJmYnSFyXtQkUHP2Qv5uqKZpt0Ugo-e25nhASF/edit
 *
 * Daily email digest of NEW tree planting submissions.
 *
 * GATE: an email is sent ONLY when at least one new submission landed inside the
 * window. Zero new trees => no email, and the watermark does NOT advance.
 *
 * Window = (last successful digest date, today] in America/Los_Angeles. If no
 * digest has ever run, the window falls back to the last DEFAULT_LOOKBACK_DAYS
 * days so a first install reports something real instead of a silent no-op.
 *
 * Counts are reported TWICE: raw submission rows AND distinct captures keyed on
 * the photo's 14-digit timemark code. These differ a lot (observed 2026-10:
 * 1,309 rows -> 304 distinct captures), so a raw-only figure overstates actual
 * planting by roughly 4x. Surfacing both keeps the email honest.
 *
 * Configuration is via Script Properties -- no code change needed to retarget:
 *   TREE_DIGEST_RECIPIENTS     comma-separated list. Default: garyjob@agroverse.shop
 *   TREE_DIGEST_LAST_RUN_DATE  managed automatically (yyyyMMdd watermark)
 */

const TREE_DIGEST_RECIPIENTS_PROPERTY = 'TREE_DIGEST_RECIPIENTS';
const TREE_DIGEST_LAST_RUN_PROPERTY = 'TREE_DIGEST_LAST_RUN_DATE';
const TREE_DIGEST_DEFAULT_RECIPIENTS = 'garyjob@agroverse.shop';
const TREE_DIGEST_TZ = 'America/Los_Angeles';
const TREE_DIGEST_MAX_LISTED = 50;
const TREE_DIGEST_DEFAULT_LOOKBACK_DAYS = 1;

/** Today as yyyyMMdd in the DAO's operating timezone. */
function treeDigestToday_() {
  return Utilities.formatDate(new Date(), TREE_DIGEST_TZ, 'yyyyMMdd');
}

/** Shift a yyyyMMdd string by delta days (UTC arithmetic on the date parts only). */
function treeDigestAddDays_(yyyymmdd, delta) {
  const y = Number(yyyymmdd.slice(0, 4));
  const m = Number(yyyymmdd.slice(4, 6));
  const d = Number(yyyymmdd.slice(6, 8));
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + delta);
  return Utilities.formatDate(dt, 'UTC', 'yyyyMMdd');
}

/**
 * Capture key for a photo URL: the 14-digit timemark code in the filename
 * (Agroverse convention, e.g. 20261022213237_MIIBIjANBgkqhkiG9w0B.jpg).
 * Falls back to the bare filename when the code is missing.
 */
function treeDigestTimemark_(photoUrl) {
  const s = String(photoUrl || '');
  const m = s.match(/\/(\d{14})_[^\/]*$/);
  if (m) return m[1];
  return s.split('/').pop() || '';
}

/** Bare filename of a photo URL (used as the content-hash cache key). */
function treeDigestPhotoFile_(photoUrl) {
  const s = String(photoUrl || '').split('?')[0].split('#')[0];
  return s.split('/').pop() || '';
}

/**
 * CONTENT identity for a photo, used to collapse re-uploads.
 *
 * The 14-digit code in the filename is a SUBMISSION timestamp, not file
 * identity: re-uploading the same bytes with the Timemark app produces a new
 * code (observed 2026-10 -- Edgar_20261015021935_103 is byte-identical to
 * Edgar_20261014095620_481, filed 17h apart as two different trees). Nor can we
 * key on the _MIIBIjANBgkqhkiG9w0B suffix: it is a constant RSA-key prefix
 * shared by EVERY image, so it groups the whole batch into one. The only sound
 * identity is the file's own MD5.
 *
 * Falls back to the legacy timemark code, then to a per-row key, so behaviour
 * without hashes is exactly what it was before.
 */
function treeDigestCaptureKey_(photoUrl, sheetRow, md5Map) {
  const file = treeDigestPhotoFile_(photoUrl);
  const md5 = (file && md5Map) ? md5Map[file] : null;
  if (md5) return md5;                 // content identity wins
  const mark = treeDigestTimemark_(photoUrl);
  if (mark) return mark;
  return 'sheetRow-' + sheetRow;       // unverifiable -> stays its own capture
}

/** Legacy (pre-content-hash) key, kept so the digest can report how many rows
 *  the content check newly collapsed. */
function treeDigestLegacyKey_(photoUrl, sheetRow) {
  return treeDigestTimemark_(photoUrl) || ('sheetRow-' + sheetRow);
}

/**
 * MD5 of each distinct photo, keyed by filename. Hashes are cached in Script
 * Properties so a file is downloaded and hashed ONCE ever. Files larger than
 * Utilities.computeDigest's 5 MB limit are skipped (left unhashed), which is
 * safe: they simply fall back to the legacy key.
 */
const TREE_DIGEST_MD5_CACHE_PREFIX = 'TREE_DIGEST_MD5_';
const TREE_DIGEST_MD5_MAX_BYTES = 5 * 1024 * 1024;
const TREE_DIGEST_MD5_CHUNK = 10;

function treeDigestContentMd5s_(photoUrls) {
  const byName = {};
  const need = [];
  let props;
  try {
    props = PropertiesService.getScriptProperties();
  } catch (e) {
    return byName;                     // no properties service -> no hashing
  }
  (photoUrls || []).forEach(function (u) {
    const name = treeDigestPhotoFile_(u);
    if (!name || byName[name] !== undefined) return;
    byName[name] = null;
    let cached = null;
    try { cached = props.getProperty(TREE_DIGEST_MD5_CACHE_PREFIX + name); } catch (e) { cached = null; }
    if (cached) byName[name] = cached;
    // /tree/main/ serves an HTML page; /raw/main/ serves the actual bytes.
    else need.push({ name: name, url: String(u).replace('/tree/main/', '/raw/main/') });
  });

  for (let i = 0; i < need.length; i += TREE_DIGEST_MD5_CHUNK) {
    const chunk = need.slice(i, i + TREE_DIGEST_MD5_CHUNK);
    let resps;
    try {
      resps = UrlFetchApp.fetchAll(chunk.map(function (x) {
        return { url: x.url, muteHttpExceptions: true };
      }));
    } catch (e) {
      continue;                        // network/host unavailable -> legacy keys
    }
    resps.forEach(function (resp, j) {
      try {
        if (resp.getResponseCode() !== 200) return;
        const bytes = resp.getBlob().getBytes();
        if (bytes.length > TREE_DIGEST_MD5_MAX_BYTES) return;
        const hex = Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, bytes)
          .map(function (b) { return ('0' + (b & 0xFF).toString(16)).slice(-2); })
          .join('');
        byName[chunk[j].name] = hex;
        try { props.setProperty(TREE_DIGEST_MD5_CACHE_PREFIX + chunk[j].name, hex); } catch (e) {}
      } catch (e) {
        // unreadable/unsupported -> leave null
      }
    });
  }
  return byName;
}

function treeDigestRecipients_() {
  const raw = PropertiesService.getScriptProperties().getProperty(TREE_DIGEST_RECIPIENTS_PROPERTY);
  const list = String(raw || TREE_DIGEST_DEFAULT_RECIPIENTS)
    .split(',')
    .map(function (s) { return s.trim(); })
    .filter(function (s) { return s.length > 0; });
  return list.length ? list : [TREE_DIGEST_DEFAULT_RECIPIENTS];
}

/**
 * Read `SunMint Tree Planting` rows whose Status date falls in [fromDate, toDate].
 * Returns null when the tab is missing.
 */
function treeDigestScan_(fromDate, toDate) {
  const sheet = SpreadsheetApp.openById(creds.SHEET_ID);
  const tab = sheet.getSheetByName(sunMintTabName);
  if (!tab) return null;
  const lastRow = tab.getLastRow();
  if (lastRow < 2) return { rows: [], lastRow: lastRow };
  const width = Math.max(21, tab.getLastColumn());
  const data = tab.getRange(2, 1, lastRow - 1, width).getValues();
  const rows = [];
  for (let i = 0; i < data.length; i++) {
    const r = data[i];
    const statusDate = String(r[SUNMINT_STATUS_DATE_COL] || '').trim();
    if (!/^\d{8}$/.test(statusDate)) continue;          // header/blank/marker rows
    if (statusDate < fromDate || statusDate > toDate) continue;
    rows.push({
      sheetRow: i + 2,
      messageId: String(r[SUNMINT_STATUS_MESSAGE_ID_COL] || '').trim(),
      statusDate: statusDate,
      photoUrl: String(r[SUNMINT_PHOTO_URL_COL] || '').trim(),
      submittedName: String(r[SUNMINT_SUBMITTED_NAME_COL] || '').trim(),
      latitude: String(r[SUNMINT_LATITUDE_COL] || '').trim(),
      longitude: String(r[SUNMINT_LONGITUDE_COL] || '').trim(),
      status: String(r[SUNMINT_STATUS_COL] || '').trim().toUpperCase(),
      species: String(r[SUNMINT_SPECIES_COL] || '').trim(),
      plotId: String(r[SUNMINT_PLOT_ID_COL] || '').trim()
    });
  }
  return { rows: rows, lastRow: lastRow };
}

/** Roll scanned rows up into raw counts + capture-level (deduplicated) counts. */
function treeDigestSummarize_(rows, opts) {
  const md5Map = (opts && opts.md5Map) || null;
  const byCapture = {};
  const legacyKeys = {};
  const species = {};
  let noCoords = 0, statusNew = 0, linked = 0;
  let photoMissing = 0;
  rows.forEach(function (r) {
    const mark = treeDigestTimemark_(r.photoUrl);
    // A row whose photo URL yields no identifier cannot be deduped against
    // anything. It still counts as its own capture (one row = one submitted
    // tree), but it is tallied separately so "Distinct trees" is never
    // silently propped up by unverifiable rows.
    if (!mark) photoMissing += 1;
    legacyKeys[treeDigestLegacyKey_(r.photoUrl, r.sheetRow)] = true;
    const key = treeDigestCaptureKey_(r.photoUrl, r.sheetRow, md5Map);
    if (!byCapture[key]) byCapture[key] = { species: r.species || 'Unknown', count: 0, first: r, sheetRows: [] };
    byCapture[key].count += 1;
    byCapture[key].sheetRows.push(r.sheetRow);
    const sp = r.species || 'Unknown';
    species[sp] = (species[sp] || 0) + 1;
    if (!r.latitude || !r.longitude) noCoords += 1;
    if (r.status === 'NEW') statusNew += 1;
    if (r.status === 'LINKED' || r.status === 'ASSIGNED_TO_TREE') linked += 1;
  });
  const captures = Object.keys(byCapture);
  const legacyDistinct = Object.keys(legacyKeys).length;
  return {
    rawRows: rows.length,
    distinctCaptures: captures.length,
    duplicateRows: rows.length - captures.length,
    // Rows that looked distinct on filename but are the same bytes: the
    // re-upload case a timemark-code key cannot see.
    contentDuplicateRows: legacyDistinct - captures.length,
    noCoords: noCoords,
    photoMissing: photoMissing,
    statusNew: statusNew,
    linked: linked,
    species: species,
    byCapture: byCapture,
    captureKeys: captures
  };
}

function treeDigestRenderBody_(summary, fromDate, toDate, sheetLink) {
  const L = [];
  L.push('SunMint / CFR tree planting -- new submissions digest');
  L.push('');
  L.push('Window: ' + fromDate + ' to ' + toDate + ' (Status date, ' + TREE_DIGEST_TZ + ')');
  L.push('');
  L.push('  Submissions received : ' + summary.rawRows);
  L.push('  Distinct trees       : ' + summary.distinctCaptures);
  L.push('  Duplicate re-ingests : ' + summary.duplicateRows +
         (summary.rawRows ? '  (' + Math.round(100 * summary.duplicateRows / summary.rawRows) + '% of rows)' : ''));
  if (summary.contentDuplicateRows > 0) {
    L.push('  Re-uploads (same file): ' + summary.contentDuplicateRows +
           '  found by MD5 -- same bytes under a new filename/timemark, NOT a new tree');
  }
  L.push('  Missing coordinates  : ' + summary.noCoords);
  if (summary.photoMissing) {
    L.push('  Rows w/o photo id    : ' + summary.photoMissing +
           '  (unverifiable, may overstate distinct trees)');
  }
  L.push('  Status NEW (unlinked): ' + summary.statusNew);
  L.push('  Already linked to QR : ' + summary.linked);
  L.push('');
  L.push('By species (rows):');
  Object.keys(summary.species).sort(function (a, b) { return summary.species[b] - summary.species[a]; })
    .forEach(function (k) { L.push('  - ' + k + ': ' + summary.species[k]); });
  L.push('');
  L.push('What landed (one line per distinct photo):');
  const keys = summary.captureKeys.slice(0, TREE_DIGEST_MAX_LISTED);
  keys.forEach(function (k) {
    const c = summary.byCapture[k];
    const r = c.first;
    const flags = [];
    if (!r.latitude || !r.longitude) flags.push('NO GPS');
    if (c.count > 1) flags.push('x' + c.count);
    if (c.sheetRows && c.sheetRows.length > 1) flags.push('rows ' + c.sheetRows.join('+'));
    if (r.plotId) flags.push('plot ' + r.plotId);
    L.push('  ' + k + '  ' + (c.species || 'Unknown') +
           '  row ' + r.sheetRow +
           (flags.length ? '  [' + flags.join(', ') + ']' : ''));
  });
  if (summary.captureKeys.length > keys.length) {
    L.push('  ... and ' + (summary.captureKeys.length - keys.length) + ' more');
  }
  if (summary.rawRows !== summary.distinctCaptures) {
    L.push('');
    L.push('NOTE: raw submissions exceed distinct photos. Repeated submissions of the same');
    L.push('photo are counted as separate rows by the intake scanner. The DAO payout');
    L.push('precedent is one capture = one tree, so treat "Distinct trees" as the');
    L.push('payable figure and verify any batch photo before paying the raw count.');
  }
  L.push('');
  L.push('Sheet: ' + sheetLink);
  L.push('');
  L.push('-- Sophia (TrueSight DAO autopilot), automated daily digest');
  return L.join('\n');
}

/**
 * Scan, gate, and (unless dryRun) email the digest.
 *
 * @param {Object} opts  { dryRun:boolean, force:boolean, lookbackDays:number }
 * @return {Object} result summary -- safe to log/return as JSON (no PII in logs).
 */
function sendDailyTreePlantingDigest(opts) {
  const options = opts || {};
  const props = PropertiesService.getScriptProperties();
  const today = treeDigestToday_();
  const lastRun = String(props.getProperty(TREE_DIGEST_LAST_RUN_PROPERTY) || '').trim();

  let fromDate;
  if (/^\d{8}$/.test(lastRun)) {
    fromDate = treeDigestAddDays_(lastRun, 1);           // exclusive of last run
  } else {
    const lb = Number(options.lookbackDays || TREE_DIGEST_DEFAULT_LOOKBACK_DAYS);
    fromDate = treeDigestAddDays_(today, -Math.max(1, lb));
  }
  if (fromDate > today) fromDate = today;                // clock skew / same-day rerun

  const scan = treeDigestScan_(fromDate, today);
  if (!scan) {
    return { status: 'error', message: 'tab "' + sunMintTabName + '" not found', sent: false };
  }

  // Content-hash the batch so re-uploaded bytes collapse to one tree. Any
  // failure (no network, no PropertiesService, oversized file) degrades to the
  // legacy timemark-code key rather than aborting the digest.
  let md5Map = null;
  if (options.useContentHash !== false) {
    try {
      md5Map = treeDigestContentMd5s_(scan.rows.map(function (r) { return r.photoUrl; }));
    } catch (e) {
      md5Map = null;
    }
  }
  const summary = treeDigestSummarize_(scan.rows, { md5Map: md5Map });
  const recipients = treeDigestRecipients_();
  const sheetLink = 'https://docs.google.com/spreadsheets/d/' + creds.SHEET_ID + '/edit';

  // THE GATE: nothing new => no email, and do not advance the watermark.
  if (summary.rawRows === 0 && !options.force) {
    return {
      status: 'success',
      sent: false,
      reason: 'no new tree submissions in window',
      window: { from: fromDate, to: today },
      recipients: recipients
    };
  }

  const subject = 'SunMint trees: ' + summary.distinctCaptures + ' new (' +
                  summary.rawRows + ' submissions) ' + fromDate + '-' + today;
  const body = treeDigestRenderBody_(summary, fromDate, today, sheetLink);

  let sent = false;
  if (!options.dryRun) {
    MailApp.sendEmail({
      to: recipients.join(','),
      subject: subject,
      body: body,
      name: 'TrueSight DAO - SunMint Trees'
    });
    sent = true;
    props.setProperty(TREE_DIGEST_LAST_RUN_PROPERTY, today);
  }

  return {
    status: 'success',
    sent: sent,
    dryRun: !!options.dryRun,
    window: { from: fromDate, to: today },
    rawRows: summary.rawRows,
    distinctCaptures: summary.distinctCaptures,
    duplicateRows: summary.duplicateRows,
    contentDuplicateRows: summary.contentDuplicateRows,
    noCoords: summary.noCoords,
    photoMissing: summary.photoMissing,
    statusNew: summary.statusNew,
    linked: summary.linked,
    recipients: recipients,
    subject: subject,
    bodyPreview: body.slice(0, 1200)
  };
}

/** Install the daily trigger (idempotent -- removes any prior identical trigger first). */
function installTreePlantingDigestTrigger(hour) {
  const HOUR = (hour === undefined || hour === null) ? 20 : Number(hour); // 8pm PT default
  treePlantingDigestRemoveTriggers_();
  ScriptApp.newTrigger('sendDailyTreePlantingDigest')
    .timeBased()
    .atHour(HOUR)
    .everyDays(1)
    .inTimezone(TREE_DIGEST_TZ)
    .create();
  return { status: 'success', installed: true, hour: HOUR, timezone: TREE_DIGEST_TZ };
}

function treePlantingDigestRemoveTriggers_() {
  const all = ScriptApp.getProjectTriggers();
  let removed = 0;
  all.forEach(function (t) {
    if (t.getHandlerFunction() === 'sendDailyTreePlantingDigest') {
      ScriptApp.deleteTrigger(t);
      removed += 1;
    }
  });
  return removed;
}

function removeTreePlantingDigestTrigger() {
  const removed = treePlantingDigestRemoveTriggers_();
  return { status: 'success', removed: removed };
}

function getTreePlantingDigestStatus() {
  const props = PropertiesService.getScriptProperties();
  const triggers = ScriptApp.getProjectTriggers().filter(function (t) {
    return t.getHandlerFunction() === 'sendDailyTreePlantingDigest';
  }).map(function (t) {
    return { handler: t.getHandlerFunction(), type: String(t.getEventType()) };
  });
  return {
    status: 'success',
    lastRunDate: props.getProperty(TREE_DIGEST_LAST_RUN_PROPERTY) || null,
    recipients: treeDigestRecipients_(),
    recipientsFromProperty: !!props.getProperty(TREE_DIGEST_RECIPIENTS_PROPERTY),
    today: treeDigestToday_(),
    triggers: triggers
  };
}
