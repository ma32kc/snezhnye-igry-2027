import {connectCloud} from './cloud.js?v=17';
import {setupMusic} from './music.js?v=20';
let music;
import {direct,qr as qrSvg,scan} from './rtc.js?v=12';
import {connectLan,decryptLanPack} from './vendor/lan.js';
import {create,pairNo,catId,titles} from './engine.js?v=9';
import {html,btn,list} from './view.js?v=13';
const $=id=>document.getElementById(id);
const root=$('root'),status=$('status'),pop=$('modal'),query=new URLSearchParams(location.hash.slice(1));
const relayParam=new URLSearchParams(location.search).get('relay');
const relay=/^https:\/\/[a-z0-9-]+\.trycloudflare\.com$/.test(relayParam||'')?relayParam:null;
const lan=(location.protocol==='http:'&&/^(127\.|192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(location.hostname))||(/^[a-z0-9-]+\.trycloudflare\.com$/.test(location.hostname)&&new URLSearchParams(location.search).get('direct')==='1');
const phoneOrigin=location.hostname==='127.0.0.1'&&/^https:\/\/[a-z0-9-]+\.trycloudflare\.com$/.test(relayParam||'')?relayParam:null;
const pageUrl=()=>(phoneOrigin||location.origin)+location.pathname+'?v=12'+(phoneOrigin||lan&&location.protocol==='https:'?'&direct=1':relay?'&relay='+encodeURIComponent(relay):'');
const rtc=!lan;
let k=query.get('k'),room=query.get('r'),host=!!room;
let cloud=rtc&&!room,cloudStatus='';
const mode=query.get('mode');
function report(state){
 cloudStatus=state;
 const help=$('networkHelp');
 if(help)help.hidden=state!=='network';
 if(state==='replaced'){
  modal('<h2>Открыта другая вкладка</h2><p>Игра продолжается там. Если нужна именно эта вкладка, верни управление.</p>'+btn('restart','Вернуть управление','gold'));
 }
 updateBar()
}
function chooseRole(){
 status.textContent='Выбор устройства';
 root.innerHTML='<section class="loading"><div class="tag">Семейный вечер · 2027</div><h1>Новогодние игры</h1><p>Открой эту же ссылку на обоих устройствах. Выбери, что будет на этом экране.</p><div class="roles">'+btn('tv','Экран для игры',matchMedia('(pointer:coarse)').matches?'ghost':'gold')+btn('host','Пульт на телефоне',matchMedia('(pointer:coarse)').matches?'gold':'ghost')+'</div></section>';
}
const valid=x=>/^[A-Za-z0-9_-]{43}$/.test(x||'');
const makeKey=()=>btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
const readKey=x=>Uint8Array.from(atob(x.replaceAll('-','+').replaceAll('_','/')+'='),v=>v.charCodeAt(0));
let d,s,game,link,connected=false,paired=false,pending=false,clockEnd=0,wake,toastId,tvLink;
let initialized=false,lastScreen=0,ackRev=-1,lastAck=0,hostTouched=false,changedAt=0;
const screenId=makeKey();
let currentSender=null,currentSenderTime=0;
let displayCheck=null,displayedRev=-1;
let screenTime=Date.now();
function notify(msg){
 clearTimeout(toastId);$('toast').hidden=false;$('toast').textContent=msg;toastId=setTimeout(()=>$('toast').hidden=true,2400)
}
function modal(markup){pop.innerHTML=markup+btn('close','Закрыть','ghost');if(!pop.open)pop.showModal()}
function splash(error){
 status.textContent='Семейная игра';
 root.innerHTML='<section class="loading"><h1>Новогодние игры</h1><p>'+(error?'Не удалось открыть карточки. Проверьте подключение и полную ссылку.':'Откройте личную ссылку на телевизоре или ноутбуке. Ведущая подключается по QR-коду с этого экрана.')+'</p><form id="unlock"><input aria-label="Семейная ссылка" placeholder="Вставьте семейную ссылку" type="password" required autocomplete="off"><button class="gold">Открыть</button></form></section>';
 $('unlock').onsubmit=e=>{
  e.preventDefault();const v=e.target.querySelector('input').value.trim(),frag=v.includes('#')?v.split('#').at(-1):'k='+v;
  if(!valid(new URLSearchParams(frag).get('k')))return notify('Нужна полная ссылка с ключом');
  location.replace(location.pathname+'#'+frag);location.reload();
 }
}
let assetKey;const assets=new Map();let loadingCard='';
async function decryptFile(path,deadline=9000){
 const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),deadline);
 try{
 const raw=await fetch(path,{signal:controller.signal});
 if(!raw.ok)throw Error('pack');
 const file=await raw.arrayBuffer();
 if(lan)return decryptLanPack(k,file);
 return crypto.subtle.decrypt({name:'AES-GCM',iv:file.slice(0,12)},assetKey,file.slice(12));
 }finally{clearTimeout(timeout)}
}
async function load(){
 if(!lan)assetKey=await crypto.subtle.importKey('raw',readKey(k),'AES-GCM',false,['decrypt']);
 const data=JSON.parse(new TextDecoder().decode(await decryptFile('./pack-meta.bin?v=13')));
 data.media=Array(43).fill('');
 return data;
}
function asset(i){
 if(!assets.has(i))assets.set(i,decryptFile('./media/'+i+'.bin').then(bytes=>{
  d.media[i]=URL.createObjectURL(new Blob([bytes],{type:'image/webp'}));
 }).catch(error=>{assets.delete(i);throw error}));
 return assets.get(i);
}
function requiredMedia(){
 if(s.k==='cats')return s.c.open?[catId(d,s.i)+1,...(catId(d,s.i)===9?[11]:[])]:s.i<10?[0]:[];
 if(s.k==='diff'){
  const j=pairNo(s.i);if(j<0)return [12];
  if(s.c.open)return [15+j*3];
  if(s.c.phase==='ready'||(!s.c.awaitScreen&&!s.c.until&&s.c.phase!=='free'))return [];
  return s.c.phase==='look'||host?[13+j*3]:[13+j*3,14+j*3];
 }
 return [];
}
function pair(){
 if(cloud)return '<section id="pair"><div class="welcome"><div class="tag">Семейный вечер · 2027</div><h1>Новогодние игры</h1><p>Наведи камеру телефона на QR-код и открой пульт. На этом экране останется игра.</p><div class="pairBtns">'+btn('copy','Скопировать ссылку на пульт','gold')+btn('desktop','Пульт на компьютере','ghost')+btn('switch','Сменить режим','ghost')+'</div></div><div class="scan">'+qrSvg(tvLink)+'</div></section>';

 if(rtc){
  if(!tvLink)return '<section class="loading"><h2>Готовим QR-код…</h2></section>';
  return '<section id="pair"><div class="welcome"><div class="tag">Семейный вечер · 2027</div><h1>Новогодние игры</h1><p>Подключи телефон и компьютер к одной сети Wi-Fi.</p><p><b>1.</b> Отсканируй QR-код телефоном и открой ссылку.</p><p><b>2.</b> Покажи ответный QR-код камере компьютера или вставь код вручную.</p><div class="pairBtns">'+btn('camera','Сканировать ответ','gold')+btn('paste','Вставить код','ghost')+btn('full','⛶','ghost')+'</div><p id="pairNote" role="status"></p></div><div class="scan">'+qrSvg(tvLink)+'<a id="hostLink" href="'+tvLink+'" target="_blank" rel="noopener noreferrer">Ссылка для телефона ↗</a>'+btn('desktop','Пульт на компьютере')+''+btn('copy','Скопировать ссылку')+'</div></section>'
 }

 const qr=window.qrcode(0,'M');qr.addData(tvLink);qr.make();
 return '<section id="pair"><div class="welcome"><div class="tag">Семейный вечер · 2027</div><h1>Новогодние<br>игры</h1><p>Настя, наведи камеру телефона на QR-код. На телефоне откроется пульт, а на этом экране останется игра для всей семьи.</p><div class="pairBtns">'+btn('full','На весь экран','gold')+btn('copy','Скопировать ссылку на пульт','ghost')+'</div></div><div class="scan"><div class="qr">'+qr.createSvgTag({cellSize:6,margin:20,scalable:true})+'</div><a id="hostLink" href="'+tvLink+'" target="_blank" rel="noopener noreferrer">Открыть пульт в новой вкладке ↗</a></div></section>'
}
async function keepAwake(){
 if(document.hidden||!navigator.wakeLock||wake&&!wake.released)return;
 try{wake=await navigator.wakeLock.request('screen')}catch{}
}
function updateBar(){
 if(cloud&&!connected){
  status.classList.remove('ready');
  status.textContent=cloudStatus==='replaced'?'Другая вкладка':cloudStatus==='rules'?'Проверь правила Firebase':cloudStatus==='auth'?'Включи анонимный вход':cloudStatus==='network'?'Подключаемся к Firebase…':host?'Ждём экран':'Ждём пульт';
  return
 }

 if(rtc&&!connected){
  status.classList.remove('ready');
  status.textContent=paired||initialized?'Связь прервана':host?'Подключение к ТВ':'Ожидание пульта';
  return
 }

 const fresh=connected&&(host?Date.now()-lastAck<7000:Date.now()-lastScreen<7000);
 const caughtUp=ackRev>=(s?.rev??0)||Date.now()-changedAt<2200;
 status.textContent=host?(fresh&&caughtUp?'ТВ на связи':initialized?'Обновляем ТВ…':'Ищем телевизор…'):(fresh?'Пульт подключён':paired?(connected?'Синхронизация…':'Восстанавливаем связь с пультом…'):'Ожидание пульта…');

 status.classList.toggle('ready',fresh&&(!host||caughtUp))
}
function render(reset=false){
 if(!host&&!paired){root.innerHTML=pair();return}
 if(!s)return;
 const page=s.k+':'+s.i,old=root.dataset.page;
 if(s.k==='diff'&&pairNo(s.i)>=0){
  const n=13+pairNo(s.i)*3;
  for(const id of [n,...(host?[]:[n+1]),...(n<40?[n+3]:[])])asset(id).catch(()=>{});
 }
 const need=requiredMedia().filter(i=>!d.media[i]);
 if(need.length){
  const token=page+':'+s.rev;
  if(loadingCard!==token){
   loadingCard=token;
   root.innerHTML='<section class="loading"><h1>Загружаем картинку…</h1><p>Таймер начнётся после появления изображения.</p></section>';
   Promise.all(need.map(asset)).then(()=>{if(loadingCard===token){loadingCard='';render(true);if(!host&&currentSender)acknowledgeDisplay({sender:currentSender,state:s})}}).catch(()=>{if(loadingCard===token){loadingCard='';setTimeout(()=>render(),1000)}});
  }
  return;
 }
 loadingCard='';
 root.dataset.page=page;
 document.body.dataset.game=s.k;
 $('brand').textContent=host?titles[s.k]||'Пульт Насти':'Новогодние игры';
 root.innerHTML=html(s,d,host);
 if(reset||page!==old)window.scrollTo(0,0);
 if(!host){
  $('tvtools').hidden=false;
 }
 countdown();
}
function countdown(){
 const el=document.querySelector('.clock');
 if(!el||!s)return;
 const seconds=Math.max(0,Math.ceil((s.c.until?clockEnd-Date.now():s.c.left)/1000));
 el.textContent=seconds+' с';el.classList.toggle('red',!s.c.awaitScreen&&seconds<=5);
}
function setState(v,replace=false){
 if(!replace&&s&&v.rev<s.rev)return;
 const same=!replace&&s&&v.rev===s.rev;
 if(!same)changedAt=Date.now();
 s=v;
 clockEnd=Date.now()+Math.max(0,v.c.until-v.now);
 if(!same||!root.dataset.page)render()
}
function publish(force=false){
 if(!host||!initialized)return;
 const snapshot=game.snapshot();
 setState(snapshot);
 link?.broadcast({kind:'state',sender:screenId,started:screenTime,state:snapshot,book:game.exportState(),force});
 updateBar();
}
function initialize(){
 if(initialized)return;
 initialized=true;
 publish();
}
function acknowledgeDisplay(msg){
 const rev=msg.state.rev,sender=msg.sender;
 const ack=()=>link.broadcast({kind:'ack',sender,rev,displayed:true});
 if(loadingCard)return;
 if(!msg.state.c.awaitScreen){ack();return}
 if(displayedRev===rev){ack();return}
 if(displayCheck===rev||document.hidden)return;
 displayCheck=rev;
 const images=[...root.querySelectorAll('.photoBox img')];
 if(!images.length){displayCheck=null;return}
 Promise.all(images.map(img=>img.decode())).then(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
 .then(()=>{
  if(currentSender===sender&&s?.rev===rev&&!document.hidden){displayedRev=rev;ack()}
 }).catch(()=>{}).finally(()=>{if(displayCheck===rev)displayCheck=null});
}
function receive(msg){
 if(!msg||typeof msg.kind!=='string')return;
 if(msg.kind==='musicState'||msg.kind==='musicCmd'){music?.receive(msg);return}
 if(host){
  if(msg.kind==='request-state'){if(initialized)publish();return}
  if(msg.kind==='seed'&&!hostTouched&&(!cloud||!initialized)){
   if(game.importState(msg.book))setState(game.snapshot());
   initialize();
  }else if(msg.kind==='ack'&&msg.sender===screenId){
   ackRev=Math.max(ackRev,msg.rev);lastAck=Date.now();updateBar();
   if(msg.displayed&&game.arm(msg.rev))publish();
  }
  return;
 }
 if(msg.kind==='hello'){
  link.broadcast({kind:'seed',book:game.exportState()});
  return;
 }
 if(msg.kind!=='state'||!msg.state||!msg.book||!Number.isSafeInteger(msg.started))return;
 const changedSender=currentSender!==msg.sender;
 if(changedSender){
  if(currentSender&&msg.started<=currentSenderTime&&Date.now()-lastScreen<6500)return;
  currentSender=msg.sender;currentSenderTime=msg.started;
  displayCheck=null;displayedRev=-1;
 }
 if(!changedSender&&msg.state.rev<game.snapshot().rev){link.broadcast({kind:'seed',book:game.exportState()});return}
 if(!game.importState(msg.book,changedSender))return;
 lastScreen=Date.now();
 if(!paired){paired=true;root.dataset.page='';}
 if(pop.open&&pop.querySelector('#pair'))pop.close();
 setState(msg.state,changedSender||msg.force===true);
 acknowledgeDisplay(msg);
 updateBar();
}
function onStatus(ok){
 if(rtc){
  if(!ok&&host&&initialized&&game.pause()){setState(game.snapshot());if(cloud)publish()}
  if(ok&&pop.open)pop.close();
  if(ok&&!host){currentSender=null;currentSenderTime=0}
  if(ok&&host)$('hosttools').hidden=false;
 }

 connected=ok;updateBar();if(ok&&!host)music?.sync();
 if(ok){
  if(host){link.broadcast({kind:'hello'});if(initialized)publish()}
  else link.broadcast({kind:'seed',book:game.exportState()});
 }
}
function command(a,v){
 if(!host||!initialized||!s)return;
 if(rtc&&!connected){if(cloud){link.reconnect();notify('Нет связи с экраном. Баллы сохранены.')}else rtcError('lost');return}
 hostTouched=true;
 game.tick();
 game.execute(a,v);
 publish();
}
function selectedPhoto(svg,e){
 if(!host||s?.k!=='diff'||!svg.hasAttribute('data-photo'))return;
 const box=svg.getBoundingClientRect(),scene=d.diff[pairNo(s.i)];
 const kx=scene.w/box.width,ky=scene.h/box.height;
 const px=(e.clientX-box.left)*kx,py=(e.clientY-box.top)*ky;
 const dist=scene.points.map(p=>Math.min(Math.hypot((px-p.x)/Math.max(p.rx+5,11*kx),(py-p.y)/Math.max(p.ry+5,11*ky)),Math.hypot(px-p.cx,py-p.cy)/p.r));
 const m=dist.indexOf(Math.min(...dist));
 if(dist[m]>1.13){notify('Здесь всё на месте. Для промаха нажми «Мимо».');return}
 if(s.c.moves.some(e=>e.r===m))return notify('Уже найдено');
 command('hit',m)
}
document.addEventListener('click',async e=>{
 const svg=e.target.closest('svg[data-photo]');
 if(svg){selectedPhoto(svg,e);return}
 const b=e.target.closest('button[data-a]');
 if(!b||b.disabled)return;
 const a=b.dataset.a,v=b.dataset.v;
 if(cloud&&['tv','host','switch'].includes(a)){
  link?.close();
  location.replace(location.pathname+location.search+'#k='+k+(a==='switch'?'':'&mode='+a));location.reload();return
 }
 if(cloud&&a==='pair'){
  modal('<h2>Пульт игры</h2><p>Отсканируй QR-код телефоном. Новый пульт заменит прежний.</p><div id="pair" style="display:block;width:min(32vh,100%);margin:auto;height:auto;min-height:0;padding:0">'+qrSvg(tvLink)+'</div>'+btn('copy','Скопировать ссылку на пульт','gold')+btn('desktop','Пульт на компьютере')+btn('switch','Сменить режим'));return
 }
 if(cloud&&a==='resync'){link.reconnect();if(s)render(true);return}
 if(cloud&&a==='refreshTV'){link.reconnect();if(initialized)publish(true);notify(connected?'Экран обновляется':'Восстанавливаем связь');return}
 if(a==='close'){pop.close();return}
 if(a==='full'){
  try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch{notify('Разверните окно браузера на весь экран')};return
 }
 if(a==='copy'){
  try{await navigator.clipboard.writeText(tvLink);notify('Ссылка на пульт скопирована')}catch{notify('Скопируйте адрес ссылки под QR-кодом')};return
 }
 if(rtc&&a==='desktop'&&!host){
  const child=window.open('about:blank','_blank','popup,width=470,height=840');
  if(!child){notify('Разреши всплывающие окна для пульта');return}
  if(pop.open)pop.close();
  link?.close();cloud=false;room=makeKey();connected=false;
  link=desktopLink();
  child.location.replace(location.origin+location.pathname+'?play=rtc14#k='+k+'&r='+room+'&desk=1');
  return
 }
 if(rtc&&a==='camera'){
  modal('<h2>Покажи QR-код с телефона</h2><p>Держи телефон перед камерой так, чтобы код целиком помещался в кадр.</p><video autoplay playsinline muted></video>'+btn('paste','Вставить код вручную'));
  scan(pop.querySelector('video'),acceptCode).catch(()=>{if(pop.querySelector('video')&&pop.open)pasteCode('Камера недоступна. Можно передать код текстом.')});return
 }
 if(rtc&&a==='paste'){pasteCode();return}
 if(rtc&&a==='accept'){acceptCode($('answer').value);return}
 if(rtc&&a==='copyCode'){
  const field=$('reply');
  try{await navigator.clipboard.writeText(field.value);notify('Код скопирован')}catch{field.focus();field.select();notify('Скопируй выделенный код')}
  return
 }
 if(rtc&&a==='pair'){
  modal('<h2>Подключить пульт заново?</h2><p>Счёт сохранится. Открой новый QR-код на телефоне и передай ответ компьютеру.</p>'+btn('restart','Новый QR-код','gold'));return
 }
 if(rtc&&a==='restart'){location.reload();return}
 if(rtc&&a==='refreshTV'&&!connected){rtcError('lost');return}
 if(a==='pair'){modal(pair()+btn('newPair','Создать новый QR-код','gold'));return}
 if(a==='resync'&&!host){
  currentSender=null;currentSenderTime=0;displayCheck=null;displayedRev=-1;
  link.broadcast({kind:'request-state'});notify('Запрашиваем текущее состояние у телефона');return
 }
 if(a==='refreshTV'&&host){if(initialized){if(!connected||Date.now()-lastAck>2500)link.reconnect?.();publish(true);notify('Обновление отправлено на ТВ')}return}
 if(a==='newPair'&&!host){
  link.close();room=makeKey();
 try{sessionStorage.setItem('snow-room-v10'+(relay||''),room)}catch{}
  if(!cloud)tvLink=rtc?'':pageUrl()+'#k='+k+'&r='+room;
  connected=false;currentSender=null;currentSenderTime=0;lastScreen=0;displayCheck=null;displayedRev=-1;updateBar();
  link=connectLan({role:'tv',secret:room,onMessage:receive,onStatus});
  link.broadcast({kind:'seed',book:game.exportState()});
  modal(pair()+btn('newPair','Создать новый QR-код','gold'));
  return
 }
 if(a==='rules'){
  modal('<h2>Правила вечера</h2><p>В каждой игре можно разыграть 3 000 баллов. Общий счёт сохраняется на телефоне и телевизоре.</p><p><b>Коты и оба квиза.</b> Нажми имя первого угадавшего. Ему достанутся 100 баллов. Можно сначала открыть ответ. В сценках баллы получает только тот, кто угадал.</p><p><b>Отличия.</b> Десять секунд на оригинал, затем четыре хода по 15 секунд. Нажми найденную деталь на любой картинке — игрок получит 75 баллов. После четырёх ходов ищите вместе без баллов.</p><p><b>Шесть ответов.</b> Выбери имя и нажми подходящий ответ. Игрок получит столько баллов, сколько стоит строка. Если не угадал, нажми «Мимо». Цены ответов игровые.</p>');return
 }
 if(a==='list'){modal(list(s));return}
 if(a==='resetAsk'){modal('<h2>Начать новую партию?</h2><p>Сбросятся все пять игр и общий счёт.</p>'+btn('reset','Сбросить счёт и начать','gold'));return}
 if(a==='allAsk'){modal('<h2>Открыть все ответы?</h2><p>Оставшиеся ответы появятся на ТВ без начисления баллов.</p>'+btn('reveal','Открыть на ТВ','gold'));return}
 if(pop.open)pop.close();
 command(a,a==='enter'?v:v===undefined?null:Number(v))
});
function pasteCode(note=''){
 modal('<h2>Ответ с телефона</h2><p>'+note+' На телефоне нажми «Скопировать код». Передай текст на компьютер через общий буфер обмена или личные сообщения.</p><textarea id="answer" placeholder="NY1.…" spellcheck="false"></textarea>'+btn('accept','Подключить пульт','gold'));
 $('answer').focus();
}
async function acceptCode(value){
 try{
  await link.accept(value);
  if(pop.open)pop.close();
  if($('pairNote'))$('pairNote').textContent='Код принят. Устанавливаем прямую связь…';
 }catch{pasteCode('Код не подошёл. Скопируй ответ целиком с текущего экрана телефона.')}
}
function rtcError(reason){
 if(connected)return;
 const note=reason==='network'?'Проверь, что оба устройства в одной обычной сети Wi-Fi. Гостевая сеть или VPN могут мешать прямой связи.':reason==='lost'?'Прямая связь прервалась.':'Не удалось прочитать данные подключения.';
 modal('<h2>Подключиться заново</h2><p>'+note+'</p><p>'+(host?'На компьютере открой новый QR-код и отсканируй его телефоном.':'Создай новый QR-код и ещё раз подключи телефон. Счёт на компьютере сохранится.')+'</p>'+(host?'':btn('restart','Новый QR-код','gold')+btn('desktop','Пульт на компьютере')));
}
function showCode(code){
 if(host){
  root.innerHTML='<section class="reply"><div class="tag">Шаг 2 из 2</div><h2>Ответ для компьютера</h2><p>На компьютере нажми «Сканировать ответ» и покажи этот код камере.</p>'+qrSvg(code)+'<button data-a="copyCode" class="gold">Скопировать код</button><p>Без камеры передай текст на компьютер и нажми там «Вставить код».</p><textarea id="reply" readonly></textarea></section>';
  $('reply').value=code;
 }else{
  tvLink=location.origin+location.pathname+'?play=rtc14#k='+k+'&r='+room+'&o='+code;
  render();
 }
}
function desktopLink(){
 const bus=new BroadcastChannel('snow:'+room);
 bus.onmessage=e=>{
  if(e.data.kind==='bye'){onStatus(false);rtcError('lost');return}
  if(!connected)onStatus(true);
  receive(e.data)
 };
 return {broadcast:msg=>bus.postMessage(msg),close(){bus.postMessage({kind:'bye'});bus.close()}};
}
async function start(){
 if(!valid(k)||host&&!valid(room)){splash(false);return}
 if(cloud){
  if(!['tv','host'].includes(mode)){chooseRole();return}
  host=mode==='host';room='family-cloud';
  tvLink=location.origin+location.pathname+'?play=family20#k='+k+'&mode=host';
 }
 document.body.classList.add(host?'host':'tv');
 try{d=await load()}catch{splash(true);return}
 music=setupMusic(host,msg=>link?.broadcast(msg),notify,decryptFile);
 if(!host){
  game=create(d,'snow-evening:v1',rtc&&!cloud);
  if(!cloud&&rtc)room=makeKey();else if(!cloud)try{const storageKey='snow-room-v10'+(relay||'');room=sessionStorage.getItem(storageKey);if(!valid(room)){room=makeKey();sessionStorage.setItem(storageKey,room)}}catch{room=makeKey()}
  if(!cloud)tvLink=rtc?'':pageUrl()+'#k='+k+'&r='+room;
  status.insertAdjacentHTML('beforebegin','<div id="tvtools" hidden>'+btn('resync','Обновить экран','ghost')+btn('pair',cloud?'Пульт':'QR-код','ghost')+btn('full','⛶','ghost','aria-label="На весь экран"')+'</div>');
  render()
 }else{
  game=create(d,'snow-evening:host:'+room);
  status.insertAdjacentHTML('beforebegin','<div id="hosttools">'+btn('refreshTV','Обновить ТВ','ghost','id="refreshTV"')+'</div>');
  root.innerHTML='<section class="loading"><h1>Пульт Насти</h1><p>Оставь игру открытой на телевизоре или компьютере.</p></section>';
 }
 updateBar();
 if(cloud){
  if(host)root.querySelector('section').insertAdjacentHTML('beforeend','<p hidden id="networkHelp">Ждём соединения с Firebase. Если связь не появится, переключи телефон с Wi-Fi на мобильный интернет или обратно. Оставь экран игры открытым.</p>'+btn('restart','Переподключиться','gold')+btn('switch','Сменить режим','ghost'));
  link=await connectCloud({host,secret:k,receive,onStatus,report});
 }else if(rtc){
  if(host)$('hosttools').hidden=true;
  if(host&&query.get('desk')==='1')link=desktopLink();
  else if(!window.RTCPeerConnection){modal('<h2>Нужен браузер с WebRTC</h2><p>Открой ссылку в Chrome или Safari.</p>');return}
  else link=direct({host,room,offer:query.get('o'),onMessage:receive,onStatus,onCode:showCode,onError:rtcError});
 }else link=connectLan({role:host?'host':'tv',secret:room,onMessage:receive,onStatus});
 link.broadcast(host?{kind:'hello'}:{kind:'seed',book:game.exportState()});
 setInterval(()=>{if(host&&initialized&&(!rtc||connected)&&game.tick())publish();countdown()},100);
 setInterval(()=>{
  if(host){if(document.hidden)return;if(initialized)publish();else link.broadcast({kind:'hello'})}
  else if(paired&&Date.now()-lastScreen>1800)link.broadcast({kind:'request-state'});
  updateBar();
 },900);
 document.addEventListener('visibilitychange',()=>{
  if(!document.hidden){keepAwake();if(!host)link.broadcast({kind:'request-state'});if(host){screenTime=Date.now();link.broadcast({kind:'hello'});publish()}}
 });
 window.addEventListener('pagehide',e=>{if(!e.persisted)link.close()});
 keepAwake();
}
start().catch(()=>{status.textContent='Не удалось подключиться';notify('Обновите страницу и проверьте интернет')});



