const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const {webcrypto}=require('node:crypto');
const source=fs.readFileSync('src/worker.js','utf8');
const ctx=vm.createContext({Request,Response,URL,crypto:webcrypto,TextEncoder});
vm.runInContext(source.replace('export default {','globalThis.worker = {'),ctx);
const token='a'.repeat(64);
const orders=[{id:1,booth_id:7,quantity:1,unit_sale:150000,unit_cost:100000,commission:10000,source:'basalam',status:'delivered',order_date:'2026-09-08',is_independent:1,owner_share_pct:20,credit_fee_pct:5,owner_payment_mode:'credit',owner_paid_amount:50000,customer_name:'PRIVATE-NAME',customer_phone:'PRIVATE-PHONE',notes:'PRIVATE-NOTE',order_code:'PRIVATE-CODE',product_name:'PRIVATE-PRODUCT'},
{id:2,booth_id:8,quantity:1,unit_sale:120000,unit_cost:80000,status:'cancelled',is_independent:0,order_date:'2026-09-08'}];
const settings={owner_credit_fee_pct:'7',cost_mode:'total',cloud_secret:'PRIVATE-CLOUD'};
let reads=0;
const db={prepare(sql){assert(sql.startsWith('SELECT'),'diagnostics must never write/migrate');let params=[];return {bind(...p){params=p;return this;},async first(){reads++;if(sql.includes('FROM settings'))return settings[params[0]]===undefined?null:{value:settings[params[0]]};return orders.find(o=>o.id===params[0])||null;},async all(){reads++;
  if(sql.includes('FROM orders'))return {results:orders.filter(o=>o.id>params[0]).slice(0,params[1])};
  if(sql.includes('FROM booths'))return {results:[{id:7,name:'PRIVATE-BOOTH',owner_name:'PRIVATE-OWNER',owner_phone:'PRIVATE-PHONE',is_independent:1}]};
  if(sql.includes('FROM integrations'))return {results:[{id:10,booth_id:7,type:'basalam',token:'PRIVATE-TOKEN',consumer_secret:'PRIVATE-SECRET',last_status:'PRIVATE-ERROR',vendor_title:'PRIVATE-TITLE'}]};
  throw Error('unexpected query');
}};}};
async function request(query='',options={}){
 const headers=options.auth===false?{}:{authorization:'Bearer '+(options.token||token)};
 const req=new Request('https://example.test/api/diagnostics'+query,{method:options.method||'GET',headers});
 const env={DB:db,DIAGNOSTICS_TOKEN:token,...options.env};
 const response=await ctx.worker.fetch(req,env);return {status:response.status,data:await response.json(),headers:response.headers};
}
(async()=>{
 assert.equal((await request('',{env:{DIAGNOSTICS_TOKEN:undefined}})).status,503);
 assert.equal((await request('',{auth:false})).status,401);
 assert.equal((await request('',{token:'b'.repeat(64)})).status,401);
 assert.equal((await request('?token='+token,{auth:false})).status,401);
 for(const method of ['POST','PUT','DELETE','OPTIONS'])assert.equal((await request('',{method})).status,405);
 assert.equal(reads,0);
 assert.equal((await request('?limit=501')).status,400);assert.equal((await request('?after=-1')).status,400);
 assert.equal((await request('?order_id=0')).status,400);assert.equal((await request('?order_id=1&after=1')).status,400);
 const first=await request('?limit=1');assert.equal(first.status,200);assert.equal(first.data.orders.length,1);assert.equal(first.data.pagination.next_after,1);
 const f=first.data.orders[0].calculated;
 assert.equal(f.retail.profit,40000);assert.equal(f.owner.company_profit,8000);assert.equal(f.owner.owner_profit,26600);assert.equal(f.owner.payable,113400);assert.equal(f.owner.balance,63400);
 assert(!JSON.stringify(first.data).includes('PRIVATE-'));assert(!JSON.stringify(first.data).includes(token));
 assert.equal(first.headers.get('access-control-allow-origin'),null);assert(first.headers.get('cache-control').includes('no-store'));
 const second=await request('?after=1&limit=1');assert.equal(second.data.orders[0].id,2);assert.equal(second.data.pagination.has_more,false);assert.equal(second.data.orders[0].calculated.company_profit,0);
 assert.equal((await request('?order_id=1')).data.orders.length,1);assert.equal((await request('?order_id=999')).status,404);
 console.log('Diagnostics passed: disabled default, bearer auth, no writes, redaction, calculations, pagination, single-order lookup, no-cache/no-CORS');
})().catch(e=>{console.error(e);process.exitCode=1;});
