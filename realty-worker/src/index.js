const COOKIE = 'khanehyar_admin';
const MAX_UPLOAD = 5 * 1024 * 1024;
const LISTING_FIELDS = ['title','city','district','type','purpose','area','rooms','year','price','deposit','rent','image','featured','verified','description'];
const DEFAULT_SITE_SETTINGS = {siteName:'آژانس املاک شرافت', theme:'modern'};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      if (request.method === 'OPTIONS') return new Response(null, {status: 204, headers: corsHeaders()});
      try { return await routeApi(request, env, url); }
      catch (err) { if (err instanceof HttpError) return json({error:err.message}, err.status); console.error('API error:', err); return json({error:'خطای داخلی سرور'}, 500); }
    }
    if (url.pathname.startsWith('/media/')) return serveMedia(request, env, url);
    if (env.ASSETS) return env.ASSETS.fetch(request);
    return new Response('آژانس املاک شرافت · فایل‌های سایت متصل نیستند.', {status: 404});
  }
};

async function routeApi(request, env, url) {
  const path = url.pathname;
  if (path === '/api/status' && request.method === 'GET') return json({adminConfigured:!!env.ADMIN_PASSWORD, databaseConfigured:!!env.DB, uploadsConfigured:!!env.MEDIA});
  if (path === '/api/settings' && request.method === 'GET') {
    if (!env.DB) return json(DEFAULT_SITE_SETTINGS);
    const {results=[]} = await env.DB.prepare('SELECT key, value FROM site_settings').all();
    return json({...DEFAULT_SITE_SETTINGS,...Object.fromEntries(results.map(row=>[row.key,row.value]))});
  }
  if (path === '/api/admin/settings' && request.method === 'PUT') {
    await requireAdmin(request, env);
    if (!env.DB) return json({error:'پایگاه داده‌ی D1 پیکربندی نشده است'},503);
    const body = await request.json();
    const siteName = String(body.siteName||'').trim();
    const theme = body.theme;
    if (siteName.length < 2 || siteName.length > 50) return json({error:'نام سایت باید بین ۲ تا ۵۰ نویسه باشد'},400);
    if (!['modern','divar'].includes(theme)) return json({error:'قالب انتخاب‌شده معتبر نیست'},400);
    await env.DB.batch([
      env.DB.prepare('INSERT INTO site_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind('siteName',siteName),
      env.DB.prepare('INSERT INTO site_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind('theme',theme)
    ]);
    return json({ok:true,settings:{siteName,theme}});
  }
  if (path === '/api/listings' && request.method === 'GET') {
    if (!env.DB) return json([]);
    const {results=[]} = await env.DB.prepare('SELECT * FROM listings ORDER BY created_at DESC').all();
    return json(results.map(fromRow));
  }
  if (path === '/api/admin/login' && request.method === 'POST') {
    if (!env.ADMIN_PASSWORD) return json({error:'ADMIN_PASSWORD تنظیم نشده است'}, 503);
    const body = await request.json();
    if (typeof body.password !== 'string' || !constantTimeEqual(body.password, env.ADMIN_PASSWORD)) return json({error:'رمز عبور نادرست است'}, 401);
    const expires = Math.floor(Date.now()/1000) + 8*60*60;
    const token = await signSession(expires, env.ADMIN_PASSWORD);
    return json({ok:true}, 200, {'Set-Cookie':`${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=28800`});
  }
  if (path === '/api/admin/logout' && request.method === 'POST') return json({ok:true}, 200, {'Set-Cookie':`${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`});
  if (path === '/api/upload' && request.method === 'POST') {
    await requireAdmin(request, env);
    if (!env.MEDIA) return json({error:'اتصال فضای ذخیره‌سازی تصاویر (R2) فعال نیست'}, 503);
    const form = await request.formData(); const file = form.get('file');
    if (!file || typeof file === 'string' || !file.size) return json({error:'فایلی دریافت نشد'}, 400);
    if (file.size > MAX_UPLOAD) return json({error:'حداکثر اندازه‌ی تصویر ۵ مگابایت است'}, 413);
    if (!['image/jpeg','image/png','image/webp'].includes(file.type)) return json({error:'فرمت تصویر باید JPG، PNG یا WebP باشد'}, 415);
    const key = `${crypto.randomUUID()}.${file.type==='image/png'?'png':file.type==='image/webp'?'webp':'jpg'}`;
    await env.MEDIA.put(key, file.stream(), {httpMetadata:{contentType:file.type, cacheControl:'public, max-age=31536000, immutable'}});
    return json({url:`/media/${key}`});
  }
  if (path.startsWith('/api/listings/')) {
    await requireAdmin(request, env);
    if (!env.DB) return json({error:'پایگاه داده‌ی D1 پیکربندی نشده است'}, 503);
    const id = decodeURIComponent(path.slice('/api/listings/'.length));
    if (!id || id.length > 100) return json({error:'شناسه‌ی آگهی نامعتبر است'}, 400);
    if (request.method === 'DELETE') { await env.DB.prepare('DELETE FROM listings WHERE id = ?').bind(id).run(); return json({ok:true}); }
    if (request.method === 'PUT') {
      const body = await request.json();
      const vals = LISTING_FIELDS.map(k=>valueFor(k, body[k]));
      const sets = LISTING_FIELDS.map(k=>`${k} = ?`).join(', ');
      const result = await env.DB.prepare(`UPDATE listings SET ${sets} WHERE id = ?`).bind(...vals, id).run();
      if (!result.meta?.changes) return json({error:'آگهی پیدا نشد'},404);
      return json({ok:true});
    }
  }
  if (path === '/api/listings' && request.method === 'POST') {
    await requireAdmin(request, env);
    if (!env.DB) return json({error:'پایگاه داده‌ی D1 پیکربندی نشده است'}, 503);
    const body = await request.json();
    if (!body.title || !body.city || !body.district || !body.type || !['sale','rent'].includes(body.purpose)) return json({error:'اطلاعات آگهی کامل نیست'},400);
    const id = String(body.id || crypto.randomUUID());
    const columns = ['id',...LISTING_FIELDS,'created_at'];
    const values = [id,...LISTING_FIELDS.map(k=>valueFor(k, body[k])),new Date().toISOString()];
    await env.DB.prepare(`INSERT INTO listings (${columns.join(',')}) VALUES (${columns.map(()=>'?').join(',')})`).bind(...values).run();
    return json({ok:true,id},201);
  }
  return json({error:'مسیر یا روش پشتیبانی نمی‌شود'},404);
}

async function requireAdmin(request, env) {
  if (!env.ADMIN_PASSWORD) throw new HttpError(503,'ورود مدیر پیکربندی نشده است');
  const cookies = Object.fromEntries((request.headers.get('Cookie')||'').split(';').map(s=>s.trim()).filter(Boolean).map(s=>{const i=s.indexOf('=');return [s.slice(0,i),s.slice(i+1)]}));
  const token = cookies[COOKIE] || '';
  const dot = token.indexOf('.');
  if (dot < 1) throw new HttpError(401,'ورود مدیر لازم است');
  const exp = Number(token.slice(0,dot));
  if (!Number.isFinite(exp) || exp < Date.now()/1000) throw new HttpError(401,'نشست ورود منقضی شده است');
  const expected = await signSession(exp, env.ADMIN_PASSWORD);
  if (!constantTimeEqual(token, expected)) throw new HttpError(401,'نشست ورود معتبر نیست');
}
async function signSession(exp, secret) {
  const key = await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(String(exp))));
  let binary='';for(const b of sig)binary+=String.fromCharCode(b);
  return `${exp}.${btoa(binary).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')}`;
}
function constantTimeEqual(a,b){if(a.length!==b.length)return false;let out=0;for(let i=0;i<a.length;i++)out|=a.charCodeAt(i)^b.charCodeAt(i);return out===0}
function valueFor(key,value){if(['area','rooms','year','price','deposit','rent'].includes(key))return Number(value||0);if(['featured','verified'].includes(key))return value?1:0;return String(value??'')}
function fromRow(r){return {...r,area:Number(r.area),rooms:Number(r.rooms),year:Number(r.year),price:Number(r.price),deposit:Number(r.deposit),rent:Number(r.rent),featured:!!r.featured,verified:!!r.verified}}
async function serveMedia(request,env,url){if(request.method!=='GET'&&request.method!=='HEAD')return new Response('Method Not Allowed',{status:405});if(!env.MEDIA)return new Response('Media storage unavailable',{status:404});const key=decodeURIComponent(url.pathname.slice('/media/'.length));if(!key||key.includes('/')||key.includes('..'))return new Response('Not found',{status:404});const object=await env.MEDIA.get(key);if(!object)return new Response('Not found',{status:404});const headers=new Headers();object.writeHttpMetadata(headers);headers.set('etag',object.httpEtag);headers.set('cache-control','public, max-age=31536000, immutable');return new Response(request.method==='HEAD'?null:object.body,{headers})}
function json(data,status=200,extra={}){return new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store',...corsHeaders(),...extra}})}
function corsHeaders(){return {'access-control-allow-origin':'same-origin','access-control-allow-methods':'GET,POST,PUT,DELETE,OPTIONS','access-control-allow-headers':'content-type'}}
class HttpError extends Error{constructor(status,message){super(message);this.status=status}}
