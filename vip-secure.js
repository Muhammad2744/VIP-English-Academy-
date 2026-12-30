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
const fieldNames=['completedLessons','masteredVocab','readingLogs','kidsProgress','hlrMemory','mistakesLog','proficiency','gamification','xp','streak','activeTrack','activeTab','assignments','personalDriveUrl','personalNotionUrl','referrals'];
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
 const epoch=++sessionEpoch;current=u;isOwner=false;manifest=null;window.vipClosePortal('',false);
 $('auth').hidden=!!u;$('account').hidden=!u;$('owner').hidden=true;$('verify').hidden=true;$('membership').hidden=true;
 if(!u){msg('Sign in or create your student account.');return}
 $('accountEmail').textContent=u.email||'Account';
 if(!u.emailVerified){$('verify').hidden=false;msg('Please verify your email before accessing lessons.');return;}
 const claims=await u.getIdTokenResult(true);if(epoch!==sessionEpoch)return;
 isOwner=ownEmails.has(email(u.email))||claims.claims.role==='owner';$('accountTitle').textContent=isOwner?'Academy owner':'Your student account';$('owner').hidden=!isOwner;$('membership').hidden=false;$('redeem').hidden=!pendingInvite;
 msg('Signed in securely.');await checkAccess();try{const p=await get('vip2_public','settings');if(epoch===sessionEpoch&&p.exists)$('paymentInstructions').textContent=p.data().instructions||''}catch{};
}
window.vipClosePortal=(reason='',show=true)=>{const f=$('lessonFrame');f.hidden=true;frameOpen=false;f.removeAttribute('srcdoc');$('shell').hidden=false;if(reason&&show)msg(reason)};
async function openPortal(){
 ownUser();const epoch=sessionEpoch;await checkAccess();if(!manifest)throw Error('Active access required.');
 const m=manifest;if(!Array.isArray(m.parts)||m.parts.length<1||m.parts.length>12||m.parts.some(x=>!/^portal-[a-f0-9]{64}-\d+$/.test(x)))throw Error('Invalid content manifest');
 const all=await Promise.all(m.parts.map(id=>get('vip2_content',id)));if(epoch!==sessionEpoch||!current)throw Error('Sign in again.');
 if(all.some(x=>!x.exists||typeof x.data()?.chunk!=='string'))throw Error('Course content incomplete.');
 const bytes=bytesFrom64(all.map(x=>x.data().chunk).join(''));if(await sha(bytes)!==EXPECTED_SHA)throw Error('Learning content integrity check failed.');
 const markup=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
 const v={uid:current.uid,email:current.email,name:current.displayName||current.email.split('@')[0],expiresAt:null,section:'path'};
 const serialized=JSON.stringify(v).replace(/</g,'\\u003c').replace(/>/g,'\\u003e').replace(/&/g,'\\u0026');
 const f=$('lessonFrame');f.srcdoc=markup.replace('/*__VIP_IDENTITY__*/','window.VIP_IDENTITY='+serialized+';');f.hidden=false;$('shell').hidden=true;frameOpen=true;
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
  return db.runTransaction(async tx=>{const snap=await tx.get(r),prev=snap.exists?snap.data():{version:0,data:{}};if(prev.version!==version)return status(409,{version:prev.version,data:allowData(prev.data)});tx.set(r,{version:version+1,data:next,updatedAt:stamp()});return status(200,{version:version+1,data:next})});}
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
try{firebase.initializeApp(CONFIG);auth=firebase.auth();db=firebase.firestore();auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL).then(()=>auth.onAuthStateChanged(u=>refreshUser(u).catch(()=>msg('Account check failed. Please try again.')))).catch(()=>msg('Could not initialize sign-in.'));}catch(e){$('auth').hidden=false;msg('Unable to connect to Firebase.')}
