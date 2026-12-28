import {firebaseConfig} from './firebase-config.js';
import {initializeApp,getAuth,signInAnonymously,getDatabase,ref,onValue,set,serverTimestamp,goOffline,goOnline} from './vendor/firebase.js';
const enc=new TextEncoder(),dec=new TextDecoder();
const bytes=n=>crypto.getRandomValues(new Uint8Array(n));
const hex=b=>Array.from(b,v=>v.toString(16).padStart(2,'0')).join('');
const hash=async s=>new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(s)));
export async function connectCloud({host,secret,receive,onStatus,report}){
 const role=host?'host':'tv',other=host?'tv':'host',client=hex(bytes(12));
 const auth=hex(await hash('snow-room-firebase-v1:'+secret));
 const key=await crypto.subtle.importKey('raw',await hash('snow-snapshot-v1:'+secret),'AES-GCM',false,['encrypt','decrypt']);
 const cipher=(type,id,n,iv)=>({name:'AES-GCM',iv,additionalData:enc.encode(type+':'+id+':'+n)});
 async function seal(data,n){
  const iv=bytes(12),plain=enc.encode(JSON.stringify(data));
  const body=new Uint8Array(await crypto.subtle.encrypt(cipher(role,client,n,iv),key,plain));
  return btoa(String.fromCharCode(...iv,...body));
 }
 async function open({client:id,seq:n,packet}){
  const b=Uint8Array.from(atob(packet),v=>v.charCodeAt(0));
  return JSON.parse(dec.decode(await crypto.subtle.decrypt(cipher(other,id,n,b.slice(0,12)),key,b.slice(12))));
 }

 const app=initializeApp(firebaseConfig),login=getAuth(app),db=getDatabase(app);
 const mine=ref(db,'snowV1/'+auth+'/'+role), theirs=ref(db,'snowV1/'+auth+'/'+other);
 let seq=0,seen=0,peer='',active=false,closed=false,online=false;
 let lastGood=0,timer,serial=0,musicSeen=0,lastForce=0,offset=0,busy=false,dirty=false;
 let heartbeat,retry,waiting,watch,claimed=false,reading=Promise.resolve();
 const unsub=[],box={};
 function status(ok){
  if(active!==ok){active=ok;onStatus(ok)}
 }
 function schedule(delay=15){
  dirty=true;
  if(closed||busy||!online||timer)return;
  timer=setTimeout(send,delay);
 }
 function broadcast(msg){
  if(closed)return false;
  const type=msg.kind,prev=box[type];
  if(type==='state'){
   if(!msg.force&&prev?.state.rev===msg.state.rev){prev.state.now=msg.state.now;return true}
   box.state=structuredClone({...msg,forceId:msg.force?++serial:0});
  }else if(type==='musicCmd'){
   if(msg.action==='status')return true;
   if(!active)return false;
   box.musicCmd=[...(prev||[]),{...msg,id:++serial}].slice(-12);
  }else if(type==='hello'||type==='request-state'){
   if(active)return true;
   if(prev)return true;
   box[type]=msg;
  }else{
   if(prev&&JSON.stringify(prev)===JSON.stringify(msg))return true;
   box[type]=msg;
  }
  schedule(5);return true
 }

 async function send(){
  timer=null;
  if(closed||busy||!online)return;
  dirty=false;busy=true;
  try{
   if(box.state)box.state.state.now=Date.now();
   const n=++seq,packet=await seal({...box,to:peer},n);
   if(closed||!online)return;
   await set(mine,{client,seq:n,packet,ts:serverTimestamp()});
   if(!claimed&&!closed){
    claimed=true;
    unsub.push(onValue(mine,snap=>{
     if(snap.exists()&&snap.val().client!==client){close();report('replaced')}
    },fail));
   }
  }catch(e){fail(e)}
  finally{busy=false;if(dirty)schedule()}
 }
 function fail(e){
  if(closed)return;
  status(false);
  if(/permission.denied/i.test(e.code||e.message)){close();report('rules')}
  else report('network');
 }
 async function accept(row){
  if(!row||closed||!online||Date.now()+offset-row.ts>7000)return;
  if(peer===row.client&&row.seq<=seen)return;
  const data=await open(row);
  if(closed||!online)return;
  if(peer!==row.client){
   peer=row.client;seen=musicSeen=lastForce=0;
   delete box.musicCmd;delete box.ack;
   status(false);schedule();
  }
  seen=row.seq;
  if(data.to!==client){schedule();return}
  lastGood=Date.now();status(true);report('ok');
  if(host){
   if(data.seed)receive(data.seed);
   if(data.musicState)receive(data.musicState);
   if(data.ack)receive(data.ack);
  }else{
   if(data.state){
    const m=data.state;
    m.state.now+=Math.max(0,Date.now()+offset-row.ts);
    receive({...m,force:m.forceId>lastForce});
    lastForce=Math.max(lastForce,m.forceId);
   }
   for(const cmd of data.musicCmd||[])if(cmd.id>musicSeen){musicSeen=cmd.id;receive(cmd)}
  }
 }
 async function start(){
  try{
   await login.authStateReady();
   if(!login.currentUser)await signInAnonymously(login);
  }catch(e){
   if(closed)return;
   report(e.code==='auth/operation-not-allowed'?'auth':'network');
   retry=setTimeout(start,5000);return;
  }
  if(closed)return;
  unsub.push(onValue(ref(db,'.info/serverTimeOffset'),snap=>offset=snap.val()||0));
  unsub.push(onValue(ref(db,'.info/connected'),snap=>{
   online=snap.val()===true;
   if(online){report('waiting');schedule()}
   else{status(false);report('network')}
  }));
  unsub.push(onValue(theirs,snap=>{
   reading=reading.then(()=>accept(snap.val())).catch(fail);
  },fail));
  heartbeat=setInterval(()=>schedule(),1600);
  watch=setInterval(()=>{
   if(active&&Date.now()-lastGood>6500){status(false);report(online?'waiting':'network')}
  },700);
 }
 function wake(){if(!document.hidden&&!closed)schedule()}
 function close(){
  if(closed)return;
  closed=true;status(false);
  clearTimeout(timer);clearTimeout(retry);clearTimeout(waiting);
  clearInterval(heartbeat);clearInterval(watch);
  unsub.forEach(fn=>fn());goOffline(db);
  window.removeEventListener('online',wake);
  document.removeEventListener('visibilitychange',wake);
 }
 window.addEventListener('online',wake);
 document.addEventListener('visibilitychange',wake);
 waiting=setTimeout(()=>{if(!online&&!closed)report('network')},8000);
 setTimeout(start,0);
 return {broadcast,reconnect(){if(closed){location.reload();return}if(!online){goOffline(db);goOnline(db)}schedule()},close};
}
