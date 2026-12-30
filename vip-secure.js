'use strict';
const $=id=>document.getElementById(id), msg=t=>{$('notice').textContent=t}, email=v=>String(v||'').trim().toLowerCase(), ownEmails=new Set(['mazzam1063@gmail.com','mazzam1064@gmail.com']);
const emailOk=x=>/^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test(x)&&x.length<=254;
const enc=new TextEncoder(), sha=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',typeof bytes==='string'?enc.encode(bytes):bytes)),x=>x.toString(16).padStart(2,'0')).join('');
const token=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');
const day=86400000;
const days=v=>{const n=Number(v);if(!Number.isInteger(n)||n<1||n>366)throw Error('Use 1–366 whole days.');return n};
const expectEmail=v=>{let e=email(v);if(!emailOk(e))throw Error('Enter a valid email.');return e};
const data=form=>Object.fromEntries(new FormData(form));
let auth,db,current=null,isOwner=false,manifest=null,sessionEpoch=0,frameOpen=false;
let pendingInvite=location.hash.match(/^#invite=([a-f0-9]{64})$/)?.[1]||'';
const fieldNames=['completedLessons','masteredVocab','readingLogs','kidsProgress','hlrMemory','mistakesLog','proficiency','gamification','xp','streak','activeTrack','activeTab','assignments','personalDriveUrl','personalNotionUrl','referrals','bookAnnotations','bookPositions','darkMode','region','voiceCast','kidsSoundOn','activeVideoYtId','bgSurface','bgWallpaper'];
const time=ms=>firebase.firestore.Timestamp.fromMillis(ms), stamp=()=>firebase.firestore.FieldValue.serverTimestamp(), ref=(c,i)=>db.collection(c).doc(i);
const get=(c,i)=>ref(c,i).get({source:'server'});
const status=(code,body)=>({ok:code>=200&&code<300,status:code,json:async()=>body});
const windowData=n=>{const now=Date.now();return {startsAt:time(now-1000),expiresAt:time(now+days(n)*day-1000),revoked:false}};
const b64=bytes=>{let s='';for(let i=0;i<bytes.length;i+=32768)s+=String.fromCharCode(...bytes.subarray(i,i+32768));return btoa(s)};
const bytesFrom64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
function allowData(d){if(!d||Array.isArray(d)||typeof d!=='object')throw Error('Invalid progress');const out={};for(const k of fieldNames)if(Object.hasOwn(d,k))out[k]=d[k];let json=JSON.stringify(out);if(enc.encode(json).length>350000)throw Error('Progress exceeds safe size');return JSON.parse(json)}
function ownUser(){if(!current||!auth.currentUser||auth.currentUser.uid!==current.uid||!current.emailVerified)throw Error('Verified sign-in required');return current}
function ownerUser(){const u=ownUser();if(!isOwner)throw Error('Owner access required');return u}
function button(id,fn){$(id).addEventListener('click',async e=>{e.preventDefault();const b=e.currentTarget;b.disabled=true;try{await fn()}catch(err){msg(err?.code==='permission-denied'?'Access denied. Check account or membership.':err?.message||'Could not complete request.')}finally{b.disabled=false}})}
function form(id,fn){$(id).addEventListener('submit',async e=>{e.preventDefault();if(!e.target.reportValidity())return;const b=e.target.querySelector('button:not([type=button])');if(b)b.disabled=true;try{await fn(data(e.target))}catch(err){msg(err?.code==='permission-denied'?'Permission denied. Check the verified owner account.':err?.message||'Could not complete request.')}finally{if(b)b.disabled=false}})}
async function checkAccess(){
 const u=ownUser(); const epoch=sessionEpoch;manifest=null;
 $('enter').hidden=true;$('membershipStatus').textContent='Checking your access…';
 try {const m=await get('vip2_content','manifest');if(epoch!==sessionEpoch||u.uid!==auth.currentUser?.uid)return;
 if(!m.exists){$('membershipStatus').textContent='Learning release is being prepared.';return;}
 const verified=m.data();if(verified.sha256!==EXPECTED_SHA)throw Error('Release version mismatch');manifest=verified;
 $('membershipStatus').textContent=isOwner?'Owner access active.':'Your learning access is active.';$('enter').hidden=false;
 }catch(e){if(epoch!==sessionEpoch)return;$('membershipStatus').textContent=e.code==='permission-denied'?'No active subscription. Contact the academy owner for payment approval or an invitation.':'Unable to verify access. Connect to the internet and try again.';}
 $('redeem').hidden=!pendingInvite;
}
async function refreshUser(u){
 const epoch=++sessionEpoch;studioAnalyticsReset();current=u;isOwner=false;manifest=null;window.vipClosePortal('',false);$('studentVault').hidden=true;$('ownerStudio').hidden=true;studioLearners=[];studioSelected='';$('studioDetail').hidden=true;
 $('auth').hidden=!!u;$('account').hidden=!u;$('owner').hidden=true;$('verify').hidden=true;$('membership').hidden=true;
 if(!u){msg('Sign in or create your student account.');return}
 $('accountEmail').textContent=u.email||'Account';
 if(!u.emailVerified){$('verify').hidden=false;msg('Please verify your email before accessing lessons.');return;}
 const claims=await u.getIdTokenResult(true);if(epoch!==sessionEpoch)return;
 isOwner=ownEmails.has(email(u.email))||claims.claims.role==='owner';$('accountTitle').textContent=isOwner?'Academy owner':'Your student account';$('owner').hidden=!isOwner;$('membership').hidden=false;$('redeem').hidden=!pendingInvite;
 msg('Signed in securely.');await checkAccess();if(epoch!==sessionEpoch)return;if(isOwner){$('ownerStudio').hidden=false;studioRefresh().catch(()=>studioNotice('Dashboard unavailable. Verify the new security release is deployed.'));}else{$('studentVault').hidden=false;studioLoadVault().catch(()=>studioUserNotice('Study vault unavailable until the secure release is deployed.'));}try{const p=await get('vip2_public','settings');if(epoch===sessionEpoch&&p.exists)$('paymentInstructions').textContent=p.data().instructions||''}catch{};
}
window.vipClosePortal=(reason='',show=true)=>{if(frameOpen)studioFlushAnalytics();const f=$('lessonFrame');f.hidden=true;frameOpen=false;f.removeAttribute('srcdoc');$('shell').hidden=false;if(reason&&show)msg(reason)};
async function openPortal(){
 ownUser();const epoch=sessionEpoch;await checkAccess();if(!manifest)throw Error('Active access required.');
 const m=manifest;if(!Array.isArray(m.parts)||m.parts.length<1||m.parts.length>12||m.parts.some(x=>!/^portal-[a-f0-9]{64}-\d+$/.test(x)))throw Error('Invalid content manifest');
 const all=await Promise.all(m.parts.map(id=>get('vip2_content',id)));if(epoch!==sessionEpoch||!current)throw Error('Sign in again.');
 if(all.some(x=>!x.exists||typeof x.data()?.chunk!=='string'))throw Error('Course content incomplete.');
 const bytes=bytesFrom64(all.map(x=>x.data().chunk).join(''));if(await sha(bytes)!==EXPECTED_SHA)throw Error('Learning content integrity check failed.');
 const markup=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
 if(!isOwner){await studioRegister(ownUser());}const v={uid:current.uid,email:current.email,name:current.displayName||current.email.split('@')[0],expiresAt:null,section:null};
 const serialized=JSON.stringify(v).replace(/</g,'\\u003c').replace(/>/g,'\\u003e').replace(/&/g,'\\u0026');
 const f=$('lessonFrame');f.srcdoc=markup.replace('/*__VIP_IDENTITY__*/','window.VIP_IDENTITY='+serialized+';');f.hidden=false;$('shell').hidden=true;frameOpen=true;studioAnalyticsStart(ownUser());
}
async function readProgress(u){
 const r=ref('vip2_progress',u.uid), existing=await r.get({source:'server'});if(existing.exists)return {version:existing.data().version,data:allowData(existing.data().data)};
 const old=await get('student_progress',u.uid);let prior=old.exists?allowData(old.data()):{}; 
 // Import only a local cache explicitly bound to this same verified Firebase UID and email.
 try{const a=JSON.parse(localStorage.getItem('vipEnglishAcademyState_v6')||'null');if(a?.currentUser?.uid===u.uid&&email(a.currentUser.email)===email(u.email)){const l=allowData(a);for(const k of fieldNames)if(!Object.hasOwn(prior,k)&&Object.hasOwn(l,k))prior[k]=l[k];}}catch{}
 if(!Object.keys(prior).length)return {version:0,data:{}};
 return db.runTransaction(async tx=>{const fresh=await tx.get(r);if(fresh.exists)return {version:fresh.data().version,data:allowData(fresh.data().data)};tx.set(r,{version:1,data:prior,updatedAt:stamp()});return {version:1,data:prior}});
}
window.vipApi=async(path,options={})=>{
 try{
 const u=ownUser();const method=options.method||'GET';
 if(path==='/api/logout'){await auth.signOut();return status(200,{ok:true})}
 if(path==='/api/status'){const d=await get('vip2_content','manifest');return status(d.exists?200:403,{allowed:d.exists,uid:u.uid,expiresAt:null})}
 if(path==='/api/progress'){
  // A student may retrieve their existing progress, but editing requires current entitlement.
  const permit=await get('vip2_content','manifest');if(!permit.exists)return status(403,{});
  if(method==='GET')return status(200,await readProgress(u));
  if(method==='POST'){const body=JSON.parse(options.body||'{}'),version=body.version,next=allowData(body.data);if(!Number.isSafeInteger(version)||version<0)return status(400,{});const r=ref('vip2_progress',u.uid);
  return db.runTransaction(async tx=>{const snap=await tx.get(r),prev=snap.exists?snap.data():{version:0,data:{}};if(prev.version!==version)return status(409,{version:prev.version,data:allowData(prev.data)});if(prev.version>0&&JSON.stringify(allowData(prev.data))===JSON.stringify(next))return status(200,{version:prev.version,data:next});studioBackupWrite(tx,u,prev);tx.set(r,{version:version+1,data:next,updatedAt:stamp()});return status(200,{version:version+1,data:next})});}
 }
 return status(404,{});
 }catch(e){return status(e?.code==='permission-denied'?403:503,{error:'Access unavailable'})}
};
async function redeem(){
 const u=ownUser();if(!pendingInvite)throw Error('No invitation found.');const id=await sha(pendingInvite),r=ref('vip2_invites',id),c=ref('vip2_claims',email(u.email));await db.runTransaction(async tx=>{const x=await tx.get(r);if(!x.exists)throw Error('Invitation unavailable.');const a=x.data();if(a.usedBy||a.revoked||a.email!==email(u.email)||a.expiresAt.toMillis()<=Date.now())throw Error('Invitation expired or belongs to another account.');tx.update(r,{usedBy:u.uid,usedAt:stamp()});tx.set(c,{inviteId:id,uid:u.uid,claimedAt:stamp()})});
 pendingInvite='';history.replaceState(null,'',location.pathname+location.search);msg('Invitation activated.');await checkAccess();
}
async function recordPayment(tx,r,info){const x=await tx.get(r);if(x.exists)throw Error('This payment reference was already used.');tx.set(r,{...info,verifiedBy:ownerUser().uid,verifiedAt:stamp()})}
async function paymentKey(v){const r=String(v||'').trim();if(r.length<5||r.length>160)throw Error('Enter a valid payment reference.');return sha(r.toLowerCase())}
function members(payer,text,seats){let a=[expectEmail(payer),...String(text||'').split(/[\n,;]/).map(x=>x.trim()).filter(Boolean).map(expectEmail)];if(new Set(a).size!==a.length)throw Error('Each family member must have a different email.');if(a.length>seats)throw Error('Family seat limit exceeded.');return a;}
form('login',async v=>{await auth.signInWithEmailAndPassword($('email').value.trim(),$('password').value);$('password').value=''});
button('create',async()=>{let e=expectEmail($('email').value),p=$('password').value;if(p.length<8)throw Error('Choose at least 8 characters.');const c=await auth.createUserWithEmailAndPassword(e,p);$('password').value='';await c.user.sendEmailVerification();msg('Verification email sent.')});
button('reset',async()=>{await auth.sendPasswordResetEmail(expectEmail($('email').value));msg('If the account exists, check its email.')});
button('google',async()=>{await auth.signInWithPopup(new firebase.auth.GoogleAuthProvider())});button('apple',async()=>{await auth.signInWithPopup(new firebase.auth.OAuthProvider('apple.com'))});
button('sendVerify',async()=>{await current.sendEmailVerification();msg('Verification email sent.')});button('recheck',async()=>{await current.reload();await refreshUser(auth.currentUser)});button('signout',async()=>{await auth.signOut();msg('Signed out.')});button('refresh',checkAccess);button('enter',openPortal);button('redeem',redeem);
form('grantForm',async v=>{ownerUser();if(v.confirmed!=='on')throw Error('Verify payment first.');const id=expectEmail(v.email),key=await paymentKey(v.ref),w=windowData(v.days);await db.runTransaction(async tx=>{const p=ref('vip2_payment_refs',key),g=ref('vip2_grants',id),old=await tx.get(g);await recordPayment(tx,p,{kind:'individual',email:id});const prev=old.data();tx.set(g,{...w,expiresAt:prev&&!prev.revoked&&prev.expiresAt.toMillis()>w.expiresAt.toMillis()?prev.expiresAt:w.expiresAt,kind:'payment',reference:key})});msg('Verified individual subscription granted.')});
form('inviteForm',async v=>{ownerUser();const id=token(),hash=await sha(id),w=windowData(v.days);await ref('vip2_invites',hash).set({...w,email:expectEmail(v.email),usedBy:null});const url=new URL('./',location.href);url.hash='invite='+id;$('inviteOut').textContent=url.href+'\nInvitation ID: '+hash;$('copyInvite').hidden=false;$('copyInvite').dataset.link=url.href;msg('Private link created. Only the matching verified email can redeem it.')});
button('copyInvite',async()=>{await navigator.clipboard.writeText($('copyInvite').dataset.link);msg('Invitation copied.')});
form('familyForm',async v=>{ownerUser();if(v.confirmed!=='on')throw Error('Verify payment first.');const payer=expectEmail(v.payer),seats=Number(v.seats);if(![3,4].includes(seats))throw Error('Choose 3 or 4 family seats.');const list=members(payer,v.members,seats),key=await paymentKey(v.ref),w=windowData(v.days),id=token();await db.runTransaction(async tx=>{const refs=list.map(e=>ref('vip2_members',e)),existing=await Promise.all(refs.map(r=>tx.get(r)));if(existing.some(s=>s.exists&&s.data().expiresAt.toMillis()>Date.now()))throw Error('A member already has a family membership. Remove them from the other plan first.');await recordPayment(tx,ref('vip2_payment_refs',key),{kind:'family',payer,familyId:id});tx.set(ref('vip2_families',id),{...w,payer,seatLimit:seats,members:list});refs.forEach(r=>tx.set(r,{familyId:id,expiresAt:w.expiresAt}));});$('familyOut').textContent='Family ID: '+id;msg('Family subscription created; each member uses their own verified account.')});
form('familyEdit',async v=>{ownerUser();const id=String(v.id).trim();if(!/^[a-f0-9]{64}$/.test(id))throw Error('Enter the exact family ID.');await db.runTransaction(async tx=>{const r=ref('vip2_families',id),old=await tx.get(r);if(!old.exists||old.data().revoked)throw Error('Family unavailable.');const f=old.data(),list=members(f.payer,v.members,f.seatLimit),union=[...new Set([...f.members,...list])];const rr=union.map(e=>ref('vip2_members',e)),ss=await Promise.all(rr.map(r=>tx.get(r)));for(let i=0;i<union.length;i++)if(list.includes(union[i])&&ss[i].exists&&ss[i].data().familyId!==id&&ss[i].data().expiresAt.toMillis()>Date.now())throw Error('Member already belongs to another family.');tx.update(r,{members:list});for(let i=0;i<union.length;i++){if(list.includes(union[i]))tx.set(rr[i],{familyId:id,expiresAt:f.expiresAt});else if(ss[i].exists&&ss[i].data().familyId===id)tx.delete(rr[i])}});msg('Family members updated.')});
button('familyRevoke',async()=>{ownerUser();const id=$('familyEdit').elements.id.value.trim();if(!/^[a-f0-9]{64}$/.test(id))throw Error('Enter family ID.');await db.runTransaction(async tx=>{const r=ref('vip2_families',id),s=await tx.get(r);if(!s.exists)throw Error('Family unavailable.');const refs=s.data().members.map(e=>ref('vip2_members',e)),vals=await Promise.all(refs.map(r=>tx.get(r)));tx.update(r,{revoked:true});refs.forEach((r,i)=>{if(vals[i].exists&&vals[i].data().familyId===id)tx.delete(r)})});msg('Family access revoked.')});
form('revokeForm',async v=>{ownerUser();await ref('vip2_grants',expectEmail(v.email)).update({revoked:true});msg('Individual access revoked.')});
form('revokeInviteForm',async v=>{ownerUser();if(!/^[a-f0-9]{64}$/.test(v.id))throw Error('Invalid invitation ID.');await ref('vip2_invites',v.id).update({revoked:true});msg('Invitation revoked.')});
form('paymentSettings',async v=>{ownerUser();const instructions=String(v.instructions||'').trim();if(instructions.length>2000)throw Error('Payment instructions too long.');await ref('vip2_public','settings').set({instructions});msg('Payment instructions updated.')});
button('legacyReview',async()=>{ownerUser();const snap=await db.collection('student_progress').where('unlocked','==',true).get({source:'server'});const found=new Map();for(const d of snap.docs){const x=d.data(),e=email(x.email),refId=String(x.entitlements?.paymentRef||'');if(emailOk(e)&&x.entitlements?.paid===true&&x.entitlements?.verifiedByServer===true&&x.trialActive!==true&&refId&&!['OWNER','SERVER_VERIFIED'].includes(refId))found.set(e,refId)}const host=$('legacyRecords');host.replaceChildren();const p=document.createElement('p');p.textContent=found.size+' verified legacy payment records. No access has been granted automatically.';host.append(p);for(const [e,r] of found){const b=document.createElement('button');b.className='secondary';b.type='button';b.textContent='Review '+e;b.onclick=()=>{const f=$('grantForm');f.elements.email.value=e;f.elements.ref.value=r;f.elements.confirmed.checked=false;f.closest('details').open=true;f.scrollIntoView({behavior:'smooth'});msg('Review this payment and choose its remaining duration before granting access.')};host.append(b)}});
button('seedUpload',async()=>{ownerUser();const f=$('seed').files[0];if(!f)throw Error('Choose the verified release file.');const bytes=new Uint8Array(await f.arrayBuffer());if(await sha(bytes)!==EXPECTED_SHA)throw Error('Release file does not match expected SHA-256.');const raw=b64(bytes),parts=[],batch=db.batch();for(let i=0;i<raw.length;i+=290000){const id='portal-'+EXPECTED_SHA+'-'+parts.length;parts.push(id);batch.set(ref('vip2_content',id),{chunk:raw.slice(i,i+290000)});}batch.set(ref('vip2_content','manifest'),{version:'2.0.1',sha256:EXPECTED_SHA,parts,readyAt:stamp()});await batch.commit();msg('Protected lesson release uploaded and verified.');await checkAccess()});
window.addEventListener('offline',()=>{if(frameOpen)window.vipClosePortal('Internet connection is required to verify your protected learning access.');});document.addEventListener('visibilitychange',async()=>{if(!document.hidden&&frameOpen){const r=await window.vipApi('/api/status');if(!r.ok)window.vipClosePortal('Your access could not be verified.')}});setInterval(async()=>{if(frameOpen){const r=await window.vipApi('/api/status');if(!r.ok)window.vipClosePortal('Your subscription ended or access could not be verified.')}},60000);
'use strict';
// Loaded by the authenticated shell. Never called from the public legacy page.
const studioSections=['learn','practice','videos','library','profile','assignments','kids','other'];
const studioLabels={learn:'Learn',practice:'Practice',videos:'Videos',library:'Library',profile:'Profile',assignments:'Assignments',kids:'Kids',other:'Other'};
const studioBlank=()=>Object.fromEntries(studioSections.map(k=>[k,{views:0,clicks:0,seconds:0}]));
const studioSafeNum=v=>Number.isFinite(v)&&v>=0?Math.floor(v):0;
const studioDuration=n=>{n=studioSafeNum(n);return n<60?n+'s':n<3600?Math.floor(n/60)+'m '+n%60+'s':Math.floor(n/3600)+'h '+Math.floor(n%3600/60)+'m'};
const studioDate=t=>t?.toDate?new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'}).format(t.toDate()):'Not yet recorded';
const studioColor=['#58cc02','#28aee9','#9e79fa','#e9a34d','#48c5ac','#ed7183','#8ecf59','#a9afb9'];
const studioFilesMax=360000,studioSlots=['1','2','3','4','5','6','7','8'];
const studioTypes=['application/pdf','image/png','image/jpeg','text/plain'];
const studioRef=(c,u,sub,id)=>db.collection(c).doc(u).collection(sub).doc(id);
const studioRows=(c,u,sub)=>db.collection(c).doc(u).collection(sub).get({source:'server'});
const studioE=(tag,cls,txt)=>{let e=document.createElement(tag);if(cls)e.className=cls;if(txt!==undefined)e.textContent=txt;return e};
const studioButton=(label,fn,cls='secondary studio-action')=>{const b=studioE('button',cls,label);b.type='button';b.addEventListener('click',async()=>{b.disabled=true;try{await fn()}catch(e){msg(e?.code==='permission-denied'?'Access denied. Check the verified account.':e?.message||'Action failed.')}finally{b.disabled=false}});return b};
const studioNotice=t=>{const n=$('studioNotice');if(n)n.textContent=t};
const studioUserNotice=t=>{const n=$('vaultNotice');if(n)n.textContent=t;msg(t)};
function studioDownload(filename,blob){
 const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;
 a.download=String(filename).replace(/[\\/:*?"<>|\u0000-\u001f]/g,'_').slice(0,125);a.rel='noopener';
 document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
}
function studioJson(name,data){studioDownload(name,new Blob([JSON.stringify(data,null,2)],{type:'application/json'}))}
let studioLearners=[],studioSelected='',studioEpoch=0;
async function studioRefresh(){
 const owner=ownerUser(),epoch=++studioEpoch;studioNotice('Reading verified learner directory and metrics…');
 const [regs,progress,activity,prefs]=await Promise.all(['vip2_registry','vip2_progress','vip2_activity','vip2_activity_prefs'].map(c=>db.collection(c).limit(250).get({source:'server'})));
 if(epoch!==studioEpoch||current?.uid!==owner.uid||!isOwner)return;
 const p=new Map(progress.docs.map(d=>[d.id,d.data()])),a=new Map(activity.docs.map(d=>[d.id,d.data()])),consents=new Map(prefs.docs.map(d=>[d.id,d.data().enabled]));
 studioLearners=regs.docs.map(d=>{const r=d.data(),pr=p.get(d.id)||{},act=a.get(d.id)||{},consent=consents.get(d.id)===true;const sections=Object.fromEntries(studioSections.map(k=>[k,{views:studioSafeNum(act.sections?.[k]?.views),clicks:studioSafeNum(act.sections?.[k]?.clicks),seconds:studioSafeNum(act.sections?.[k]?.seconds)}]));return{uid:d.id,email:r.email||'Learner',joinedAt:r.joinedAt,progressVersion:studioSafeNum(pr.version),lessons:Array.isArray(pr.data?.completedLessons)?pr.data.completedLessons.length:0,xp:studioSafeNum(pr.data?.xp),track:pr.data?.activeTrack||'Not started',consent,visits:studioSafeNum(act.visits),lastSeen:act.lastSeen,sections}});
 studioLearners.sort((a,b)=>studioTotal(b,'seconds')-studioTotal(a,'seconds')||a.email.localeCompare(b.email));studioRender();
 studioNotice('Verified directory loaded. Activity is approximate and only recorded after opt-in. Unregistered legacy accounts are not counted as paid learners.');
}
function studioTotal(x,k){return Object.values(x.sections||{}).reduce((n,v)=>n+studioSafeNum(v[k]),0)}
function studioMetric(label,value,sub){const e=studioE('article','studio-stat');e.append(studioE('span','studio-stat-label',label),studioE('strong','studio-stat-number',String(value)),studioE('span','studio-stat-sub',sub));return e}
function studioChart(host,sections,metric='seconds'){
 host.replaceChildren();const max=Math.max(1,...studioSections.map(k=>studioSafeNum(sections[k]?.[metric])));
 for(let idx=0;idx<studioSections.length;idx++){const k=studioSections[idx],v=studioSafeNum(sections[k]?.[metric]),r=studioE('div','studio-bar-row'),l=studioE('div','studio-bar-label');l.append(studioE('span','',studioLabels[k]),studioE('strong','',metric==='seconds'?studioDuration(v):String(v)));const rail=studioE('div','studio-bar-track'),fill=studioE('div','studio-bar-fill');fill.style.width=(100*v/max)+'%';fill.style.background=studioColor[idx];rail.append(fill);r.append(l,rail);host.append(r)}
}
function studioRender(){
 if(!isOwner)return;const learners=studioLearners,stats=$('studioStats'),agg=studioBlank();stats.replaceChildren();
 for(const x of learners)for(const k of studioSections)for(const m of ['views','clicks','seconds'])agg[k][m]+=x.sections[k][m];
 stats.append(studioMetric('Learners',learners.length,'Verified directory'),studioMetric('Visits',learners.reduce((n,x)=>n+x.visits,0),'Recorded sessions'),studioMetric('Active study',studioDuration(learners.reduce((n,x)=>n+studioTotal(x,'seconds'),0)),'Visible, recent interaction'),studioMetric('Lesson completions',learners.reduce((n,x)=>n+x.lessons,0),'Saved progress'));
 studioChart($('studioChart'),agg,$('studioMetric').value);
 const q=$('studioSearch').value.trim().toLowerCase(),host=$('studioStudents');host.replaceChildren();
 const visible=learners.filter(x=>x.email.toLowerCase().includes(q));$('studioCount').textContent=visible.length+' learners';
 if(!visible.length){host.append(studioE('p','studio-empty',q?'No matching learners.':'No learners have entered the new verified workspace yet. Existing accounts are preserved.'));return}
 for(const x of visible){const row=studioE('button','studio-person');row.type='button';row.setAttribute('aria-pressed',String(studioSelected===x.uid));const avatar=studioE('span','studio-avatar',x.email.slice(0,1).toUpperCase()),body=studioE('span','studio-person-main');body.append(studioE('strong','',x.email),studioE('small','',x.consent?'Analytics enabled · '+x.lessons+' lessons':'No active analytics opt-in · '+x.lessons+' lessons'));const meta=studioE('span','studio-person-meta');meta.append(studioE('strong','',studioDuration(studioTotal(x,'seconds'))),studioE('small','',x.visits+' visits'));row.append(avatar,body,meta);row.onclick=()=>studioSelect(x.uid);host.append(row)}
}
async function studioSelect(uid){
 ownerUser();const x=studioLearners.find(l=>l.uid===uid);if(!x)return;
 studioSelected=uid;studioRender();const target=$('studioDetail');target.hidden=false;$('studioStudentName').textContent=x.email;
 const stats=$('studioStudentStats');stats.replaceChildren(studioMetric('Visits',x.visits,'Recorded'),studioMetric('Learning clicks',studioTotal(x,'clicks'),'Controls only'),studioMetric('Active time',studioDuration(studioTotal(x,'seconds')),'Estimated'),studioMetric('Lessons',x.lessons,'Synced'));
 $('studioStudentMeta').textContent='Course: '+x.track+' · XP: '+x.xp+' · Progress version: '+x.progressVersion+' · Last activity: '+studioDate(x.lastSeen);
 studioChart($('studioStudentChart'),x.sections,$('studioMetric').value);
 const files=$('studioStudentFiles');files.replaceChildren(studioE('p','studio-empty','Loading submitted work…'));const selected=uid;
 try{const snaps=await studioRows('vip2_submissions',uid,'slots');if(studioSelected!==selected||!isOwner)return;studioFileList(files,snaps.docs.map(d=>({slot:d.id,...d.data()})),false,uid)}catch{if(studioSelected===selected)files.replaceChildren(studioE('p','studio-empty','Could not read submissions. Check access.'))}
 target.scrollIntoView({block:'start',behavior:'smooth'});
}
function studioExport(){
 ownerUser();studioJson('VIP-Academy-classroom-analytics.json',{exportedAt:new Date().toISOString(),definition:'Client-reported active time, visits and broad section clicks. No typed content or URL history.',learners:studioLearners.map(x=>({email:x.email,lessons:x.lessons,xp:x.xp,progressVersion:x.progressVersion,track:x.track,analyticsEnabled:x.consent,visits:x.visits,sections:x.sections,lastSeen:x.lastSeen?.toDate?.().toISOString()||null}))});msg('Classroom analytics export created.');
}
async function studioFileDownload(uid,slot){
 const u=ownUser();if(u.uid!==uid&&!isOwner)throw Error('Access denied.');
 const x=await studioRef('vip2_submissions',uid,'slots',slot).get({source:'server'});if(!x.exists)throw Error('File not found.');
 const d=x.data(),bytes=bytesFrom64(d.payload);if(bytes.length!==d.size||await sha(bytes)!==d.sha256)throw Error('File integrity check failed. No download.');
 studioDownload(d.name,new Blob([bytes],{type:'application/octet-stream'}));
}
function studioFileList(host,items,student,uid){
 host.replaceChildren();if(!items.length){host.append(studioE('p','studio-empty',student?'No assignments shared yet.':'No files explicitly shared by this learner.'));return}
 for(const d of items.sort((a,b)=>Number(a.slot)-Number(b.slot))){const row=studioE('div','studio-file'),left=studioE('div','studio-file-info');left.append(studioE('strong','',d.name),studioE('small','',Math.ceil(d.size/1024)+' KB · Slot '+d.slot+' · '+studioDate(d.submittedAt)));const actions=studioE('div','studio-file-actions');actions.append(studioButton('Download',()=>studioFileDownload(uid,d.slot)));if(student)actions.append(studioButton('Withdraw',async()=>{if(!confirm('Withdraw this submission? The Academy owner will no longer see it here. Already downloaded copies cannot be recalled.'))return;const u=ownUser();await studioRef('vip2_submissions',u.uid,'slots',d.slot).delete();await studioLoadVault();studioUserNotice('Submission withdrawn.')}));row.append(left,actions);host.append(row)}
}
async function studioUpload(){
 const u=ownUser();if(isOwner)throw Error('Student submission only.');
 const f=$('studioFile').files[0],slot=$('studioSlot').value;if(!f||!studioSlots.includes(slot))throw Error('Choose a file and slot.');
 if(!studioTypes.includes(f.type)||f.size<1||f.size>studioFilesMax)throw Error('Choose a PDF, JPEG, PNG or TXT file up to 360 KB.');
 if(!$('studioShareConfirm').checked)throw Error('Confirm this student work will be visible to the Academy owner.');
 const ref=studioRef('vip2_submissions',u.uid,'slots',slot),old=await ref.get({source:'server'});if(old.exists&&!confirm('Replace the existing file in slot '+slot+'? Download it first if you want a copy.'))return;
 const bytes=new Uint8Array(await f.arrayBuffer()),name=f.name.replace(/[\\/:*?"<>|\u0000-\u001f]/g,'_').slice(0,120);
 const record={email:email(u.email),name,mime:f.type,size:bytes.length,sha256:await sha(bytes),payload:b64(bytes),submittedAt:stamp()};
 await ref.set(record);$('studioFile').value='';$('studioShareConfirm').checked=false;await studioLoadVault();studioUserNotice('Assignment shared successfully with the Academy owner.');
}
async function studioLoadVault(){
 const u=ownUser();if(isOwner)return;const epoch=sessionEpoch;
 const [p,files,backups,consent]=await Promise.all([get('vip2_progress',u.uid),studioRows('vip2_submissions',u.uid,'slots'),studioRows('vip2_backups',u.uid,'versions'),get('vip2_activity_prefs',u.uid)]);
 if(epoch!==sessionEpoch||current?.uid!==u.uid)return;
 analyticsEnabled=consent.exists&&consent.data().enabled===true;$('studioAnalytics').checked=analyticsEnabled;
 const progress=p.exists?p.data():{version:0,data:{}};$('studioBackupStatus').textContent=progress.version?'Cloud progress version '+progress.version+' · '+studioDate(progress.updatedAt):'No cloud progress checkpoint yet.';
 studioFileList($('studioOwnFiles'),files.docs.map(d=>({slot:d.id,...d.data()})),true,u.uid);
 const history=$('studioBackupHistory');history.replaceChildren();
 const list=backups.docs.map(d=>({slot:d.id,...d.data()})).sort((a,b)=>b.version-a.version);
 if(!list.length)history.append(studioE('p','studio-empty','No older checkpoints yet. Three rotating versions are kept once progress changes.'));
 for(const b of list){const row=studioE('div','studio-file'),left=studioE('div','studio-file-info');left.append(studioE('strong','','Version '+b.version),studioE('small','',studioDate(b.savedAt)));const actions=studioE('div','studio-file-actions');actions.append(studioButton('Export',()=>studioJson('VIP-study-version-'+b.version+'.json',{version:b.version,data:allowData(b.data),savedAt:b.savedAt?.toDate?.().toISOString()})),studioButton('Restore',()=>studioRestore(b.slot,b.version)));row.append(left,actions);history.append(row)}
}
async function studioExportOwn(){const u=ownUser(),p=await get('vip2_progress',u.uid);if(!p.exists)throw Error('No saved progress yet.');const d=p.data();studioJson('VIP-my-study-backup.json',{version:d.version,data:allowData(d.data),exportedAt:new Date().toISOString()});studioUserNotice('Your private progress export is ready.')}
async function studioRestore(slot,version){
 const u=ownUser();if(!confirm('Restore progress version '+version+'? This replaces current study progress; the current version is kept as a backup.'))return;
 const permit=await get('vip2_content','manifest');if(!permit.exists)throw Error('Active access is required to restore progress.');
 const result=await db.runTransaction(async tx=>{const r=ref('vip2_progress',u.uid),b=studioRef('vip2_backups',u.uid,'versions',slot),pr=await tx.get(r),bk=await tx.get(b);if(!pr.exists||!bk.exists||bk.data().version!==version)throw Error('Checkpoint no longer available. Refresh first.');const prev=pr.data(),next=allowData(bk.data().data);studioBackupWrite(tx,u,prev);tx.set(r,{version:prev.version+1,data:next,updatedAt:stamp()});return {version:prev.version+1,data:next}});
 const key='vipCandidateProgress_v1_'+encodeURIComponent(u.uid);let local={};try{local=JSON.parse(localStorage.getItem(key)||'{}')}catch{};for(const k of fieldNames)delete local[k];try{localStorage.setItem(key,JSON.stringify({...local,...result.data}));localStorage.setItem(key+'_sync',JSON.stringify(result))}catch{};await studioLoadVault();studioUserNotice('Checkpoint restored. Your former progress remains in the rolling backups.');
}
function studioBackupWrite(tx,u,prev){if(prev.version>0)tx.set(studioRef('vip2_backups',u.uid,'versions',String(prev.version%3)),{version:prev.version,data:allowData(prev.data),savedAt:stamp()})}
async function studioRegister(u){if(isOwner)return;const r=ref('vip2_registry',u.uid);await db.runTransaction(async tx=>{const snap=await tx.get(r);if(!snap.exists)tx.set(r,{email:email(u.email),joinedAt:stamp()})});}
let analyticsEnabled=false,analyticsUid='',analyticsSection='learn',analyticsLastInput=0,analyticsLastTick=0,analyticsVisitAt=0,analyticsPending={visits:0,sections:studioBlank()},analyticsBusy=false,analyticsBatch=null;
const studioSection=x=>({path:'learn',learn:'learn',practice:'practice',videos:'videos',books:'library',library:'library',profile:'profile',assignments:'assignments',kids:'kids',vocab:'practice',translator:'practice',workspace:'other'})[x]||'other';
function studioAnalyticsReset(){analyticsEnabled=false;analyticsUid='';analyticsSection='learn';analyticsLastInput=0;analyticsLastTick=0;analyticsVisitAt=0;analyticsPending={visits:0,sections:studioBlank()};analyticsBatch=null;analyticsBusy=false}
function studioAnalyticsStart(u){if(!analyticsEnabled||isOwner)return;const now=Date.now();if(analyticsUid!==u.uid){analyticsUid=u.uid;analyticsVisitAt=0;}if(!analyticsVisitAt||now-analyticsVisitAt>1800000){analyticsPending.visits=Math.min(2,analyticsPending.visits+1);analyticsVisitAt=now;}analyticsLastInput=now;analyticsLastTick=now;}
function studioCountTime(){
 const now=Date.now();if(analyticsEnabled&&analyticsUid===current?.uid&&frameOpen&&!document.hidden&&analyticsLastTick&&now-analyticsLastInput<90000){const seconds=Math.min(30,Math.max(0,Math.floor((now-analyticsLastTick)/1000)));const r=analyticsPending.sections[analyticsSection];r.seconds=Math.min(180,r.seconds+seconds);}
 analyticsLastTick=now;
}
window.vipTrack=(section,event)=>{
 if(!analyticsEnabled||isOwner||!frameOpen||analyticsUid!==current?.uid)return;
 studioCountTime();const now=Date.now(),next=studioSection(section);if(now-analyticsLastInput>1800000){analyticsPending.visits=Math.min(2,analyticsPending.visits+1);analyticsVisitAt=now;}
 if(next!==analyticsSection||event==='view'){if(next!==analyticsSection||event==='view')analyticsPending.sections[next].views=Math.min(40,analyticsPending.sections[next].views+1);analyticsSection=next;}
 if(event==='click')analyticsPending.sections[next].clicks=Math.min(150,analyticsPending.sections[next].clicks+1);
 analyticsLastInput=now;
};
async function studioFlushAnalytics(){
 studioCountTime();if(analyticsBusy||!analyticsEnabled||isOwner||analyticsUid!==current?.uid||auth?.currentUser?.uid!==current?.uid)return;
 const u=ownUser(),epoch=sessionEpoch;if(!analyticsBatch){const p=analyticsPending;if(!p.visits&&!Object.values(p.sections).some(x=>x.views||x.clicks||x.seconds))return;analyticsBatch={id:token(),...p};analyticsPending={visits:0,sections:studioBlank()};}
 const batch=analyticsBatch;analyticsBusy=true;try{await db.runTransaction(async tx=>{const r=ref('vip2_activity',u.uid),snap=await tx.get(r),old=snap.exists?snap.data():{visits:0,sections:studioBlank(),recent:[]};if((old.recent||[]).includes(batch.id))return;const sections=studioBlank();for(const k of studioSections)for(const m of ['views','clicks','seconds'])sections[k][m]=studioSafeNum(old.sections?.[k]?.[m])+batch.sections[k][m];tx.set(r,{email:email(u.email),visits:studioSafeNum(old.visits)+batch.visits,sections,lastSeen:stamp(),recent:[...(old.recent||[]),batch.id].slice(-16)})});if(epoch===sessionEpoch&&analyticsBatch===batch)analyticsBatch=null;}catch{ /* bounded retry at next flush, never log personal content */ }finally{if(epoch===sessionEpoch)analyticsBusy=false}}
setInterval(()=>{if(frameOpen)studioCountTime()},15000);setInterval(studioFlushAnalytics,120000);
document.addEventListener('visibilitychange',()=>{if(document.hidden)studioFlushAnalytics();else analyticsLastTick=Date.now()});
async function studioToggleAnalytics(){
 const u=ownUser(),enabled=$('studioAnalytics').checked;
 await ref('vip2_activity_prefs',u.uid).set({enabled,updatedAt:stamp()});analyticsEnabled=enabled;if(!enabled){studioAnalyticsReset();studioUserNotice('Analytics stopped. You can erase your stored activity below.');}else{studioUserNotice('Learning analytics enabled. Only section, visits, controls and active time are recorded.')}
}
async function studioEraseAnalytics(){if(!confirm('Erase your recorded learning activity? Your actual study progress will not be deleted.'))return;const u=ownUser();await ref('vip2_activity_prefs',u.uid).set({enabled:false,updatedAt:stamp()});await ref('vip2_activity',u.uid).delete();studioAnalyticsReset();$('studioAnalytics').checked=false;studioUserNotice('Learning activity erased and analytics disabled.')}
window.vipOpenVault=async()=>{ownUser();if(frameOpen){await studioFlushAnalytics();window.vipClosePortal('',false)}if(!isOwner){$('studentVault').hidden=false;await studioLoadVault();$('studentVault').scrollIntoView({block:'start',behavior:'smooth'})}else{$('ownerStudio').scrollIntoView({block:'start',behavior:'smooth'})}};
button('studioRefresh',studioRefresh);button('studioExport',studioExport);button('vaultRefresh',studioLoadVault);button('studioUpload',studioUpload);button('studioExportOwn',studioExportOwn);button('studioErase',studioEraseAnalytics);
$('studioSearch').addEventListener('input',studioRender);$('studioMetric').addEventListener('change',()=>{studioRender();const x=studioLearners.find(l=>l.uid===studioSelected);if(x)studioChart($('studioStudentChart'),x.sections,$('studioMetric').value)});
$('studioAnalytics').addEventListener('change',()=>studioToggleAnalytics().catch(e=>{ $('studioAnalytics').checked=analyticsEnabled;studioUserNotice('Privacy change failed. Try again.');}));

try{firebase.initializeApp(CONFIG);auth=firebase.auth();db=firebase.firestore();auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL).then(()=>auth.onAuthStateChanged(u=>refreshUser(u).catch(()=>msg('Account check failed. Please try again.')))).catch(()=>msg('Could not initialize sign-in.'));}catch(e){$('auth').hidden=false;msg('Unable to connect to Firebase.')}
