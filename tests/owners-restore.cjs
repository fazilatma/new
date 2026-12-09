const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const source=fs.readFileSync('src/worker.js','utf8');
const ctx=vm.createContext({Request,Response,URL});
vm.runInContext(source.slice(0,source.indexOf('export default {'))+'\nglobalThis.a={handleApi,d1Store};',ctx);
const {handleApi,d1Store}=ctx.a;
let restored=0;
const store={async findBy(t,k,id){return id==='2'?{id:2,is_independent:1}:id==='1'?{id:1,is_independent:0}:null;},async restoreOwnedBooth(id){restored++;assert.equal(id,2);return {restored:1,orders_moved:4};}};
async function request(id,confirm){const url=new URL(`https://example.test/api/booths/${id}/restore-owned`);const r=await handleApi(new Request(url,{method:'POST',body:JSON.stringify({confirm_existing:confirm})}),store,url);return {status:r.status,data:await r.json()};}
(async()=>{
  assert.equal((await request('2',false)).status,400);
  assert.equal((await request('wrong',true)).status,400);
  assert.equal((await request('99',true)).status,404);
  assert.equal((await request('1',true)).status,409);
  assert.equal(restored,0);
  const result=await request('2',true);assert.equal(result.status,200);assert.equal(result.data.orders_moved,4);
  let restoreSQL,assignSQL;
  const db={prepare(sql){return {bind(...params){return {sql,params};}};},async batch(stmts){restoreSQL ||= stmts;assignSQL=stmts;return stmts.map((s,i)=>({meta:{changes:i===0?4:1}}));}};
  const d1=d1Store(db);const counts=await d1.restoreOwnedBooth(2);assert.equal(counts.restored,1);assert.equal(counts.orders_moved,4);
  await d1.assignOwners([{id:2,owner_name:'Changed name',owner_share_pct:40}],9);
  const py=spawnSync('python3',['-c',`
import sys,json,sqlite3
x=json.load(sys.stdin);c=sqlite3.connect(':memory:');c.row_factory=sqlite3.Row;c.executescript(x['schema'])
c.execute("INSERT INTO booths(id,name,is_independent,owner_share_pct) VALUES(2,'Partner',1,20)")
c.execute("INSERT INTO booths(id,name,is_independent) VALUES(3,'Unrelated',1)")
for i,status in enumerate(['delivered','pending','cancelled','returned']):
 c.execute("INSERT INTO orders(id,booth_id,is_independent,owner_share_pct,credit_fee_pct,owner_paid_amount,unit_cost,unit_sale,status,owner_payment_mode) VALUES(?,2,1,20,5,1234,100000,150000,?,'credit')",(i+1,status))
c.execute("INSERT INTO orders(id,booth_id,is_independent) VALUES(5,3,1)")
c.commit()
# Restoration works even with no token/connection left.
for attempt in range(2):
 with c:
  changes=[c.execute(s['sql'],s['params']).rowcount for s in x['restore']]
 assert changes==([4,1] if attempt==0 else [0,0]),changes
assert c.execute('SELECT is_independent FROM booths WHERE id=2').fetchone()[0]==0
assert c.execute('SELECT is_independent FROM orders WHERE id=5').fetchone()[0]==1
for row in c.execute('SELECT * FROM orders WHERE booth_id=2'):
 assert row['is_independent']==0
 assert row['owner_paid_amount']==1234 and row['owner_share_pct']==20 and row['credit_fee_pct']==5
 assert row['unit_cost']==100000 and row['unit_sale']==150000 and row['owner_payment_mode']=='credit'
# Reassignment keeps historical rate snapshots; only future orders use the new booth share.
c.execute("INSERT INTO integrations(id,type,booth_id,token) VALUES(1,'basalam',2,'TEST-TOKEN')")
c.commit()
with c:
 for s in x['assign']:c.execute(s['sql'],s['params'])
assert c.execute('SELECT owner_share_pct FROM booths WHERE id=2').fetchone()[0]==40
for row in c.execute('SELECT * FROM orders WHERE booth_id=2'):
 assert row['is_independent']==1 and row['owner_share_pct']==20 and row['credit_fee_pct']==5 and row['owner_paid_amount']==1234
assert c.execute('SELECT count(*) FROM orders').fetchone()[0]==5
assert c.execute('SELECT token FROM integrations WHERE id=1').fetchone()[0]=='TEST-TOKEN'
print('Restore SQL passed: all statuses, atomic batch, repeated requests, no-token booths, untouched records, rate preservation across reassignment')
`],{input:JSON.stringify({schema:fs.readFileSync('schema.sql','utf8'),restore:restoreSQL,assign:assignSQL}),encoding:'utf8'});
  assert.equal(py.status,0,py.stderr);console.log(py.stdout.trim());console.log('Restore API validation passed');
})().catch(e=>{console.error(e);process.exitCode=1;});
