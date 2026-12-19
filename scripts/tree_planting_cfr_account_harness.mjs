// Behavioral harness for the CFR program-account branch of reconcileTreePlanting_
// (process_tree_planting_telegram_logs.js, option C 2026-12-19).
// Usage: node scripts/tree_planting_cfr_account_harness.mjs <path-to-process_tree_planting_telegram_logs.js>
import fs from 'fs';
const src = fs.readFileSync(process.argv[2], 'utf8');
let grid = [];
const offchain = {
  getLastRow(){ return grid.length; },
  getRange(r,c,nr,nc){ return {
    getValues(){ const o=[]; for(let i=0;i<nr;i++){ o.push((grid[r-1+i]||[]).slice(c-1,c-1+nc)); } return o; },
    setValues(v){ for(let i=0;i<v.length;i++) grid[r-1+i]=v[i].slice(); },
    setValue(){}
  }; }
};
globalThis.SpreadsheetApp = { openById(){ return { getSheetByName(n){ return n==='offchain transactions'?offchain:null; } }; } };
globalThis.Logger = { log(){} };
globalThis.setApiKeys = function(){};
globalThis.getCredentials = function(){ return {}; };
(0, eval)(src + "\n;Object.assign(globalThis,{reconcileTreePlanting_,isCfrOriginPlanting_,RECON_CFR_PROGRAM_ACCOUNT});");
let pass=0, fail=0;
function t(n,f){ try{ f(); pass++; console.log('  ok  '+n);}catch(e){ fail++; console.log('FAIL  '+n+'\n      '+e.message);} }
function eq(a,b,m){ if(a!==b) throw new Error((m||'')+' expected '+JSON.stringify(b)+' got '+JSON.stringify(a)); }
const CFR = '[TREE PLANTING EVENT]\r\n- Latitude: -3.5\r\n- Submission Source: https://cfr.truesight.me/\r\n--------';
const OTHER = '[TREE PLANTING EVENT]\n- Submission Source: https://sunmint.truesight.me/\n--------';
t('isCfrOriginPlanting_ detects cfr.truesight.me (CRLF payload)', ()=>{ eq(isCfrOriginPlanting_(CFR),true); eq(isCfrOriginPlanting_(OTHER),false); eq(isCfrOriginPlanting_(''),false); });
t('look-alike host is not CFR', ()=>eq(isCfrOriginPlanting_('- Submission Source: https://cfr.truesight.me.evil.com/'),false));
t('unsigned CFR planting books +1 To Be Paid For under the program account', ()=>{
  grid=[['h']]; reconcileTreePlanting_('Unknown', 1500, CFR);
  eq(grid.length,2); eq(grid[1][2],'CFR Anapu Farmer Payouts'); eq(grid[1][3],1); eq(grid[1][4],'Cacao Tree - To Be Paid For');
  if (String(grid[1][1]).indexOf('SunMint Tree Planting row 1500')<0) throw new Error('row marker missing');
});
t('unsigned non-CFR planting is still skipped', ()=>{ grid=[['h']]; reconcileTreePlanting_('Unknown', 1501, OTHER); eq(grid.length,1); });
t('verified contributor keeps their own name (CFR or not)', ()=>{ grid=[['h']]; reconcileTreePlanting_('Paulo Hernandez', 1502, CFR); eq(grid[1][2],'Paulo Hernandez'); });
t('idempotent: second call for the same row writes nothing', ()=>{ grid=[['h']]; reconcileTreePlanting_('Unknown', 1503, CFR); reconcileTreePlanting_('Unknown', 1503, CFR); eq(grid.length,2); });
console.log('\n'+pass+' passed, '+fail+' failed'); process.exit(fail?1:0);
