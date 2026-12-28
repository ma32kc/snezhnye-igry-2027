export function makeQueue(random=Math.random){
 const bags=[[],[]],last=[-1,-1];
 let position=0;
 function draw(){
  const group=position++%3===2?1:0,bag=bags[group];
  if(!bag.length){
   for(let i=group?16:0;i<(group?31:16);i++)bag.push(i);
   for(let i=bag.length-1;i>0;i--){
    const j=Math.floor(random()*(i+1));
    [bag[i],bag[j]]=[bag[j],bag[i]];
   }
   const end=bag.length-1;
   if(bag[end]===last[group])[bag[0],bag[end]]=[bag[end],bag[0]];
  }
  return last[group]=bag.pop();
 }
 const queue=Array.from({length:9},draw);
 return {peek:()=>queue.slice(),advance(){queue.shift();queue.push(draw())}};
}

export function setupMusic(host,send,notify,decryptFile){
 const player=host?null:new Audio(),queue=host?null:makeQueue();
 let names=[],token=0,currentUrl='',loaded=-1,wantsPlay=false;
 let state={ids:queue?.peek()||[],volume:22,playing:false,blocked:false,loading:false,error:false};
 const panel=document.createElement('dialog'),button=document.createElement('button');
 button.className='ghost soundBtn';button.setAttribute('aria-label','Музыка');
 document.querySelector('#status').before(button);document.body.append(panel);
 panel.className='music';
 panel.innerHTML='<div class="tag">Семья · Семья · Новый год</div><h2></h2><p aria-live="polite"></p><div class="controls"><button class="gold" id="toggleMusic"></button><button id="skipTrack">Дальше →</button></div><label>Громкость <output></output><input type="range" min="0" max="100" aria-label="Громкость"></label><div class="tag">Дальше в очереди</div><ol id="playlist"></ol><button class="ghost" id="doneMusic">Готово</button>';
 const find=q=>panel.querySelector(q);
 const title=id=>names[id]||(id==null?'Ждём экран…':id<16?'Семейный трек':'Новогодний трек');
 function paint(){
  button.textContent=host?(state.playing?'♫':'♪'):state.blocked?'♪ Включить звук':state.playing?'♫ Музыка':'♪ Музыка';
  button.classList.toggle('playing',state.playing);
  find('h2').textContent=title(state.ids[0]);
  find('p').textContent=state.blocked?'Нажми «Включить звук» на экране игры.':state.error?'Трек не загрузился. Повтори или нажми «Дальше».':state.loading?'Загружаем музыку…':state.playing?'Играет на ТВ':'Музыка на паузе';
  find('#toggleMusic').textContent=state.playing||state.loading?'Пауза':'Включить';
  find('output').textContent=state.volume+'%';
  find('[type=range]').value=state.volume;
  find('#playlist').replaceChildren(...state.ids.slice(1).map(id=>{
   const li=document.createElement('li'),label=document.createElement('b');
   label.textContent=id<16?'Семья':'Новый год';
   li.append(label,document.createTextNode(title(id)));return li;
  }));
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
  const revision=++token,id=state.ids[0];
  wantsPlay=true;state.error=state.blocked=false;state.loading=true;sync();
  try{
   if(loaded!==id){
    const blob=await fetchTrack(id);
    if(revision!==token)return;
    const previous=currentUrl;
    currentUrl=URL.createObjectURL(blob);player.src=currentUrl;loaded=id;
    if(previous)URL.revokeObjectURL(previous);
   }
   await player.play();
   if(revision!==token)return;
   state.playing=true;state.loading=false;sync();
   fetchTrack(state.ids[1]);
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
  if(action==='next'){
   player.pause();state.playing=false;
   queue.advance();state.ids=queue.peek();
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
 find('#toggleMusic').onclick=()=>command(state.playing||state.loading?'pause':'play');
 find('#skipTrack').onclick=()=>command('next');
 find('[type=range]').oninput=e=>command('volume',+e.target.value);
 decryptFile('./mix/list.bin').then(data=>{names=JSON.parse(new TextDecoder().decode(data));paint()}).catch(()=>{});
 if(!host){
  player.volume=state.volume/100;
  player.onended=()=>command('next');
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
