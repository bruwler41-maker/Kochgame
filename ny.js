'use strict';
const Winter=(()=>{
 const C=NY27,$=id=>document.getElementById(id);
 let tab=0,layer,busy=false,stop=()=>{},last=-2,userId,tick=0;
 const heroOdds=C.prizes.find(p=>p[0]===C.hero.name)[1].toLocaleString('ru-RU')+'%';
 const now=()=>getServerNow();
 const d=()=>C.number(now()),live=()=>d()>=0&&d()<14,n=()=>C.data(state),today=()=>C.shift(state,d()),world=()=>state.activeWorld;
 const boxes=()=>[null,CASES_CATALOG,WORLD2_CASES_CATALOG,WORLD3_CASES_CATALOG][world()];
 const btn=(text,key,cl='',disabled=false)=>`<button class="${cl}" data-act="${key}" ${disabled?'disabled':''}>${text}</button>`;
 function close(){stop();stop=()=>{};layer?.remove();layer=null}
 function view(title,html,back=false,game=false,festive=false){
  close();layer=document.createElement('div');layer.className=festive?'ny egg-scene':'ny';layer.setAttribute('role','dialog');layer.setAttribute('aria-label',title);
  layer.innerHTML=`${festive?'<div class="egg-night" aria-hidden="true">'+winterScene(true)+'</div>':''}<div class="panel ${game?'arena':''}"><div class="row head">${back?btn('←','home','round'):''}<h2>${title}</h2>${btn('✕','close','round')}</div><div class="pad stack">${html}<div class="error" id="nyErr" role="alert"></div></div></div>`;
  document.body.append(layer);layer.onclick=e=>{const a=e.target.closest('[data-act]');if(a&&!busy)dispatch(a.dataset.act)};
 }
const hints=[
  'Кот в Одинцово изучал проценты. Четыре коробки, от легенды до простушки. Ни одной не открыл.',
  'Девятнадцать друзей держатся за одну нить. Один всё время моргает невпопад.',
  'Одно слово из праздничного письма просится в черновик. Адресата у него нет.',
  'В первом дворе зима вырастила себе корону.',
  'Голоса замерзают на третьей секунде. Главное — не отпускать.',
  'Маршрут по Одинцово обошёлся без покупок. Сначала на урок, потом за паром, напоследок за кусочком пиццы.'
 ];
 const available=i=>live()&&!n().eggs.includes(i);
 function detail(i){
  if(!available(i)||![1,3].includes(i))return '';
  return `<button type="button" class="nyDetail detail${i}" aria-label="${i===1?'Лампочка':'Верхушка ёлки'}" onclick="Winter.discover(${i})"></button>`
 }
 function discover(i){
  if(layer||busy||!available(i))return;
  if(i===2||i===4)closeModal();
  tab=2;
  dispatch('egg:'+i)
 }
 const paths=new Map();
 function trace(i,step){
  if(layer||busy||world()!==1||!available(i))return;
  const path=i===5?['school','banya','pizzeria']:[3,2,1,0];
  const key=authUser?.id||'guest',last=paths.get(i);
  let cursor=last?.key===key&&last.world===world()&&Date.now()-last.time<60000?last.cursor:0;
  cursor=path[cursor]===step?cursor+1:step===path[0]?1:0;
  paths.set(i,{cursor:cursor%path.length,time:Date.now(),key,world:world()});
  if(cursor===path.length){
    if(i===0)closeModal();
    discover(i)
  }else if(cursor&&i===5)showToast(['','Звонок прозвенел…','Стёкла запотели…'][cursor],'👣');
  else if(cursor>1&&i===0)showToast(cursor===2?'Что-то зашуршало…':'Мяу…','🐾')
 }
 function holdSound(button){
  if(!button||!available(4))return;
  let timer;
  function cancel(){clearTimeout(timer);timer=null;button.classList.remove('frosting')}
  function begin(){
    if(timer||busy||layer)return;
    button.classList.add('frosting');
    timer=setTimeout(()=>{
      cancel();
      if(button.isConnected&&!$('modal-overlay').classList.contains('hidden'))discover(4)
    },3000)
  }
  button.onpointerdown=e=>{if(e.isPrimary&&e.button===0)begin()};
  button.onpointerup=button.onpointercancel=button.onpointerleave=button.onblur=cancel;
  button.oncontextmenu=e=>e.preventDefault();
  button.onkeydown=e=>{if(e.key===' '&&!e.repeat)begin()};
  button.onkeyup=cancel
 }
 function draft(text){
  return available(2)&&text.trim().toUpperCase()==='СУГРОБ'
 }

 function guide(i=0){
  const lines=['С новым годом, братан! Видишь красный шарик наверху? Жми на него, чтобы попасть на праздник.','Каждый день тебя ждут смена и две мини-игры. За каждое задание получишь 50 снежинок. Ещё я спрятал шесть пасхалок!','50 снежинок — один оборот колеса. Там четыре зимних скина и герой «эй, с новым годом!». Его шанс — '+heroOdds+'.','На 40-м вращении я добавлю скин, которого у тебя ещё нет. Если соберёшь все четыре раньше, получишь кейс. Погнали?'];
  if(!n().welcomeClaimed)lines.push('Ну что, братан, первый прокрут за мой счёт! С Новым годом!');
  const last=i===lines.length-1;
  view('КочГид','');
  layer.querySelector('.panel').innerHTML=`<div class="guide"><div class="row pad"><b class="mint">❄ ЗИМА 2027</b><small>${i+1} / ${lines.length}</small></div><div class="talk"><img class="portrait" alt="КочГид" src="assets/ny27/5.png"><div class="speech"><b>КочГид</b><p>${lines[i]}</p></div></div><div class="row foot">${btn('Позже','close','link')}${i?btn('Назад','guide:'+(i-1),'link'):''}${btn(last?(n().welcomeClaimed?'К событию':'Забрать 50 ❄'):'Дальше →',last?(n().welcomeClaimed?'home':'welcome'):'guide:'+(i+1),'primary')}</div></div>`
 }
 function bar(){
  const b=$('nyBall');if(!b)return;
  b.hidden=!live();b.querySelector('b').textContent=n().flakes+' ❄ · '+Math.floor(n().flakes/50)+' ↻';
  const g=C.gifts(state,world()),num=g.boxes.concat(g.boosts).reduce((x,y)=>x+y,0);
  $('nyPouch').textContent='Подарки · '+num;$('nyPouch').hidden=!num;$('nyBar').hidden=!live()&&!num;
 }
 function pulse(){
  const user=authUser?.id||'guest';
  if(userId!==user){userId=user;tick=0}
  const date=d();bar();
  if(date!==last){const changed=last!==-2;last=date;tick=0;if(changed){if(layer)close();renderCurrentTab()}}
  const boosts=C.active(getWorldObjClient(world()).activeBoosts,getServerNow());
  document.querySelectorAll('[data-boost-id]').forEach(b=>{const it=boosts.find(x=>x.id===b.dataset.boostId);b.disabled=!!it;b.textContent=it?Math.ceil((it.until-getServerNow())/1000)+' с':'Исп.'});
  if(!live()||document.hidden){tick=0;return}
  if(!n().releaseGuideSeen&&!layer&&$('modal-overlay')?.classList.contains('hidden')&&!bossGame&&!activeChallengeRun){
   guide();n().releaseGuideSeen=true;saveGame(true)
  }
  const t=Date.now(),p=today();
  if(tick&&t-tick<1800&&!p.tasks.includes(0))p.seconds=Math.min(900,p.seconds+1);
  tick=t;
  if($('nyTime'))$('nyTime').textContent=formatTime(C.end-now());
  if($('nyShift'))$('nyShift').textContent=shiftText();
  if(!busy&&!p.tasks.includes(0)&&[p.seconds,p.banks,p.skills].every((x,i)=>x>=C.targets(date)[i])&&(!authUser||serverOnline)){
   act({op:'task',id:0,day:date}).then(()=>{showToast('Смена завершена · +50 ❄','🎁');if($('nyShift'))home()}).catch(()=>{tick=0});
  }
 }
 function formatTime(ms){const m=Math.ceil(ms/60000);return Math.floor(m/1440)+' дн. '+Math.floor(m%1440/60)+' ч '+m%60+' мин'}
 function track(k,x=1){if(live()&&x>0)today()[k]+=x}
 function shiftText(){const p=today(),[s,b,k]=C.targets(d());return `В игре ${Math.min(s/60,Math.floor(p.seconds/60))}/${s/60} мин · Сборы ${Math.min(b,p.banks)}/${b} · Навыки ${Math.min(k,p.skills)}/${k}`}
 async function act(a){
  if(busy||collecting)throw Error('Подожди секунду');
  busy=true;const w=world(),user=authUser?.id;a.world=w;
  try{
   let result;
   if(user){
    if(syncInFlight)await syncDone;
    if(user!==authUser?.id)throw Error('Аккаунт изменился');
    const res=await apiFetch('/api/game/sync',{method:'POST',body:JSON.stringify({gameState:state,eventAction:a})});
    if(user!==authUser?.id)throw Error('Аккаунт изменился');
    applyServerWeeklyPayload(res);
    applyServerGameState(res,true);
    bar();
    res.notifications?.forEach(note=>showToast(note,'👑'));
    if(!res.eventResult)throw Error(res.eventError||'Обнови страницу и повтори действие');
    return res.eventResult;
   }else{
    result=C.apply(state,a,a.op==='boost'?getServerNow():now());if(result.xp)addXp(result.xp,w)
   }
   saveGame(true);bar();updateHUD();renderCurrentTab();return result
  }finally{busy=false}
 }
 let quantity=1;
 function wheel(){return `<div class="wheel"><div class="disc">${C.prizes.map((x,i)=>`<div style="transform:rotate(${60*i}deg)"><span style="transform:rotate(${-60*i}deg)">${x[2]}<small>${String(x[1]).replace(".",",")}%</small></span></div>`).join('')}</div><div class="hub">❄</div><div class="studs">${Array.from({length:36},(_,i)=>`<i style="transform:rotate(${i*10}deg)"></i>`).join("")}</div></div>`}
 function winterIcon(key){
  const paths={
   gift:'M3 8h18v4H3zM5 12v9h14v-9M12 8v13M12 8C3 8 4 2 7 3c3 0 5 5 5 5s2-5 5-5c3-1 4 5-5 5Z',
   info:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 11v5M12 7.5v.3',
   wheel:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 3v18M4 8l16 8M4 16l16-8',
   task:'M8 5H5v16h14V5h-3M9 3h6v4H9zM8 13l3 3 5-6',
   search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',
   snow:'M12 2v20M3.34 7l17.32 10M3.34 17 20.66 7M9 4l3 3 3-3M9 20l3-3 3 3M4 11l4-1-1-4M17 18l-1-4 4-1M4 13l4 1-1 4M17 6l-1 4 4 1',
   history:'M3 10a9 9 0 1 1 2 8M3 4v6h6M12 7v5l4 2'
  };
  return `<svg class="wi" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[key]}"/></svg>`
 }
 function winterScene(village=false){
  const fir=(x,y,k)=>`<g transform="translate(${x} ${y}) scale(${k})"><path fill="#142f39" d="M0-142l-30 56 12-3-25 47 16-4L-57 0Q0 20 57 0L27-46l16 4-25-47 12 3Z"/><path fill="#bed9de" d="M0-142l-24 46 13-8 8 4 8-8 16 5ZM-19-84l-17 30 22-11 10 6 18-10 20 9-15-24 6 16-19-9-15 9-11-4ZM-30-40l-21 34 30-16 15 9 23-13 28 11-15-25 4 13-17-9-24 12-14-8-15 9Z"/></g>`;
  const house=(x,y,k)=>`<g transform="translate(${x} ${y}) scale(${k})"><path fill="#753f38" d="M0 29L44 0 91 29V66H0Z"/><path fill="#bddeea" d="M-10 30L44-9 102 30 94 35 44 4-5 37Z"/><path fill="#ffd18a" d="M14 37h15v17H14zM61 37h15v17H61zM40 18h10v10H40z"/><path fill="#452e32" d="M38 39h14v27H38Z"/></g>`;
  return `<svg viewBox="0 0 500 340" preserveAspectRatio="${village?'xMaxYMid slice':'none'}" class="night" aria-hidden="true">
   <circle cx="436" cy="73" r="24" fill="#ffedbc"/>
   <path fill="#425e77" d="M0 192L76 99 178 180 350 167 392 134 420 155 500 105V340H0Z"/>
   <path fill="#88a9be" d="M29 156l47-57 66 53-44-19-4 9-22-17-8 13-7-4ZM449 137l51-32v38l-16-11-12 6 3-8Z"/>
   <path fill="#2b4758" d="M0 170Q124 225 280 200T500 156V340H0Z"/>
   ${Array.from({length:22},(_,i)=>fir(i*24,243+16*Math.sin(i),.32+(i%4)*.08)).join('')}
   <path fill="#90b5c7" d="M0 244Q120 210 240 250T500 214V340H0Z"/>
   ${village?house(251,191,.57)+house(318,177,.73)+fir(315,246,.49):''}${house(374,202,1)}
   <path fill="#c0dce4" d="M0 275Q85 247 180 273T500 245V340H0Z"/>
   ${village?house(268,219,1.05)+fir(261,306,.83)+fir(352,300,.46):''}
   ${fir(477,289,.88)}${fir(10,279,1.27)}${fir(65,289,.83)}${fir(26,323,1.13)}${fir(420,321,.53)}
   <path fill="#e0edf1" d="M0 306Q100 289 260 312T500 287V340H0Z"/>
   ${Array.from({length:86},(_,i)=>`<circle cx="${(i*137)%503}" cy="${(i*i*7+17*i)%325}" r="${.65+i%3*.55}" fill="#fff" opacity="${.35+i%4*.17}"/>`).join('')}
   <path d="M0 1Q125 72 250 1Q375 72 500 1" fill="none" stroke="#10232a" stroke-width="3"/>
   ${Array.from({length:20},(_,i)=>{const t=(i%10+.5)/10;return `<ellipse cx="${i*25+12.5}" cy="${7+142*t*(1-t)}" rx="3.4" ry="5.5" fill="${['#ffd98d','#e28271','#9dd5c0'][i%3]}"/>`}).join('')}
  </svg>`
 }
 function wheelMenu(p){
  const owned=state.skins.owned,hero=state.chars.hey27?.level;
  const ready=p.spins>=40;
  return `<div class="winter-layout">
   <section class="spin-stage">
    <div class="winter-sky">${winterScene()}${wheel()}</div>
    <div class="spin-actions">
     ${p.welcomeClaimed?'':btn('🎁 Бесплатное вращение · забрать 50 ❄','welcome','welcome-gift')}
     <div class="tabs spin-count" aria-label="Количество вращений">${C.spinCounts.map(q=>btn('×'+q,'quantity:'+q,q===quantity?'on':'',q>1&&p.flakes<50*q)).join('')}</div>
     ${p.flakes<50?btn('Заработать снежинки →','tab:1','primary'):btn('Крутить за '+50*quantity+' ❄','spin','primary')}
    </div>
   </section>
   <aside class="winter-side">
    <div class="season-star">
     <div><small>ГЛАВНЫЙ ПРИЗ</small><h3>Эй, с&nbsp;новым годом!</h3>
     <b>${hero?'В коллекции':'Шанс '+heroOdds}</b></div>
     <img src="/${C.hero.photo}" alt="Новый герой" onerror="retryGamePhoto(this)">
    </div>
    <div class="block milestone"><div class="row"><b>${ready?'Бонус получен':'Гарантированный скин'}</b><strong>${Math.min(40,p.spins)} / 40</strong></div>
     <div class="track" role="progressbar" aria-label="Гарантия скина" aria-valuemin="0" aria-valuemax="40" aria-valuenow="${Math.min(p.spins,40)}"><div style="width:${Math.min(100,p.spins*2.5)}%"></div><i>${ready?'✓':'✦'}</i></div>
     <small>${ready?'Всего вращений: '+p.spins:'До подарка осталось вращений: '+(40-p.spins)}</small>
    </div>
    <section class="winter-skins"><div class="row"><b>Зимние скины</b><small>${C.skins.filter(x=>owned.includes(x.id)).length} / ${C.skins.length}</small></div>
     <div class="winter-list">${C.skins.map((x,i)=>`<button class="skin-thumb ${owned.includes(x.id)?'collected':''}" data-act="skin:${i}" aria-label="${x.name}${owned.includes(x.id)?' · получен':''}"><img class="art" onerror="retryGamePhoto(this)" src="/${x.photo}" alt="${x.name}">${owned.includes(x.id)?'<i>✓</i>':''}</button>`).join('')}</div>
    </section>
    ${p.last?btn(winterIcon('history')+'Последний выигрыш','last','past-spin'):''}
   </aside>
  </div>`
 }

 function home(){
  if(!live())return close();
  const p=n(),date=d(),tasks=today().tasks;
  if(p.flakes<50*quantity)quantity=1;
  const panel=tab===0?wheelMenu(p):
   tab===1?`<section class="clue-village task-village">
   <div class="village-art" aria-hidden="true">${winterScene(true)}</div>
   <div class="clue-copy"><b>День ${date+1} из 14</b><small>Новые задания в 00:00 по Киеву</small></div>
   <div class="task-cards stack">
   <div class="block stack"><div class="row"><b>Смена в Одинцово</b><b class="mint">${tasks.includes(0)?'✓ Получено':'+50 ❄'}</b></div><small id="nyShift">${shiftText()}</small><small>Собирай деньги из непустых банков и применяй навыки в любом мире. Время идёт, пока игра на экране.</small>${btn('К героям','chars','link')}</div>
   ${[...C.missions[date]].map((key,i)=>`<div class="block stack"><div class="row"><h3>${C.names[key]}</h3><span class="mint">+50 ❄</span></div><small>${i?'Сложно':'Средне'} · ${NYGames.info(+key,date,i)}</small>${btn(tasks.includes(i+1)?'✓ Получено':'Начать','play:'+i,'primary',tasks.includes(i+1))}</div>`).join('')}</div></section>`:
   `<section class="clue-village"><div class="village-art" aria-hidden="true">${winterScene(true)}</div><div class="clue-copy"><div class="row"><b>Находки · ${p.eggs.length} / 6</b><small>+100 ❄ за каждую</small></div>
   <small>Секреты спрятаны по всей игре. Присмотрись к деталям за пределами этого окна.</small>
   </div><div class="clue-list">${hints.map((hint,i)=>`<div class="row block nyClue"><b>${String(i+1).padStart(2,'0')}</b>${p.eggs.includes(i)?`<span class="mint">✓ ${C.eggs[i]} · получено</span>`:`<span>${hint}</span>`}</div>`).join('')}</div></section>`;
 const g=C.gifts(state,world()),count=g.boxes.concat(g.boosts).reduce((a,b)=>a+b,0);
 const header=`<div class="season-name"><span class="bauble">${winterIcon('snow')}</span><div><h2>Зима 2027</h2><small id="nyTime">${formatTime(C.end-now())}</small></div></div>
  <div class="flake-count" title="Снежинки">${winterIcon('snow')}${p.flakes.toLocaleString('ru-RU')}</div>
  <button data-act="gifts" class="winter-gift" aria-label="Открыть подарки · ${count}">${winterIcon('gift')}<span>Подарки</span>${count?'<b>'+count+'</b>':''}</button>
  <button class="round" data-act="info" aria-label="Правила и шансы">${winterIcon('info')}</button>
  <button class="round" data-act="close" aria-label="Закрыть">✕</button>`;
 view('Зима 2027',`<div class="season-tabs">${['Колесо','Задания','Пасхалки'].map((x,i)=>btn(winterIcon(['wheel','task','search'][i])+x,'tab:'+i,i===tab?'on':'')).join('')}</div>
  ${tab===0?panel:'<div class="winter-tasks stack">'+panel+'</div>'}
  `);
 layer.querySelector('.panel').classList.add('season');
 layer.querySelector('.head').innerHTML=header;

 }
 function info(){
  view('Правила и шансы',`<p>31 декабря — 13 января включительно, по Киеву. 50 ❄ за задание, 100 ❄ за пасхалку. Одно вращение стоит 50 ❄. Можно запустить 1, 3, 5 или 10 колёс сразу. Каждое колесо даёт отдельный приз и засчитывается в гарантию. Проценты начисляются по очереди. Снежинки общие для трёх миров.</p>
    <div class="stack block">${C.prizes.map(x=>`<div class="row"><span>${x[0]}</span><b class="gold">${String(x[1]).replace(".",",")}%</b></div>`).join('')}</div>
    <p>Размер секторов условный. Деньги, кейсы и усилители начисляются в выбранный мир. Забери предметы в «Подарках». Зимние образы и герой остаются в Мире 1.</p>
    <p>На 40-м вращении дополнительно получишь недостающий скин. Если собраны все, вместо скина выпадает кейс IV уровня. Гарантии героя нет.</p>
    <div class="block stack"><b class="gold">Повтор героя «эй, с новым годом!»</b><p>«Бой курантов» повышает доход героев на 55% на 4 секунды. Каждое повторное выпадение навсегда добавляет 2 секунды к длительности навыка. Максимум — 20 секунд после 8 повторов. Дальше за каждый повтор ты получишь кейс выбранного мира.</p>${state.chars.hey27?.level?'<b class="mint">Сейчас · '+C.duration(state)+' из 20 с</b>':''}</div>${btn('Позвать КочГида','guide:0','primary')}`,true)
 }
 function rewardCard(x,i=0){
  const skin=C.skins.find(s=>s.name===x.text||s.id===x.skinId||s.photo===x.photo);
  const equipped=skin && state.skins.equipped[skin.charId]===skin.id;
  const art=skin || (x.hero?C.hero:null);
  const owner=skin&&CHARACTERS_DATA.find(c=>c.id===skin.charId);
  return `<div class="block stack reward-card">
   ${i?'<b class="gold">Бонус за 40 вращений</b>':''}
   ${owner?`<b class="mint">Зимний скин · ${owner.name}</b>`:''}
   ${art?`<img class="prize" onerror="retryGamePhoto(this)" src="/${art.photo}" alt="${art.name}" fetchpriority="high">`:''}
   <h2>${skin?.name||x.text} ${x.pay!=null?'· $'+formatNum(x.pay):''}</h2>
   ${skin&&state.skins.owned.includes(skin.id)?btn(equipped?'✓ Надет':'Надеть','wear:'+C.skins.indexOf(skin),equipped?'':'primary',equipped):''}
  </div>`
 }
 function heroGreeting(rolls){
  const heroes=rolls.filter(x=>x.hero);
  if(!heroes.length)return '';
  const first=heroes.some(x=>x.text===C.hero.name);
  const seconds=C.duration(state);
  const title=first?'Поздравляем! Тебе выпал «Эй, с новым годом!»':'Поздравляем! Герой стал сильнее!';
  const hint=seconds>=C.maxDuration?'Достигнут максимум! За следующие повторы получишь кейс мира.':
   'Героя можно улучшить! Каждое повторное выпадение навсегда добавляет 2 секунды к способности, максимум — '+C.maxDuration+' секунд.';
  return `<section class="win-hero" role="status">
   <img src="/${C.hero.photo}" alt="" onerror="retryGamePhoto(this)">
   <div><h3>${title}</h3><p>«Бой курантов» даёт +55% к доходу героев на ${seconds} с. ${hint}</p></div>
   ${btn('▶ Послушать героя','voice')}
  </section>`
 }
 function wheelReward(x,bonus){
  const art=x.hero||C.skins.some(s=>s.name===x.text||s.photo===x.photo||s.id===x.skinId);
  if(art)return rewardCard(x,bonus);
  const cash=x.pay!=null,boost=x.sector===2;
  return `<div class="win-item ${cash?'money':boost?'boost':'case'}">
    ${bonus?'<b class="gold">Бонус за 40 вращений</b>':''}
    <span aria-hidden="true">${cash?'$':boost?'×2':winterIcon('gift')}</span>
    <div>${cash?`<small>${x.text}</small><strong>+$${formatNum(x.pay)}</strong>`:`<strong>${x.text}</strong><small>В подарках</small>`}</div>
   </div>`
 }
 function wheelPanel(total, pending){
  const title=pending?'Вращаем…':total===1?'Твой выигрыш':'Твои выигрыши';
  const cards=Array.from({length:total},(_,i)=>`<section class="roll" aria-label="Вращение ${i+1} из ${total}">
   <div class="roll-sky">${wheel()}</div>
   <div class="stack payout" aria-live="polite"></div>
  </section>`).join('');
  view(title,`
   <div class="winter-board">${winterScene()}<div class="rolls" data-size="${total}">${cards}</div></div>
   <div class="win-actions">${btn(winterIcon('wheel')+'К колесу','home','primary')}${btn(winterIcon('gift')+'Подарки','gifts')}</div>`);
  const panel=layer.querySelector('.panel');
  panel.classList.add('winter-results');
  if(total>1)panel.classList.add('multi');
  panel.querySelector('.head').innerHTML=`<span class="bauble">${winterIcon('snow')}</span>
   <h2>${title}</h2>
   <b class="win-count">×${total}</b>
   <div class="flake-count" title="Осталось снежинок">${winterIcon('snow')}${n().flakes.toLocaleString('ru-RU')}</div>
   <button class="round" data-act="close" aria-label="Закрыть">✕</button>`;


  const wheels=Array.from(panel.querySelectorAll('.roll'), card=>{
   const disc=card.querySelector('.disc');
   const labels=Array.from(disc.querySelectorAll('span'));
   return {card,disc,labels};
  });
  const moving=pending&&!matchMedia('(prefers-reduced-motion: reduce)').matches;
  const animations=[],timers=[];
  stop=()=>{animations.forEach(a=>a.cancel());timers.forEach(clearTimeout);busy=false};
  if(pending)panel.classList.add('spinning');
  const period=500;
  function rotate(el,start,end){
   const frames=[start,end].map(deg=>({transform:'rotate('+deg+'deg)'}));
   const animation=el.animate(frames,{duration:period,iterations:Infinity});
   animations.push(animation);
   return animation;
  }
  if(moving)for(const w of wheels){
   w.motion=rotate(w.disc,0,360);
   w.labels.forEach((el,i)=>rotate(el,-60*i,-60*i-360));
  }
  return function finish(r){
   const rolls=r.rolls||[r];
   if(rolls.length!==total)throw Error('Открой последний выигрыш');
   const title=total===1?'Твой выигрыш':'Твои выигрыши';
   layer.setAttribute('aria-label',title);
   panel.querySelector('h2').textContent=title;
   panel.querySelector('.flake-count').innerHTML=winterIcon('snow')+n().flakes.toLocaleString('ru-RU');
   panel.querySelector('.winter-board').insertAdjacentHTML('beforebegin',heroGreeting(rolls));
   busy=moving;
   const angle=moving?(wheels[0].motion.currentTime||0)%period*360/period:0;
   animations.forEach(a=>a.cancel());
   function position(w,deg,ms){
    function set(el,value){
     el.style.transition=ms?'transform '+ms+'ms cubic-bezier(.333,.667,.667,1)':'none';
     el.style.transform='rotate('+value+'deg)';
    }
    set(w.disc,deg);
    w.labels.forEach((el,i)=>set(el,-deg-60*i));
   }
   wheels.forEach(w=>position(w,angle,0));
   if(moving)panel.getBoundingClientRect();
   function reveal(){
    wheels.forEach(({card},i)=>{
     const x=rolls[i];
     card.querySelector('.payout').innerHTML=[x,x.extra].filter(Boolean).map(wheelReward).join('');
    });
    panel.classList.remove('spinning');
    busy=false;
   }
   let longest=0;
   wheels.forEach((w,i)=>{
    const target=-60*rolls[i].sector;
    const distance=720+((target-angle)%360+360)%360;
    const ms=moving?distance*period/180+i*100:0;
    position(w,moving?angle+distance:target,ms);
    longest=Math.max(longest,ms);
    if(moving)timers.push(setTimeout(()=>w.card.classList.add('landed'),ms));
   });
   if(moving)timers.push(setTimeout(reveal,longest+50));else reveal();
  };
 }
 function result(r){wheelPanel(r.rolls?.length||1,false)(r)}
 async function spin(){
  if(busy||collecting)throw Error('Подожди секунду');
  const count=quantity;
  const finish=wheelPanel(count,true),current=layer;
  try{
   const reward=await act({op:'spin',spin:n().spins,count});
   if(current===layer&&current.isConnected)finish(reward);
  }catch(error){
   if(current===layer)home();
   throw error;
  }
 }

 function gifts(){
  const g=C.gifts(state,world());
  const sum=items=>items.reduce((total,v)=>total+v,0);
  const cases=sum(g.boxes),boosts=sum(g.boosts);
  const caseRows=g.boxes.map((v,i)=>{
   if(!v)return '';
   const name=boxes()[i].name;
   const options=Array.from({length:Math.min(v,5)},(_,j)=>`<option value="${j+1}">×${j+1}</option>`).join('');
   return `<div class="box-batch"><div class="row"><b>${name}</b><small>${v} шт.</small></div>
    <div><select id="giftQty${i}" aria-label="Количество · ${name}">${options}</select>${btn('Открыть','box:'+i,'primary')}</div></div>`
  }).join('');
  const boostRows=g.boosts.map((v,i)=>v?`<div class="gift-boost">
   <div><b>Доход ${['×2 на 10 мин','×2 на 15 мин','×3 на 20 мин'][i]}</b><small>${v} шт.</small></div>
   ${btn('Включить','boost:'+i)}</div>`:'').join('');
  view('Подарки · Мир '+world(),`
   <section class="clue-village gift-village">
    <div class="village-art" aria-hidden="true">${winterScene(true)}</div>
    <div class="clue-copy"><b>${cases+boosts?'Твои подарки':'Пока пусто'}</b>
     <small>${cases+boosts?'Кейсы · '+cases+'　Усилители · '+boosts:'В этом мире пока нет подарков.'}</small>
    </div>
    <div class="gift-list">
     ${caseRows}${boostRows}
     ${!cases&&!boosts&&live()?'<p>Крути колесо в этом мире, чтобы получить кейсы и усилители.</p>':''}
     ${live()?btn(winterIcon('wheel')+'В событие','home','gift-back'):''}
    </div>
   </section>`);
  layer.querySelector('.panel').classList.add('winter-gifts');
  layer.querySelector('.head h2').insertAdjacentHTML('beforebegin','<span class="bauble">'+winterIcon('gift')+'</span>');
 }

 async function dispatch(action){
  const [key,num]=action.split(':'),i=Number(num);
  try{
   if(key==='close')close();
   if(key==='guide')guide(i);
   if(key==='welcome'){
    const r=await act({op:'welcome'});
    tab=0;quantity=1;home();
    showToast(r.granted?'+50 ❄ от КочГида! Хватит на одно вращение':'Подарок уже получен','🎁');
    return
   }
   if(key==='home')home();
   if(key==='quantity'&&C.spinCounts.includes(i)){quantity=i;home()}
   if(key==='chars'){close();switchTab('characters')}
   if(key==='tab'){tab=i;home()}
   if(key==='info')info();
   if(key==='gifts')gifts();
   if(key==='wear'){
    const skin=C.skins[i];
    if(!skin||!state.skins.owned.includes(skin.id)||state.skins.equipped[skin.charId]===skin.id)return;
    const button=layer.querySelector('[data-act="wear:'+i+'"]');
    button.disabled=true;
    button.textContent='Надеваем…';
    busy=true;
    try{
     await equipSkin(skin.id,true);
    }finally{
     busy=false;
     const worn=state.skins.equipped[skin.charId]===skin.id;
     button.disabled=worn;
     button.textContent=worn?'✓ Надет':'Надеть';
     if(worn){
      button.classList.remove('primary');
     }
    }
    return;
   }
   if(key==='last')result(n().last);
   if(key==='skin'&&C.skins[i])view('Зимний скин',rewardCard({text:C.skins[i].name})+btn('К колесу','home','primary'),true);
   if(key==='voice')playCharacterVoice('hey27',true);
   if(key==='box'&&!isCaseOpening){const w=world(),id=boxes()[i].id;const count=Number($('giftQty'+i).value);await act({op:'box',index:i,count});close();openCase(id,w,true,count)}
   if(key==='boost'){await act({op:'boost',index:i});gifts();showToast('Усилитель активирован','❄')}
   if(key==='spin')await spin();
   if(key==='play'||key==='egg'){
    const date=d(),egg=key==='egg',game=egg?7+i:+C.missions[date][i];
    view(egg?C.eggs[i]:C.names[game],'<div id="nyGame" class="stack"></div>',true,true,egg);
    const node=$('nyGame');
    stop=NYGames.run(node,game,date,i,async()=>{
      if(!node.isConnected)return;
      try{const r=await act({op:egg?'egg':'task',day:date,id:egg?i:i+1});if(node.isConnected)view(egg?C.eggs[i]+' · Готово!':'Готово!',`<h2 class="gold">${r.text}</h2>${btn('Назад','home','primary')}`,false,false,egg)}
      catch(e){if(node.isConnected)node.textContent=e.message}
    })
   }
  }catch(e){if($('nyErr'))$('nyErr').textContent=e.message;else showToast('Повтори попытку','❄')}
 }
 function start(){
  const el=document.createElement('div');el.id='nyBar';el.innerHTML='<button id="nyBall"><i>❄</i> Ивент <b></b></button><button id="nyPouch">Подарки</button>';
  document.querySelector('#app-shell header').append(el);$('nyBall').onclick=()=>{tab=0;home()};$('nyPouch').onclick=gifts;
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&layer&&!busy)close()});
  setInterval(pulse,1000);pulse()
 }
 const description=i=>['Стартовый подарок',boxes()[0].name,'×2 на 15 мин',boxes()[1].name,'×3 на 20 мин',boxes()[2].name,boxes()[3].name+' и ×2 на 10 мин'][i];
 async function daily(){
  try{const r=await act({op:'daily'});showToast('+$'+formatNum(r.pay)+' · +'+r.xp+' XP','🎁');openDailyModal()}
  catch(e){showToast('Проверь соединение и дату награды','🎁')}
 }
 return {start,gifts,detail,discover,draft,available,trace,holdSound,track,description,daily,now,get busy(){return busy}}
})();
