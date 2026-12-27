import {connect as sockets} from './link.js?v=16';
const endpoint='https://snow-remote-7wk29.goodolive4096.chatgpt.site/sync';
const enc=new TextEncoder(),dec=new TextDecoder();
const bytes=n=>crypto.getRandomValues(new Uint8Array(n));
const hex=b=>Array.from(b,v=>v.toString(16).padStart(2,'0')).join('');
const hash=async s=>new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(s)));
export async function connectCloud({host,secret,receive,onStatus,report}){
 const role=host?'host':'tv',other=host?'tv':'host',client=hex(bytes(12));
 const auth=hex(await hash('snow-bridge-v1:'+secret));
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
 let seq=0,seen=0,peer='',active=false,closed=false,claim=true,busy=false,dirty=true;
 let failures=0,lastWrite=0,lastGood=Date.now(),timer,serial=0,musicSeen=0;
 const box={};
 let backup,backupSend,backupTimer,liveUntil=0,backupReady=false,backupPeer='',backSeq=0,backSeen=0;
 const backupSecret=btoa(String.fromCharCode(...await hash('snow-backup-v1:'+secret))).replaceAll('+','-').replaceAll('/','_').slice(0,43);
 function emit(){
  if(!backupReady||closed)return;
  if(box.state)box.state.state.now=Date.now();
  backup.direct({client,seq:++backSeq,to:backupPeer,data:box});
 }
 function nudge(){
  if(!backupReady||closed)return;
  clearTimeout(backupSend);backupSend=setTimeout(emit,10)
 }
 function fallback(){
  if(backup||closed)return;
  backup=sockets({role,secret:backupSecret,onStatus:ok=>{
   backupReady=ok;if(ok)nudge()
  },onMessage:frame=>{
   if(closed||!frame?.client||!frame.data)return;
   if(backupPeer!==frame.client){
    backupPeer=frame.client;backSeen=0;nudge()
   }
   if(frame.seq<=backSeen)return;
   backSeen=frame.seq;
   if(frame.to!==client){nudge();return}
   liveUntil=Date.now()+6500;
   if(primaryUntil>Date.now())return;
   deliver(frame.data,frame.client,'backup')
  }});
  backupTimer=setInterval(emit,1500)
 }
 function stopBackup(){
  clearInterval(backupTimer);clearTimeout(backupSend);
  backup?.close();backup=null;backupReady=false;backupPeer='';liveUntil=0;
 }
 let primaryUntil=0,source='';
 function unavailable(why){
  fallback();
  if(liveUntil>Date.now()){
   if(!active)nudge();
   return
  }
  status(false);report(why)
 }
 function deliver(data,id,path){
  if(source!==id){musicSeen=0;lastForce=0;source=id}
  status(true);report(path);
  if(host){
   if(data.seed)receive(data.seed);
   if(data.musicState)receive(data.musicState);
   if(data.ack)receive(data.ack);
  }else{
   if(data.state){
    const m=data.state;
    receive({...m,force:m.forceId>lastForce});
    lastForce=Math.max(lastForce,m.forceId);
   }
   for(const cmd of data.musicCmd||[])if(cmd.id>musicSeen){musicSeen=cmd.id;receive(cmd)}
  }
 }
 const startup=setTimeout(()=>{if(!active)fallback()},1800);
 function status(ok){
  if(active!==ok){active=ok;onStatus(ok)}
 }
 function schedule(delay=0){
  if(closed||busy)return;
  clearTimeout(timer);timer=setTimeout(exchange,delay)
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
  dirty=true;nudge();schedule(5);return true
 }
 let lastForce=0;
 async function exchange(){
  if(closed||busy)return;
  busy=true;
  const abort=new AbortController(),deadline=setTimeout(()=>abort.abort(),3800);
  try{
   const write=dirty||Date.now()-lastWrite>=2100;
   dirty=false;
   if(box.state)box.state.state.now=Date.now();
   const packet=write?await seal({...box,to:peer},++seq):'';
   const res=await fetch(endpoint,{method:'POST',credentials:'omit',cache:'no-store',signal:abort.signal,
    body:JSON.stringify({auth,role,client,seq,claim,packet,peer,seen})});
   if(!res.ok)throw Error('sync');
   const result=await res.json();
   if(closed)return;
   if(result.replaced){
    closed=true;stopBackup();status(false);report('replaced');return
   }
   if(write){lastWrite=Date.now();claim=false}
   failures=0;lastGood=Date.now();
   const row=result.other;
   if(!row||result.age>7000){
    unavailable('waiting');return
   }
   if(!row.packet)return;
   const data=await open(row);
   if(closed)return;
   if(peer!==row.client){
    peer=row.client;seen=0;musicSeen=0;lastForce=0;dirty=true;
    delete box.musicCmd;delete box.ack;
    if(active&&liveUntil<Date.now())status(false);
   }
   seen=row.seq;
   if(data.to!==client){dirty=true;return}
   primaryUntil=Date.now()+3900;
   if(data.state)data.state.state.now+=Math.max(0,result.age);
   deliver(data,row.client,'ok');
  }catch{
   failures++;dirty=true;fallback();
   if(Date.now()-lastGood>5500){unavailable('network')}
  }finally{
   clearTimeout(deadline);busy=false;
   schedule(failures?Math.min(3000,350*failures):dirty?10:active?320:600)
  }
 }
 const wake=()=>{dirty=true;nudge();schedule()};
 window.addEventListener('online',wake);
 document.addEventListener('visibilitychange',wake);
 schedule();
 return {broadcast,reconnect:wake,close(){closed=true;clearTimeout(startup);stopBackup();clearTimeout(timer);window.removeEventListener('online',wake);document.removeEventListener('visibilitychange',wake)}}
}
