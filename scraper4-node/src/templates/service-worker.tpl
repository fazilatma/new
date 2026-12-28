/* scraper4 unified app-shell + notification service worker — __S4_VERSION__ */
const S4_VERSION='__S4_VERSION__';
const SHELL_CACHE='s4-app-shell-'+S4_VERSION;
const ASSET_CACHE='s4-app-assets-'+S4_VERSION;
const SHELL_KEY=new Request(self.location.origin+self.location.pathname,{method:'GET'});
const shellNetworkUrl=()=>self.location.pathname+'?s4_shell_cache='+encodeURIComponent(S4_VERSION)+'&_='+Date.now();
async function cacheFreshShell(){
  const response=await fetch(shellNetworkUrl(),{cache:'no-store',credentials:'same-origin'});
  const type=(response.headers.get('content-type')||'').toLowerCase();
  if(!response.ok||type.indexOf('text/html')===-1)throw new Error('shell_fetch_failed');
  const cache=await caches.open(SHELL_CACHE);await cache.put(SHELL_KEY,response.clone());return true;
}
self.addEventListener('install',e=>{e.waitUntil(cacheFreshShell().catch(()=>false).then(()=>self.skipWaiting()));});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.indexOf('s4-app-')===0&&k!==SHELL_CACHE&&k!==ASSET_CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));});
self.addEventListener('fetch',e=>{
  const req=e.request;if(req.method!=='GET')return;
  const url=new URL(req.url);
  const shellNav=req.mode==='navigate'&&url.origin===self.location.origin&&url.pathname===self.location.pathname&&[...url.searchParams.keys()].every(k=>k==='_v');
  if(shellNav){
    e.respondWith(fetch(req,{cache:'no-store',credentials:'same-origin'}).then(async response=>{const ct=(response.headers.get('content-type')||'').toLowerCase();if(response.ok&&ct.indexOf('text/html')!==-1)try{const cache=await caches.open(SHELL_CACHE);await cache.put(SHELL_KEY,response.clone());}catch(_e){}return response;}).catch(()=>caches.open(SHELL_CACHE).then(cache=>cache.match(SHELL_KEY))));
    return;
  }
  if(url.origin===self.location.origin&&['style','script','font','image'].includes(req.destination)){
    e.respondWith(caches.open(ASSET_CACHE).then(cache=>cache.match(req).then(hit=>hit||fetch(req).then(response=>{if(response.ok)cache.put(req,response.clone()).catch(()=>{});return response;}))));
  }
});
self.addEventListener('message', e => {
  const d = e.data || {};
  if(d.type==='refreshAppShell'){
    e.waitUntil(cacheFreshShell().then(()=>{if(e.ports&&e.ports[0])e.ports[0].postMessage({ok:true,version:S4_VERSION});}).catch(err=>{if(e.ports&&e.ports[0])e.ports[0].postMessage({ok:false,error:String(err&&err.message||err)});}));
    return;
  }
  if (d.type === 'showNotification' && d.title) {
    const opt = { body: d.body || '', tag: d.tag || ('mr_live_' + Date.now()),
                  requireInteraction: !!d.requireInteraction, data: d.data || {} };
    if (d.icon) { opt.icon = d.icon; opt.badge = d.badge || d.icon; }
    e.waitUntil(self.registration.showNotification(String(d.title), opt));
  }
});
self.addEventListener('push', e => {
  /* v10.72 (86): اعلانِ واقعی — بیدارشونده از سمتِ سرور.
     حتی وقتی صفحه/تب بسته است، اندروید/ویندوز با همین رویداد
     سرویس‌ورکر را بیدار و اعلان را نمایش می‌دهد. */
  let data = {};
  try { data = (e.data && e.data.json()) || {}; } catch (err) {
    try { data = { title: '🔔 اعلان', body: e.data ? e.data.text() : '' }; } catch (err2) {}
  }
  const opt = {
    body: (data.body || '').toString(),
    tag: data.tag || ('mr_live_' + Date.now()),
    requireInteraction: !!data.requireInteraction,
    data: { url: data.url || self.registration.scope }
  };
  if (data.icon) opt.icon = data.icon;
  e.waitUntil(self.registration.showNotification(String(data.title || '🔔 اعلان'), opt));
});
self.addEventListener('pushsubscriptionchange', e => {
  /* وقتی مرورگر کلیدهایِ اشتراک را عوض کند، اشتراکِ تازه خودکار ثبت شود */
  e.waitUntil(self.registration.pushManager.getSubscription().then(sub => {
    if (!sub) return;
    return fetch('?push_resubscribe=1', { method: 'POST', body: JSON.stringify(sub.toJSON()) });
  }).catch(() => {}));
});
self.addEventListener('notificationclick', e => {
  try { e.notification.close(); } catch (err) {}
  const url = (e.notification.data && e.notification.data.url) || self.registration.scope;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    for (const c of list) {
      if ('focus' in c) { try { if ('navigate' in c) c.navigate(url); } catch (err) {} return c.focus(); }
    }
    return self.clients.openWindow(url);
  }));
});
