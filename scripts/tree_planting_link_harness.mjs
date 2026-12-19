// Behavioral harness for process_tree_planting_link.js (PR5, plan 1.3/1.4).
// Stubs the Apps Script globals so the link handler's real leg logic runs under node.
// Usage: node scripts/tree_planting_link_harness.mjs <path-to-link-handler.js>
import fs from 'fs';
const src = fs.readFileSync(process.argv[2], 'utf8');

// ---- minimal GAS stubs -----------------------------------------------------
let mainSheets = {}, managedSheets = {}, sourceSheets = {};
const MAIN_URL = 'https://docs.google.com/spreadsheets/d/1GE7PUq-UT6x2rBN-Q2ksogbWpgyuh2SaxJyG_uEK6PU/edit';
const MANAGED_URL = 'https://docs.google.com/spreadsheets/d/MANAGED_LEDGER_XYZ/edit';
const SOURCE_URL = 'https://docs.google.com/spreadsheets/d/1qbZZhf-_7xzmDTriaJVWj6OZshyQsFkdsAV8-pyzASQ/edit?gid=0#gid=0';

function makeSheet(name, grid) {
  let g = grid ? grid.map(r => r.slice()) : [];
  return {
    getName(){ return name; },
    getLastRow(){ return g.length; },
    getLastColumn(){ return g.reduce((m,r)=>Math.max(m,r.length),0); },
    getDataRange(){ return { getValues(){ return g.map(r=>r.slice()); } }; },
    getRange(r,c,nr,nc){
      if (nr === undefined) nr = 1;
      if (nc === undefined) nc = 1;
      return {
        getValues(){ const out=[]; for(let i=0;i<nr;i++){ const rr=g[r-1+i]||[]; out.push(rr.slice(c-1,c-1+nc)); } return out; },
        getValue(){ const rr=g[r-1]||[]; return rr[c-1]===undefined?'':rr[c-1]; },
        setValue(v){ const ri=r-1; g[ri]=g[ri]||[]; g[ri][c-1]=v; },
        setValues(v){ for(let i=0;i<v.length;i++){ const ri=r-1+i; g[ri]=g[ri]||[]; for(let j=0;j<v[i].length;j++) g[ri][c-1+j]=v[i][j]; } }
      };
    },
    appendRow(a){ g.push(a.slice()); },
    insertSheet(){ return this; }
  };
}

globalThis.SpreadsheetApp = {
  openByUrl(url){
    const u = String(url||'');
    if (u.indexOf('1GE7PUq-UT6x2rBN') >= 0) {
      return { getSheetByName(n){ return mainSheets[n] || null; } };
    }
    if (u.indexOf('MANAGED_LEDGER_XYZ') >= 0) {
      return { getSheetByName(n){ return managedSheets[n] || null; } };
    }
    if (u.indexOf('1qbZZhf-_7xzmDTriaJVWj6OZshyQsFkdsAV8-pyzASQ') >= 0) {
      return { getSheetByName(n){ return sourceSheets[n] || null; } };
    }
    throw new Error('unexpected spreadsheet url: ' + u);
  },
  openById(id){ return this.openByUrl(id); }
};
globalThis.Logger = { log(){} };
globalThis.Sheet = {};
// ---------------------------------------------------------------------------

// The link handler reuses process_qr_code_updates.js's SOURCE_SHEET_URL (shared GAS scope); expose it.
globalThis.SOURCE_SHEET_URL = SOURCE_URL;
// DESTINATION_SHEET_URL is a project-level global defined in process_qr_code_updates.js,
// which this harness does not load. Without it every lookup calls openByUrl(undefined),
// throws, and is swallowed by the helper's try/catch — silently returning false.
// That is why the governor/sentinel/signature lookups were never actually exercised.
globalThis.DESTINATION_SHEET_URL = MAIN_URL;
// UrlFetchApp stub for the plot-media fetch (PR6) - overridden per-test via setMediaJson/.
let __mediaResp = { code: 200, text: JSON.stringify({ plots: {} }) };
globalThis.UrlFetchApp = { fetch(){ return { getResponseCode(){ return __mediaResp.code; }, getContentText(){ return __mediaResp.text; } }; } };

// eval source + export in the SAME indirect eval, so the source's top-level consts are in scope
const EXPORTS = ['tplComputeLegs_','tplResolveSource_','tplWriteLegs_','appendTreePlantingLedgerFulfillment_','tplNormalizeAmount_','tplResolveTreeCharge_','TPL_TREE_CHARGE_COL','TPL_CURRENCIES_TAB',
  'TPL_MAIN_DAO_LEDGER_URL','TPL_MAIN_DAO_OFFCHAIN_TAB','TPL_TRANSACTIONS_TAB','TPL_POOL_LITERAL',
  'TPL_CUSTOMER_LIABILITY_LITERAL','TPL_TRANSFER_CURRENCY','TPL_MAIN_LEDGER_LEDGER_URLS',
  'tplResolvePlotFarmer_','tplPickPlotImage_','tplResolvePlotImage_','tplIsPlotStatusInvalid_',
  'TPL_PLOTS_TAB','TPL_PLOTS_FARMER_COL','TPL_LINKED_PLOT_ID_COL',
  'tplResolveSunmintRowIndex_','TPL_SUNMINT_TXID_COL','resolveManagedLedgerSpreadsheetUrl_','tplNormalizeLedgerUrl_','TPL_SHIPMENT_LEDGER_LISTING_TAB','TPL_SUNMINT_MESSAGE_ID_COL','TPL_SUNMINT_STATUS_COL',
  'isGovernorByName_','isSentinelByName_','isAuthorizedOperator_','TPL_GOVERNORS_TAB',
  'tplFarmerForSunmintRow_','tplIsCfrSunmintRow_','TPL_CFR_PROGRAM_ACCOUNT'];
(0, eval)(src + "\n;Object.assign(globalThis, {" + EXPORTS.join(',') + "});");

const tplComputeLegs_ = globalThis.tplComputeLegs_;
const tplResolveSource_ = globalThis.tplResolveSource_;
const tplWriteLegs_ = globalThis.tplWriteLegs_;
const appendTreePlantingLedgerFulfillment_ = globalThis.appendTreePlantingLedgerFulfillment_;
const TPL_POOL_LITERAL = globalThis.TPL_POOL_LITERAL;
const TPL_CUSTOMER_LIABILITY_LITERAL = globalThis.TPL_CUSTOMER_LIABILITY_LITERAL;
const tplResolvePlotFarmer_ = globalThis.tplResolvePlotFarmer_;
const tplPickPlotImage_ = globalThis.tplPickPlotImage_;
const tplResolvePlotImage_ = globalThis.tplResolvePlotImage_;
const tplIsPlotStatusInvalid_ = globalThis.tplIsPlotStatusInvalid_;
const TPL_PLOTS_FARMER_COL = globalThis.TPL_PLOTS_FARMER_COL;
const TPL_LINKED_PLOT_ID_COL = globalThis.TPL_LINKED_PLOT_ID_COL;
const tplResolveSunmintRowIndex_ = globalThis.tplResolveSunmintRowIndex_;
const isGovernorByName_ = globalThis.isGovernorByName_;
const isSentinelByName_ = globalThis.isSentinelByName_;
const isAuthorizedOperator_ = globalThis.isAuthorizedOperator_;
const TPL_GOVERNORS_TAB = globalThis.TPL_GOVERNORS_TAB;
const TPL_SUNMINT_TXID_COL = globalThis.TPL_SUNMINT_TXID_COL;
const TPL_SUNMINT_MESSAGE_ID_COL = globalThis.TPL_SUNMINT_MESSAGE_ID_COL;
const TPL_SUNMINT_STATUS_COL = globalThis.TPL_SUNMINT_STATUS_COL;
const tplNormalizeAmount_ = globalThis.tplNormalizeAmount_;
const tplResolveTreeCharge_ = globalThis.tplResolveTreeCharge_;
const TPL_TREE_CHARGE_COL = globalThis.TPL_TREE_CHARGE_COL;
let TREE_CHARGE = 1.5;

let pass=0, fail=0;
function t(name, fn){ try{ fn(); pass++; console.log('  ok  '+name); }catch(e){ fail++; console.log('FAIL  '+name+'\n      '+e.message); } }
function eq(a,b,m){ if(a!==b) throw new Error((m||'')+' expected '+JSON.stringify(b)+' got '+JSON.stringify(a)); }

function reset(){ mainSheets={}; managedSheets={}; sourceSheets={}; __mediaResp={ code:200, text: JSON.stringify({ plots:{} }) }; }
function setSource(n,g){ sourceSheets[n]=makeSheet(n,g); }
function setMedia(m){ __mediaResp={ code:200, text: JSON.stringify(m) }; }
function setMediaCode(c){ __mediaResp={ code:c, text:'{}' }; }
function plotsGrid(){ return [['Plot ID','Farm ID','Plot Name','Hectares','Status','Boundary Authority','Plot Type','Owner','Region','Verified At','Media','Notes','Coordinates','Latitude','Longitude','Invalidated By','','Invalidated At','Invalidated Reason','Contributor Name']]; }
function setMain(n,g){ mainSheets[n]=makeSheet(n,g); }
function setManaged(n,g){ managedSheets[n]=makeSheet(n,g); }
function mainRows(){ return mainSheets['offchain transactions'] ? mainSheets['offchain transactions'].getDataRange().getValues() : []; }
function managedRows(){ return managedSheets['Transactions'] ? managedSheets['Transactions'].getDataRange().getValues() : []; }
function currenciesGrid(charge){
  return [['Currencies','Price in USD','a','b','c','d','e','f','g','h','i','j','k','l','m','n','o','p','q','r','s','t','u'],
          [TPL_CUSTOMER_LIABILITY_LITERAL, 1.5, '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', charge]];
}
function poolGrid(farmer, amt){ return [['Date','Desc','Fund Handler','Amount','Currency'],
  ['', '', farmer, amt, TPL_POOL_LITERAL]]; }

console.log('== tplComputeLegs_ (pure) ==');
t('committed / managed: 3 legs (liability + PR5.3b cash transfer), category Liability', () => {
  const legs = tplComputeLegs_({ customerContributor:'Gov', farmerContributor:'F1', source:'committed', amount:1.5, qrRoutesToMain:false });
  eq(legs.length, 3, 'legs');
  eq(legs[0].target, 'qr'); eq(legs[0].amount, -1);
  eq(legs[0].literal, TPL_CUSTOMER_LIABILITY_LITERAL); eq(legs[0].category, 'Liability');
  const cash = legs.filter(l=>l.kind==='cash');
  eq(cash.length, 2, 'cash legs (Q1: cash moves QR->main at link)');
  eq(cash[0].target,'qr'); eq(cash[0].amount,-1.5);
  eq(cash[1].target,'main'); eq(cash[1].amount,1.5);
});
t('committed / main: 1 leg, category blank (7-col Is Revenue N)', () => {
  const legs = tplComputeLegs_({ customerContributor:'Gov', farmerContributor:'F1', source:'committed', amount:0.01, qrRoutesToMain:true });
  eq(legs.length, 1); eq(legs[0].target, 'main'); eq(legs[0].category, '');
});
t('pool / same-ledger-as-main: 2 legs, NO transfer', () => {
  const legs = tplComputeLegs_({ customerContributor:'Gov', farmerContributor:'F1', source:'pool', amount:5, qrRoutesToMain:true });
  eq(legs.length, 2); eq(legs[0].target,'main'); eq(legs[1].target,'main');
  eq(legs[1].literal, TPL_POOL_LITERAL); eq(legs[1].amount, -1);
  eq(legs.filter(l=>l.kind==='cash').length, 0, 'no cash leg');
});
t('pool / cross-ledger: 4 legs incl. reimbursement transfer', () => {
  const legs = tplComputeLegs_({ customerContributor:'Gov', farmerContributor:'F1', source:'pool', amount:1.5, qrRoutesToMain:false });
  eq(legs.length, 4);
  const cash = legs.filter(l=>l.kind==='cash');
  eq(cash.length, 2);
  eq(cash[0].target,'qr'); eq(cash[0].amount,-1.5); eq(cash[0].literal, globalThis.TPL_TRANSFER_CURRENCY);
  eq(cash[1].target,'main'); eq(cash[1].amount,1.5);
});
t('PR5.3b: cross-ledger unbookable amount -> [] (fail CLOSED, nothing booked)', () => {
  eq(tplComputeLegs_({ customerContributor:'Gov', farmerContributor:'F1', source:'pool', amount:'', qrRoutesToMain:false }).length, 0);
  eq(tplComputeLegs_({ customerContributor:'Gov', farmerContributor:'F1', source:'committed', amount:'N/A', qrRoutesToMain:false }).length, 0);
});
t('PR5.3b: null amount = no transfer intended (plot path), inventory legs still book', () => {
  const legs = tplComputeLegs_({ customerContributor:'Gov', farmerContributor:'F1', source:'pool', amount:null, qrRoutesToMain:false });
  eq(legs.length, 2, 'liability + pool, no cash');
  eq(legs.filter(l=>l.kind==='cash').length, 0);
});
t('PR5.3a: normalizer parses currency-suffixed strings', () => {
  eq(tplNormalizeAmount_('1.5 BRL'), 1.5);
  eq(tplNormalizeAmount_('1 USD'), 1);
  eq(tplNormalizeAmount_('1,234.50'), 1234.5);
  eq(tplNormalizeAmount_(2.25), 2.25);
  eq(isNaN(tplNormalizeAmount_('N/A')), true);
  eq(isNaN(tplNormalizeAmount_('')), true);
  eq(isNaN(tplNormalizeAmount_('   ')), true);
});
t('PR5.3a: tree charge resolved from Currencies col U (case-insensitive)', () => {
  reset(); setMain('Currencies', currenciesGrid(1.5));
  eq(tplResolveTreeCharge_('Cacao Tree To Be Planted'), 1.5);
  eq(tplResolveTreeCharge_('cacao tree to be planted'), 1.5);
  reset(); setMain('Currencies', currenciesGrid('2 BRL'));
  eq(tplResolveTreeCharge_('Cacao Tree To Be Planted'), 2);
});
t('PR5.3a: tree charge fails closed on missing tab / blank cell / unknown literal', () => {
  reset(); eq(isNaN(tplResolveTreeCharge_('Cacao Tree To Be Planted')), true);
  reset(); setMain('Currencies', currenciesGrid('')); eq(isNaN(tplResolveTreeCharge_('Cacao Tree To Be Planted')), true);
  reset(); setMain('Currencies', currenciesGrid(1.5)); eq(isNaN(tplResolveTreeCharge_('Other')), true);
});
t('PR5.3a: Currencies tree charge is column U (index 20)', () => { eq(TPL_TREE_CHARGE_COL, 20); });
t('missing contributors -> [] (fail closed)', () => {
  eq(tplComputeLegs_({ customerContributor:'', farmerContributor:'F1', source:'pool', amount:1, qrRoutesToMain:false }).length, 0);
  eq(tplComputeLegs_({ customerContributor:'Gov', farmerContributor:'', source:'pool', amount:1, qrRoutesToMain:false }).length, 0);
});

console.log('== tplResolveSource_ ==');
t('open pool unit (>=1) -> pool', () => {
  reset(); setMain('offchain transactions', poolGrid('F1', 1));
  eq(tplResolveSource_('F1'), 'pool');
});
t('zero balance -> committed', () => {
  reset(); setMain('offchain transactions', poolGrid('F1', 0));
  eq(tplResolveSource_('F1'), 'committed');
});
t('unknown farmer -> committed', () => {
  reset(); setMain('offchain transactions', poolGrid('F1', 3));
  eq(tplResolveSource_('Other'), 'committed');
});
t('missing tab -> committed (never throws)', () => {
  reset();
  eq(tplResolveSource_('F1'), 'committed');
});

console.log('== tplWriteLegs_ ==');
t('partial: main tab missing -> written 0, error NO_MAIN_TAB', () => {
  reset();
  const legs = tplComputeLegs_({ customerContributor:'Gov', farmerContributor:'F1', source:'pool', amount:1, qrRoutesToMain:true });
  const res = tplWriteLegs_(legs, { description:'d', transactionsSpreadsheetUrl:MANAGED_URL });
  eq(res.written, 0); eq(res.error, 'NO_MAIN_TAB');
});

console.log('== appendTreePlantingLedgerFulfillment_ (end to end) ==');
t('pool cross-ledger: books 2 managed + 2 main rows, returns true', () => {
  reset();
  setMain('offchain transactions', poolGrid('F1', 1));
  setManaged('Transactions', [['Date','Desc','Contributor','Amount','Currency','Type']]);
  const ok = appendTreePlantingLedgerFulfillment_(MANAGED_URL, 'msg', 'Gov', 'https://truesight.me/sunmint/bec', 'F1', 1.5);
  eq(ok, true);
  const m = managedRows(), mn = mainRows();
  eq(m.length, 3, 'managed rows');   // header + customer leg + cash leg
  eq(mn.length, 4, 'main rows');     // header + setup pool row + pool leg + cash leg
  eq(m[1][4], TPL_CUSTOMER_LIABILITY_LITERAL); eq(m[1][3], -1);
  eq(m[2][4], globalThis.TPL_TRANSFER_CURRENCY); eq(m[2][3], -1.5);
  eq(mn[2][4], TPL_POOL_LITERAL); eq(mn[2][3], -1);   // the new pool-consumption leg
  eq(mn[3][3], 1.5);                                   // the new reimbursement cash leg
});
t('PR5.3b e2e: committed on a managed ledger books 3 legs (Q1)', () => {
  reset();
  setMain('offchain transactions', [['Date','Desc','Fund Handler','Amount','Currency','a','b']]);
  setManaged('Transactions', [['Date','Desc','Contributor','Amount','Currency','Type']]);
  const ok = appendTreePlantingLedgerFulfillment_(MANAGED_URL, 'msg', 'Gov', 'https://truesight.me/sunmint/bec', 'F1', 1.5);
  eq(ok, true);
  const m = managedRows(), mn = mainRows();
  eq(m.length, 3, 'managed rows');   // header + customer liability + cash-out
  eq(mn.length, 2, 'main rows');     // header + cash-in
  eq(mn[1][3], 1.5);
});
t('PR5.3b e2e: unbookable charge on a managed ledger books nothing, returns false', () => {
  reset();
  setMain('offchain transactions', [['Date','Desc','Fund Handler','Amount','Currency','a','b']]);
  setManaged('Transactions', [['Date','Desc','Contributor','Amount','Currency','Type']]);
  const ok = appendTreePlantingLedgerFulfillment_(MANAGED_URL, 'msg', 'Gov', 'https://truesight.me/sunmint/bec', 'F1', '');
  eq(ok, false);
  eq(managedRows().length, 1, 'no managed rows written');
  eq(mainRows().length, 1, 'no main rows written');
});
t('committed on a main-routed ledger: books 1 main row, returns true', () => {
  reset();
  setMain('offchain transactions', [['Date','Desc','Fund Handler','Amount','Currency','a','b']]);
  const ok = appendTreePlantingLedgerFulfillment_(MAIN_URL, 'msg', 'Gov', 'https://agroverse.shop/agl4', 'F1', 0.01);
  eq(ok, true);
  const mn = mainRows(); eq(mn.length, 2);
  eq(mn[1][2], 'SunMint Tree Planting Contract - agl4');
  eq(mn[1][4], TPL_CUSTOMER_LIABILITY_LITERAL); eq(mn[1][3], -1);
});
t('farmer name falls back to governor when SunMint col J is blank', () => {
  reset();
  setMain('offchain transactions', poolGrid('Gov', 1));
  setManaged('Transactions', [['Date','Desc','Contributor','Amount','Currency','Type']]);
  const ok = appendTreePlantingLedgerFulfillment_(MANAGED_URL, 'msg', 'Gov', 'https://truesight.me/sunmint/bec', '', 0.01);
  eq(ok, true);
  eq(managedRows()[1][4], TPL_CUSTOMER_LIABILITY_LITERAL);
});

console.log('== PR6 tplPickPlotImage_ ==');
t('image preferred over video', () => {
  const mj = { plots: { 'P1': { media: [ {kind:'video',url:'v',thumbnail:'t'}, {kind:'image',url:'img'} ] } } };
  eq(tplPickPlotImage_(mj,'P1'), 'img');
});
t('video thumbnail fallback when no stills', () => {
  const mj = { plots: { 'V-06-29': { media: [ {kind:'video',url:'v',thumbnail:'thumb.jpg'} ] } } };
  eq(tplPickPlotImage_(mj,'V-06-29'), 'thumb.jpg');
});
t('unknown plot -> empty', () => { eq(tplPickPlotImage_({plots:{}}, 'ZZ'), ''); });
t('no media -> empty', () => { eq(tplPickPlotImage_({plots:{'P1':{media:[]}}}, 'P1'), ''); });
t('malformed -> empty (never throws)', () => { eq(tplPickPlotImage_(null, 'P1'), ''); });

console.log('== PR6 tplResolvePlotFarmer_ ==');
t('registered farmer -> resolved', () => {
  reset();
  const g = plotsGrid(); g.push(['FC-P1','fazenda-clara-bahia','', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', 'Fernando Soller Gimenez']);
  setSource(TPL_PLOTS_TAB, g);
  const r = tplResolvePlotFarmer_('FC-P1');
  eq(r.farmer, 'Fernando Soller Gimenez'); eq(r.plotId, 'FC-P1');
});
t('blank farmer -> null (fail closed)', () => {
  reset();
  const g = plotsGrid(); g.push(['PL-002','fazenda-bom-sucesso']);
  setSource(TPL_PLOTS_TAB, g);
  eq(tplResolvePlotFarmer_('PL-002'), null);
});
t('unknown plot -> null', () => {
  reset(); setSource(TPL_PLOTS_TAB, plotsGrid());
  eq(tplResolvePlotFarmer_('NOPE'), null);
});
t('missing registry tab -> null (never throws)', () => {
  reset(); eq(tplResolvePlotFarmer_('FC-P1'), null);
});
t('empty plot id -> null', () => { eq(tplResolvePlotFarmer_(''), null); });

console.log('== PR6.2 tplIsPlotStatusInvalid_ ==');
t('PR6.2: status invalid detection is trimmed + case-insensitive', () => {
  eq(tplIsPlotStatusInvalid_('invalid'), true);
  eq(tplIsPlotStatusInvalid_('Invalid '), true);
  eq(tplIsPlotStatusInvalid_('INVALID'), true);
  eq(tplIsPlotStatusInvalid_(''), false);
  eq(tplIsPlotStatusInvalid_(null), false);
  eq(tplIsPlotStatusInvalid_('active'), false);
});
t('PR6.2: an invalidated plot is NOT linkable (fail closed)', () => {
  reset();
  const g = plotsGrid(); g.push(['FC-P1','fazenda-clara-bahia','','','invalid','','','','','','','','','','','','','','','Fernando Soller Gimenez']);
  setSource(TPL_PLOTS_TAB, g);
  eq(tplResolvePlotFarmer_('FC-P1'), null);
});
t('PR6.2: a non-invalidated plot with a farmer IS linkable', () => {
  reset();
  const g = plotsGrid(); g.push(['FC-P1','fazenda-clara-bahia','','','active','','','','','','','','','','','','','','','Fernando Soller Gimenez']);
  setSource(TPL_PLOTS_TAB, g);
  const r = tplResolvePlotFarmer_('FC-P1');
  eq(r && r.farmer, 'Fernando Soller Gimenez');
});

console.log('== PR6 tplResolvePlotImage_ ==');
t('fetch 200 -> picks image url', () => {
  setMedia({ plots: { 'FC-P1': { media: [ {kind:'image',url:'https://x/a.jpg'} ] } } });
  eq(tplResolvePlotImage_('FC-P1'), 'https://x/a.jpg');
});
t('fetch non-200 -> empty (fail closed)', () => {
  setMediaCode(500); eq(tplResolvePlotImage_('FC-P1'), '');
});

console.log('== PR6 constants ==');
t('Linked Plot ID is column AC (index 28)', () => { eq(TPL_LINKED_PLOT_ID_COL, 28); });
t('plot farmer is column T (index 19)', () => { eq(TPL_PLOTS_FARMER_COL, 19); });

console.log('== tplResolveSunmintRowIndex_ (txid-primary, msgId fallback; Gary, thread 35944) ==');
const SM_MAX = 22;
function smRow(o){
  const r = new Array(SM_MAX).fill('');
  r[0]  = o.a || '';
  r[3]  = o.msgId || '';
  r[12] = o.status || '';
  r[21] = o.txid || '';
  return r;
}
function smGrid(rows){ return [new Array(SM_MAX).fill('h')].concat(rows); }

t('txid-primary: resolves by col V even when col D differs (the col-D drift case)', () => {
  const g = smGrid([ smRow({ a:'U-1', msgId:'Edgar_..._081', status:'NEW', txid:'TX_A' }) ]);
  const r = tplResolveSunmintRowIndex_(g, { sunmintTxid:'TX_A', sunmintMessageId:'Edgar_..._082' });
  eq(r.rowIndex, 2); eq(r.reason, '');
});
t('txid not unique but ONE non-INVALID twin -> resolves to that live row (fail-closed tie-break)', () => {
  const g = smGrid([
    smRow({ msgId:'m1', status:'NEW',     txid:'TX_A' }),
    smRow({ msgId:'m2', status:'INVALID', txid:'TX_A' }),
  ]);
  eq(tplResolveSunmintRowIndex_(g, { sunmintTxid:'TX_A' }).rowIndex, 2);
});
t('txid ambiguous (TWO non-INVALID rows) -> -1 + reason (never guess)', () => {
  const g = smGrid([
    smRow({ msgId:'m1', status:'NEW', txid:'TX_A' }),
    smRow({ msgId:'m2', status:'NEW', txid:'TX_A' }),
  ]);
  const r = tplResolveSunmintRowIndex_(g, { sunmintTxid:'TX_A' });
  eq(r.rowIndex, -1); eq(/ambiguous/.test(r.reason), true);
});
t('lone INVALID txid hit resolves to its row; the downstream NEW-gate then rejects it', () => {
  const g = smGrid([ smRow({ msgId:'m1', status:'INVALID', txid:'TX_A' }) ]);
  eq(tplResolveSunmintRowIndex_(g, { sunmintTxid:'TX_A' }).rowIndex, 2);
});
t('legacy event (no txid) falls back to col D message id', () => {
  const g = smGrid([ smRow({ msgId:'Edgar_20260903083532_007', status:'NEW', txid:'TX_Z' }) ]);
  eq(tplResolveSunmintRowIndex_(g, { sunmintMessageId:'Edgar_20260903083532_007' }).rowIndex, 2);
});
t('txid present but unmatched falls through to a matching message id', () => {
  const g = smGrid([ smRow({ msgId:'m9', status:'NEW', txid:'TX_OTHER' }) ]);
  eq(tplResolveSunmintRowIndex_(g, { sunmintTxid:'TX_NOPE', sunmintMessageId:'m9' }).rowIndex, 2);
});
t('neither key matches -> -1 (rejected, not guessed)', () => {
  const g = smGrid([ smRow({ msgId:'m1', status:'NEW', txid:'TX_A' }) ]);
  eq(tplResolveSunmintRowIndex_(g, { sunmintTxid:'TX_X', sunmintMessageId:'mY' }).rowIndex, -1);
});
t('col V constant is 21 (column V)', () => { eq(TPL_SUNMINT_TXID_COL, 21); });

// ---- managed-ledger URL resolution (2026-11-30) -----------------------------
// Live rejects: every tree-planting link event died with
//   "Could not resolve managed ledger"
// because "Agroverse QR codes" stores the FULL landing page
// (…/shipments/agl13/index.html) while "Shipment Ledger Listing" column L stores
// a shorter form (…/agl13), and the resolver compared them with `===`.
// These two cases are the REAL live URL pairs.
function tplLedgerListing(rows) {
  const hdr = new Array(28).fill('');
  hdr[11] = 'Ledger URL';   // column L
  hdr[27] = 'Resolved URL'; // column AB
  const grid = [hdr];
  rows.forEach(function (r) {
    const row = new Array(28).fill('');
    row[11] = r[0];
    row[27] = r[1];
    grid.push(row);
  });
  setMain('Shipment Ledger Listing', grid);
}

t('REGRESSION: …/shipments/agl13/index.html resolves via …/agl13 (the /index.html suffix)', () => {
  reset();
  tplLedgerListing([['https://agroverse.shop/agl13', 'https://docs.google.com/spreadsheets/d/1w3D0y9iPMu7kR9SuS6WNmIAym6FGUql9']]);
  eq(resolveManagedLedgerSpreadsheetUrl_('https://agroverse.shop/shipments/agl13/index.html'),
     'https://docs.google.com/spreadsheets/d/1w3D0y9iPMu7kR9SuS6WNmIAym6FGUql9');
});

t('REGRESSION: …/shipments/agl4 resolves via …/agl4 (the /shipments segment)', () => {
  reset();
  tplLedgerListing([['https://agroverse.shop/agl4', 'https://docs.google.com/spreadsheets/d/1Uo5p3nzWsD6HIw98tCiNYSBmSjXeGkdm']]);
  eq(resolveManagedLedgerSpreadsheetUrl_('https://agroverse.shop/shipments/agl4'),
     'https://docs.google.com/spreadsheets/d/1Uo5p3nzWsD6HIw98tCiNYSBmSjXeGkdm');
});

t('resolver: trailing slash, ?query, #fragment and case are all tolerated', () => {
  reset();
  tplLedgerListing([['https://Agroverse.shop/agl13/', 'RESOLVED_ID']]);
  eq(resolveManagedLedgerSpreadsheetUrl_('https://agroverse.shop/shipments/AGL13/index.html?fbclid=1#top'), 'RESOLVED_ID');
});

t('resolver: a genuinely unknown ledger still returns empty (no guess)', () => {
  reset();
  tplLedgerListing([['https://agroverse.shop/agl13', 'RESOLVED_ID']]);
  eq(resolveManagedLedgerSpreadsheetUrl_('https://agroverse.shop/shipments/agl999/index.html'), '');
});

t('resolver: matched row with blank column AB returns empty, not a wrong URL', () => {
  reset();
  tplLedgerListing([['https://agroverse.shop/agl13', '']]);
  eq(resolveManagedLedgerSpreadsheetUrl_('https://agroverse.shop/shipments/agl13/index.html'), '');
});

t('resolver: agl4 does NOT accidentally match agl13 (no prefix bleed)', () => {
  reset();
  tplLedgerListing([['https://agroverse.shop/agl13', 'THIRTEEN']]);
  eq(resolveManagedLedgerSpreadsheetUrl_('https://agroverse.shop/shipments/agl4'), '');
});



// ---- sentinel authorization (webhook doPost gate parity, 2026-11-30) ----------
// Regression: doPost authorised via isGovernorByName_ only, so a SENTINEL submitting a
// [TREE PLANTING LINK EVENT] was rejected ("signer is not a governor") while the
// processor would have accepted it. Gate now uses isAuthorizedOperator_ (OR sentinel).

// Build the main-ledger fixture with the layout the helpers actually read:
//   "Governors"                       -> col A = governor name
//   "Contributors contact information"-> col A = name, col W (idx 22) = "Is Sentinel"
//   "Contributors Digital Signatures" -> col A = name, col E (idx 4)  = public signature
function setMainFixture({ governors = [], contributors = [], signatures = [] }) {
  reset();
  mainSheets['Governors'] = makeSheet('Governors', governors.map(n => [n]));
  mainSheets['Contributors contact information'] = makeSheet(
    'Contributors contact information',
    contributors.map(c => {
      const row = new Array(23).fill('');  // must reach index 22 (col W)
      row[0] = c.name;
      row[22] = c.sentinel === undefined ? '' : String(c.sentinel).toUpperCase();
      return row;
    })
  );
  // resolveContributorNameFromPublicSignature_ reads getRange(2,1,...), i.e. it skips a
  // HEADER row. Row 1 must therefore be a header, not data.
  mainSheets['Contributors Digital Signatures'] = makeSheet(
    'Contributors Digital Signatures',
    [['Contributor Name', 'Date', 'Notes', 'Algo', 'Public Signature']].concat(
      signatures.map(s => {
        const row = new Array(5).fill('');   // must reach index 4 (col E)
        row[0] = s.name;
        row[4] = s.signature;
        return row;
      })
    )
  );
}

t('sentinel with Is Sentinel=TRUE is recognised', () => {
  setMainFixture({ contributors: [{ name: 'Sophia Truesight', sentinel: true }] });
  eq(globalThis.isSentinelByName_('Sophia Truesight'), true);
});

t('contributor present but Is Sentinel=FALSE is NOT a sentinel', () => {
  setMainFixture({ contributors: [{ name: 'Gary Teh', sentinel: false }] });
  eq(globalThis.isSentinelByName_('Gary Teh'), false);
});

t('blank Is Sentinel cell is NOT a sentinel (no truthy-default)', () => {
  setMainFixture({ contributors: [{ name: 'Nobody Special', sentinel: undefined }] });
  eq(globalThis.isSentinelByName_('Nobody Special'), false);
});

t('unknown name is NOT a sentinel', () => {
  setMainFixture({ contributors: [{ name: 'Sophia Truesight', sentinel: true }] });
  eq(globalThis.isSentinelByName_('Impostor'), false);
});

t('THE FIX: a sentinel who is NOT a governor is an authorized operator', () => {
  setMainFixture({
    governors: ['Gary Teh'],
    contributors: [{ name: 'Sophia Truesight', sentinel: true }],
  });
  eq(globalThis.isGovernorByName_('Sophia Truesight'), false, 'sentinel must not be a governor');
  eq(globalThis.isAuthorizedOperator_('Sophia Truesight'), true, 'but sentinel IS authorized');
});

t('a governor is an authorized operator', () => {
  setMainFixture({ governors: ['Gary Teh'], contributors: [] });
  eq(globalThis.isAuthorizedOperator_('Gary Teh'), true);
});

t('a plain contributor is NOT an authorized operator', () => {
  setMainFixture({
    governors: ['Gary Teh'],
    contributors: [{ name: 'Random Person', sentinel: false }],
  });
  eq(globalThis.isAuthorizedOperator_('Random Person'), false);
});

t('sentinel lookup tolerates case and surrounding whitespace', () => {
  setMainFixture({ contributors: [{ name: 'Sophia Truesight', sentinel: true }] });
  eq(globalThis.isSentinelByName_('  sophia truesight  '), true);
});

t('signature resolves to its contributor name', () => {
  setMainFixture({ signatures: [{ name: 'Sophia Truesight', signature: '-----BEGIN PUBLIC KEY-----AAA' }] });
  eq(
    globalThis.resolveContributorNameFromPublicSignature_('-----BEGIN PUBLIC KEY-----AAA'),
    'Sophia Truesight'
  );
});

t('a signature carrying surrounding whitespace still resolves', () => {
  // Signatures get pasted into Telegram messages and carry trailing newlines.
  setMainFixture({ signatures: [{ name: 'Sophia Truesight', signature: 'SIG-AAA' }] });
  eq(
    globalThis.resolveContributorNameFromPublicSignature_('  SIG-AAA\n'),
    'Sophia Truesight'
  );
});

t('duplicate signature resolves to the FIRST match (no ambiguity detection)', () => {
  // Observed behaviour, pinned deliberately: resolution is first-match-wins. There is
  // no ambiguity guard, so a duplicated public key silently authorizes as whichever
  // contributor appears first. Not exercised in practice (keys are unique) but the
  // behaviour is now recorded rather than assumed.
  setMainFixture({
    signatures: [
      { name: 'Sophia Truesight', signature: 'DUP-SIG' },
      { name: 'Someone Else', signature: 'DUP-SIG' },
    ],
  });
  eq(globalThis.resolveContributorNameFromPublicSignature_('DUP-SIG'), 'Sophia Truesight');
});

t('SOURCE: webhook gate authorizes via isAuthorizedOperator_, not isGovernorByName_', () => {
  // Guards against the exact regression: the doPost gate must not narrow back to
  // governor-only. Checked at source level because doPost is not harness-exported.
  const src = fs.readFileSync(process.argv[2], 'utf8');
  const start = src.indexOf('function doPost');
  eq(start > -1, true, 'doPost must exist');
  const body = src.slice(start, start + 6000);
  eq(body.indexOf('isAuthorizedOperator_(contributorName)') > -1, true,
    'doPost gate must call isAuthorizedOperator_');
  eq(/!\s*isGovernorByName_\(contributorName\)/.test(body), false,
    'doPost gate must not gate on isGovernorByName_ alone');
});

console.log('== CFR program account (option C, 2026-12-19) ==');
function sunRow(colF, colJ, colU){ const r=new Array(22).fill(''); r[5]=colF||''; r[9]=colJ||''; r[20]=colU||''; return r; }
t('CFR row (payload Submission Source) resolves to the program account', () => {
  const r=sunRow('[TREE PLANTING EVENT]\r\n- Latitude: -3.5\r\n- Submission Source: https://cfr.truesight.me/\r\n--------', '', '');
  eq(globalThis.tplIsCfrSunmintRow_(r), true);
  eq(globalThis.tplFarmerForSunmintRow_(r), 'CFR Anapu Farmer Payouts');
});
t('CFR row (col U Submission Source) resolves to the program account even if col J is set', () => {
  eq(globalThis.tplFarmerForSunmintRow_(sunRow('', 'Unknown', 'https://cfr.truesight.me/my-trees/')), 'CFR Anapu Farmer Payouts');
});
t('non-CFR row keeps col J (Contributor Name)', () => {
  eq(globalThis.tplFarmerForSunmintRow_(sunRow('[TREE PLANTING EVENT]\n- Submission Source: https://sunmint.truesight.me/', 'Paulo Hernandez', '')), 'Paulo Hernandez');
  eq(globalThis.tplFarmerForSunmintRow_(sunRow('', 'Paulo Hernandez', '')), 'Paulo Hernandez');
});
t('look-alike host is NOT CFR', () => {
  eq(globalThis.tplIsCfrSunmintRow_(sunRow('- Submission Source: https://cfr.truesight.me.evil.com/', '', '')), false);
});
t('CFR link draws the pool booked under the program account', () => {
  reset();
  setMain('offchain transactions', poolGrid('CFR Anapu Farmer Payouts', 3));
  eq(tplResolveSource_('CFR Anapu Farmer Payouts'), 'pool');
  eq(tplResolveSource_('Claude Anthropic'), 'committed');
});

console.log('\n' + (fail === 0 ? 'ALL PASS' : 'FAILURES: ' + fail) + ' (' + pass + ' passed)');
process.exit(fail === 0 ? 0 : 1);
