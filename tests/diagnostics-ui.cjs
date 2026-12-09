const fs=require('node:fs'),assert=require('node:assert/strict');
const {JSDOM}=require('jsdom');
const html=fs.readFileSync('src/frontend.html','utf8');
const dom=new JSDOM(html,{url:'https://example.test',runScripts:'outside-only'}),w=dom.window;
w.AbortSignal=AbortSignal;
let exported=null,requests=[];
w.fetch=async(url,options)=>{
 requests.push({url,options});assert(!url.includes('a'.repeat(64)));assert.equal(options.headers.Authorization,'Bearer '+'a'.repeat(64));
 const after=new URL(url,'https://example.test').searchParams.get('after');
 return {ok:true,json:async()=>({format:'hesabdar-diagnostics-v1',orders:[{id:after==='0'?1:2}],summary:{orders:1},pagination:{has_more:after==='0',next_after:after==='0'?1:null}})};
};
const script=html.slice(html.indexOf("<script>\n'use strict';")+8,html.lastIndexOf('</script>')).replace("document.addEventListener('DOMContentLoaded', init);",'');
w.capture=(name,data)=>{exported=JSON.parse(data);};
w.eval(script+`\ndownload=(name,data)=>window.capture(name,data);window.app={downloadDiagnostics,generateDiagnosticKey};`);
const $=s=>w.document.querySelector(s);
(async()=>{
 $('#diagnostics-token').value='a'.repeat(64);await w.app.downloadDiagnostics();
 assert.equal(requests.length,2);assert.equal(exported.orders.length,2);assert.equal(exported.total_exported,2);assert(!('summary' in exported));assert.equal($('#diagnostics-token').value,'');assert.equal(w.localStorage.length,0);
 exported=null;w.fetch=async()=>({ok:false,status:401});$('#diagnostics-token').value='a'.repeat(64);await w.app.downloadDiagnostics();assert.equal(exported,null);assert.equal($('#diagnostics-token').value,'');assert(!$('#diagnostics-download').disabled);
 w.app.generateDiagnosticKey();assert.match($('#diagnostics-token').value,/^[a-f0-9]{64}$/);assert.equal(w.localStorage.length,0);
 $('#modal-foot button').click();assert.equal($('#modal-body').textContent,'');
 console.log('Diagnostic download passed: all pages, no key in URLs/files/storage, failure cleanup, local key generation');dom.window.close();
})().catch(e=>{console.error(e);dom.window.close();process.exitCode=1;});
