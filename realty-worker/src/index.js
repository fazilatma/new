const COOKIE = 'khanehyar_admin';
const USER_COOKIE = 'sherafat_session';
const PASSWORD_ITERATIONS = 210000;
const MAX_UPLOAD = 5 * 1024 * 1024;
const MAX_PROXY_IMAGE_BYTES = 8 * 1024 * 1024;
const LISTING_FIELDS = ['title','city','district','type','purpose','area','rooms','year','price','deposit','rent','image','featured','verified','description'];
const DEFAULT_SITE_SETTINGS = {siteName:'آژانس املاک شرافت', theme:'modern', phone:'۰۲۱-۹۱۰۰۱۲۳۴', address:'دزفول، مرکز شهر', city:'دزفول', hours:'شنبه تا پنجشنبه، ۹ صبح تا ۶ عصر', email:'info@example.com', tagline:'همراه خانه‌های خوب', announcement:'اینجا شروع یک حس خوبه', heroTitle:'خانه‌ای که به شما می‌آید.', heroSubtitle:'خانه‌ی دلخواه‌تان را در دزفول پیدا کنید؛ با آگهی‌های روشن، انتخاب‌های متنوع و راهنمایی صمیمی.', aboutText:'از اولین جست‌وجو تا روزی که کلید را تحویل می‌گیرید، کنار شما هستیم. با اطلاعات روشن و پاسخ‌گویی صمیمی.',phoneOnlyLogin:false};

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
  if (path === '/api/image-proxy' && request.method === 'GET') return proxyImage(request, url);
  if (path === '/api/status' && request.method === 'GET') return json({adminConfigured:!!env.ADMIN_PASSWORD, databaseConfigured:!!env.DB, uploadsConfigured:!!env.MEDIA, userAccountsAvailable:!!env.DB&&!!(env.SESSION_SECRET||env.ADMIN_PASSWORD)});
  if (path === '/api/auth/register' && request.method === 'POST') return registerUser(request, env);
  if (path === '/api/auth/login' && request.method === 'POST') return loginUser(request, env);
  if (path === '/api/auth/me' && request.method === 'GET') return currentUser(request, env);
  if (path === '/api/auth/logout' && request.method === 'POST') return json({ok:true},200,{'Set-Cookie':`${USER_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`});
  if (path.startsWith('/api/my/listings')) return handleMyListings(request, env, url);
  if (path === '/api/settings' && request.method === 'GET') return json(await readSiteSettings(env));
  if (path === '/api/admin/settings' && request.method === 'PUT') {
    await requireAdmin(request, env);
    if (!env.DB) return json({error:'پایگاه داده‌ی D1 پیکربندی نشده است'},503);
    const body = await request.json();
    const settings = {...DEFAULT_SITE_SETTINGS};
    for (const key of Object.keys(DEFAULT_SITE_SETTINGS)) {
      if(key==='phoneOnlyLogin'){settings[key]=body[key]===true||body[key]==='true';continue}
      const value = String(body[key] ?? DEFAULT_SITE_SETTINGS[key]).trim();
      const maxLength = key === 'heroSubtitle' || key === 'aboutText' ? 300 : key === 'address' ? 160 : 120;
      if (!value || value.length > maxLength) return json({error:`مقدار «${key}» خالی یا بیش از حد طولانی است`},400);
      settings[key] = value;
    }
    if (settings.siteName.length < 2 || settings.siteName.length > 50) return json({error:'نام سایت باید بین ۲ تا ۵۰ نویسه باشد'},400);
    if (!['modern','divar'].includes(settings.theme)) return json({error:'قالب انتخاب‌شده معتبر نیست'},400);
    if (!/^[+()0-9۰-۹٠-٩\s-]{7,24}$/.test(settings.phone)) return json({error:'شماره‌ی تماس معتبر وارد کنید'},400);
    if (settings.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(settings.email)) return json({error:'ایمیل تماس معتبر وارد کنید'},400);
    await env.DB.batch(Object.entries(settings).map(([key,value])=>env.DB.prepare('INSERT INTO site_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(key,String(value))));
    return json({ok:true,settings});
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
    const sessionUser=await getUserSession(request,env);
    if(!sessionUser){try{await requireAdmin(request,env)}catch(err){if(err instanceof HttpError)return json({error:err.message},err.status);throw err}}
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

async function proxyImage(request,url) {
  const raw=url.searchParams.get('url')||'';
  if(!raw||raw.length>2048)return json({error:'نشانی تصویر معتبر نیست'},400);
  let source;
  try{source=new URL(raw)}catch{return json({error:'نشانی تصویر معتبر نیست'},400)}
  const allowed=target=>target.protocol==='https:'&&target.hostname==='images.unsplash.com'&&!target.port&&!target.username&&!target.password;
  if(!allowed(source))return json({error:'میزبان تصویر پشتیبانی نمی‌شود'},400);
  const cache=globalThis.caches?.default;
  if(cache){try{const cached=await cache.match(request);if(cached)return cached}catch{}}
  let upstream;
  for(let redirects=0;redirects<=3;redirects++){
    upstream=await fetch(source.href,{headers:{accept:'image/avif,image/webp,image/*'},redirect:'manual'});
    if(![301,302,303,307,308].includes(upstream.status))break;
    const location=upstream.headers.get('location');
    if(!location||redirects===3)return json({error:'تصویر از منبع دریافت نشد'},502);
    try{source=new URL(location,source)}catch{return json({error:'مسیر تغییرمسیر تصویر معتبر نیست'},502)}
    if(!allowed(source))return json({error:'میزبان تغییرمسیر تصویر مجاز نیست'},502);
  }
  if(!upstream?.ok)return json({error:'تصویر از منبع دریافت نشد'},502);
  const contentType=(upstream.headers.get('content-type')||'').split(';')[0].toLowerCase();
  if(!['image/jpeg','image/png','image/webp','image/avif','image/gif'].includes(contentType))return json({error:'محتوای دریافت‌شده تصویر نیست'},415);
  const declaredSize=Number(upstream.headers.get('content-length')||0);
  if(declaredSize>MAX_PROXY_IMAGE_BYTES)return json({error:'حجم تصویر بیش از حد مجاز است'},413);
  const bytes=await upstream.arrayBuffer();
  if(bytes.byteLength>MAX_PROXY_IMAGE_BYTES)return json({error:'حجم تصویر بیش از حد مجاز است'},413);
  const headers=new Headers({'content-type':contentType,'content-length':String(bytes.byteLength),'cache-control':'public, max-age=86400, s-maxage=604800','x-content-type-options':'nosniff'});
  const response=new Response(bytes,{status:200,headers});
  if(cache)try{await cache.put(request,response.clone())}catch{}
  return response;
}

async function readSiteSettings(env) {
  if(!env.DB)return {...DEFAULT_SITE_SETTINGS};
  const {results=[]}=await env.DB.prepare('SELECT key, value FROM site_settings').all();
  const settings={...DEFAULT_SITE_SETTINGS,...Object.fromEntries(results.map(row=>[row.key,row.value]))};
  settings.phoneOnlyLogin=settings.phoneOnlyLogin===true||settings.phoneOnlyLogin==='true'||settings.phoneOnlyLogin==='1';
  return settings;
}

async function registerUser(request, env) {
  if (!(env.SESSION_SECRET||env.ADMIN_PASSWORD)) return json({error:'برای فعال‌سازی حساب کاربران، Secret با نام SESSION_SECRET را تنظیم کنید'},503);
  if (!env.DB) return json({error:'ثبت‌نام نیازمند اتصال پایگاه‌داده D1 است'},503);
  const body=await request.json();
  const name=String(body.name||'').trim();
  const email=String(body.email||'').trim().toLowerCase();
  const username=String(body.username||'').trim().toLowerCase();
  const phone=normalizePhone(body.phone);
  const password=String(body.password||'');
  if(name.length<2||name.length>60) return json({error:'نام باید بین ۲ تا ۶۰ نویسه باشد'},400);
  if(!email&&!username&&!phone) return json({error:'حداقل یکی از ایمیل، نام کاربری یا شماره تماس را وارد کنید'},400);
  if(email&&(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254)) return json({error:'ایمیل معتبر وارد کنید'},400);
  if(username&&!/^[\p{L}\p{N}_.-]{3,32}$/u.test(username)) return json({error:'نام کاربری باید ۳ تا ۳۲ نویسه و شامل حروف، عدد، نقطه، خط تیره یا زیرخط باشد'},400);
  if(body.phone&& (phone.length<7||phone.length>15)) return json({error:'شماره تماس معتبر وارد کنید'},400);
  if(password.length<8||password.length>128) return json({error:'رمز عبور باید حداقل ۸ نویسه داشته باشد'},400);
  const salt=randomBase64(16);
  const hash=await hashPassword(password,salt);
  const id=crypto.randomUUID();
  try { await env.DB.prepare('INSERT INTO users (id,name,email,username,phone,password_salt,password_hash) VALUES (?,?,?,?,?,?,?)').bind(id,name,email||null,username||null,phone||null,salt,hash).run(); }
  catch { return json({error:'این ایمیل، نام کاربری یا شماره تماس قبلاً ثبت شده است'},409); }
  return userSessionResponse({id,name,email:email||null,username:username||null,phone:phone||null},env,201);
}
async function loginUser(request, env) {
  if (!(env.SESSION_SECRET||env.ADMIN_PASSWORD)) return json({error:'ورود کاربران پیکربندی نشده است'},503);
  if (!env.DB) return json({error:'ورود کاربران نیازمند اتصال پایگاه‌داده D1 است'},503);
  const body=await request.json();
  const identifier=String(body.identifier||body.email||body.phone||'').trim();
  const email=identifier.toLowerCase();
  const username=identifier.toLowerCase();
  const phone=normalizePhone(identifier);
  const password=String(body.password||'');
  if((await readSiteSettings(env)).phoneOnlyLogin){
    if(phone.length<7||phone.length>15)return json({error:'شماره تماس معتبر وارد کنید'},400);
    const user=await env.DB.prepare('SELECT id,name,email,username,phone FROM users WHERE phone = ? LIMIT 1').bind(phone).first();
    if(!user)return json({error:'حسابی با این شماره تماس پیدا نشد'},401);
    return userSessionResponse(user,env);
  }
  const row=await env.DB.prepare('SELECT id,name,email,username,phone,password_salt,password_hash FROM users WHERE email = ? COLLATE NOCASE OR username = ? COLLATE NOCASE OR phone = ? LIMIT 1').bind(email,username,phone).first();
  if(!row||!constantTimeEqual(await hashPassword(password,row.password_salt),row.password_hash)) return json({error:'ایمیل، نام کاربری، شماره تماس یا رمز عبور نادرست است'},401);
  return userSessionResponse({id:row.id,name:row.name,email:row.email,username:row.username,phone:row.phone},env);
}
async function currentUser(request, env) {
  const user=await getUserSession(request,env);
  return user?json({user}):json({user:null},401);
}
async function userSessionResponse(user,env,status=200) {
  const expires=Math.floor(Date.now()/1000)+7*24*60*60;
  const token=await signUserSession(user.id,expires,env);
  return json({ok:true,user},status,{'Set-Cookie':`${USER_COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=604800`});
}
async function getUserSession(request,env) {
  const secret=env.SESSION_SECRET||env.ADMIN_PASSWORD;
  if(!secret) return null;
  const cookies=Object.fromEntries((request.headers.get('Cookie')||'').split(';').map(s=>s.trim()).filter(Boolean).map(s=>{const i=s.indexOf('=');return [s.slice(0,i),s.slice(i+1)]}));
  const token=cookies[USER_COOKIE]||''; const first=token.indexOf('.'),last=token.lastIndexOf('.');
  if(first<1||last<=first) return null;
  const userId=token.slice(0,first),expires=Number(token.slice(first+1,last));
  if(!userId||!Number.isFinite(expires)||expires<Date.now()/1000) return null;
  if(!constantTimeEqual(token,await signUserSession(userId,expires,env))) return null;
  const row=await env.DB?.prepare('SELECT id,name,email,username,phone FROM users WHERE id = ?').bind(userId).first();
  return row?{id:row.id,name:row.name,email:row.email,username:row.username,phone:row.phone}:null;
}
async function signUserSession(userId,expires,env) {
  const secret=env.SESSION_SECRET||env.ADMIN_PASSWORD;
  if(!secret) throw new HttpError(503,'ورود کاربران تنظیم نشده است؛ SESSION_SECRET را تعریف کنید');
  const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const data=`${userId}.${expires}`;
  const signature=new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(data)));
  return `${data}.${base64url(signature)}`;
}
async function hashPassword(password,salt) {
  const material=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveBits']);
  const bits=await crypto.subtle.deriveBits({name:'PBKDF2',salt:decodeBase64(salt),iterations:PASSWORD_ITERATIONS,hash:'SHA-256'},material,256);
  return base64url(new Uint8Array(bits));
}
function normalizePhone(value){let digits=String(value||'').replace(/[۰-۹]/g,d=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/\D/g,'');if(digits.startsWith('0098'))digits='0'+digits.slice(4);else if(digits.startsWith('98')&&digits.length===12)digits='0'+digits.slice(2);return digits}
function randomBase64(size){const bytes=crypto.getRandomValues(new Uint8Array(size));let raw='';for(const b of bytes)raw+=String.fromCharCode(b);return btoa(raw)}
function decodeBase64(value){const raw=atob(value);return Uint8Array.from(raw,c=>c.charCodeAt(0))}
function base64url(bytes){let raw='';for(const b of bytes)raw+=String.fromCharCode(b);return btoa(raw).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')}
async function handleMyListings(request,env,url) {
  const user=await getUserSession(request,env);
  if(!user) return json({error:'برای ادامه وارد حساب کاربری شوید'},401);
  if(!env.DB) return json({error:'ذخیره‌ی آگهی نیازمند اتصال D1 است'},503);
  const path=url.pathname;
  if(path==='/api/my/listings'&&request.method==='GET') {
    const {results=[]}=await env.DB.prepare('SELECT * FROM listings WHERE owner_id = ? ORDER BY created_at DESC').bind(user.id).all();
    return json(results.map(fromRow));
  }
  if(path==='/api/my/listings'&&request.method==='POST') {
    const body=await request.json();
    if(!body.title||!body.city||!body.district||!body.type||!['sale','rent'].includes(body.purpose))return json({error:'اطلاعات آگهی کامل نیست'},400);
    const id=crypto.randomUUID(),columns=['id','owner_id',...LISTING_FIELDS,'created_at'];
    const safeBody={...body,featured:false,verified:false};
    const values=[id,user.id,...LISTING_FIELDS.map(k=>valueFor(k,safeBody[k])),new Date().toISOString()];
    await env.DB.prepare(`INSERT INTO listings (${columns.join(',')}) VALUES (${columns.map(()=>'?').join(',')})`).bind(...values).run();
    return json({ok:true,id},201);
  }
  const match=path.match(/^\/api\/my\/listings\/([^/]+)$/);
  if(match) {
    const id=decodeURIComponent(match[1]);
    if(request.method==='DELETE') {const result=await env.DB.prepare('DELETE FROM listings WHERE id = ? AND owner_id = ?').bind(id,user.id).run();return result.meta?.changes?json({ok:true}):json({error:'آگهی پیدا نشد'},404)}
    if(request.method==='PUT') {const body=await request.json();const safeBody={...body,featured:false,verified:false};const vals=LISTING_FIELDS.map(k=>valueFor(k,safeBody[k]));const sets=LISTING_FIELDS.map(k=>`${k} = ?`).join(', ');const result=await env.DB.prepare(`UPDATE listings SET ${sets} WHERE id = ? AND owner_id = ?`).bind(...vals,id,user.id).run();return result.meta?.changes?json({ok:true}):json({error:'آگهی پیدا نشد'},404)}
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
function fromRow(r){const {owner_id,...data}=r;return {...data,area:Number(r.area),rooms:Number(r.rooms),year:Number(r.year),price:Number(r.price),deposit:Number(r.deposit),rent:Number(r.rent),featured:!!r.featured,verified:!!r.verified}}
async function serveMedia(request,env,url){if(request.method!=='GET'&&request.method!=='HEAD')return new Response('Method Not Allowed',{status:405});if(!env.MEDIA)return new Response('Media storage unavailable',{status:404});const key=decodeURIComponent(url.pathname.slice('/media/'.length));if(!key||key.includes('/')||key.includes('..'))return new Response('Not found',{status:404});const object=await env.MEDIA.get(key);if(!object)return new Response('Not found',{status:404});const headers=new Headers();object.writeHttpMetadata(headers);headers.set('etag',object.httpEtag);headers.set('cache-control','public, max-age=31536000, immutable');return new Response(request.method==='HEAD'?null:object.body,{headers})}
function json(data,status=200,extra={}){return new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store',...corsHeaders(),...extra}})}
function corsHeaders(){return {'access-control-allow-origin':'same-origin','access-control-allow-methods':'GET,POST,PUT,DELETE,OPTIONS','access-control-allow-headers':'content-type'}}
class HttpError extends Error{constructor(status,message){super(message);this.status=status}}
