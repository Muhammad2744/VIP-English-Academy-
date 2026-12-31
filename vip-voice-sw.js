// Only static voice files and the public app shell are cached, never student/account requests.
const V='vip-voice-static-v1';
const MODEL='vip-kokoro-q8-1';
const root=new URL('./',self.location.href);
const voicePattern=/^(?:vip-voice-(?:worker\.mjs|manifest\.json|config\.json|tokenizer\.json|tokenizer_config\.json|af_heart\.bin|bf_emma\.bin|model-\d\d\.bin|license\.txt|preview-(?:us|uk)\.mp3)|vip-kokoro-runtime\.mjs|ort-wasm-simd-threaded\.jsep\.(?:mjs|wasm))$/;
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('fetch',event=>{
 const r=event.request,u=new URL(r.url);
 if(r.method!=='GET'||u.origin!==root.origin||!u.pathname.startsWith(root.pathname))return;
 const filename=u.pathname.slice(root.pathname.length);
 if(voicePattern.test(filename)){
  event.respondWith((async()=>{const cache=await caches.open(filename.startsWith('vip-voice-model-')?MODEL:V);const old=await cache.match(r);if(old)return old;const res=await fetch(r);if(res.ok)try{await cache.put(r,res.clone())}catch{};return res})());return;
 }
 // Network first for canonical public index. Never cache private query links or data.
 if(r.mode==='navigate'&&!u.search&&(filename===''||filename==='index.html')){
  event.respondWith((async()=>{const cache=await caches.open(V);try{const res=await fetch(r);if(res.ok)await cache.put(new URL('index.html',root),res.clone());return res}catch(e){return await cache.match(new URL('index.html',root))||Response.error()}})());
 }
});
