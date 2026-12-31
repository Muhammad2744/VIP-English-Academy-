// VIP Academy's own local, dedicated text-to-speech worker.
// The only runtime/model files accessed are same-origin, integrity-pinned assets.
const nativeFetch=self.fetch.bind(self);
const base=new URL('./',self.location.href);
const CACHE='vip-kokoro-q8-1';
const modelPrefix='https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/main/';
let initPromise=null,currentJob=0;
function tell(type,extra={}){self.postMessage({type,...extra})}
async function local(name){
  const url=new URL(name,base).href;
  let cache;try{cache=await caches.open(name.startsWith('vip-voice-model-')?CACHE:'vip-voice-static-v1')}catch{}
  let hit=cache&&await cache.match(url);if(hit)return hit;
  const r=await nativeFetch(url,{cache:'force-cache'});if(!r.ok)throw new Error('Voice asset unavailable: '+name);
  if(cache)try{await cache.put(url,r.clone())}catch{}
  return r;
}
async function verifyPart(part){
  const r=await local(part.name);const data=await r.arrayBuffer();
  if(data.byteLength!==part.bytes)throw Error('Incomplete voice model download; retry the voice pack.');
  const h=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),x=>x.toString(16).padStart(2,'0')).join('');
  if(h!==part.sha256){try{await (await caches.open(CACHE)).delete(new URL(part.name,base).href)}catch{};throw Error('Voice model verification failed; retry download.')}
  return new Uint8Array(data);
}
async function modelResponse(){
  const manifest=await (await local('vip-voice-manifest.json')).json();
  if(manifest.modelBytes!==92361116||manifest.modelSha256!=='fbae9257e1e05ffc727e951ef9b9c98418e6d79f1c9b6b13bd59f5c9028a1478')throw Error('Unexpected voice model');
  let i=0,loaded=0;
  return new Response(new ReadableStream({async pull(ctrl){try{if(i>=manifest.parts.length){ctrl.close();return}
    const chunk=await verifyPart(manifest.parts[i++]);loaded+=chunk.byteLength;ctrl.enqueue(chunk);tell('progress',{percent:Math.round(loaded/manifest.modelBytes*88),stage:'Preparing voice engine'});
  }catch(e){ctrl.error(e)}}}),{headers:{'Content-Type':'application/octet-stream','Content-Length':String(manifest.modelBytes)}});
}
self.fetch=async (input,init)=>{
  const url=typeof input==='string'?input:input instanceof URL?input.href:input.url;
  if(url.startsWith(modelPrefix)){
    const f=new URL(url).pathname.split('/resolve/main/')[1];
    if(f==='onnx/model_quantized.onnx')return modelResponse();
    if(['config.json','tokenizer.json','tokenizer_config.json'].includes(f))return local('vip-voice-'+f);
    if(['voices/af_heart.bin','voices/bf_emma.bin'].includes(f))return local('vip-voice-'+f.split('/')[1]);
    throw Error('Unknown model asset '+f);
  }
  const u=new URL(url,base);
  if(u.origin===base.origin&&u.pathname.endsWith('ort-wasm-simd-threaded.jsep.wasm'))return local('ort-wasm-simd-threaded.jsep.wasm');
  return nativeFetch(input,init);
};
function init(){
 if(!initPromise)initPromise=(async()=>{
  tell('progress',{percent:0,stage:'Preparing voice engine'});
  const {KokoroTTS,env}=await import('./vip-kokoro-runtime.mjs');
  env.wasmPaths={mjs:new URL('ort-wasm-simd-threaded.jsep.mjs',base).href,wasm:new URL('ort-wasm-simd-threaded.jsep.wasm',base).href};
  const tts=await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX',{dtype:'q8',device:'wasm'});
  // Warm both intended voice files, making the accents available offline.
  await Promise.all(['vip-voice-af_heart.bin','vip-voice-bf_emma.bin'].map(async f=>{await (await local(f)).arrayBuffer()}));
  tell('ready');return tts;
 })().catch(e=>{initPromise=null;throw e});
 return initPromise;
}
function chunks(text){
 const out=[];let current='';
 // Keep sentence boundaries and avoid truncation (Kokoro phoneme token limit).
 for(const sentence of (text.match(/[^.!?]+[.!?]*\s*|[.!?]+/g)||[text])){
  for(const word of sentence.trim().split(/\s+/)){
   if(!word)continue;
   if(current.length+word.length+1>(out.length===0?64:145)){if(current)out.push(current);current=''}
   current+=(current?' ':'')+word;
  }
  if(current.length>=(out.length===0?40:75)&&/[.!?]$/.test(current)){out.push(current);current=''}
 }
 if(current)out.push(current);return out;
}
let chain=Promise.resolve();
self.onmessage=e=>{
 const m=e.data||{};
 if(m.type==='cancel'){currentJob=m.id;return}
 if(m.type==='prepare'){init().catch(err=>tell('error',{id:m.id,message:String(err.message||err)}));return}
 if(m.type!=='speak')return;
 currentJob=m.id;
 chain=chain.catch(()=>{}).then(async()=>{
  const id=m.id;
  try{
   const tts=await init();if(currentJob!==id)return;
   const paragraphs=chunks(String(m.text||'').trim());
   const voice=m.accent==='en-GB'?'bf_emma':'af_heart',speed=m.slow?.8:1;
   for(let i=0;i<paragraphs.length;i++){
    if(currentJob!==id)return;
    const a=await tts.generate(paragraphs[i],{voice,speed});
    if(currentJob!==id)return;
    const float=Float32Array.from(a.audio);
    if(!float.length)throw Error('The voice engine returned no audio');
    self.postMessage({type:'audio',id,index:i,total:paragraphs.length,sampleRate:a.sampling_rate||24000,pcm:float.buffer},[float.buffer]);
   }
   if(currentJob===id)tell('done',{id});
  }catch(e){tell('error',{id,message:String(e.message||e)})}
 });
};
