import {titles,keys,limit,pairNo,catId,actor,order} from './engine.js';
export const names=['Мама','Папа','Лена','Максим'];
const desc=['Рисунки, сценки и письма','10 пар · 5 отличий','30 вопросов · 5 вариантов','Ещё 30 вопросов','30 вопросов · 6 строк'];
const cats=['По рисунку','Без слов','Кто написал?'];
const sixGroups=['Новый год','С подвохом','Закончите фразу'];
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const tag=s=>'<div class="tag">'+s+'</div>';
const two=i=>String(i).padStart(2,'0');
const btn=(a,t,cl='',attrs='')=>'<button type="button" class="'+cl+'" data-a="'+a+'" '+attrs+'>'+t+'</button>';
const action=(a,v,t,cl='',attrs='')=>btn(a,t,cl,'data-v="'+v+'" '+attrs);
const home=()=>action('enter','menu','‹ Игры','ghost','id="home"');
const results=()=>action('enter','scores','Общий счёт','ghost');
function marks(s){
 return '<div class="scores">'+s.scores.map((n,p)=>'<div class="score '+(s.active===p?'on':'')+'"><span>'+names[p]+'</span><b id="points'+p+'">'+n+'</b></div>').join('')+'</div>';
}
const decorations='<svg class="garland" viewBox="0 0 300 92" fill="none" aria-hidden="true"><path d="M-5 5Q90 60 158 12Q223 68 306 4M43 25v17m50-12v25m109-19v18m50-26v12" stroke="#90b5a4" stroke-width="2"/><circle cx="43" cy="52" r="13" fill="#fd6650"/><circle cx="202" cy="66" r="12" fill="#ffe9ad"/><circle cx="252" cy="52" r="15" fill="#ffa750"/><path d="M93 42q2 21 20 22-18 2-20 23-3-21-20-23 18-1 20-22M159 9q3 19 18 20-15 2-18 20-3-18-18-20 15-1 18-20" fill="#ffce60"/></svg>';
function menu(s,host){
 return '<section id="menu"><div class="headline"><div>'+tag(host?'Пульт ведущей':'Семейный вечер · 2027')+'<h1>'+(host?'Выбирай игру':'С Новым годом!')+'</h1></div>'+decorations+'</div>'+marks(s)+'<div class="tiles">'+keys.map((k,j)=>{
  const stat=s.stats[k],n=stat.played;
  const content='<span class="gameN">'+two(j+1)+'</span><span class="gameName"><b>'+titles[k]+'</b><small>'+desc[j]+'</small></span><i>'+(n?'№ '+(s.pos[k]+1):'↗')+'</i>';
  return host?action('enter',k,content,'tile','data-game="'+k+'"'):'<div class="tile">'+content+'</div>'
 }).join('')+(host?action('enter','scores','<b>Общий счёт</b><i>→</i>','tile totals'):'<div class="tile totals"><b>Общий счёт</b><i>✦</i></div>')+'</div><div class="helpbar">'+(host?btn('rules','Как играть','ghost')+btn('resetAsk','Новая партия','ghost'):'<span>Настя выбирает игру с телефона</span>'+btn('pair','Подключить пульт','ghost'))+'</div></section>'
}
function scores(s,host){
 const sorted=[0,1,2,3].sort((a,b)=>s.scores[b]-s.scores[a]);
 const lead=sorted.filter(p=>s.scores[p]===s.scores[sorted[0]]);
 return '<section class="leader">'+(host?home():'')+'<div class="headline"><div>'+tag('Все пять игр')+'<h1>Общий счёт</h1></div>'+decorations+'</div><div class="paper">'+sorted.map((p,j)=>'<div class="rank '+(lead.includes(p)&&s.scores[p]?'lead':'')+'"><i>'+ (sorted.findIndex(m=>s.scores[m]===s.scores[p])+1)+'</i><strong>'+names[p]+'</strong><b id="points'+p+'">'+s.scores[p]+'</b></div>').join('')+
 '<table><thead><tr><th>Игра</th>'+names.map(n=>'<th>'+n+'</th>').join('')+'</tr></thead><tbody>'+keys.map(k=>'<tr><td>'+titles[k]+'</td>'+s.stats[k].points.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table></div></section>'
}
function art(i,d){
 const x=[186,509,836,1158,1470,192,506,840,1156,1479][i]-153;
 const y=(i<5?279:681)-153;
 return '<div class="art" role="img" aria-label="Рисунок кота" style="background-image:url('+d.media[0]+');background-position:'+x/(1672-306)*100+'% '+y/(941-306)*100+'%"></div>'
}
function gameTop(s,host){
 const {k,i}=s,cap=k==='cats'?cats[Math.floor(i/10)]:k==='diff'?(i===5?'Перерыв':'Пара '+(pairNo(i)+1)+' из 10'):k==='six'?sixGroups[Math.floor(i/10)]:'';
 const number=k==='diff'?cap:(cap?cap+' · ':'')+((k==='cats'?i%10:i)+1)+' / '+(k==='cats'?10:limit(k));
 return host?'<div class="gTop">'+home()+btn('list',number+' ▾','jump','id="jump"')+results()+'</div>':'<div class="gTop"><h2>'+titles[k]+'</h2>'+tag(number)+'</div>'
}
function winners(s,disallow){
 const won=s.c.moves[0];
 return won?'<div class="won">'+names[won.p]+' +100 '+btn('undo','Отменить','ghost','id="undo"')+'</div>':'<div class="choose"><p>Кто угадал? <b>+100</b></p><div class="people">'+names.map((n,p)=>action('award',p,n,'','data-winner="'+p+'" '+(p===disallow?'disabled':''))).join('')+'</div></div>'
}
function reveal(s){
 return btn('reveal',s.c.open?'Скрыть ответ':'Показать ответ','secondary','id="reveal"')
}
function answerMark(s){
 return s.c.moves.length?'<div class="won">'+names[s.c.moves[0].p]+' +100</div>':''
}
function quiz(s,d,host){
 const {k,i,c}=s,q=d[k][i];
 return '<section class="paper quiz">'+tag(esc(q.theme))+'<h1>'+esc(q.q)+'</h1><div class="variants">'+q.a.map((a,j)=>'<div '+(c.open&&j===q.right?'id="answer"':'')+' class="variant '+((host||c.open)&&j===q.right?'right':'')+'"><span>'+(j+1)+'</span>'+esc(a)+'</div>').join('')+'</div>'+(c.open?'<p class="why">'+esc(q.why)+'</p>':'')+(!host?answerMark(s):'')+'</section>'+(host?winners(s,-1)+reveal(s):'')
}
function cat(s,d,host){
 const {i,c}=s,m=Math.floor(i/10),n=catId(d,i),a=d.cats[n],p=actor(d,i);
 const ans='<div class="catAns" id="answer"><div class="photos">'+[n+1,...(n===9?[11]:[])].map(j=>'<img alt="'+esc(a.name)+'" src="'+d.media[j]+'">').join('')+'</div><div>'+tag('Правильный ответ')+'<h1>'+esc(a.name)+'</h1><p>'+esc(m===1?a.actFact:m===2?a.letterFact:'Узнали по рисунку?')+'</p>'+(!host?answerMark(s):'')+'</div></div>';
 const labels=m===1?'<div class="scene">'+tag('Показывает '+names[p])+'<h1>'+(s.task||host?esc(a.scene):'Кого показывают?')+'</h1>'+(s.task?'<p>Остальные отворачиваются</p>':'')+'</div>':m===0?art(n,d):'<div class="quote">'+tag('Письмо Деду Морозу · Кто написал?')+'<h1>«'+esc(a.line)+'»</h1></div>';
 const options=Array.from({length:5},(_,j)=>(n+(j-i%5)*3+20)%10);
 return '<section class="paper cats '+(c.open?'solution':'')+'">'+(c.open?ans:'<div class="catQ">'+labels+(c.opts?'<div class="options">'+options.map(j=>'<b>'+esc(d.cats[j].name)+'</b>').join('')+'</div>':'')+'</div>'+(c.hint?'<p class="why">'+esc(a.hints[m])+'</p>':''))+'</section>'+
 (host?(!c.open?'<p class="only">Только на пульте · '+esc(a.name)+'</p>':'')+(m===1&&!c.open?btn('task',s.task?'Скрыть задание':'Показать задание на ТВ',s.task?'gold':'secondary','id="task"'):'')+winners(s,p)+'<div class="actions">'+reveal(s)+(!c.open?btn('hint',c.hint?'Без подсказки':'Подсказка')+btn('opts',c.opts?'Скрыть варианты':'Варианты'):'')+'</div>':'')
}
function six(s,d,host){
 const {i,c}=s,row=d.six[i];
 const total=c.moves.filter(m=>m.r>=0).length;
 const pick=host&&s.active>=0?'<p class="label">Кто отвечает?</p><div class="people">'+names.map((n,p)=>action('pick',p,n,p===s.active?'gold':'','data-pick="'+p+'"')).join('')+'</div>':'';
 const list=row.slice(1,7).map((text,j)=>{
  const hit=c.moves.find(m=>m.r===j),seen=hit||c.open;
  const content='<span>'+(j+1)+'</span>'+(host||seen?'<b>'+esc(text)+'</b>'+(hit?'<small>'+names[hit.p]+'</small>':'')+'<strong>'+row[7][j]+'</strong>':'<b class="locked">•••</b>');
  const cls='slot '+(hit?'correct':seen?'show':'');
  return host?action('slot',j,content,cls,'data-slot="'+j+'" '+(seen?'disabled':'')):'<div class="'+cls+'" data-slot="'+j+'">'+content+'</div>'
 }).join('');
 const last=c.moves.at(-1);
 return '<section class="paper six"><h1>'+esc(row[0])+'</h1>'+pick+'<div class="slots">'+list+'</div><p class="statusline">'+(last?.r===-1?names[last.p]+' · Мимо. ':'')+(s.active<0?'Угадано '+total+' из 6':'Отвечает '+names[s.active])+'</p></section>'+(host?'<div class="actions">'+btn('miss','Мимо','','id="miss" '+(s.active<0?'disabled':''))+btn('undo','Отменить','','id="undo" '+(!last?'disabled':''))+(total<6?btn(c.open?'reveal':'allAsk',c.open?'Скрыть остаток':'Открыть остаток'):'')+'</div>':'')
}
function diff(s,d,host){
 const {i,c}=s,j=pairNo(i);
 if(j<0)return '<section class="paper meme"><img src="'+d.media[12]+'" alt="Шуточная пауза"></section>';
 const scene=d.diff[j],time=['turn','look'].includes(c.phase),looking=c.phase==='look',waiting=!!c.awaitScreen,hidden=c.phase==='ready'||time&&!c.until&&!waiting;
 const marker=scene.points.map((pt,m)=>c.moves.some(e=>e.r===m)?'<circle cx="'+pt.cx+'" cy="'+pt.cy+'" r="'+pt.r+'" fill="none" stroke="#fff" stroke-width="9"/><circle cx="'+pt.cx+'" cy="'+pt.cy+'" r="'+pt.r+'" fill="none" stroke="#e62320" stroke-width="5"/>':'').join('');
 const targets=host&&!looking&&!c.open?scene.points.map((pt,m)=>c.moves.some(e=>e.r===m)?'':'<circle cx="'+pt.cx+'" cy="'+pt.cy+'" r="'+pt.r+'" fill="#ffda6033" stroke="#154136" stroke-width="8"/><circle cx="'+pt.cx+'" cy="'+pt.cy+'" r="'+pt.r+'" fill="none" stroke="#ffe073" stroke-width="5"/>').join(''):'';
 const img=(k)=>'<div class="photoBox" style="--w:'+scene.w+';--h:'+scene.h+'"><img draggable="false" alt="'+['Оригинал','Без пяти деталей','Все отличия'][k]+'" src="'+d.media[13+j*3+k]+'"><svg '+(host&&(c.phase==='turn'||c.phase==='free')&&!hidden&&!waiting?'data-photo="1"':'')+' viewBox="0 0 '+scene.w+' '+scene.h+'">'+(k===2?'':targets+marker)+'</svg></div>';
 const found=c.moves.filter(m=>m.r>=0).length;
 const label=c.open?'Ответ':waiting&&host?'Ждём картинку на ТВ…':hidden?(time?'Пауза':'Приготовьтесь'):looking?'Запомните оригинал':c.phase==='free'?(found===5?'Все пять найдены!':'Ищем вместе без баллов'):'Ходит '+names[s.active];
 const play=time&&(c.until||waiting);
 const last=c.moves.at(-1);
 const info=last?(last.r<0?last.r===-2?'Время вышло':'Мимо':last.v?names[last.p]+' +75':'Нашли!'):'';
 return '<section class="paper diff"><div class="turnline"><b>'+label+'</b>'+(time?'<strong class="clock"></strong>':'')+'<span>'+found+' / 5</span></div>'+
 (hidden?'<div class="wait"><h1>'+esc(scene.title)+'</h1><p>'+(time?'Продолжим с той же секунды':'Сначала 10 секунд на запоминание.<br>Затем каждому по 15 секунд на одно отличие.')+'</p></div>':'<div class="pair '+(c.open||looking?'single':'')+'">'+(c.open?img(2):looking||host?img(0):img(0)+img(1))+'</div>')+
 '<div class="statusline">'+(info&&!c.open?info+' · ':'')+(c.open?'Все пять отличий отмечены':!hidden&&!looking?(host?'Жёлтые метки видны только тебе':'Оригинал слева · Копия справа'):looking?'Смотрим молча':'Порядок ходов')+'</div>'+
 '<div class="order">'+order(d,'diff',i).map((p,l)=>'<span class="'+(p===s.active?'on':'')+'">'+(c.moves[l]?c.moves[l].v?'✓ ':'– ':'')+names[p]+'</span>').join('')+'</div></section>'+
 (host?'<div class="actions">'+(!c.open&&c.phase!=='free'?btn('clock',play?'Пауза':time?'Продолжить':'Начать просмотр','gold','id="clock"'):'')+(c.phase==='turn'&&play?btn('miss','Мимо','', 'id="miss"'):'')+(!c.open&&last?btn('undo','Отменить','','id="undo"'):'')+(!c.open?btn('allAsk','Все отличия'):'')+'</div>':'')
}
export function html(s,d,host){
 if(s.k==='menu')return menu(s,host);
 if(s.k==='scores')return scores(s,host);
 const body=({cats:cat,diff,six,quiz,quiz2:quiz})[s.k](s,d,host),end=s.i===limit(s.k)-1;
 return '<section class="game">'+gameTop(s,host)+(!host?marks(s):'')+body+
 (host?'<nav>'+action('jump',s.i-1,'‹ Назад','ghost','id="prev" '+(!s.i?'disabled':''))+(end?action('enter','menu','К играм →','gold','id="next"'):action('jump',s.i+1,'Дальше →','gold','id="next"'))+'</nav>'+marks(s):'')+'</section>'
}
export function list(s){
 const k=s.k;
 return '<h2>'+titles[k]+'</h2>'+Array.from({length:k==='diff'?1:3},(_,b)=>'<p>'+(k==='cats'?cats[b]:k==='six'?sixGroups[b]:k==='diff'?'Пары картинок':'Вопросы '+(b*10+1)+'–'+(b*10+10))+'</p><div class="grid">'+Array.from({length:k==='diff'?11:10},(_,j)=>{
  const i=b*10+j,n=k==='diff'?(i===5?'✦':pairNo(i)+1):k==='cats'?j+1:i+1;
  return action('jump',i,n,i===s.i?'gold':'','data-jump="'+i+'"')
 }).join('')+'</div>').join('')
}
export {btn};


