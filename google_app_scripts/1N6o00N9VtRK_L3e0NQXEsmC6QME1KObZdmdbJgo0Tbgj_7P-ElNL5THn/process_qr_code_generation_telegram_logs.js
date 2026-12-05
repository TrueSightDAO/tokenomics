/**
 * File: google_app_scripts/agroverse_qr_codes/process_qr_code_generation_telegram_logs.gs
 * Repository: https://github.com/TrueSightDAO/tokenomics
 * Apps Script editor:
 * https://script.google.com/home/projects/1N6o00N9VtRK_L3e0NQXEsmC6QME1KObZdmdbJgo0Tbgj_7P-ElNL5THn/edit
 * 
 * Description: Processes QR code generation requests from Telegram and creates batch QR codes with proper tracking.
 */

// ===== REQUIRED CONFIGURATION - SET THESE IN SCRIPT PROPERTIES =====
// You MUST set these values in Script Properties for the script to work:
// 1. Go to Project Settings > Script Properties
// 2. Add: TELEGRAM_API_TOKEN = your_telegram_bot_token
// 3. Add: GITHUB_TOKEN = your_github_personal_access_token

// ===== OPTIONAL CONFIGURATION =====
// These values can usually be left as-is, but you can customize if needed:

const TELEGRAM_CHAT_ID = '-1002190388985'; // Chat ID for notifications (usually doesn't need to change)
const GITHUB_REPO = 'TrueSightDAO/tokenomics'; // GitHub repository (owner/repo format)

// ===== SPREADSHEET URLs =====
// These are the actual spreadsheet URLs - usually don't need to change:

/** Main workbook: Telegram Chat Logs + QR Code Generation (avoid global name clash with qr_code_generator.gs / subscription_notification.gs in multi-file deployments). */
const QR_GEN_TELEGRAM_MAIN_WORKBOOK_URL = 'https://docs.google.com/spreadsheets/d/1qbZZhf-_7xzmDTriaJVWj6OZshyQsFkdsAV8-pyzASQ/edit?gid=1703901725#gid=1703901725'; // Main spreadsheet URL

//const AGROVERSE_QR_SPREADSHEET_URL = 'https://docs.google.com/spreadsheets/d/1qSi_-VSj7yiJl0Ak-Q3lch-l4mrH37cEw8EmQwS_6a4/edit?gid=472328231#gid=472328231'; // Agroverse QR codes spreadsheet - SANDBOX
const AGROVERSE_QR_SPREADSHEET_URL = 'https://docs.google.com/spreadsheets/d/1GE7PUq-UT6x2rBN-Q2ksogbWpgyuh2SaxJyG_uEK6PU/edit?gid=472328231#gid=472328231'; // Agroverse QR codes spreadsheet - PRODUCTION

const CONTRIBUTORS_SIGNATURES_URL = 'https://docs.google.com/spreadsheets/d/1GE7PUq-UT6x2rBN-Q2ksogbWpgyuh2SaxJyG_uEK6PU/edit?gid=577022511#gid=577022511'; // Contributors Digital Signatures spreadsheet
/** Public blob path for serialized-QR PNGs. Canonical home is lineage-assets/pngs/ (qr_codes was
 *  archived/read-only 2026-06-11; uploads there 403'd). The batch workflow derives the upload repo+path
 *  from this column-K URL via parse_github_url, so this constant is the single source of truth. */
const QR_GEN_TELEGRAM_GITHUB_BLOB_BASE_URL = 'https://github.com/TrueSightDAO/lineage-assets/blob/main/pngs/'; // GitHub repository URL
const ZIP_FILE_DOWNLOAD_BASE_URL = 'https://raw.githubusercontent.com/TrueSightDAO/lineage-assets/main/batch_files/'; // Base URL for zip file downloads
/** Commits that add batch zips land in this repo (not the tokenomics dispatch repo) */
const QR_CODES_ZIP_GITHUB_REPO = 'TrueSightDAO/lineage-assets';
const QR_CODES_ZIP_BATCH_PREFIX = 'batch_files/';

// Tab names
const telegramLogTabName = "Telegram Chat Logs";
const qrCodeGenerationTabName = "QR Code Generation";
const contributorsSheetId = "1GE7PUq-UT6x2rBN-Q2ksogbWpgyuh2SaxJyG_uEK6PU";
const contributorsTabName = "Contributors Digital Signatures";

/** Telegram Chat Logs column P (1-based) = signature verification from `submit_contribution` (0-based index 15) */
const TELEGRAM_SIGNATURE_VER_COL = 15;
/** Read A–R so P (and optional Q/R) are present even when row is wide */
const TELEGRAM_LOG_READ_LAST_COL = 18;

/** Short label for QR Code Generation column L when ingest signature was not `success` */
const QR_GEN_STATUS_SIG_FAILED = 'NOT PROCESSED — sig verify failed';

/** register_single_qr_code variables */
const REGISTER_QR_SHEET_NAME = 'Agroverse QR codes';
const REGISTER_QR_VALID_STATUSES = ['MINTED', 'SAMPLE', 'SOLD', 'RESERVED', 'ON CONSIGNMENT', 'EXPENSED', 'ACTIVE'];

function isTelegramSignatureVerificationSuccess_(cell) {
  return cell != null && String(cell).trim().toLowerCase() === 'success';
}

/** Long-form notes for QR Code Generation column N */
function buildSigFailureProcessingNotes_(rawVerification) {
  const v = rawVerification == null || String(rawVerification).trim() === '' ? '(blank)' : String(rawVerification).trim();
  return 'Not processed: digital signature verification did not succeed on ingest (Telegram Chat Logs column P = ' + v + '). No QR rows created in Agroverse.';
}

function normalizeQrGenMessageId_(id) {
  return id == null ? '' : String(id).trim();
}

/** Column L still shows PROCESSING (short or legacy combined cell). */
function isQrGenerationRowProcessingStatus_(cell) {
  const t = cell == null ? '' : String(cell).trim();
  return t === 'PROCESSING' || t.indexOf('PROCESSING') === 0;
}

/** GitHub API: latest commit on main touching `batch_files/{zip}` */
function fetchLatestQrCodesCommitMetadataForZip_(zipFileName) {
  const z = (zipFileName || '').toString().trim();
  if (!z) return null;
  const relPath = z.indexOf('batch_files/') === 0 ? z : (QR_CODES_ZIP_BATCH_PREFIX + z);
  const token = getGitHubToken();
  if (!token) {
    Logger.log('fetchLatestQrCodesCommitMetadataForZip_: no GITHUB_TOKEN');
    return null;
  }
  const url =
    'https://api.github.com/repos/' +
    QR_CODES_ZIP_GITHUB_REPO +
    '/commits?sha=main&per_page=10&path=' +
    encodeURIComponent(relPath);
  const resp = UrlFetchApp.fetch(url, {
    method: 'get',
    headers: {
      Authorization: 'token ' + token,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'TrueSightDAO-GAS-QRGen'
    },
    muteHttpExceptions: true
  });
  const code = resp.getResponseCode();
  if (code !== 200) {
    Logger.log('fetchLatestQrCodesCommitMetadataForZip_: HTTP ' + code + ' ' + resp.getContentText().substring(0, 500));
    return null;
  }
  const arr = JSON.parse(resp.getContentText());
  if (!arr || !arr.length) return null;
  const c = arr[0];
  return {
    sha: c.sha,
    html_url: c.html_url,
    message: (c.commit && c.commit.message) ? String(c.commit.message).split('\n')[0] : ''
  };
}

function findQrCodeGenerationRowNumberByMessageId_(messageId) {
  const sheet = SpreadsheetApp.openByUrl(QR_GEN_TELEGRAM_MAIN_WORKBOOK_URL);
  const tab = sheet.getSheetByName(qrCodeGenerationTabName);
  if (!tab || tab.getLastRow() < 2) return 0;
  const lastRow = tab.getLastRow();
  const ids = tab.getRange(2, 4, lastRow, 1).getValues().flat();
  const want = normalizeQrGenMessageId_(messageId);
  for (var i = 0; i < ids.length; i++) {
    if (normalizeQrGenMessageId_(ids[i]) === want) return i + 2;
  }
  return 0;
}

/**
 * When GitHub has the zip on main: L=PROCESSED, J=zip download URL (raw), M=download location (raw zip),
 * N=processing notes (commit URL). K=zip file name unchanged.
 * @returns {boolean} true if sheet was updated
 */
function applyQrGenerationGithubProcessed_(messageId, zipFileName) {
  const z = (zipFileName || '').toString().trim();
  if (!messageId || !z) return false;
  const meta = fetchLatestQrCodesCommitMetadataForZip_(z);
  if (!meta || !meta.html_url) return false;
  const rowNum = findQrCodeGenerationRowNumberByMessageId_(messageId);
  if (!rowNum) return false;
  const sheet = SpreadsheetApp.openByUrl(QR_GEN_TELEGRAM_MAIN_WORKBOOK_URL);
  const tab = sheet.getSheetByName(qrCodeGenerationTabName);
  const baseName = z.indexOf('batch_files/') === 0 ? z.split('/').pop() : z;
  const rawZip = ZIP_FILE_DOWNLOAD_BASE_URL + baseName;
  tab.getRange(rowNum, 12).setValue('PROCESSED');
  tab.getRange(rowNum, 13).setValue(rawZip);
  tab.getRange(rowNum, 14).setValue(meta.html_url);
  tab.getRange(rowNum, 10).setValue(rawZip);
  Logger.log('applyQrGenerationGithubProcessed_: message ' + messageId + ' row ' + rowNum + ' sha ' + meta.sha);
  return true;
}

/**
 * Heal rows stuck in PROCESSING after GitHub Actions finished.
 * @param {number=} maxScans max data rows to scan from top (default 40)
 * @returns {number} rows updated
 */
function syncProcessingQRCodeGenerationFromGitHub(maxScans) {
  const cap = maxScans || 40;
  const sheet = SpreadsheetApp.openByUrl(QR_GEN_TELEGRAM_MAIN_WORKBOOK_URL);
  const tab = sheet.getSheetByName(qrCodeGenerationTabName);
  if (!tab || tab.getLastRow() < 2) return 0;
  const lastRow = tab.getLastRow();
  const end = Math.min(lastRow, 1 + cap);
  if (end < 2) return 0;
  const data = tab.getRange(2, 1, end, 15).getValues();
  var n = 0;
  for (var i = 0; i < data.length; i++) {
    var row = data[i];
    if (!isQrGenerationRowProcessingStatus_(row[11])) continue;
    var zip = row[10];
    var zStr = zip == null ? '' : String(zip).trim();
    if (!zStr || zStr.toUpperCase() === 'N/A') {
      zip = extractBatchZipBasenameFromUrl_(row[9]);
      zStr = zip == null ? '' : String(zip).trim();
    }
    if (!zStr || zStr.toUpperCase() === 'N/A') continue;
    var msg = row[3];
    if (applyQrGenerationGithubProcessed_(msg, zStr)) n++;
  }
  Logger.log('syncProcessingQRCodeGenerationFromGitHub: updated ' + n + ' row(s), scanned up to row ' + end);
  return n;
}

/** Basename of the batch zip from a raw.githubusercontent `.../batch_files/...zip` URL, or the trimmed string if already a filename. */
function extractBatchZipBasenameFromUrl_(urlOrName) {
  if (urlOrName == null) return '';
  const s = String(urlOrName).trim();
  if (!s) return '';
  const m = s.match(/batch_files\/([^?#]+\.zip)/i);
  if (m) return m[1];
  if (/^https?:\/\//i.test(s)) {
    const parts = s.split('/');
    let last = parts[parts.length - 1] || '';
    last = last.split('?')[0].split('#')[0];
    return last || s;
  }
  return s;
}

// Helper: extract currency name from contribution text
function extractCurrencyName(contributionText) {
  const match = contributionText.match(/- Currency: (.+)$/m);
  return match ? match[1].trim() : 'Unknown';
}

// Helper: extract quantity from contribution text
function extractQuantity(contributionText) {
  const match = contributionText.match(/- Quantity: (.+)$/m);
  return match ? parseInt(match[1].trim()) : 0;
}

// Helper: extract expected zip file name from contribution text
function extractExpectedZipFile(contributionText) {
  const match = contributionText.match(/- Expected Zip File: (.+)$/m);
  return match ? match[1].trim() : 'N/A';
}

// Helper: extract download location from contribution text
function extractDownloadLocation(contributionText) {
  const match = contributionText.match(/- Download Location: (.+)$/m);
  return match ? match[1].trim() : 'N/A';
}

// Helper: extract manager name from signed batch text (DApp); legacy rows omit this line
function extractManagerName(contributionText) {
  const match = contributionText.match(/- Manager Name:\s*(.+)$/m);
  return match ? match[1].trim() : '';
}

// Helper: extract timestamp from contribution text
function extractTimestamp(contributionText) {
  const match = contributionText.match(/- Timestamp: (.+)$/m);
  return match ? match[1].trim() : 'N/A';
}

// Send Telegram notification
function sendQRCodeGenerationNotification(rowData, qrCodeGenerationRowNumber) {
  Logger.log("Sending QR code generation notification");
  const telegramToken = getTelegramToken();
  if (!telegramToken) {
    Logger.log(`sendQRCodeGenerationNotification: Error: TELEGRAM_API_TOKEN not configured`);
    return;
  }

  const apiUrl = `https://api.telegram.org/bot${telegramToken}/sendMessage`;
  const outputSheetLink = `https://docs.google.com/spreadsheets/d/1qbZZhf-_7xzmDTriaJVWj6OZshyQsFkdsAV8-pyzASQ/edit?gid=1703901725#gid=1703901725`;

  const messageText = `📱 New QR Code Generation Request Recorded\n\n` +
    `QR Code Generation Row: ${qrCodeGenerationRowNumber}\n` +
    `Telegram Update ID: ${rowData[0]}\n` +
    `Chatroom ID: ${rowData[1]}\n` +
    `Chatroom Name: ${rowData[2]}\n` +
    `Message ID: ${rowData[3]}\n` +
    `Contributor Name (signer): ${rowData[4]}\n` +
    `Status date: ${rowData[6]}\n` +
    `Agroverse QR lines (H/I): ${rowData[7]} – ${rowData[8]}\n` +
    `Zip download URL: ${rowData[9]}\n` +
    `Zip file name: ${rowData[10]}\n` +
    `Status: ${rowData[11]}\n` +
    `Download Location: ${rowData[12]}\n` +
    `Processing Notes: ${rowData[13]}\n` +
    `Manager Name: ${rowData[14]}\n` +
    `Currency: ${rowData[15]}\n` +
    `Quantity: ${rowData[16]}\n\n` +
    `Review here: ${outputSheetLink}`;

  const payload = {
    chat_id: TELEGRAM_CHAT_ID,
    text: messageText,
    parse_mode: "HTML"
  };

  const options = {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  };

  try {
    Logger.log(`Sending notification to chat ${TELEGRAM_CHAT_ID}`);
    const response = UrlFetchApp.fetch(apiUrl, options);
    const status = response.getResponseCode();
    if (status === 200) {
      Logger.log(`Notification sent successfully.`);
    } else {
      Logger.log(`Failed to send notification. Status: ${status}, Response: ${response.getContentText()}`);
    }
  } catch (e) {
    Logger.log(`Error sending Telegram notification: ${e.message}`);
  }
}

// Get processed message IDs
function getProcessedMessageIds(qrCodeGenerationTab) {
  const lastRow = qrCodeGenerationTab.getLastRow();
  if (lastRow < 2) return [];
  const messageIds = qrCodeGenerationTab.getRange(2, 4, lastRow, 1).getValues().flat();
  return messageIds.filter(id => id !== "");
}

// Main processing function
function processQRCodeGenerationTelegramLogs() {
  if (typeof getAgroverseQRGenerationDeployInfo === 'function') {
    var _deploy = getAgroverseQRGenerationDeployInfo();
    Logger.log('QR Code Generation clasp deploy UTC: ' + _deploy.lastClaspPushUtc);
  }
  const sheet = SpreadsheetApp.openByUrl(QR_GEN_TELEGRAM_MAIN_WORKBOOK_URL);
  let telegramLogTab = sheet.getSheetByName(telegramLogTabName);
  let qrCodeGenerationTab = sheet.getSheetByName(qrCodeGenerationTabName);
  const contributorsSheet = SpreadsheetApp.openById(contributorsSheetId);
  const contributorsTab = contributorsSheet.getSheetByName(contributorsTabName);

  // Create tab if not exists
  if (!qrCodeGenerationTab) {
    qrCodeGenerationTab = sheet.insertSheet(qrCodeGenerationTabName);
    qrCodeGenerationTab.getRange("A1:O1").setValues([[
      "Telegram Update ID",
      "Telegram Chatroom ID",
      "Telegram Chatroom Name",
      "Telegram Message ID",
      "Contributor Name",
      "Contribution Made",
      "Status date",
      "Agroverse QR starting line",
      "Agroverse QR ending line",
      "Zip file download URL",
      "Zip file name",
      "Status",
      "Download Location",
      "Processing Notes",
      "Manager Name"
    ]]);
  }

  // Heal rows stuck in PROCESSING after GitHub has committed the zip
  syncProcessingQRCodeGenerationFromGitHub(300);

  const processedMessageIds = getProcessedMessageIds(qrCodeGenerationTab);

  // --- Watermark: start scanning from the row after the last processed Telegram Update ID ---
  let scanStartRow = 2; // default: scan from row 2 (first data row)
  const qrGenLastRow = qrCodeGenerationTab.getLastRow();
  if (qrGenLastRow >= 2) {
    const lastUpdateId = qrCodeGenerationTab.getRange(qrGenLastRow, 1).getValue();
    if (lastUpdateId) {
      // Find this Update ID in Telegram Chat Logs column A
      const lastTgRow = telegramLogTab.getLastRow();
      if (lastTgRow >= 2) {
        const tgColA = telegramLogTab.getRange(2, 1, lastTgRow - 1, 1).getValues().flat();
        for (let i = tgColA.length - 1; i >= 0; i--) {
          if (String(tgColA[i]) === String(lastUpdateId)) {
            scanStartRow = i + 3; // +2 for header offset + 1 for next row
            break;
          }
        }
      }
    }
  }

  const lastRow = telegramLogTab.getLastRow();
  if (lastRow < scanStartRow) {
    Logger.log("No new rows to scan in Telegram Chat Logs (last row " + lastRow + ", scan from " + scanStartRow + ")");
    return;
  }
  Logger.log("Scanning Telegram Chat Logs from row " + scanStartRow + " to " + lastRow);
  const dataRange = telegramLogTab.getRange(scanStartRow, 1, lastRow - scanStartRow + 1, TELEGRAM_LOG_READ_LAST_COL).getValues();

  const contributorsLastRow = contributorsTab.getLastRow();
  const contributorsData = contributorsLastRow > 1 ? contributorsTab.getRange(2, 1, contributorsLastRow - 1, 5).getValues() : [];

  dataRange.forEach(function(row, index) {
    const contributionMade = row[6]; // Column G
    const messageId = row[3]; // Column D

    if (processedMessageIds.includes(messageId)) {
      Logger.log(`Message ID already processed: ${messageId}`);
      return;
    }
    
    // Check if message is already in QR Code Generation tab
    const existingRow = findExistingQRCodeGenerationRow(messageId);
    if (existingRow) {
      Logger.log(`Message ID ${messageId} already exists in QR Code Generation tab at row ${existingRow}`);
      return;
    }

    if (contributionMade && contributionMade.startsWith("[BATCH QR CODE REQUEST]")) {
      Logger.log(contributionMade);

      const sigRaw = row.length > TELEGRAM_SIGNATURE_VER_COL ? row[TELEGRAM_SIGNATURE_VER_COL] : '';
      const sigOk = isTelegramSignatureVerificationSuccess_(sigRaw);

      // Extract data from the contribution text
      const currency = extractCurrencyName(contributionMade);
      const quantity = extractQuantity(contributionMade);
      const expectedZipFile = extractExpectedZipFile(contributionMade);
      const downloadLocation = extractDownloadLocation(contributionMade);
      const timestamp = extractTimestamp(contributionMade);

      // Extract public signature
      const publicSignatureMatch = contributionMade.match(/My Digital Signature: ([^\n]+)/);
      const publicSignature = publicSignatureMatch ? publicSignatureMatch[1].trim() : 'N/A';

      // Match contributor name by public signature
      let contributorName = 'Unknown';
      contributorsData.forEach(function(contributorRow) {
        if (contributorRow[4] === publicSignature) {
          contributorName = contributorRow[0];
        }
      });

      const statusL = sigOk ? 'PENDING' : QR_GEN_STATUS_SIG_FAILED;
      const notesN = sigOk ? '' : buildSigFailureProcessingNotes_(sigRaw);
      const managerFromText = extractManagerName(contributionMade);
      const managerName = managerFromText ? managerFromText : contributorName;

      // Add to QR Code Generation tab (always transfer for audit; generation runs only when sigOk)
      qrCodeGenerationTab.appendRow([
        row[0], // A - Telegram Update ID
        row[1], // B - Telegram Chatroom ID
        row[2], // C - Telegram Chatroom Name
        row[3], // D - Telegram Message ID
        contributorName, // E - Contributor Name (from signature / Contributors sheet)
        contributionMade, // F - Contribution Made
        row[11], // G - Status date
        '', // H - Agroverse QR starting line (filled after generation)
        '', // I - Agroverse QR ending line
        '', // J - Zip file download URL
        expectedZipFile, // K - Zip file name
        statusL, // L - Status
        downloadLocation || '', // M - Download Location
        notesN, // N - Processing Notes
        managerName // O - Manager Name
      ]);

      const qrCodeGenerationRowNumber = qrCodeGenerationTab.getLastRow();

      if (sigOk) {
        sendQRCodeGenerationNotification([
          row[0],
          row[1],
          row[2],
          row[3],
          contributorName,
          contributionMade,
          row[11],
          '',
          '',
          '',
          expectedZipFile,
          statusL,
          downloadLocation || '',
          notesN,
          managerName,
          currency,
          quantity
        ], qrCodeGenerationRowNumber);
      } else {
        Logger.log(`QR batch row recorded but generation skipped: Telegram col P is not success (${sigRaw}). Message ID ${messageId}`);
      }

      Logger.log(`Processed QR code generation request: ${currency} x${quantity} for ${contributorName} (sigOk=${sigOk})`);

      if (!sigOk) {
        return;
      }

      // Now actually generate the QR codes in the Agroverse spreadsheet
      try {
        Logger.log(`Starting QR code generation for ${currency} x${quantity}`);
        const qrCodeResult = createQRCodeRecordsInAgroverse(currency, quantity, contributorName, messageId, expectedZipFile, managerName);
        
        if (qrCodeResult.success) {
          // Update the status to show QR codes are being generated
          const processingNotes = `QR codes created in Agroverse spreadsheet. Batch ID: ${qrCodeResult.batch_id}. ${qrCodeResult.webhook_triggered ? 'GitHub webhook triggered successfully.' : 'GitHub webhook failed: ' + qrCodeResult.webhook_message}`;
          updateQRCodeGenerationStatus(messageId, "PROCESSING", processingNotes);
          
          // Update the zip file download URL
          updateZipFileDownloadURL(messageId, qrCodeResult.zip_file_url);

          // If the zip is already on GitHub main, set L=PROCESSED, M=raw zip, N=commit URL (otherwise stays PROCESSING until next sync)
          applyQrGenerationGithubProcessed_(messageId, qrCodeResult.zip_file_name);
          
          // Update the Agroverse QR starting and ending lines
          updateAgroverseQRLines(messageId, qrCodeResult.start_row, qrCodeResult.end_row);
          
          // Send email notification to the requester
          try {
            const contributorEmail = getContributorEmailFromSignature(publicSignature);
            if (contributorEmail) {
              const emailResult = sendEmailNotification(
                contributorEmail,
                currency,
                quantity,
                qrCodeResult.batch_id,
                qrCodeResult.zip_file_name,
                qrCodeResult.zip_file_url,
                qrCodeResult.start_row,
                qrCodeResult.end_row
              );
              
              if (emailResult.success) {
                Logger.log(`Email notification sent to ${contributorEmail}`);
              } else {
                Logger.log(`Failed to send email notification: ${emailResult.message}`);
              }
            } else {
              Logger.log(`No email found for digital signature: ${publicSignature}`);
            }
          } catch (emailError) {
            Logger.log(`Error sending email notification: ${emailError.message}`);
          }
          
          Logger.log(`QR code generation successful: ${qrCodeResult.generated_codes.length} codes created, batch ID: ${qrCodeResult.batch_id}`);
        } else {
          // Update status to show error
          const errorNotes = `Failed to create QR codes: ${qrCodeResult.error}`;
          updateQRCodeGenerationStatus(messageId, "FAILED", errorNotes);
          
          Logger.log(`QR code generation failed: ${qrCodeResult.error}`);
        }
      } catch (error) {
        // Update status to show error
        const errorNotes = `Error during QR code generation: ${error.message}`;
        updateQRCodeGenerationStatus(messageId, "FAILED", errorNotes);
        
        Logger.log(`Error during QR code generation: ${error.message}`);
      }
    }
  });
}

// Function to update status of processed requests
function updateQRCodeGenerationStatus(messageId, status, processingNotes) {
  const sheet = SpreadsheetApp.openByUrl(QR_GEN_TELEGRAM_MAIN_WORKBOOK_URL);
  const qrCodeGenerationTab = sheet.getSheetByName(qrCodeGenerationTabName);
  
  if (!qrCodeGenerationTab) {
    Logger.log("QR Code Generation tab not found");
    return false;
  }

  const lastRow = qrCodeGenerationTab.getLastRow();
  if (lastRow < 2) {
    Logger.log("No data in QR Code Generation tab");
    return false;
  }

  const dataRange = qrCodeGenerationTab.getRange(2, 4, lastRow, 1); // Column D (Message ID)
  const messageIds = dataRange.getValues().flat();

  for (let i = 0; i < messageIds.length; i++) {
    if (normalizeQrGenMessageId_(messageIds[i]) === normalizeQrGenMessageId_(messageId)) {
      const rowNumber = i + 2; // Convert to spreadsheet row number

      // L = short status; N = long notes (M = download location, leave unchanged)
      qrCodeGenerationTab.getRange(rowNumber, 12).setValue(status);
      if (processingNotes) {
        qrCodeGenerationTab.getRange(rowNumber, 14).setValue(processingNotes);
      }

      Logger.log(`Updated status for message ID ${messageId} to ${status}`);
      return true;
    }
  }

  Logger.log(`Message ID ${messageId} not found in QR Code Generation tab`);
  return false;
}

// Function to update zip file download URL
function updateZipFileDownloadURL(messageId, zipFileDownloadURL) {
  const sheet = SpreadsheetApp.openByUrl(QR_GEN_TELEGRAM_MAIN_WORKBOOK_URL);
  const qrCodeGenerationTab = sheet.getSheetByName(qrCodeGenerationTabName);
  
  if (!qrCodeGenerationTab) {
    Logger.log("QR Code Generation tab not found");
    return false;
  }

  const lastRow = qrCodeGenerationTab.getLastRow();
  if (lastRow < 2) {
    Logger.log("No data in QR Code Generation tab");
    return false;
  }

  const dataRange = qrCodeGenerationTab.getRange(2, 4, lastRow, 1); // Column D (Message ID)
  const messageIds = dataRange.getValues().flat();

  for (let i = 0; i < messageIds.length; i++) {
    if (normalizeQrGenMessageId_(messageIds[i]) === normalizeQrGenMessageId_(messageId)) {
      const rowNumber = i + 2; // Convert to spreadsheet row number
      
      // Update Zip File Download URL (Column J)
      qrCodeGenerationTab.getRange(rowNumber, 10).setValue(zipFileDownloadURL);
      
      Logger.log(`Updated zip file download URL for message ID ${messageId}`);
      return true;
    }
  }

  Logger.log(`Message ID ${messageId} not found in QR Code Generation tab`);
  return false;
}

// Function to mark request as completed
function markQRCodeGenerationCompleted(messageId, zipFileUrl, processingNotes) {
  const zipHint = extractBatchZipBasenameFromUrl_(zipFileUrl);
  if (zipHint && applyQrGenerationGithubProcessed_(messageId, zipHint)) {
    Logger.log('markQRCodeGenerationCompleted: applied GitHub PROCESSED for message ID ' + messageId);
    return true;
  }
  const status = 'PROCESSED';
  const notes =
    (processingNotes ? String(processingNotes) + '\n' : '') +
    'Zip file: ' +
    (zipFileUrl || '');
  const statusUpdated = updateQRCodeGenerationStatus(messageId, status, notes);
  const urlUpdated = updateZipFileDownloadURL(messageId, zipFileUrl);
  const rowNum = findQrCodeGenerationRowNumberByMessageId_(messageId);
  if (rowNum && zipFileUrl) {
    SpreadsheetApp.openByUrl(QR_GEN_TELEGRAM_MAIN_WORKBOOK_URL)
      .getSheetByName(qrCodeGenerationTabName)
      .getRange(rowNum, 13)
      .setValue(zipFileUrl);
  }
  if (statusUpdated && urlUpdated) {
    Logger.log('Marked QR code generation as PROCESSED (no GitHub commit match) for message ID ' + messageId);
    return true;
  }
  return false;
}

// Function to mark request as failed
function markQRCodeGenerationFailed(messageId, errorMessage) {
  const status = "FAILED";
  const notes = `Error: ${errorMessage}`;
  
  if (updateQRCodeGenerationStatus(messageId, status, notes)) {
    Logger.log(`Marked QR code generation as failed for message ID ${messageId}`);
    return true;
  }
  return false;
}

// ===== QR Code Generation Functions =====

// Function to create QR code records in Agroverse spreadsheet
function createQRCodeRecordsInAgroverse(currencyName, quantity, contributorName, messageId, expectedZipFileName, managerName) {
  try {
    const spreadsheet = SpreadsheetApp.openByUrl(AGROVERSE_QR_SPREADSHEET_URL);
    const currenciesSheet = spreadsheet.getSheetByName('Currencies');
    const qrCodesSheet = spreadsheet.getSheetByName('Agroverse QR codes');
    
    if (!currenciesSheet || !qrCodesSheet) {
      throw new Error('Required sheets not found in Agroverse spreadsheet');
    }
    
    // Find the currency in Currencies sheet. PR4 (QR_SELF_SERVE_CURRENCY_PLAN):
    // when it is missing, a [BATCH QR CODE REQUEST] that carries the inline
    // define-fields auto-defines a QR-ready Currencies row first (never overwrites
    // an existing row) so a never-seen SKU is a single mint call.
    let currencyData = findCurrencyInAgroverse(currenciesSheet, currencyName);
    if (!currencyData) {
      const requestText = getTelegramSubmissionTextByMessageId_(messageId);
      if (autoDefineCurrencyIfMissing_(requestText, currencyName)) {
        currencyData = findCurrencyInAgroverse(currenciesSheet, currencyName);
      }
    }
    if (!currencyData) {
      throw new Error(`Currency not found: ${currencyName}`);
    }

    // Fail closed on a bad Ledger. Col C must resolve to a ledger listed in
    // Shipment Ledger Listing col L, otherwise the mint produces SOLD-with-no-legs
    // rows that cannot be routed to a shipment. See AGROVERSE_QR_LEDGER_COLUMN.md.
    const validLedgerListing = buildValidLedgerListing_(spreadsheet);
    const validLedgerIds = validLedgerListing === null ? null : buildLedgerIdSet_(validLedgerListing);
    const ledgerProblem = validateLedgerUrl_(currencyData.ledger, validLedgerIds, validLedgerListing);
    if (ledgerProblem) {
      throw new Error(
        'Refusing to mint "' + currencyName + '": Currencies col F (ledger) is invalid - ' +
        ledgerProblem + '. Point that Currencies row at a ledger listed in ' +
        SHIPMENT_LEDGER_LISTING_TAB_ + ' col L before generating QR codes.'
      );
    }
    // Normalise to the exact col L string before it reaches col C (KAN-208). The
    // validator above rejects non-canonical input; this also rescues rows whose
    // Currencies col F is a mere variant, and keeps col C == col L byte-for-byte.
    currencyData.ledger = canonicalLedgerUrlFromListing_(currencyData.ledger, validLedgerListing) ||
                          canonicalLedgerUrl_(currencyData.ledger);
    
    // Use the zip file name provided by the frontend instead of generating our own
    const zipFileName = expectedZipFileName || generateZipFileName(currencyName, generateBatchId());
    const batchId = generateBatchId();
    const managerForSheet = (managerName && String(managerName).trim()) ? String(managerName).trim() : contributorName;
    const generatedRows = [];
    const startRow = findLastNonEmptyRowInColumnA(qrCodesSheet) + 1;
    
    // Generate multiple QR codes
    for (let i = 0; i < quantity; i++) {
      const qrCodeValue = generateQRCodeValue(currencyData.year);
      const newRowData = createQRCodeRow(qrCodeValue, currencyData, batchId, zipFileName, contributorName, messageId, managerForSheet);
      const insertRow = startRow + i;
      
      qrCodesSheet.getRange(insertRow, 1, 1, newRowData.length).setValues([newRowData]);
      generatedRows.push({
        qr_code: qrCodeValue,
        row: insertRow,
        github_url: QR_GEN_TELEGRAM_GITHUB_BLOB_BASE_URL + qrCodeValue + '.png'
      });
    }
    
    // Commit changes
    SpreadsheetApp.flush();
    
    // Trigger GitHub Actions webhook for batch processing
    const webhookResult = triggerBatchGitHubWebhook(startRow, startRow + quantity - 1, zipFileName, contributorName, messageId, managerForSheet);
    
    return {
      success: true,
      batch_id: batchId,
      zip_file_name: zipFileName,
      zip_file_url: ZIP_FILE_DOWNLOAD_BASE_URL + zipFileName,
      start_row: startRow,
      end_row: startRow + quantity - 1,
      generated_codes: generatedRows,
      webhook_triggered: webhookResult.success,
      webhook_message: webhookResult.message
    };
    
  } catch (error) {
    Logger.log(`Error creating QR code records: ${error.message}`);
    return {
      success: false,
      error: error.message
    };
  }
}

// ===== Shipment Ledger Listing guard (Agroverse QR codes col C = ledger) =====
//
// Col C must reference a shipment ledger that actually exists in the
// Shipment Ledger Listing tab col L. It used to be written as a copy of the
// landing page, which silently produced MINTED rows whose sales had no ledger
// to route to. See AGROVERSE_QR_LEDGER_COLUMN.md.

var SHIPMENT_LEDGER_LISTING_TAB_ = 'Shipment Ledger Listing';

/**
 * Extract a ledger id from a ledger/landing-page URL.
 * @param {string} url
 * @return {string} upper-cased ledger id, or '' when none can be derived
 */
function extractLedgerId_(url) {
  var s = url ? String(url).trim() : '';
  if (!s) return '';
  var m = s.match(/\/shipments\/([A-Za-z0-9_-]+)/i);
  if (m) return m[1].toUpperCase();
  m = s.match(/\/agl([0-9]+)/i);
  if (m) return ('AGL' + m[1]).toUpperCase();
  m = s.match(/\/sunmint\/([A-Za-z0-9_-]+)/i);
  if (m) return m[1].toUpperCase();
  var tail = s.replace(/[?#].*$/, '').replace(/\/+$/, '').split('/').pop();
  return tail ? tail.toUpperCase() : '';
}

/**
 * Load the set of valid ledger ids from Shipment Ledger Listing col L.
 *
 * Deliberately FAILS OPEN (returns null => callers skip validation) when the
 * reference tab cannot be read: blocking every QR mint because a reference tab
 * is missing would be a worse failure than the defect being guarded.
 *
 * @param {Spreadsheet} spreadsheet
 * @return {Object<string,boolean>|null} id map, or null when the guard is disabled
 */
function loadValidLedgerIdsFromShipmentLedger_(spreadsheet) {
  var listing = buildValidLedgerListing_(spreadsheet);
  if (listing === null) return null; // guard disabled, same semantics as before
  return buildLedgerIdSet_(listing);
}

/**
 * @param {string} ledgerUrl candidate ledger value
 * @param {Object<string,boolean>|null} validLedgerIds from loadValidLedgerIdsFromShipmentLedger_
 * @param {Object<string,string>|null} validLedgerListing id -> canonical col L URL
 * @return {string|null} null when valid (or guard disabled), else a reason string
 */
function validateLedgerUrl_(ledgerUrl, validLedgerIds, validLedgerListing) {
  if (validLedgerIds === null) return null; // guard disabled (see helper note)
  var raw = ledgerUrl ? String(ledgerUrl).trim() : '';
  if (!raw) return 'it is blank';
  var id = extractLedgerId_(raw);
  if (!id) return 'cannot parse a ledger id from "' + raw + '"';
  if (!validLedgerIds[id]) {
    return '"' + raw + '" resolves to ledger "' + id + '", which is not listed in ' +
           SHIPMENT_LEDGER_LISTING_TAB_ + ' col L';
  }
  // Shape check, not just id presence: a value that RESOLVES correctly but is not
  // the exact col L string still corrupts the downstream tokenizer, which routes on
  // the raw string. e.g. .../shipments/agl13/index.html -> route 'none' -> silent drop.
  var canonical = canonicalLedgerUrlFromListing_(raw, validLedgerListing);
  if (canonical && canonical !== raw) {
    return '"' + raw + '" resolves to ledger "' + id + '" but is not the canonical ' +
           SHIPMENT_LEDGER_LISTING_TAB_ + ' col L URL ("' + canonical + '"). ' +
           'Agroverse QR codes col C must equal col L exactly (KAN-208).';
  }
  return null;
}

/**
 * Canonicalize an AGL ledger URL to the form Shipment Ledger Listing col L uses.
 *
 * Agroverse QR codes col C must hold the SAME string as Shipment Ledger Listing
 * col L. Both sales tokenizers derive the contract/route token from col C, and a
 * non-canonical variant (e.g. the deep-link .../shipments/agl13/index.html form)
 * resolves to the right ledger id but compares unequal to col L, so the row routes
 * to 'none' and the sale is dropped with no error. Reported as KAN-188; this is the
 * generator-side half of KAN-208.
 *
 *   https://agroverse.shop/agl13                        -> https://agroverse.shop/agl13
 *   https://agroverse.shop/shipments/agl13              -> https://agroverse.shop/agl13
 *   https://agroverse.shop/shipments/agl13/index.html   -> https://agroverse.shop/agl13
 *   (query string, fragment and trailing slash stripped)
 *
 * Non-AGL ledgers (MAIN, BEC, EDIT, PP1, SEF1) are returned unchanged: their
 * canonical col L form is a different origin/path and is not derivable here.
 *
 * @param {string} ledgerUrl
 * @return {string} canonical URL, or the trimmed input when it is not an AGL URL
 */
function canonicalLedgerUrl_(ledgerUrl) {
  var raw = ledgerUrl ? String(ledgerUrl).trim() : '';
  if (!raw) return '';
  // Foreign hosts are left alone - never rewrite someone else's URL onto ours.
  if (/^https?:\/\//i.test(raw) && !/^https?:\/\/(www\.)?agroverse\.shop(\/|$)/i.test(raw)) {
    return raw;
  }
  var m = raw.replace(/[?#].*$/, '')
             .match(/(?:\/shipments)?\/agl([0-9]+)(?:\/index\.html)?\/?$/i);
  if (!m) return raw;
  return 'https://agroverse.shop/agl' + m[1];
}

/**
 * Build the id -> canonical URL map from Shipment Ledger Listing col L.
 * @param {Spreadsheet} spreadsheet
 * @return {Object<string,string>|null} null when the tab cannot be read (guard disabled)
 */
function buildValidLedgerListing_(spreadsheet) {
  var listing = {};
  try {
    var sheet = spreadsheet.getSheetByName(SHIPMENT_LEDGER_LISTING_TAB_);
    if (!sheet) {
      Logger.log('buildValidLedgerListing_: tab "' + SHIPMENT_LEDGER_LISTING_TAB_ +
                 '" not found - ledger guard disabled');
      return null;
    }
    var lastRow = sheet.getLastRow();
    if (lastRow < 2) return listing;
    var colL = sheet.getRange(2, 12, lastRow - 1, 1).getValues();
    for (var i = 0; i < colL.length; i++) {
      var raw = colL[i][0] ? String(colL[i][0]).trim() : '';
      if (!raw) continue;
      var id = extractLedgerId_(raw);
      if (id) listing[id] = canonicalLedgerUrl_(raw);
    }
  } catch (e) {
    Logger.log('buildValidLedgerListing_ failed - guard disabled: ' + e.message);
    return null;
  }
  return listing;
}

/**
 * Canonical col L URL for whatever ledger this value resolves to.
 * @param {string} ledgerUrl
 * @param {Object<string,string>|null} validLedgerListing
 * @return {string} canonical URL, or '' when unresolvable
 */
function canonicalLedgerUrlFromListing_(ledgerUrl, validLedgerListing) {
  var id = extractLedgerId_(ledgerUrl);
  if (!id || !validLedgerListing) return '';
  return validLedgerListing[id] || '';
}

/**
 * @param {Object<string,string>} validLedgerListing
 * @return {Object<string,boolean>}
 */
function buildLedgerIdSet_(validLedgerListing) {
  var ids = {};
  for (var k in validLedgerListing) {
    if (Object.prototype.hasOwnProperty.call(validLedgerListing, k)) ids[k] = true;
  }
  return ids;
}

// Helper function to find currency in Agroverse Currencies sheet
function findCurrencyInAgroverse(sheet, currencyName) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return null;
  
  const dataRange = sheet.getRange(2, 1, lastRow - 1, 10).getValues(); // A to J
  
  for (let i = 0; i < dataRange.length; i++) {
    const row = dataRange[i];
    const currentCurrencyName = row[0] ? row[0].toString().trim() : '';
    const isSerializable = row[2] === true || row[2] === 'TRUE' || row[2] === 'True'; // Column C
    
    if (currentCurrencyName && isSerializable && currentCurrencyName.toLowerCase() === currencyName.toLowerCase()) {
      return {
        product_name: currentCurrencyName,
        product_image: row[3] || '', // Column D
        landing_page: row[4] || '', // Column E
        ledger: row[5] || '', // Column F
        farm_name: row[6] || '', // Column G
        state: row[7] || '', // Column H
        country: row[8] || '', // Column I
        year: row[9] || '' // Column J
      };
    }
  }
  return null;
}

/**
 * PR4 (QR_SELF_SERVE_CURRENCY_PLAN): fetch the raw submission text (Telegram Chat
 * Logs col G) for a Telegram message id (col D). Used so a [BATCH QR CODE REQUEST]
 * can carry inline define-fields for auto-define.
 *
 * @param {*} messageId Telegram Chat Logs col D value
 * @return {string} submission text, or '' when not found
 */
function getTelegramSubmissionTextByMessageId_(messageId) {
  try {
    const sheet = SpreadsheetApp.openByUrl(QR_GEN_TELEGRAM_MAIN_WORKBOOK_URL)
      .getSheetByName(telegramLogTabName);
    if (!sheet) return '';
    const lastRow = sheet.getLastRow();
    if (lastRow < 2) return '';
    const ids = sheet.getRange(2, 4, lastRow - 1, 1).getValues(); // col D
    const texts = sheet.getRange(2, 7, lastRow - 1, 1).getValues(); // col G
    const target = String(messageId).trim();
    for (let i = 0; i < ids.length; i++) {
      if (String(ids[i][0]).trim() === target) {
        return texts[i][0] ? String(texts[i][0]) : '';
      }
    }
    return '';
  } catch (e) {
    Logger.log('getTelegramSubmissionTextByMessageId_ error: ' + e.message);
    return '';
  }
}

/**
 * PR4 (QR_SELF_SERVE_CURRENCY_PLAN): auto-define a QR-ready Currencies row from a
 * [BATCH QR CODE REQUEST] that carries the full define-field set, so a brand-new
 * SKU is one call (mint) instead of define-then-mint.
 *
 * QR-ready gate mirrors the define CLI (plan section 2): writes only when the
 * request carries Currency (A) + Serializable=TRUE (C) + Landing Page (E),
 * Ledger (F), Farm Name (G), State (H), Country (I), Year (J). Returns false (no
 * write) when any is missing, so the existing "Currency not found" behaviour is
 * preserved for underspecified requests.
 *
 * Idempotent: never touches an existing row (same name-based guard the define
 * handler uses). SKU-backed Serializable inference reuses the define handler's
 * resolver. Parser + insert + sort are the define handler's own helpers (same
 * Apps Script project, shared global scope) - single source of truth.
 *
 * @param {string} requestText raw [BATCH QR CODE REQUEST] message
 * @param {string} currencyName currency to define (Currencies col A)
 * @return {boolean} true iff a new QR-ready row was written
 */
function autoDefineCurrencyIfMissing_(requestText, currencyName) {
  if (!requestText || !currencyName) return false;
  try {
    if (currencyDefinitionRecordExists(currencyName)) {
      return false; // already a row - never overwrite (non-serializable row is out of scope)
    }

    const details = parseCurrencyDefinitionMessage(String(requestText));
    details.currency = currencyName; // trust the QR-request name over the re-parse

    // SKU-backed serializable inference (same rule as the define handler).
    if (details.skuProductId && details.serializable !== 'FALSE') {
      const inferred = resolveSerializableFromSkuStock_(details.skuProductId);
      if (inferred !== null) {
        details.serializable = inferred ? 'TRUE' : 'FALSE';
      }
    }

    // QR-ready gate: everything the QR generator needs must be present.
    const serializable = String(details.serializable || 'TRUE').toUpperCase() === 'TRUE';
    const required = [
      details.landingPage, details.ledger, details.farmName,
      details.state, details.country, details.year
    ];
    if (!serializable || required.some(function (v) { return !v; })) {
      Logger.log('autoDefineCurrencyIfMissing_: "' + currencyName +
                 '" missing QR-ready fields - not auto-defining');
      return false;
    }

    const ok = insertCurrencyDefinitionRecord(details);
    if (ok) {
      sortCurrenciesAZ();
      Logger.log('autoDefineCurrencyIfMissing_: defined QR-ready row for "' + currencyName + '"');
    }
    return ok;
  } catch (e) {
    Logger.log('autoDefineCurrencyIfMissing_ error: ' + e.message);
    return false;
  }
}

/**
 * PR4 smoke test (non-destructive): an underspecified request must NOT write a row.
 * Run from the Apps Script editor; returns true when the gate holds.
 */
function testAutoDefineCurrencyIfMissing_gate() {
  const underspecified = '[BATCH QR CODE REQUEST] - Currency: __PR4_GATE_SMOKE__ - Quantity: 1';
  const wrote = autoDefineCurrencyIfMissing_(underspecified, '__PR4_GATE_SMOKE__');
  Logger.log('gate held (no write for underspecified request): ' + (wrote === false));
  return wrote === false;
}

// Helper function to generate QR code value
function generateQRCodeValue(year) {
  const today = new Date();
  const dateStr = Utilities.formatDate(today, Session.getScriptTimeZone(), 'yyyyMMdd');
  const yearPrefix = year || today.getFullYear().toString();
  
  // Find the next available running number
  const runningNumber = findNextRunningNumber(yearPrefix, dateStr);
  
  return yearPrefix + '_' + dateStr + '_' + runningNumber;
}

// Helper function to find next running number
function findNextRunningNumber(yearPrefix, dateStr) {
  const spreadsheet = SpreadsheetApp.openByUrl(AGROVERSE_QR_SPREADSHEET_URL);
  const qrCodesSheet = spreadsheet.getSheetByName('Agroverse QR codes');
  
  const lastNonEmptyRow = findLastNonEmptyRowInColumnA(qrCodesSheet);
  if (lastNonEmptyRow < 2) return 1;
  
  const qrCodeColumn = qrCodesSheet.getRange(2, 1, lastNonEmptyRow - 1, 1).getValues();
  let maxNumber = 0;
  const pattern = new RegExp('^' + yearPrefix + '_' + dateStr + '_(\\d+)$');
  
  for (let i = 0; i < qrCodeColumn.length; i++) {
    const qrCode = qrCodeColumn[i][0] ? qrCodeColumn[i][0].toString() : '';
    const match = qrCode.match(pattern);
    if (match) {
      const number = parseInt(match[1]);
      if (number > maxNumber) {
        maxNumber = number;
      }
    }
  }
  
  return maxNumber + 1;
}

// Helper function to find last non-empty row in column A
function findLastNonEmptyRowInColumnA(sheet) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return 1; // Return row 1 if sheet is empty or only has header
  
  // Get all values in column A from row 2 to last row
  const columnAValues = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  
  // Find the last non-empty row
  for (let i = columnAValues.length - 1; i >= 0; i--) {
    const value = columnAValues[i][0];
    if (value && value.toString().trim() !== '') {
      return i + 2; // +2 because we started from row 2 and i is 0-based
    }
  }
  
  return 1; // Return row 1 if no non-empty values found
}

// Helper function to create QR code row data
function createQRCodeRow(qrCodeValue, currencyData, batchId, zipFileName, contributorName, messageId, managerName) {
  const today = new Date();
  const dateStr = Utilities.formatDate(today, Session.getScriptTimeZone(), 'yyyyMMdd');
  
  return [
    qrCodeValue, // Column A: QR Code value
    currencyData.landing_page, // Column B: Landing page
    currencyData.ledger, // Column C: Ledger - NEVER landing_page. See AGROVERSE_QR_LEDGER_COLUMN.md
    'MINTED', // Column D: Status
    currencyData.farm_name, // Column E: Farm name
    currencyData.state, // Column F: State
    currencyData.country, // Column G: Country
    currencyData.year, // Column H: Year
    currencyData.product_name, // Column I: Product name
    dateStr, // Column J: Current date
    QR_GEN_TELEGRAM_GITHUB_BLOB_BASE_URL + qrCodeValue + '.png', // Column K: GitHub URL
    '', // Column L: Email (placeholder)
    '', // Column M: (placeholder)
    '', // Column N: (placeholder)
    '', // Column O: (placeholder)
    '', // Column P: (placeholder)
    '', // Column Q: (placeholder)
    '', // Column R: (placeholder)
    currencyData.product_image, // Column S: Product image from column D
    25, // Column T: Price (default value)
    (managerName && String(managerName).trim()) ? String(managerName).trim() : contributorName, // Column U: Manager Name
    '', // Column V: (empty - no batch ID)
    '', // Column W: (empty - no zip file name)
    '', // Column X: (empty - no requestor email)
    '', // Column Y: (empty - no message ID)
    '' // Column Z: (empty - no submission source)
  ];
}

// Helper function to generate batch ID
function generateBatchId() {
  const today = new Date();
  const timestamp = Utilities.formatDate(today, Session.getScriptTimeZone(), 'yyyyMMdd_HHmmss');
  const randomId = Math.random().toString(36).substring(2, 8).toUpperCase();
  return 'BATCH_' + timestamp + '_' + randomId;
}

// Helper function to generate zip file name
function generateZipFileName(currencyName, batchId) {
  // Clean currency name for filename
  const cleanName = currencyName.replace(/[^a-zA-Z0-9\s]/g, '').replace(/\s+/g, '_').substring(0, 30);
  return cleanName + '_' + batchId + '.zip';
}

// Function to trigger GitHub Actions webhook for batch processing
function triggerBatchGitHubWebhook(startRow, endRow, zipFileName, contributorName, messageId, managerName) {
  try {
    // GitHub repository configuration
    const githubRepo = GITHUB_REPO;
    const githubToken = getGitHubToken();
    
    if (!githubToken) {
      return {
        success: false,
        message: 'GitHub token not configured. Please set GITHUB_TOKEN in Script Properties.'
      };
    }
    
    // Prepare the repository_dispatch payload for batch processing
    const payload = {
      event_type: 'qr-code-batch-generation',
      client_payload: {
        start_row: startRow.toString(),
        end_row: endRow.toString(),
        zip_file_name: zipFileName,
        contributor_name: contributorName || '',
        manager_name: (managerName && String(managerName).trim()) ? String(managerName).trim() : (contributorName || ''),
        message_id: messageId || '',
        timestamp: new Date().toISOString()
      }
    };
    
    // Make the API call to trigger repository_dispatch
    const url = 'https://api.github.com/repos/' + githubRepo + '/dispatches';
    const options = {
      method: 'POST',
      headers: {
        'Authorization': 'token ' + githubToken,
        'Accept': 'application/vnd.github.v3+json',
        'Content-Type': 'application/json',
        'User-Agent': 'GoogleAppsScript-QRCodeGenerator'
      },
      payload: JSON.stringify(payload)
    };
    
    const response = UrlFetchApp.fetch(url, options);
    const responseCode = response.getResponseCode();
    
    if (responseCode === 204) {
      return {
        success: true,
        message: 'Batch GitHub Actions webhook triggered successfully for rows ' + startRow + '-' + endRow + '. Workflow will generate QR codes and create zip file.'
      };
    } else {
      const responseText = response.getContentText();
      return {
        success: false,
        message: 'Failed to trigger batch webhook. Response: ' + responseCode + ' - ' + responseText
      };
    }
    
  } catch (error) {
    return {
      success: false,
      message: 'Error triggering batch webhook: ' + error.message
    };
  }
}

// Function to get GitHub token from Script Properties
function getGitHubToken() {
  const scriptProperties = PropertiesService.getScriptProperties();
  const token = scriptProperties.getProperty('GITHUB_TOKEN');
  
  if (token) {
    return token;
  }
  
  Logger.log('GitHub token not configured. Please set GITHUB_TOKEN in Script Properties.');
  return null;
}

// Function to test GitHub token configuration
function testGitHubToken() {
  const token = getGitHubToken();
  if (token) {
    Logger.log('GitHub token is configured');
    return 'GitHub token is configured';
  } else {
    Logger.log('GitHub token is NOT configured');
    return 'GitHub token is NOT configured. Please set GITHUB_TOKEN in Script Properties.';
  }
}

// Function to get Telegram token from Script Properties
function getTelegramToken() {
  const scriptProperties = PropertiesService.getScriptProperties();
  const token = scriptProperties.getProperty('TELEGRAM_API_TOKEN');
  
  if (token) {
    return token;
  }
  
  Logger.log('Telegram token not configured. Please set TELEGRAM_API_TOKEN in Script Properties.');
  return null;
}

// Function to test Telegram token configuration
function testTelegramToken() {
  const token = getTelegramToken();
  if (token) {
    Logger.log('Telegram token is configured');
    return 'Telegram token is configured';
  } else {
    Logger.log('Telegram token is NOT configured');
    return 'Telegram token is NOT configured. Please set TELEGRAM_API_TOKEN in Script Properties.';
  }
}

// Function to check if all required tokens are configured
function checkRequiredConfiguration() {
  const telegramToken = getTelegramToken();
  const githubToken = getGitHubToken();
  
  const results = {
    telegramConfigured: !!telegramToken,
    githubConfigured: !!githubToken,
    allConfigured: !!(telegramToken && githubToken)
  };
  
  if (!results.allConfigured) {
    Logger.log('Configuration check failed:');
    if (!results.telegramConfigured) {
      Logger.log('- TELEGRAM_API_TOKEN not set in Script Properties');
    }
    if (!results.githubConfigured) {
      Logger.log('- GITHUB_TOKEN not set in Script Properties');
    }
  } else {
    Logger.log('All required tokens are configured correctly');
  }
  
  return results;
}

// ===== Email Notification Functions =====

// Function to get contributor email from digital signature
function getContributorEmailFromSignature(digitalSignature) {
  try {
    const spreadsheet = SpreadsheetApp.openByUrl(CONTRIBUTORS_SIGNATURES_URL);
    const sheet = spreadsheet.getSheetByName('Contributors Digital Signatures');
    
    if (!sheet) {
      Logger.log('Contributors Digital Signatures sheet not found');
      return null;
    }
    
    const lastRow = sheet.getLastRow();
    if (lastRow < 2) {
      Logger.log('No data found in Contributors Digital Signatures sheet');
      return null;
    }
    
    // Search for digital signature in Column E
    const dataRange = sheet.getRange(2, 5, lastRow - 1, 2).getValues(); // Columns E and F
    Logger.log(`Searching for digital signature: ${digitalSignature}`);
    Logger.log(`Found ${dataRange.length} rows in Contributors Digital Signatures sheet`);
    
    for (let i = 0; i < dataRange.length; i++) {
      const signature = dataRange[i][0] ? dataRange[i][0].toString().trim() : '';
      const email = dataRange[i][1] ? dataRange[i][1].toString().trim() : '';
      
      Logger.log(`Row ${i + 2}: Signature='${signature}', Email='${email}'`);
      
      if (signature === digitalSignature && email) {
        Logger.log(`✅ Found email for signature: ${email}`);
        return email;
      }
    }
    
    Logger.log(`❌ No email found for digital signature: ${digitalSignature}`);
    Logger.log(`Available signatures: ${dataRange.map(row => row[0]).filter(s => s).join(', ')}`);
    return null;
    
  } catch (error) {
    Logger.log(`Error looking up contributor email: ${error.message}`);
    return null;
  }
}

// Function to send email notification
function sendEmailNotification(email, currencyName, quantity, batchId, zipFileName, zipFileUrl, startLine, endLine) {
  try {
    const subject = "QR Code Generation Complete - TrueSight DAO";
    const body = `
Your QR code generation request has been completed successfully!

📦 Request Details:
- Currency: ${currencyName}
- Quantity: ${quantity} QR codes
- Batch ID: ${batchId}

📊 Generated Records:
- Starting Line: ${startLine}
- Ending Line: ${endLine}
- Total Records: ${endLine - startLine + 1}

🔗 Download Information:
- Zip File: ${zipFileName}
- Download URL: ${zipFileUrl}

📅 Completed: ${new Date().toISOString()}

You can now download the zip file containing all your generated QR codes from the link above.

Best regards,
TrueSight DAO QR Code System
    `.trim();
    
    Logger.log('Email notification prepared:');
    Logger.log('To: ' + email);
    Logger.log('Subject: ' + subject);
    Logger.log('Body: ' + body);
    
    // TODO: Implement actual email sending
    // Example with Gmail:
    GmailApp.sendEmail(email, subject, body);
    
    Logger.log(`📧 Email notification prepared for: ${email}`);
    Logger.log(`📧 Subject: ${subject}`);
    Logger.log(`📧 Body length: ${body.length} characters`);
    
    return {
      success: true,
      message: 'Email notification prepared for ' + email
    };
    
  } catch (error) {
    return {
      success: false,
      message: 'Error sending email: ' + error.message
    };
  }
}

// ===== Update Functions for QR Code Generation Tab =====

// Function to update Agroverse QR starting and ending lines
function updateAgroverseQRLines(messageId, startLine, endLine) {
  try {
    const sheet = SpreadsheetApp.openByUrl(QR_GEN_TELEGRAM_MAIN_WORKBOOK_URL);
    const qrCodeGenerationTab = sheet.getSheetByName(qrCodeGenerationTabName);
    
    if (!qrCodeGenerationTab) {
      Logger.log('QR Code Generation tab not found');
      return false;
    }
    
    // Find the row with the matching message ID
    const lastRow = qrCodeGenerationTab.getLastRow();
    if (lastRow < 2) {
      Logger.log('No data found in QR Code Generation tab');
      return false;
    }
    
    const messageIdColumn = qrCodeGenerationTab.getRange(2, 4, lastRow, 1).getValues(); // Column D (Message ID)
    let rowNumber = -1;
    
    for (let i = 0; i < messageIdColumn.length; i++) {
      if (normalizeQrGenMessageId_(messageIdColumn[i][0]) === normalizeQrGenMessageId_(messageId)) {
        rowNumber = i + 2; // +2 because we started from row 2 and i is 0-based
        break;
      }
    }
    
    if (rowNumber === -1) {
      Logger.log(`Message ID ${messageId} not found in QR Code Generation tab`);
      return false;
    }
    
    // Update Column H (Agroverse QR starting line) and Column I (Agroverse QR ending line)
    qrCodeGenerationTab.getRange(rowNumber, 8).setValue(startLine); // Column H is 8th column
    qrCodeGenerationTab.getRange(rowNumber, 9).setValue(endLine);   // Column I is 9th column
    
    Logger.log(`Updated Agroverse QR lines for message ID ${messageId}: ${startLine} to ${endLine}`);
    return true;
    
  } catch (error) {
    Logger.log(`Error updating Agroverse QR lines: ${error.message}`);
    return false;
  }
}

// ===== Test Functions =====

// Function to test processing of a specific row from Telegram Chat Logs
// ⚠️ IMPORTANT: This function will NOT process records that have already been processed
// It checks the QR Code Generation tab for existing message IDs and skips duplicates
function testProcessSpecificRow(rowNumber = 6479) {
  try {
    Logger.log(`=== Testing Processing of Row ${rowNumber} ===`);
    
    const sheet = SpreadsheetApp.openByUrl(QR_GEN_TELEGRAM_MAIN_WORKBOOK_URL);
    const telegramLogsTab = sheet.getSheetByName(telegramLogTabName);
    
    if (!telegramLogsTab) {
      Logger.log('Telegram Chat Logs tab not found');
      return 'Error: Telegram Chat Logs tab not found';
    }
    
    const lastRow = telegramLogsTab.getLastRow();
    if (rowNumber < 2 || rowNumber > lastRow) {
      return `Error: Row ${rowNumber} is out of range. Valid range: 2 to ${lastRow}`;
    }
    
    // Get the specific row data (include column P signature verification)
    const rowData = telegramLogsTab.getRange(rowNumber, 1, 1, TELEGRAM_LOG_READ_LAST_COL).getValues()[0];

    Logger.log('Row data: ' + JSON.stringify(rowData));

    // Check if this row contains a batch QR code request
    const contributionText = rowData[6] ? rowData[6].toString() : ''; // Column G (Contribution Made)

    if (!contributionText.includes('[BATCH QR CODE REQUEST]')) {
      return `Row ${rowNumber} does not contain a batch QR code request. Found: "${contributionText}"`;
    }

    const sigRaw = rowData.length > TELEGRAM_SIGNATURE_VER_COL ? rowData[TELEGRAM_SIGNATURE_VER_COL] : '';
    const sigOk = isTelegramSignatureVerificationSuccess_(sigRaw);

    Logger.log('Found batch QR code request, processing...');

    // Extract data from the contribution text
    const currency = extractCurrencyName(contributionText);
    const quantity = extractQuantity(contributionText);
    const expectedZipFile = extractExpectedZipFile(contributionText);
    const downloadLocation = extractDownloadLocation(contributionText);
    const timestamp = extractTimestamp(contributionText);

    Logger.log(`Extracted data: Currency=${currency}, Quantity=${quantity}, ZipFile=${expectedZipFile}, sigOk=${sigOk}, colP=${sigRaw}`);
    
    // Now do the FULL EXECUTION - create records, generate QR codes, etc.
    Logger.log('🚀 Starting FULL EXECUTION for this row...');
    
    try {
      // Step 1: Create record in QR Code Generation tab
      Logger.log('📊 Step 1: Creating record in QR Code Generation tab...');
      const sheet = SpreadsheetApp.openByUrl(QR_GEN_TELEGRAM_MAIN_WORKBOOK_URL);
      let qrCodeGenerationTab = sheet.getSheetByName(qrCodeGenerationTabName);
      
      // Create tab if not exists
      if (!qrCodeGenerationTab) {
        qrCodeGenerationTab = sheet.insertSheet(qrCodeGenerationTabName);
        qrCodeGenerationTab.getRange("A1:O1").setValues([[
          "Telegram Update ID",
          "Telegram Chatroom ID",
          "Telegram Chatroom Name",
          "Telegram Message ID",
          "Contributor Name",
          "Contribution Made",
          "Status date",
          "Agroverse QR starting line",
          "Agroverse QR ending line",
          "Zip file download URL",
          "Zip file name",
          "Status",
          "Download Location",
          "Processing Notes",
          "Manager Name"
        ]]);
      }

      // Extract contributor information
      const publicSignatureMatch = contributionText.match(/My Digital Signature: ([^\n]+)/);
      const publicSignature = publicSignatureMatch ? publicSignatureMatch[1].trim() : 'N/A';
      
      // Get contributor name from contributors sheet
      const contributorsSheet = SpreadsheetApp.openById(contributorsSheetId);
      const contributorsTab = contributorsSheet.getSheetByName(contributorsTabName);
      let contributorName = 'Unknown';
      
      if (contributorsTab) {
        const contributorsLastRow = contributorsTab.getLastRow();
        if (contributorsLastRow > 1) {
          const contributorsData = contributorsTab.getRange(2, 1, contributorsLastRow - 1, 5).getValues();
          contributorsData.forEach(function(contributorRow) {
            if (contributorRow[4] === publicSignature) {
              contributorName = contributorRow[0];
            }
          });
        }
      }
      
      // Check if this message ID has already been processed
      const messageId = rowData[3]; // Column D
      Logger.log(`🔍 Checking if message ID ${messageId} has already been processed...`);
      const existingRow = findExistingQRCodeGenerationRow(messageId);
      if (existingRow) {
        Logger.log(`⚠️ Message ID ${messageId} already exists in QR Code Generation tab at row ${existingRow}`);
        Logger.log(`⏭️ Skipping processing - record already exists`);
        return `⚠️ Message ID ${messageId} already processed. Record exists at row ${existingRow}. Skipping to prevent duplicate processing.`;
      }
      Logger.log(`✅ Message ID ${messageId} not found in existing records - proceeding with processing`);

      const statusL = sigOk ? 'PENDING' : QR_GEN_STATUS_SIG_FAILED;
      const notesN = sigOk ? '' : buildSigFailureProcessingNotes_(sigRaw);
      const managerFromText = extractManagerName(contributionText);
      const managerName = managerFromText ? managerFromText : contributorName;

      // Add to QR Code Generation tab
      qrCodeGenerationTab.appendRow([
        rowData[0],
        rowData[1],
        rowData[2],
        messageId,
        contributorName,
        contributionText,
        rowData[11],
        '',
        '',
        '',
        expectedZipFile,
        statusL,
        downloadLocation || '',
        notesN,
        managerName
      ]);

      const qrCodeGenerationRowNumber = qrCodeGenerationTab.getLastRow();
      Logger.log(`✅ Record created in QR Code Generation tab at row ${qrCodeGenerationRowNumber}`);

      // Step 2: Send Telegram notification (omit when signature did not verify — sheet row is the audit trail)
      if (sigOk) {
        Logger.log('📱 Step 2: Sending Telegram notification...');
        sendQRCodeGenerationNotification([
          rowData[0],
          rowData[1],
          rowData[2],
          messageId,
          contributorName,
          contributionText,
          rowData[11],
          '',
          '',
          '',
          expectedZipFile,
          statusL,
          downloadLocation || '',
          notesN,
          managerName,
          currency,
          quantity
        ], qrCodeGenerationRowNumber);
      } else {
        Logger.log('Step 2 skipped: Telegram signature verification column P is not success.');
        return `Recorded row ${qrCodeGenerationRowNumber} with status "${statusL}" (Telegram col P = ${sigRaw || '(blank)'}). Agroverse generation skipped.`;
      }

      // Step 3: Generate QR codes in Agroverse spreadsheet
      Logger.log('📊 Step 3: Generating QR codes in Agroverse spreadsheet...');
      const qrCodeResult = createQRCodeRecordsInAgroverse(currency, quantity, contributorName, messageId, expectedZipFile, managerName);
      
      if (qrCodeResult.success) {
        // Update status to show QR codes are being generated
        const processingNotes = `QR codes created in Agroverse spreadsheet. Batch ID: ${qrCodeResult.batch_id}. ${qrCodeResult.webhook_triggered ? 'GitHub webhook triggered successfully.' : 'GitHub webhook failed: ' + qrCodeResult.webhook_message}`;
        updateQRCodeGenerationStatus(messageId, "PROCESSING", processingNotes);
        
        // Update the zip file download URL
        updateZipFileDownloadURL(messageId, qrCodeResult.zip_file_url);

        applyQrGenerationGithubProcessed_(messageId, qrCodeResult.zip_file_name);
        
        // Update the Agroverse QR starting and ending lines
        updateAgroverseQRLines(messageId, qrCodeResult.start_row, qrCodeResult.end_row);
        
        // Send email notification to the requester
        try {
          const contributorEmail = getContributorEmailFromSignature(publicSignature);
          Logger.log("Email sending to : " + contributorEmail);
          if (contributorEmail) {
            const emailResult = sendEmailNotification(
              contributorEmail,
              currency,
              quantity,
              qrCodeResult.batch_id,
              qrCodeResult.zip_file_name,
              qrCodeResult.zip_file_url,
              qrCodeResult.start_row,
              qrCodeResult.end_row
            );
            
            if (emailResult.success) {
              Logger.log(`✅ Email notification sent to ${contributorEmail}`);
            } else {
              Logger.log(`❌ Failed to send email notification: ${emailResult.message}`);
            }
          } else {
            Logger.log(`⚠️ No email found for digital signature: ${publicSignature}`);
          }
        } catch (emailError) {
          Logger.log(`❌ Error sending email notification: ${emailError.message}`);
        }
        
        Logger.log(`🎉 FULL EXECUTION COMPLETED for row ${rowNumber}!`);
        Logger.log(`📊 QR codes created: ${qrCodeResult.generated_codes.length}`);
        Logger.log(`🆔 Batch ID: ${qrCodeResult.batch_id}`);
        Logger.log(`📦 Zip file: ${qrCodeResult.zip_file_name}`);
        
        return `🎉 FULL EXECUTION COMPLETED for row ${rowNumber}! QR codes created: ${qrCodeResult.generated_codes.length}, Batch ID: ${qrCodeResult.batch_id}, Zip: ${qrCodeResult.zip_file_name}`;
        
      } else {
        // Update status to show error
        const errorNotes = `Failed to create QR codes: ${qrCodeResult.error}`;
        updateQRCodeGenerationStatus(messageId, "FAILED", errorNotes);
        
        Logger.log(`❌ QR code generation failed: ${qrCodeResult.error}`);
        return `❌ QR code generation failed for row ${rowNumber}: ${qrCodeResult.error}`;
      }
      
    } catch (executionError) {
      Logger.log(`❌ Error during full execution: ${executionError.message}`);
      return `❌ Error during full execution for row ${rowNumber}: ${executionError.message}`;
    }
    
  } catch (error) {
    Logger.log(`Error in testProcessSpecificRow: ${error.message}`);
    return `Error: ${error.message}`;
  }
}

// Function to test processing of multiple rows
function testProcessMultipleRows(startRow, endRow) {
  try {
    Logger.log(`=== Testing Processing of Rows ${startRow} to ${endRow} ===`);
    
    if (startRow < 2 || endRow < startRow) {
      return 'Error: Invalid row range. Start row must be >= 2 and end row must be >= start row.';
    }
    
    const sheet = SpreadsheetApp.openByUrl(QR_GEN_TELEGRAM_MAIN_WORKBOOK_URL);
    const telegramLogsTab = sheet.getSheetByName(telegramLogTabName);
    
    if (!telegramLogsTab) {
      Logger.log('Telegram Chat Logs tab not found');
      return 'Error: Telegram Chat Logs tab not found';
    }
    
    const lastRow = telegramLogsTab.getLastRow();
    if (endRow > lastRow) {
      endRow = lastRow;
      Logger.log(`Adjusted end row to ${endRow} (last available row)`);
    }
    
    let processedCount = 0;
    let successCount = 0;
    let errorCount = 0;
    const results = [];
    
    for (let row = startRow; row <= endRow; row++) {
      try {
        const rowData = telegramLogsTab.getRange(row, 1, 1, TELEGRAM_LOG_READ_LAST_COL).getValues()[0];
        const contributionText = rowData[6] ? rowData[6].toString() : '';

        if (contributionText.includes('[BATCH QR CODE REQUEST]')) {
          processedCount++;
          Logger.log(`Processing row ${row}...`);

          try {
            // Extract data from the contribution text
            const currency = extractCurrencyName(contributionText);
            const quantity = extractQuantity(contributionText);
            const expectedZipFile = extractExpectedZipFile(contributionText);
            const downloadLocation = extractDownloadLocation(contributionText);
            const timestamp = extractTimestamp(contributionText);
            const sigRaw = rowData.length > TELEGRAM_SIGNATURE_VER_COL ? rowData[TELEGRAM_SIGNATURE_VER_COL] : '';
            const sigOk = isTelegramSignatureVerificationSuccess_(sigRaw);

            results.push(`Row ${row}: PARSE_OK - Currency: ${currency}, Quantity: ${quantity}, Zip: ${expectedZipFile}, Telegram_P_sig: ${sigRaw || '(blank)'}, sigOk=${sigOk}`);
            successCount++;
          } catch (error) {
            errorCount++;
            results.push(`Row ${row}: ERROR - ${error.message}`);
          }
        }
      } catch (error) {
        errorCount++;
        results.push(`Row ${row}: ERROR - ${error.message}`);
        Logger.log(`Error processing row ${row}: ${error.message}`);
      }
    }
    
    const summary = `
Test Results for Rows ${startRow} to ${endRow}:
- Total rows checked: ${endRow - startRow + 1}
- Batch QR requests found: ${processedCount}
- Successful: ${successCount}
- Errors: ${errorCount}

Detailed Results:
${results.join('\n')}
    `.trim();
    
    Logger.log(summary);
    return summary;
    
  } catch (error) {
    Logger.log(`Error in testProcessMultipleRows: ${error.message}`);
    return `Error: ${error.message}`;
  }
}

// Function to test the complete workflow for a specific message
function testCompleteWorkflow(messageId) {
  try {
    Logger.log(`=== Testing Complete Workflow for Message ID ${messageId} ===`);
    
    // First, find the message in the QR Code Generation tab
    const sheet = SpreadsheetApp.openByUrl(QR_GEN_TELEGRAM_MAIN_WORKBOOK_URL);
    const qrCodeGenerationTab = sheet.getSheetByName(qrCodeGenerationTabName);
    
    if (!qrCodeGenerationTab) {
      return 'Error: QR Code Generation tab not found';
    }
    
    const lastRow = qrCodeGenerationTab.getLastRow();
    if (lastRow < 2) {
      return 'Error: No data found in QR Code Generation tab';
    }
    
    // Find the row with the matching message ID
    const messageIdColumn = qrCodeGenerationTab.getRange(2, 4, lastRow, 1).getValues(); // Column D
    let rowNumber = -1;
    
    for (let i = 0; i < messageIdColumn.length; i++) {
      if (normalizeQrGenMessageId_(messageIdColumn[i][0]) === normalizeQrGenMessageId_(messageId)) {
        rowNumber = i + 2;
        break;
      }
    }
    
    if (rowNumber === -1) {
      return `Message ID ${messageId} not found in QR Code Generation tab`;
    }
    
    // Get the current row data
    const rowData = qrCodeGenerationTab.getRange(rowNumber, 1, 1, 15).getValues()[0];
    
    Logger.log('Current row data: ' + JSON.stringify(rowData));
    
    const zipHint = extractBatchZipBasenameFromUrl_(rowData[9] || rowData[10] || '');
    if (zipHint && applyQrGenerationGithubProcessed_(messageId, zipHint)) {
      return `Successfully synced GitHub for message ID ${messageId}: L=PROCESSED, J=raw zip URL, M=download location, N=commit URL.`;
    }
    const statusUpdated = updateQRCodeGenerationStatus(
      messageId,
      'PROCESSED',
      'Test completion (no matching commit on qr_codes main for zip in J/K yet).'
    );
    
    if (statusUpdated) {
      return `Successfully tested workflow for message ID ${messageId}. Status updated to PROCESSED (GitHub commit not linked).`;
    } else {
      return `Failed to update status for message ID ${messageId}`;
    }
    
  } catch (error) {
    Logger.log(`Error in testCompleteWorkflow: ${error.message}`);
    return `Error: ${error.message}`;
  }
}

// ===== Test Runner Functions =====

// Main test runner function - run this to test everything
function runTests() {
  Logger.log("🚀 Starting comprehensive QR Code Generation tests...");
  Logger.log("==================================================");
  
  try {
    // Test 1: Configuration check
    Logger.log("\n📋 Test 1: Checking Required Configuration");
    const configResult = checkRequiredConfiguration();
    Logger.log(`Configuration Status: ${JSON.stringify(configResult)}`);
    
    if (!configResult.allConfigured) {
      Logger.log("❌ Configuration incomplete - some tests may fail");
    } else {
      Logger.log("✅ Configuration complete - all tests should work");
    }
    
    // Test 2: Test specific row (6479)
    Logger.log("\n🔍 Test 2: Testing Row 6479");
    const rowResult = testProcessSpecificRow(6479);
    Logger.log(`Row 6479 Result: ${rowResult}`);
    
    // Test 3: Test Telegram token specifically
    Logger.log("\n📱 Test 3: Testing Telegram Token");
    const telegramResult = testTelegramToken();
    Logger.log(`Telegram Token Result: ${telegramResult}`);
    
    // Test 4: Test GitHub token specifically
    Logger.log("\n🔑 Test 4: Testing GitHub Token");
    const githubResult = testGitHubToken();
    Logger.log(`GitHub Token Result: ${githubResult}`);
    
    // Test 5: Test a range of rows (optional - comment out if you want to skip)
    // Logger.log("\n📊 Test 5: Testing Row Range (100-200)");
    // const rangeResult = testProcessMultipleRows(100, 200);
    // Logger.log(`Row Range Result: ${rangeResult}`);
    
    Logger.log("\n==================================================");
    Logger.log("🎉 All tests completed! Check logs above for results.");
    
    return {
      success: true,
      message: "All tests completed successfully. Check logs for detailed results.",
      config: configResult,
      rowTest: rowResult,
      telegramTest: telegramResult,
      githubTest: githubResult
    };
    
  } catch (error) {
    Logger.log(`❌ Error running tests: ${error.message}`);
    return {
      success: false,
      message: `Error running tests: ${error.message}`,
      error: error.message
    };
  }
}

// Quick test function for just the essential checks
function runQuickTests() {
  Logger.log("⚡ Running quick essential tests...");
  
  try {
    // Check configuration
    const configResult = checkRequiredConfiguration();
    Logger.log(`Configuration: ${configResult.allConfigured ? '✅ OK' : '❌ FAILED'}`);
    
    // Test Telegram token
    const telegramResult = testTelegramToken();
    Logger.log(`Telegram Token: ${telegramResult}`);
    
    // Test GitHub token
    const githubResult = testGitHubToken();
    Logger.log(`GitHub Token: ${githubResult}`);
    
    // Test one specific row
    const rowResult = testProcessSpecificRow(6479);
    Logger.log(`Row 6479: ${rowResult}`);
    
    return {
      success: true,
      config: configResult.allConfigured,
      github: githubResult,
      row: rowResult
    };
    
  } catch (error) {
    Logger.log(`❌ Quick test error: ${error.message}`);
    return {
      success: false,
      error: error.message
    };
  }
}

// Test function for a specific row range
function testRowRange(startRow = 100, endRow = 200) {
  Logger.log(`🔍 Testing rows ${startRow} to ${endRow}...`);
  
  try {
    const result = testProcessMultipleRows(startRow, endRow);
    Logger.log(`Range test result: ${result}`);
    return result;
    
  } catch (error) {
    Logger.log(`❌ Range test error: ${error.message}`);
    return `Error: ${error.message}`;
  }
}

// Function to find existing QR Code Generation row
function findExistingQRCodeGenerationRow(messageId) {
  try {
    const sheet = SpreadsheetApp.openByUrl(QR_GEN_TELEGRAM_MAIN_WORKBOOK_URL);
    const qrCodeGenerationTab = sheet.getSheetByName(qrCodeGenerationTabName);
    
    if (!qrCodeGenerationTab) {
      Logger.log("QR Code Generation tab not found");
      return null;
    }

    const lastRow = qrCodeGenerationTab.getLastRow();
    if (lastRow < 2) {
      return null; // No data rows
    }

    const dataRange = qrCodeGenerationTab.getRange(2, 4, lastRow, 1); // Column D (Message ID)
    const messageIds = dataRange.getValues().flat();

    for (let i = 0; i < messageIds.length; i++) {
      if (normalizeQrGenMessageId_(messageIds[i]) === normalizeQrGenMessageId_(messageId)) {
        return i + 2; // Return the actual row number
      }
    }

    return null; // Message ID not found
  } catch (error) {
    Logger.log(`Error checking for existing QR Code Generation row: ${error.message}`);
    return null;
  }
}

/**
 * Web app entry for standalone deployments (script project is only this file).
 * Multi-file deployments that also define doGet should rely on web_app.gs / qr_code_generator.gs for ?action= routing.
 * Edgar / Sidekiq: GET ?action=processQRCodeGenerationTelegramLogs (same pattern as WebhookTriggerWorker for other ledgers).
 */
function doGet(e) {
  try {
    const action = e && e.parameter && e.parameter.action != null ? String(e.parameter.action).trim() : '';
    
    if (action === 'processQRCodeGenerationTelegramLogs') {
      processQRCodeGenerationTelegramLogs();
      return ContentService.createTextOutput(
        JSON.stringify({ status: 'success', message: 'processQRCodeGenerationTelegramLogs executed' })
      ).setMimeType(ContentService.MimeType.JSON);
    }
    
    if (action === 'registerSingleQRCode') {
      return handleRegisterSingleQRCode(e.parameter);
    }

    if (action === 'processCurrencyDefinitionsFromTelegramChatLogs') {
      processCurrencyDefinitionsFromTelegramChatLogs();
      return ContentService.createTextOutput(
        JSON.stringify({ status: 'success', message: 'processCurrencyDefinitionsFromTelegramChatLogs executed' })
      ).setMimeType(ContentService.MimeType.JSON);
    }
    
    return ContentService.createTextOutput(
      JSON.stringify({
        status: 'error',
        message: 'Unknown or missing action. Use ?action=processQRCodeGenerationTelegramLogs, ?action=registerSingleQRCode or ?action=processCurrencyDefinitionsFromTelegramChatLogs'
      })
    ).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(
      JSON.stringify({ status: 'error', message: err && err.message ? err.message : String(err) })
    ).setMimeType(ContentService.MimeType.JSON);
  }
}

// ===== Single QR Code Registration (merged from register_single_qr_code.gs) =====

function handleRegisterSingleQRCode(params) {
  var qrCode = params.qr_code ? String(params.qr_code).trim() : '';
  if (!qrCode) {
    return jsonResponse_({ status: 'error', message: 'Missing required parameter: qr_code' }, 400);
  }
  
  var landingPage = params.landing_page ? String(params.landing_page).trim() : '';
  if (!landingPage) {
    return jsonResponse_({ status: 'error', message: 'Missing required parameter: landing_page' }, 400);
  }
  
  var farmName = params.farm_name ? String(params.farm_name).trim() : '';
  if (!farmName) {
    return jsonResponse_({ status: 'error', message: 'Missing required parameter: farm_name' }, 400);
  }
  
  var state = params.state ? String(params.state).trim() : '';
  var country = params.country ? String(params.country).trim() : '';
  var year = params.year ? String(params.year).trim() : '';
  var currency = params.currency ? String(params.currency).trim() : '';
  var manager = params.manager ? String(params.manager).trim() : '';
  var creationDate = params.creation_date ? String(params.creation_date).trim() : '';
  var ledgerParam = params.ledger ? String(params.ledger).trim() : '';
  
  var status = params.status ? String(params.status).trim().toUpperCase() : 'SAMPLE';
  if (REGISTER_QR_VALID_STATUSES.indexOf(status) === -1) {
    return jsonResponse_({ 
      status: 'error', 
      message: 'Invalid status: ' + status + '. Valid values: ' + REGISTER_QR_VALID_STATUSES.join(', ') 
    }, 400);
  }
  
  var spreadsheet = SpreadsheetApp.openByUrl(AGROVERSE_QR_SPREADSHEET_URL);
  var sheet = spreadsheet.getSheetByName(REGISTER_QR_SHEET_NAME);
  if (!sheet) {
    return jsonResponse_({ status: 'error', message: 'Sheet not found: ' + REGISTER_QR_SHEET_NAME }, 500);
  }
  
  var lastRow = sheet.getLastRow();
  if (lastRow >= 2) {
    var existingCodes = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (var i = 0; i < existingCodes.length; i++) {
      var existing = existingCodes[i][0] ? String(existingCodes[i][0]).trim() : '';
      if (existing === qrCode) {
        return jsonResponse_({ 
          status: 'error', 
          message: 'QR code already exists: ' + qrCode,
          qr_code: qrCode,
          existing_row: i + 2
        }, 409);
      }
    }
  }
  
  var today = creationDate || Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyyMMdd');
  var qrCodeLocation = 'https://github.com/TrueSightDAO/tokenomics/tree/main/python_scripts/agroverse_qr_code_generator/package_qr_codes/compiled_' + 
    sanitizeFilename_(farmName) + '_' + qrCode + '.png';
  
  // Ledger (col C) must never be a copy of the landing page. Resolve it from the
  // request, else from the Currencies row, and validate against Shipment Ledger
  // Listing col L. See AGROVERSE_QR_LEDGER_COLUMN.md.
  var validLedgerListing = buildValidLedgerListing_(spreadsheet);
  var validLedgerIds = validLedgerListing === null ? null : buildLedgerIdSet_(validLedgerListing);
  var resolvedLedger = ledgerParam;
  if (!resolvedLedger && currency) {
    var currencyRow = findCurrencyInAgroverse(spreadsheet.getSheetByName('Currencies'), currency);
    if (currencyRow) resolvedLedger = currencyRow.ledger;
  }
  var ledgerProblem = validateLedgerUrl_(resolvedLedger, validLedgerIds, validLedgerListing);
  if (ledgerProblem) {
    return jsonResponse_({
      status: 'error',
      message: 'Invalid ledger - ' + ledgerProblem +
               '. Pass a ledger URL that appears in ' + SHIPMENT_LEDGER_LISTING_TAB_ + ' col L.'
    }, 400);
  }
  // Guarantee col C equals col L exactly (KAN-208).
  resolvedLedger = canonicalLedgerUrlFromListing_(resolvedLedger, validLedgerListing) ||
                   canonicalLedgerUrl_(resolvedLedger);

  var newRow = [
    qrCode,
    landingPage,
    resolvedLedger,
    status,
    farmName,
    state,
    country,
    year,
    currency,
    today,
    qrCodeLocation,
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '25',
    manager,
    ''
  ];
  
  var insertRow = sheet.getLastRow() + 1;
  sheet.getRange(insertRow, 1, 1, newRow.length).setValues([newRow]);
  SpreadsheetApp.flush();
  
  var webhookResult = triggerSingleQRGitHubWebhook_(qrCode, farmName, status, manager);
  
  Logger.log('Registered QR code: ' + qrCode + ' at row ' + insertRow + 
             ' (webhook: ' + (webhookResult.success ? 'OK' : 'FAILED: ' + webhookResult.message) + ')');
  
  return jsonResponse_({ 
    status: 'success', 
    message: 'QR code registered successfully',
    qr_code: qrCode,
    row: insertRow,
    webhook_triggered: webhookResult.success,
    webhook_message: webhookResult.message
  }, 200);
}

function triggerSingleQRGitHubWebhook_(qrCode, farmName, status, manager) {
  try {
    var githubToken = getGitHubToken();
    if (!githubToken) {
      return { success: false, message: 'GitHub token not configured' };
    }
    
    var payload = {
      event_type: 'qr-code-single-generation',
      client_payload: {
        qr_code: qrCode,
        farm_name: farmName || '',
        status: status || 'SAMPLE',
        manager: manager || '',
        timestamp: new Date().toISOString()
      }
    };
    
    var url = 'https://api.github.com/repos/' + GITHUB_REPO + '/dispatches';
    var options = {
      method: 'post',
      headers: {
        'Authorization': 'token ' + githubToken,
        'Accept': 'application/vnd.github.v3+json',
        'Content-Type': 'application/json',
        'User-Agent': 'GoogleAppsScript-SingleQRGenerator'
      },
      payload: JSON.stringify(payload),
      muteHttpExceptions: true
    };
    
    var response = UrlFetchApp.fetch(url, options);
    var responseCode = response.getResponseCode();
    
    if (responseCode === 204) {
      return { success: true, message: 'GitHub webhook triggered for QR: ' + qrCode };
    } else {
      return { success: false, message: 'HTTP ' + responseCode + ': ' + response.getContentText().substring(0, 200) };
    }
    
  } catch (err) {
    return { success: false, message: err && err.message ? err.message : String(err) };
  }
}

function sanitizeFilename_(s) {
  return String(s).replace(/[^A-Za-z0-9._-]/g, '_');
}

function jsonResponse_(data, statusCode) {
  var output = ContentService.createTextOutput(JSON.stringify(data));
  output.setMimeType(ContentService.MimeType.JSON);
  return output;
}
