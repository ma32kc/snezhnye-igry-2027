// HTTPS mailbox relay. The room key never leaves the browser.
const enc = new TextEncoder(), dec = new TextDecoder();
const hex = data => Array.from(new Uint8Array(data), x => x.toString(16).padStart(2,'0')).join('');
function base64(data) {
  let text = '';
  for (let i=0;i<data.length;i+=8192) text += String.fromCharCode(...data.subarray(i,i+8192));
  return btoa(text);
}
export function connectHttp({role,secret,relay,onMessage,onStatus}) {
  const raw=Uint8Array.from(atob(secret.replace(/-/g,'+').replace(/_/g,'/')+'='),c=>c.charCodeAt(0));
  const other=role==='tv'?'host':'tv';
  let closed=false, linked=false, pending=null, sending=false, url, key, seq=0, last=0;
  const abort=new AbortController();
  async function request(target, options={}, timeout=4000){
    const requestAbort=new AbortController();
    const cancel=()=>requestAbort.abort();
    const timer=setTimeout(cancel,timeout);
    abort.signal.addEventListener('abort',cancel,{once:true});
    try{return await fetch(target,{...options,signal:requestAbort.signal})}
    finally{clearTimeout(timer);abort.signal.removeEventListener('abort',cancel)}
  }
  function status(up){if(up!==linked){linked=up;onStatus(up)}}
  const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  async function send(){
    if(sending||!key||closed)return;
    sending=true;
    try {
      while(pending&&!closed){
        const obj=pending;pending=null;
        const iv=crypto.getRandomValues(new Uint8Array(12));
        const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(role)},key,enc.encode(JSON.stringify(obj)));
        const packet=new Uint8Array(12+ciphertext.byteLength);packet.set(iv);packet.set(new Uint8Array(ciphertext),12);
        const res=await request(url+'/'+role,{method:'POST',body:base64(packet),cache:'no-store'});
        if(!res.ok)throw Error('relay post');
      }
    }catch{if(!closed)await delay(400)}
    finally{sending=false;if(pending&&!closed)send()}
  }
  async function poll(){
    while(!closed){
      try{
        const res=await request(url+'/'+other+'?after='+seq,{cache:'no-store'},12000);
        if(!res.ok)throw Error('relay poll');
        const answer=await res.json();
        if(answer.packet&&answer.seq>seq){
          seq=answer.seq;
          const bytes=Uint8Array.from(atob(answer.packet),c=>c.charCodeAt(0));
          const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(0,12),additionalData:enc.encode(other)},key,bytes.slice(12));
          last=Date.now();status(true);onMessage(JSON.parse(dec.decode(plain)));
        }else if(!answer.packet&&answer.seq<seq)seq=0;
        if(Date.now()-last>16000)status(false);
      }catch{if(!closed){if(Date.now()-last>16000)status(false);await delay(600)}}
    }
  }
  Promise.all([crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt']),crypto.subtle.digest('SHA-256',raw)])
    .then(([aes,hash])=>{if(closed)return;key=aes;url=relay+'/room/'+hex(hash);raw.fill(0);send();poll()});
  return {
    broadcast(obj){if(closed)return false;pending=obj;send();return true},
    close(){closed=true;abort.abort();status(false)}
  };
}
