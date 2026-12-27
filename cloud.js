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
  dirty=true;schedule(5);return true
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
    closed=true;status(false);report('replaced');return
   }
   if(write){lastWrite=Date.now();claim=false}
   failures=0;lastGood=Date.now();
   const row=result.other;
   if(!row||result.age>7000){
    status(false);report('waiting');return
   }
   if(!row.packet)return;
   const data=await open(row);
   if(closed)return;
   if(peer!==row.client){
    peer=row.client;seen=0;musicSeen=0;lastForce=0;dirty=true;
    delete box.musicCmd;delete box.ack;
    if(active)status(false);
   }
   seen=row.seq;
   if(data.to!==client){dirty=true;return}
   status(true);report('ok');
   if(host){
    if(data.seed)receive(data.seed);
    if(data.musicState)receive(data.musicState);
    if(data.ack)receive(data.ack);
   }else{
    if(data.state){
     const m=data.state;
     receive({...m,force:m.forceId>lastForce,state:{...m.state,now:m.state.now+Math.max(0,result.age)}});
     lastForce=Math.max(lastForce,m.forceId);
    }
    for(const cmd of data.musicCmd||[])if(cmd.id>musicSeen){musicSeen=cmd.id;receive(cmd)}
   }
  }catch{
   failures++;dirty=true;
   if(Date.now()-lastGood>5500){status(false);report('network')}
  }finally{
   clearTimeout(deadline);busy=false;
   schedule(failures?Math.min(3000,350*failures):dirty?10:active?320:600)
  }
 }
 const wake=()=>{dirty=true;schedule()};
 window.addEventListener('online',wake);
 document.addEventListener('visibilitychange',wake);
 schedule();
 return {broadcast,reconnect:wake,close(){closed=true;clearTimeout(timer);window.removeEventListener('online',wake);document.removeEventListener('visibilitychange',wake)}}
}
