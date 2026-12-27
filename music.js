export function setupMusic(host,send,notify){
 const builtins=[
  'Снежный свинг','Гирлянды','Зимний вальс',
  'Тройка с бубенцами','Неон за окном','Босанова под снегом','Праздничный оркестр',
  'Северная скрипка','Бал игрушек','Серебряное диско','Морозное утро','Джаз у камина',
  'Звёздная шкатулка','На санках с горки','Мандариновое настроение','Самба на катке',
  'Рок-н-ролл у ёлки','Сказка в кино','Ледяной вальс','Тёплый декабрь','На ярмарке',
  'Снег на подоконнике','Огни проспекта','Романс под снегом','Свинг до полуночи',
  'Солнечный иней','Дворцовая мазурка','Каникулы на острове','Праздничный эфир',
  'Игрушечный поезд','Снег в свете фар','Гитарная метель','Северное сияние',
  'Полночь в кафе','Гармонь за околицей','Ёлочный переполох','Декабрьская акварель',
  'Дискотека во дворе','Сани на просёлке','Кино под пледом','Танцы на льду',
  'Шествие фонариков','Заснеженные крыши','Вальс у моря','Новогодний огонёк',
  'Бумажные звёзды','Зимний закат','Хрустальный лес','Маскарад','Город в огнях',
  'Фокстрот конфетти','Праздничный салют'
 ].map((name,i)=>({name,url:'./music/'+i+'.mp3'})).filter((_,i)=>i!==25);
 const player=host?null:new Audio();
 let tracks=builtins,index=0,local=[],fails=0,attempt=0;
 const historyKey='snow-music-13';
 let played=new Set();
 if(!host)try{played=new Set(JSON.parse(sessionStorage.getItem(historyKey)||'[]').filter(i=>builtins[i]))}catch{}
 function next(){
  let options=tracks.map((_,i)=>i).filter(i=>!played.has(i));
  if(!options.length){
   played.clear();
   options=tracks.map((_,i)=>i).filter(i=>i!==index||tracks.length===1);
  }
  return options[Math.floor(Math.random()*options.length)];
 }
 index=next();
 let state={count:tracks.length-played.size,playing:false,title:tracks[index].name,volume:22,blocked:false};
 const panel=document.createElement('dialog'),button=document.createElement('button');
 button.className='ghost soundBtn';button.title='Музыка';button.setAttribute('aria-label','Музыка');
 document.querySelector('#status').before(button);document.body.append(panel);
 panel.innerHTML='<div class="tag">Новогодняя музыка</div><h2></h2><p></p><div class="controls"><button class="gold" id="toggleMusic"></button><button id="skipTrack">Дальше →</button></div><label>Громкость <output></output><input type="range" min="0" max="100" aria-label="Громкость"></label>'+
 (host?'':'<div id="playlist"></div><button id="addSongs">Добавить свои песни</button><input type="file" accept="audio/*" multiple hidden><small>Выбери MP3 на этом компьютере. Они перемешаются со встроенной музыкой до закрытия страницы. Файлы останутся на компьютере.</small><button id="standard" hidden>Убрать свои песни</button>')+'<button class="ghost" id="doneMusic">Готово</button>';
 panel.className='music';
 const find=q=>panel.querySelector(q);
 let listTracks,listIndex;
 function paint(){
  button.textContent=(state.playing?'♫':'♪')+(host?'':' Музыка');
  button.classList.toggle('playing',state.playing);
  find('h2').textContent=state.title;
  find('p').textContent=state.blocked?'Нажми «Включить» на компьютере, чтобы браузер разрешил звук.':(state.playing?'Играет на ТВ':'Музыка на паузе')+' · В очереди без повторов — '+state.count;
  find('#toggleMusic').textContent=state.playing?'Пауза':'Включить';
  find('output').textContent=state.volume+'%';
  find('[type=range]').value=state.volume;
  if(!host){
   find('#standard').hidden=tracks===builtins;
   if(listTracks===tracks&&listIndex===index)return;
   listTracks=tracks;listIndex=index;
   find('#playlist').replaceChildren(...tracks.map(({name},n)=>{
    const row=document.createElement('button');row.textContent=(n===index?'♫  ':'')+name;
    row.onclick=()=>{fails=0;play(n)};return row
   }));
  }
 }
 function sync(){
  if(!host){state.count=tracks.length-played.size;state.playing=!player.paused;state.title=tracks[index].name;send({kind:'musicState',state})}
  paint()
 }
 async function play(n){
  const id=++attempt;
  if(n!==undefined||!player.src){
   index=n??index;
   played.add(index);
   try{sessionStorage.setItem(historyKey,JSON.stringify([...played].filter(i=>i<builtins.length)))}catch{}
   player.src=tracks[index].url;
  }
  state.blocked=false;
  try{await player.play();fails=0}
  catch(e){
   if(id!==attempt)return;
   if(e.name==='NotAllowedError')state.blocked=true;
   else if(++fails<tracks.length)return play(next());
   else notify('Не удалось воспроизвести музыку. Выбери другие файлы.');
  }
  sync()
 }
 function command(action,value){
  if(host){send({kind:'musicCmd',action,value});return}
  if(action==='play')return play();
  if(action==='next')return play(next());
  if(action==='pause'){attempt++;player.pause()}
  if(action==='volume'&&Number.isFinite(value)){
   state.volume=Math.max(0,Math.min(100,value));player.volume=state.volume/100;
  }
  sync()
 }
 button.onclick=()=>{panel.showModal();command('status')};
 find('#doneMusic').onclick=()=>panel.close();
 find('#toggleMusic').onclick=()=>command(state.playing?'pause':'play');
 find('#skipTrack').onclick=()=>command('next');
 find('[type=range]').oninput=e=>command('volume',+e.target.value);
 if(!host){
  player.volume=state.volume/100;
  player.onended=()=>command('next');
  const files=find('[type=file]');
  find('#addSongs').onclick=()=>files.click();
  function change(list){
   local.forEach(t=>URL.revokeObjectURL(t.url));local=list;
   tracks=list.length?[...builtins,...list]:builtins;
   played=new Set([...played].filter(i=>i<builtins.length));
   fails=0;play(list.length?builtins.length:next())
  }
  files.onchange=()=>{
   if(files.files.length)change(Array.from(files.files,f=>({name:f.name.replace(/\.[^.]+$/,''),url:URL.createObjectURL(f)})));
   files.value='';
  };
  find('#standard').onclick=()=>change([]);
  const first=e=>{
   if(!e.target.closest('button,a'))return;
   document.removeEventListener('click',first,true);
   if(!e.target.closest('.soundBtn,.music')&&player.paused)play()
  };
  document.addEventListener('click',first,true);
 }
 paint();
 return {sync,receive(msg){
  if(host&&msg.kind==='musicState'){state=msg.state;paint()}
  if(!host&&msg.kind==='musicCmd')command(msg.action,msg.value);
 }};
}

