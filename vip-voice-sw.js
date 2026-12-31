// Only static voice files and the public app shell are cached, never student/account requests.
const V='vip-voice-static-v1';
const MODEL='vip-kokoro-q8-1';
const GUIDE='vip-guide-voices-v1';
const SHELL='vip-academy-shell-1231-23';
const SHELL_ASSETS=new Set(["vip-tailwind-3.4.17.js", "vip-firebase-app-10.12.2.js", "vip-firebase-firestore-10.12.2.js", "vip-firebase-auth-10.12.2.js", "vip-firebase-analytics-10.12.2.js", "vip-inter-font.css", "vip-inter-1.woff2", "vip-inter-2.woff2", "vip-inter-3.woff2", "vip-inter-4.woff2", "vip-inter-5.woff2", "vip-inter-6.woff2", "vip-inter-7.woff2", "manifest.webmanifest", "vip-icon.png", "vip-guide-manifest.json", "vip-reader-dictionary.js", "vip-reader-dictionary-v2.js", "vip-reader-dictionary-v2-license.txt", "vip-reader-ipa.js", "vip-reader-ipa-license.txt", "vip-media-WR9_nsLyaEY.jpg", "vip-media-IEA9LMy-N3M.jpg", "vip-media-1-U7o9xjWQc.jpg", "vip-media-Z5PF-vJdUdc.jpg", "vip-media-lDaZB5BBw7M.jpg", "vip-media-T3AJ29_2IX8.jpg"]);
const root=new URL('./',self.location.href);
const voicePattern=/^(?:vip-voice-(?:worker\.mjs|manifest\.json|config\.json|tokenizer\.json|tokenizer_config\.json|af_heart\.bin|bf_emma\.bin|model-\d\d\.bin|license\.txt|preview-(?:us|uk)\.mp3)|vip-kokoro-runtime\.mjs|ort-wasm-simd-threaded\.jsep\.(?:mjs|wasm))$/;
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const cache=await caches.open(SHELL);
 // Only public, version-pinned app files. All exact script/font files must be
 // present before marking the first online visit ready for offline use.
 const required=['index.html',...SHELL_ASSETS].filter(n=>n!=='vip-guide-manifest.json');
 await cache.addAll(required.map(n=>new URL(n,root).href));
 await self.skipWaiting();
})()));
let guideWarmup=null;
async function warmGuides(){
 if(guideWarmup)return guideWarmup;
 guideWarmup=(async()=>{
  const mUrl=new URL('vip-guide-manifest.json',root).href;
  const mp=await fetch(mUrl,{cache:'no-cache'});if(!mp.ok)return;
  const info=await mp.clone().json(),shell=await caches.open(SHELL);await shell.put(mUrl,mp);
  const names=[];
  for(const [book,count] of Object.entries(info.pages||{}))if(/^b[1-8]$/.test(book)&&Number.isInteger(count)&&count>=0&&count<=4)for(let i=0;i<count;i++)for(const accent of ['us','gb'])names.push('vip-guide-'+book+'-'+i+'-'+accent+'.mp3');
  const cache=await caches.open(GUIDE);let n=0;
  await Promise.all(Array.from({length:4},async()=>{while(n<names.length){const u=new URL(names[n++],root).href;try{if(await cache.match(u))continue;const r=await fetch(u);if(r.status===200&&/audio|octet-stream/i.test(r.headers.get('content-type')||''))await cache.put(u,r);}catch{}}}));
 })().finally(()=>{guideWarmup=null});return guideWarmup;
}
// Automatic, resumable download of the public dedicated voice engine, never private study data.
// Keep each downloaded shard separately and validate exact SHA-256 before it is marked ready.
let voiceWarmup=null;
const voiceWarmFiles=['vip-voice-worker.mjs','vip-kokoro-runtime.mjs','ort-wasm-simd-threaded.jsep.mjs','ort-wasm-simd-threaded.jsep.wasm','vip-voice-manifest.json','vip-voice-config.json','vip-voice-tokenizer.json','vip-voice-tokenizer_config.json','vip-voice-af_heart.bin','vip-voice-bf_emma.bin'];
function warmVoicePack(){
 if(voiceWarmup)return voiceWarmup;
 voiceWarmup=(async()=>{
  const staticCache=await caches.open(V),modelCache=await caches.open(MODEL);
  async function getFile(cache,name){const u=new URL(name,root).href;let r=await cache.match(u);if(r?.ok)return r;const fetched=await fetch(u);if(!fetched.ok)throw Error('Voice asset unavailable');await cache.put(u,fetched.clone());return fetched;}
  const marker=new URL('__vip_voice_pack_ready__',root).href;const prior=await staticCache.match(marker);if(prior&&voiceWarmFiles.every(Boolean)){const targets=[...voiceWarmFiles.map(n=>[staticCache,n]),...Array.from({length:5},(_,i)=>[modelCache,'vip-voice-model-0'+i+'.bin'])];const present=await Promise.all(targets.map(([cache,n])=>cache.match(new URL(n,root).href)));if(present.every(Boolean))return true;await staticCache.delete(marker);}
  const manifest=await(await getFile(staticCache,'vip-voice-manifest.json')).json();
  if(manifest.modelBytes!==92361116||manifest.modelSha256!=='fbae9257e1e05ffc727e951ef9b9c98418e6d79f1c9b6b13bd59f5c9028a1478')throw Error('Unverified manifest');
  // No parallel giant downloads: preserve foreground responsiveness and resume missing assets on next visit.
  for(const name of voiceWarmFiles){await getFile(staticCache,name)}
  for(const part of manifest.parts){if(!/^vip-voice-model-0[0-4]\.bin$/.test(part.name))throw Error('Unexpected part');const url=new URL(part.name,root).href;const response=await getFile(modelCache,part.name);const bytes=await response.arrayBuffer();const sha=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');if(bytes.byteLength!==part.bytes||sha!==part.sha256){await modelCache.delete(url);throw Error('Incomplete voice data')}}
  await staticCache.put(new URL('__vip_voice_pack_ready__',root).href,new Response(manifest.modelSha256));
  return true;
 })().finally(()=>{voiceWarmup=null});return voiceWarmup;
}
self.addEventListener('message',event=>{
 if(event.data?.type==='vip-warm-guide-audio')event.waitUntil(warmGuides().catch(()=>{}));
 if(event.data?.type==='vip-warm-voice-pack')event.waitUntil(warmVoicePack().then(()=>event.source?.postMessage({type:'vip-voice-pack-cached'})).catch(()=>event.source?.postMessage({type:'vip-voice-pack-pending'})));
});

self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('fetch',event=>{
 const r=event.request,u=new URL(r.url);

 /* VIP-COVER-CACHE-1 */
 const covers=new Set(["https://covers.openlibrary.org/b/isbn/9780735211292-L.jpg","https://covers.openlibrary.org/b/isbn/9780062316097-L.jpg","https://covers.openlibrary.org/b/isbn/9780857197689-L.jpg","https://covers.openlibrary.org/b/isbn/9780374533557-L.jpg","https://covers.openlibrary.org/b/isbn/9781250041128-L.jpg","https://covers.openlibrary.org/b/isbn/9780062407801-L.jpg","https://covers.openlibrary.org/b/isbn/9780345472328-L.jpg","https://covers.openlibrary.org/b/isbn/9781455586691-L.jpg","https://archive.org/services/img/alicesadventures00carr_2","https://archive.org/services/img/adventuresofsher00doylrich","https://archive.org/services/img/prideprejudice00austuoft","https://archive.org/services/img/aesopsfables00aesorich","https://archive.org/services/img/giftofmagi00henr","https://archive.org/services/img/artofwar00sunt"]);
 if(r.method==='GET'&&r.destination==='image'&&covers.has(u.href)){
  event.respondWith((async()=>{
   let c;try{c=await caches.open('vip-book-covers-v1');const hit=await c.match(u.href);if(hit)return hit}catch{}
   const res=await fetch(r);
   if(c&&(res.type==='opaque'||(res.ok&&String(res.headers.get('content-type')).startsWith('image/'))))try{await c.put(u.href,res.clone())}catch{}
   return res;
  })());return;
 }
 if(r.method!=='GET'||u.origin!==root.origin||!u.pathname.startsWith(root.pathname))return;
 const filename=u.pathname.slice(root.pathname.length);
 if(SHELL_ASSETS.has(filename)){
  event.respondWith((async()=>{
   const cache=await caches.open(SHELL);
   const url=new URL(filename,root).href;
   // A guide manifest may grow; a pinned script or font never changes.
   if(filename!=='vip-guide-manifest.json'){const hit=await cache.match(url);if(hit)return hit;}
   try{const res=await fetch(r);if(res.ok)await cache.put(url,res.clone());return res;}
   catch(e){return await cache.match(url)||Response.error()}
  })());return;
 }

 if(/^vip-guide-b[1-8]-[0-3]-(?:gb|us)\.mp3$/.test(filename)){
  event.respondWith((async()=>{
   let cache,whole;try{cache=await caches.open(GUIDE);whole=await cache.match(u.href)}catch{}
   // iOS requests media ranges. Serve a valid partial response from a fully cached MP3.
   if(whole){
    const range=r.headers.get('Range');if(!range)return whole;
    const m=/^bytes=(\d*)-(\d*)$/.exec(range);
    if(m){const bytes=await whole.arrayBuffer(),l=bytes.byteLength;let start=m[1]?Number(m[1]):Math.max(0,l-Number(m[2]||0)),end=m[1]&&m[2]?Math.min(l-1,Number(m[2])):l-1;
     if(start> end||start>=l)return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+l}});
     return new Response(bytes.slice(start,end+1),{status:206,headers:{'Content-Type':'audio/mpeg','Content-Range':'bytes '+start+'-'+end+'/'+l,'Content-Length':String(end-start+1),'Accept-Ranges':'bytes'}});
    }
   }
   const response=await fetch(r);if(response.status===200&&cache)try{await cache.put(u.href,response.clone())}catch{}return response;
  })());return;
 }
 if(voicePattern.test(filename)){
  event.respondWith((async()=>{const cache=await caches.open(filename.startsWith('vip-voice-model-')?MODEL:V);const canonical=new URL(filename,root).href;const old=await cache.match(canonical)||await cache.match(r);if(old)return old;const res=await fetch(r);if(res.ok)try{await cache.put(canonical,res.clone())}catch{};return res})());return;
 }
 // Network first for canonical public index. Never cache private query links or data.
 if(r.mode==='navigate'&&!u.search&&(filename===''||filename==='index.html')){
  event.respondWith((async()=>{
  const cache=await caches.open(SHELL),url=new URL('index.html',root).href,abort=new AbortController(),timer=setTimeout(()=>abort.abort(),3500);
  try{const res=await fetch(r,{signal:abort.signal});if(res.ok){await cache.put(url,res.clone());return res;}return await cache.match(url)||res;}
  catch(e){return await cache.match(url)||await (await caches.open(V)).match(url)||Response.error()}
  finally{clearTimeout(timer)}
 })());
 }
});
