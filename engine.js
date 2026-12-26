export const titles={cats:'Угадай кота',diff:'Найди отличия',quiz:'Разминка-квиз',quiz2:'Квиз · второй раунд',six:'Шесть ответов'};
export const keys=Object.keys(titles);
export const limit=k=>k==='diff'?11:30;
export const pairNo=i=>i===5?-1:i>5?i-1:i;
export const catId=(d,i)=>d.catOrder[Math.floor(i/10)][i%10];
export const actor=(d,i)=>i>=10&&i<20?+d.plans.cat[i][3]:-1;
export const order=(d,k,i)=>Array.from((k==='diff'?d.plans.diff[pairNo(i)]:d.plans.six[i])||'',Number);
const empty=()=>({moves:[],open:false,hint:false,opts:false,started:false,phase:'ready',left:10000,until:0});
export function create(data,saveKey='snow-evening:v1',restorePause=true){
 function fresh(){
  return {rev:0,view:'menu',pos:Object.fromEntries(keys.map(k=>[k,0])),book:{},selected:-1,task:false};
 }
 let s=fresh();
 try{
  const prev=JSON.parse(localStorage.getItem(saveKey));
  if(prev&&prev.pos&&prev.book&&Number.isSafeInteger(prev.rev)){
   s=prev;
   if(restorePause){
    s.task=false;
    for(const c of Object.values(s.book)){
     if(c.until||c.awaitScreen){c.until=0;c.awaitScreen=false;c.left=Math.max(1000,c.left)}
    }
    s.rev++;
   }
  }
 }catch{}
 const current=()=>s.book[s.view+':'+s.pos[s.view]];
 const persist=()=>{
  s.rev++;
  try{localStorage.setItem(saveKey,JSON.stringify(s))}catch{}
 };
 const clockStop=c=>{
  if(c?.until){c.left=Math.max(1,c.until-Date.now());c.until=0}
  if(c)c.awaitScreen=false;
 };
 function navigate(k,i){
  clockStop(current());
  s.task=false;s.selected=-1;s.view=k;
  if(keys.includes(k)){
   s.pos[k]=i;
   s.book[k+':'+i]??=empty();
  }
 }
 function summary(){
  const stats={},scores=[0,0,0,0];
  for(const k of keys){
   const points=[0,0,0,0];
   let played=0;
   for(let i=0;i<limit(k);i++){
    const c=s.book[k+':'+i];if(!c)continue;
    if(c.open||c.moves.length)played++;
    for(const m of c.moves)if(m.p>=0)points[m.p]+=m.v;
   }
   points.forEach((v,j)=>scores[j]+=v);
   stats[k]={points,played}
  }
  return {scores,stats};
 }
 function snapshot(){
  const c=current()||empty(),k=s.view,i=s.pos[k]??0;
  let active=-1;
  if(k==='diff'&&i!==5&&c.moves.length<4&&!c.open)active=order(data,k,i)[c.moves.length];
  if(k==='six'&&!c.open&&c.moves.filter(m=>m.r>=0).length<6)active=s.selected<0?order(data,k,i)[c.moves.length%4]:s.selected;
  return {rev:s.rev,k,i,c,active,task:s.task,pos:s.pos,...summary(),now:Date.now()};
 }
 function begin(c,phase='turn'){
  c.phase=phase;c.left=phase==='look'?10000:15000;c.until=0;c.awaitScreen=true;
  if(c.moves.length>=4){c.phase='free';c.awaitScreen=false}
 }
 function arm(rev){
  const c=current();
  if(s.rev!==rev||s.view!=='diff'||!c?.awaitScreen)return false;
  c.awaitScreen=false;c.until=Date.now()+c.left;persist();return true;
 }
 function hit(c,i,r){
  const n=c.moves.length,p=n<4?order(data,'diff',i)[n]:-1;
  c.moves.push({p,r,v:p>=0&&r>=0?75:0});begin(c)
 }
 function tick(){
  const c=current();
  if(s.view!=='diff'||!c?.until||Date.now()<c.until)return false;
  if(c.phase==='look')begin(c);
  else hit(c,s.pos.diff,-2);
  persist();return true;
 }
 function execute(type,value){
  let k=s.view,i=s.pos[k],c=current();
  const validPlayer=Number.isInteger(value)&&value>=0&&value<=3;
  const n=c?.moves.length||0;
  if(type==='reset'){
   const rev=s.rev;s=fresh();s.rev=rev;
  }else if(type==='enter'&&[...keys,'menu','scores'].includes(value)){
   navigate(value,s.pos[value]);
  }else if(type==='jump'&&keys.includes(k)&&Number.isInteger(value)&&value>=0&&value<limit(k)){
   navigate(k,value)
  }else if(!c||k==='diff'&&i===5)return false;
  else if(type==='undo'&&n){
   c.moves.pop();s.selected=-1;c.open=false;s.task=false;
   if(k==='diff')begin(c);
  }else if(type==='reveal'){
   if(k==='diff'){
    if(c.open)return false;
    clockStop(c);c.phase='done'
   }
   c.open=!c.open;s.task=false;
  }else if(k==='cats'&&type==='task'&&actor(data,i)>=0&&!c.open){
   s.task=!s.task;
  }else if(k==='cats'&&['hint','opts'].includes(type)&&!c.open){
   c[type]=!c[type]
  }else if(['quiz','quiz2','cats'].includes(k)&&type==='award'&&validPlayer&&!n){
   if(k==='cats'&&value===actor(data,i))return false;
   c.moves.push({p:value,v:100});s.task=false;c.open=true
  }else if(k==='six'&&!c.open){
   if(c.moves.filter(m=>m.r>=0).length===6)return false;
   if(type==='pick'&&validPlayer)s.selected=value;
   else if(type==='miss'||type==='slot'&&Number.isInteger(value)&&value>=0&&value<6&&!c.moves.some(m=>m.r===value)){
    const p=snapshot().active,r=type==='miss'?-1:value;
    c.moves.push({p,r,v:r>=0?data.six[i][7][r]:0});s.selected=-1;
   }else return false;
  }else if(k==='diff'&&!c.open){
   if(type==='clock'&&c.phase!=='free'){
    if(c.until||c.awaitScreen)clockStop(c);
    else if(c.phase==='ready')begin(c,'look');
    else c.awaitScreen=true;
   }else if(type==='hit'&&(c.phase==='turn'&&c.until||c.phase==='free')&&Number.isInteger(value)&&value>=0&&value<5&&!c.moves.some(m=>m.r===value)){
    hit(c,i,value)
   }else if(type==='miss'&&c.phase==='turn'&&c.until)hit(c,i,-1);
   else return false;
  }else return false;
  persist();return true;
 }
 function pause(){
  const c=current();if(!c?.until&&!s.task)return false;
  clockStop(c);s.task=false;persist();return true
 }
 function exportState(){return structuredClone(s)}
 function importState(value,replace=false){
  if(!value||!value.pos||!value.book||!Number.isSafeInteger(value.rev)||(!replace&&value.rev<s.rev))return false;
  s=structuredClone(value);
  try{localStorage.setItem(saveKey,JSON.stringify(s))}catch{}
  return true;
 }
 return {execute,snapshot,tick,pause,arm,exportState,importState};
}

