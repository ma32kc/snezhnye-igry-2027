export const count=31;
export function makeQueue(random=Math.random,saved){
 let ids=Array.from({length:count},(_,i)=>i),current=null,remaining=[];
 function reset(){
  remaining=ids.slice();
  for(let i=count-1;i>0;i--){
   const j=Math.floor(random()*(i+1));
   [remaining[i],remaining[j]]=[remaining[j],remaining[i]];
  }
  current=remaining.shift();
 }
 if(Array.isArray(saved)&&saved.length<=count&&new Set(saved).size===saved.length&&saved.every(id=>ids.includes(id))){
  [current=null,...remaining]=saved;
 }else reset();
 return {
  peek:()=>current===null?[]:[current,...remaining],
  advance(){current=remaining.shift()??null},
  select(id){if(ids.includes(id)){remaining=remaining.filter(n=>n!==id);current=id}},
  reset
 };
}
export function setupMusic(host,send,notify,decryptFile){
 const storage='snow-playlist-20';
 let saved;
 if(!host)try{saved=JSON.parse(sessionStorage.getItem(storage))}catch{}
 const player=host?null:new Audio(),queue=host?null:makeQueue(Math.random,saved?.ids);
 let resume=saved?.time||0;
 function remember(){
  try{sessionStorage.setItem(storage,JSON.stringify({ids:state.ids,time:loaded===state.ids[0]?player.currentTime:resume}))}catch{}
 }
 let names=[],token=0,currentUrl='',loaded=-1,wantsPlay=false;
 let state={ready:!host,ids:queue?.peek()||[],volume:22,playing:false,blocked:false,loading:false,error:false};
 const panel=document.createElement('dialog'),button=document.createElement('button');
 button.className='ghost soundBtn';button.setAttribute('aria-label','Музыка');
 document.querySelector('#status').before(button);document.body.append(panel);
 panel.className='music';
 panel.innerHTML='<div class="tag">Случайный порядок · Без повторов</div><h2></h2><p aria-live="polite"></p><div class="controls"><button class="gold" id="toggleMusic"></button><button id="skipTrack">Дальше →</button></div><label>Громкость <output></output><input type="range" min="0" max="100" aria-label="Громкость"></label><div class="tag" id="trackCount">Все песни · 31</div><ol id="playlist"></ol><button class="ghost" id="doneMusic">Готово</button>';
 const find=q=>panel.querySelector(q);
 const title=id=>names[id]||(id==null?'Ждём экран…':id<16?'Семейный трек':'Новогодний трек');
 const rows=Array.from({length:count},(_,id)=>{
  const li=document.createElement('li'),row=document.createElement('button');
  row.type='button';row.dataset.track=id;
  row.onclick=()=>command('select',id);
  li.append(row);find('#playlist').append(li);
  return row;
 });
 let lastRows;
 function paint(){
  const done=state.ready&&!state.ids.length;
  button.textContent=host?(state.playing?'♫':'♪'):state.blocked?'♪ Включить звук':state.playing?'♫ Музыка':'♪ Музыка';
  button.classList.toggle('playing',state.playing);
  find('h2').textContent=done?'Все песни закончились':title(state.ids[0]);
  find('p').textContent=done?'Выбери песню или перемешай все треки заново.':state.blocked?'Нажми «Включить звук» на экране игры.':state.error?'Трек не загрузился. Повтори или нажми «Дальше».':state.loading?'Загружаем музыку…':state.playing?'Играет на ТВ':'Музыка на паузе';
  find('#skipTrack').disabled=!state.ready||done;
  find('#toggleMusic').disabled=!state.ready;
  find('#toggleMusic').textContent=done?'Перемешать заново':state.playing||state.loading?'Пауза':'Включить';
  find('output').textContent=state.volume+'%';
  find('[type=range]').value=state.volume;
  find('#trackCount').textContent='Все песни · '+count+(state.ready?'   /   В очереди · '+Math.max(0,state.ids.length-1):'');
  const key=JSON.stringify([names.length,state.ready,state.ids]);
  if(key===lastRows)return;
  lastRows=key;
  rows.forEach((row,id)=>{
   const pos=state.ids.indexOf(id);
   row.disabled=!state.ready;
   row.className=pos===0?'gold':'ghost';
   row.setAttribute('aria-current',String(pos===0));
   row.textContent=(id+1)+'. '+title(id);
   const badge=document.createElement('span');
   badge.textContent=!state.ready?'':pos===0?'♫ Сейчас':pos<0?'✓ Прошла':pos===1?'Дальше':'▶';
   row.append(badge);
  });
 }
 function sync(){
  if(!host)send({kind:'musicState',state:{...state}});
  paint();
 }
 const cache=new Map();
 function fetchTrack(id){
  if(!cache.has(id)){
   const pending=decryptFile('./mix/'+id+'.bin',60000).then(data=>new Blob([data],{type:'audio/mpeg'}));
   cache.set(id,pending);
   pending.catch(()=>{if(cache.get(id)===pending)cache.delete(id)});
  }
  return cache.get(id);
 }
 async function play(){
  if(!state.ids.length)return;
  const revision=++token,id=state.ids[0];
  wantsPlay=true;state.error=state.blocked=false;state.loading=true;sync();
  try{
   if(loaded!==id){
    const blob=await fetchTrack(id);
    if(revision!==token)return;
    const previous=currentUrl;
    currentUrl=URL.createObjectURL(blob);player.src=currentUrl;loaded=id;
    if(resume>0){player.currentTime=resume;resume=0}
    if(previous)URL.revokeObjectURL(previous);
   }
   await player.play();
   if(revision!==token)return;
   state.playing=true;state.loading=false;sync();
   if(state.ids.length>1)fetchTrack(state.ids[1]);
  }catch(e){
   if(revision!==token)return;
   state.loading=state.playing=false;
   state.blocked=e.name==='NotAllowedError';state.error=!state.blocked;
   if(state.error){loaded=-1;cache.delete(id);notify('Не удалось загрузить музыку. Нажми «Включить» для повтора.')}
   sync();
  }
 }
 function command(action,value){
  if(host){send({kind:'musicCmd',action,value});return}
  if(action==='play')return play();
  if(action==='next'||action==='select'||action==='restart'){
   if(action==='select'&&(!Number.isInteger(value)||value<0||value>=count))return;
   if(action==='restart'&&state.ids.length)return;
   token++;player.pause();resume=0;
   state.playing=state.loading=state.error=state.blocked=false;
   if(action==='select')queue.select(value);
   else if(action==='restart')queue.reset();
   else queue.advance();
   state.ids=queue.peek();
   if(loaded===state.ids[0])player.currentTime=0;
   remember();
   if(!state.ids.length){wantsPlay=false;cache.clear();sync();return}
   for(const id of cache.keys())if(!state.ids.slice(0,2).includes(id))cache.delete(id);
   return play();
  }
  if(action==='pause'){
   token++;wantsPlay=false;player.pause();
   state.playing=state.loading=state.blocked=false;
  }
  if(action==='volume'&&Number.isFinite(value)){
   state.volume=Math.max(0,Math.min(100,value));player.volume=state.volume/100;
  }
  sync();
 }
 button.onclick=()=>{
  if(!host&&state.blocked){play();return}
  panel.showModal();command('status');
 };
 find('#doneMusic').onclick=()=>panel.close();
 find('#toggleMusic').onclick=()=>command(!state.ids.length?'restart':state.playing||state.loading?'pause':'play');
 find('#skipTrack').onclick=()=>command('next');
 find('[type=range]').oninput=e=>command('volume',+e.target.value);
 decryptFile('./mix/list.bin').then(data=>{names=JSON.parse(new TextDecoder().decode(data));paint()}).catch(()=>{});
 if(!host){
  player.volume=state.volume/100;
  player.onended=()=>{if(player.ended&&loaded===state.ids[0])command('next')};
  player.ontimeupdate=()=>{if(!player.ended&&loaded===state.ids[0])remember()};
  window.addEventListener('pagehide',remember);
  remember();
  document.addEventListener('click',e=>{
   if(wantsPlay&&state.blocked&&!e.target.closest('.soundBtn,.music'))play();
  },true);
  window.addEventListener('online',()=>{if(wantsPlay&&state.error)play()});
  play();
 }
 paint();
 return {sync,receive(msg){
  if(host&&msg.kind==='musicState'&&Array.isArray(msg.state?.ids)){state=msg.state;paint()}
  if(!host&&msg.kind==='musicCmd')command(msg.action,msg.value);
 }};
}
