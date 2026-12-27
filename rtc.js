const dictionary=[
 'v=0\r\no=- ',' 2 IN IP4 127.0.0.1\r\ns=-\r\nt=0 0\r\n','a=group:BUNDLE 0\r\n',
 'a=extmap-allow-mixed\r\n','a=msid-semantic: WMS\r\n',
 'm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\nc=IN IP4 0.0.0.0\r\n',
 'a=candidate:',' 1 udp 21','.local ',' typ host generation 0 network-cost ',
 'a=ice-ufrag:','a=ice-pwd:','a=ice-options:trickle\r\n','a=fingerprint:sha-256 ',
 'a=setup:actpass','a=setup:active','a=mid:0\r\na=sctp-port:5000\r\na=max-message-size:262144\r\n','\r\n'
];
const token=i=>String.fromCharCode(128+i);
function pack(sdp){
 dictionary.forEach((v,i)=>sdp=sdp.replaceAll(v,token(i)));
 return btoa(sdp).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
}
function unpack(text){
 if(!/^[A-Za-z0-9_-]{80,4000}$/.test(text))throw Error('code');
 let sdp=atob(text.replaceAll('-','+').replaceAll('_','/'));
 for(let i=dictionary.length-1;i>=0;i--)sdp=sdp.replaceAll(token(i),dictionary[i]);
 if(!sdp.startsWith('v=0')||!/^m=application /m.test(sdp)||/^m=(?!application )/m.test(sdp))throw Error('sdp');
 return sdp;
}
async function gather(pc){
 await pc.setLocalDescription();
 if(pc.iceGatheringState!=='complete')await new Promise(resolve=>{
  const done=()=>{clearTimeout(timer);pc.onicegatheringstatechange=null;resolve()};
  const timer=setTimeout(done,4500);
  pc.onicegatheringstatechange=()=>{if(pc.iceGatheringState==='complete')done()};
 });
 const sdp=pc.localDescription.sdp;
 if(!sdp.includes(' typ host'))throw Error('network');
 return pack(sdp);
}
export function direct({host,offer,room,onMessage,onStatus,onCode,onError}){
 const pc=new RTCPeerConnection({iceServers:[]});
 let pipe,closed=false,up=false,timeout;
 function status(ok){if(up!==ok){up=ok;onStatus(ok)}}
 function wait(){
  clearTimeout(timeout);
  timeout=setTimeout(()=>{if(!up&&!closed)onError('network')},13000);
 }
 function attach(channel){
  pipe=channel;
  pipe.onopen=()=>{clearTimeout(timeout);status(true)};
  pipe.onmessage=e=>{if(!closed)onMessage(JSON.parse(e.data))};
  pipe.onclose=()=>{if(!closed){status(false);onError('lost')}};
 }
 pc.onconnectionstatechange=()=>{
  if(closed)return;
  if(pc.connectionState==='failed'){status(false);onError('network')}
  if(pc.connectionState==='disconnected'){status(false);wait()}
  if(pc.connectionState==='connected'&&pipe?.readyState==='open'){clearTimeout(timeout);status(true)}
 };
 async function begin(){
  if(host){
   pc.ondatachannel=e=>attach(e.channel);
   await pc.setRemoteDescription({type:'offer',sdp:unpack(offer)});
  }else attach(pc.createDataChannel('game',{ordered:true}));
  const code=await gather(pc);
  if(!closed)onCode(host?'NY1.'+room.slice(0,10)+'.'+code:code);
 }
 begin().catch(e=>{if(!closed)onError(e.message==='network'?'network':'code')});
 return {
  async accept(text){
   const [version,id,code]=text.trim().split('.');
   if(version!=='NY1'||id!==room.slice(0,10)||pc.signalingState!=='have-local-offer')throw Error('code');
   await pc.setRemoteDescription({type:'answer',sdp:unpack(code)});
   if(!up)wait();
  },
  broadcast(obj){
   if(pipe?.readyState!=='open'||pipe.bufferedAmount>131072)return false;
   try{pipe.send(JSON.stringify(obj));return true}catch{return false}
  },
  close(){closed=true;clearTimeout(timeout);pc.close()}
 };
}
export function qr(text){
 const code=window.qrcode(0,'M');code.addData(text);code.make();
 return '<div class="qr">'+code.createSvgTag({cellSize:6,margin:26,scalable:true})+'</div>';
}
export async function scan(video,accept){
 if(!window.jsQR)await new Promise((resolve,reject)=>{
  const script=document.createElement('script');script.src='./vendor/jsqr.js';script.onload=resolve;script.onerror=reject;document.head.append(script);
 });
 if(!video.isConnected)return;
 const media=await navigator.mediaDevices.getUserMedia({video:{width:{ideal:1280},height:{ideal:720}},audio:false});
 const stop=()=>media.getTracks().forEach(t=>t.stop());
 if(!video.isConnected||!video.closest('dialog').open){stop();return}
 video.srcObject=media;
 video.closest('dialog').addEventListener('close',stop,{once:true});
 const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true});
 const read=()=>{
  if(!video.isConnected||!video.closest('dialog').open){stop();return}
  if(video.videoWidth&&video.readyState>=2){
   const w=canvas.width=video.videoWidth,h=canvas.height=video.videoHeight;
   ctx.drawImage(video,0,0);
   const result=window.jsQR(ctx.getImageData(0,0,w,h).data,w,h,{inversionAttempts:'dontInvert'});
   if(result?.data.startsWith('NY1.')){stop();accept(result.data);return}
  }
  setTimeout(read,180);
 };
 read();
}


