'use strict';
const NYGames=(()=>{
 function info(k,d,h){
  const p=d+h*4;
  return [`Собери ${84+p} мандаринов за 80 с. Бомбы отнимают жизнь, снежки замедляют. Веди корзину пальцем или мышью.`,
   `Запомни поле за 3 с. Открой 12 пар за ${53-p} с. Допускается ${9-Math.floor(p/5)} ошибок.`,
   `Запомни 12 игрушек за ${9-Math.floor(p/5)} с. Восстанови узор за 35 с. Две проверки.`,
   `Доставь ${24+Math.floor(p/2)} подарков за 95 с. Веди машину к жёлтой точке. Объезжай машины и снеговиков. На льду заносит.`,
   `Попади в ${59+p} целей за 60 с. Не трогай Коч Братана в красном свитере.`,
   `Восстанови фото 5 × 5 за ${64-p} с. Выбери две плитки для обмена. Лимит — 26 обменов.`,
   'Перейди озеро за пять этапов. Запоминай лёд без трещин. Иди сверху вниз. Три жизни, 65 секунд на всё.'][k]
 }
 const rand=n=>Math.floor(Math.random()*n);
 function shuffle(arr){for(let i=arr.length-1;i>0;i--){const j=rand(i+1);[arr[i],arr[j]]=[arr[j],arr[i]]}return arr}
 function run(node,k,d,h,win){
  let timers=[],frame,stopped=false,level=1,lives=3,points=0;
  const p=d+h*4,id=x=>node.querySelector('#'+x);
  const after=(func,t)=>timers.push(setTimeout(()=>{if(!stopped)func()},t));
  function stop(){stopped=true;timers.forEach(clearTimeout);cancelAnimationFrame(frame)}
  function done(){if(stopped)return;stop();node.textContent='Проверяем результат…';win()}
  function lost(msg='Время вышло'){
   stop();node.innerHTML=`<div class="block stack"><h2>${msg}</h2><p>Попытки бесплатные. Снежинки не списываются.</p><button id="retry" class="primary">Ещё раз</button></div>`;
   id('retry').onclick=()=>{stopped=false;level=1;lives=3;points=0;timers=[];start()}
  }
  function shell(text){
   node.innerHTML=`<small>${text}</small><div class="row"><b class="gold" id="stat"></b><b id="clock"></b></div><div class="play stack" id="field"></div>`
  }
  const status=s=>id('stat').textContent=s;
  function clock(t){
    const limit=performance.now()+t*1000;
    function tick(){const left=Math.ceil((limit-performance.now())/1000);if(left<=0)return lost();id('clock').textContent=left+' с';after(tick,200)}tick()
  }
  function board(count,cols,fn){
   id('field').innerHTML=`<div class="board" style="grid-template-columns:repeat(${cols},1fr)">${Array.from({length:count},(_,i)=>`<button aria-label="Ячейка ${i+1}"></button>`).join('')}</div>`;
   const cells=Array.from(id('field').querySelectorAll('button'));cells.forEach((b,i)=>b.onclick=()=>{if(!stopped)fn(i,b,cells)});return cells
  }
  function pairs(){
   let cards=shuffle(Array.from('🎄🎅🎁🎀🔔🧤🧦🍊🛷🦌⛄🍪').flatMap(x=>[x,x])),first=-1,busy=false,errors=9-Math.floor(p/5);
   function report(){status(`Пары ${points}/12 · Ошибок осталось ${errors}`)}
   busy=true;status("Запомни карты · 3 с");
   const cells=board(24,4,(i,b,c)=>{
    if(busy||i===first||b.disabled)return;b.textContent=cards[i];
    if(first<0){first=i;return}
    const j=first;first=-1;
    if(cards[i]===cards[j]){b.disabled=c[j].disabled=true;points++;if(points===12)return done()}
    else{if(--errors<0)return lost('Слишком много ошибок');busy=true;after(()=>{busy=false;b.textContent=c[j].textContent='?'},460)}
    report()
   });
   cells.forEach((b,i)=>b.textContent=cards[i]);
   after(()=>{cells.forEach(b=>b.textContent='?');busy=false;report();clock(53-p)},3000)
  }
  function puzzle(){
    const image='assets/ny27/'+(d%4)+'.png',order=shuffle([...Array(25).keys()]);let a=-1,moves=26;
    function paint(c){let score=0;c.forEach((b,i)=>{const v=order[i];b.style.backgroundImage='url('+image+')';b.style.backgroundSize='500% 500%';b.style.backgroundPosition=v%5*25+'% '+Math.floor(v/5)*25+'%';b.style.backgroundColor='hsl('+(170+v*2)+' 24% '+(23+Math.floor(v/5)*5)+'%)';b.textContent=String(v+1);b.style.fontSize='11px';b.style.textAlign='left';b.style.textShadow='0 1px 4px black';b.classList.remove('chosen');if(i===v)score++});status('На месте '+score+'/25 · Осталось обменов: '+moves);if(score===25)done();else if(!moves)lost('Ходы закончились')}
    const c=board(25,5,(i,b,c)=>{if(a===-1){a=i;b.classList.add('chosen');return} if(a!==i)moves--;[order[a],order[i]]=[order[i],order[a]];a=-1;paint(c)});
    paint(c);clock(64-p)
  }
  function tree(){
    const icons=['🔴','🟡','🔵','🟢'],pattern=Array.from({length:12},()=>rand(4)),values=Array(12).fill(-1);
    let attempts=2,choice=0,locked=true;
    const cells=board(12,4,(i,b)=>{if(locked)return;values[i]=choice;b.textContent=icons[choice]});
    cells.forEach((b,i)=>{b.textContent=icons[pattern[i]];b.style.background='#245547'});
    let left=9-Math.floor(p/5);
    function count(){
      if(left>0){status('Запоминай · '+left--+' с');after(count,1000);return}
      locked=false;cells.forEach(b=>b.textContent='✧');clock(35);status('Выбери игрушку и ячейку');
      id('field').insertAdjacentHTML('beforeend','<div class="row" id="palette"></div><button id="check" class="primary">Проверить</button>');
      icons.forEach((x,i)=>{let b=document.createElement('button');b.textContent=x;b.onclick=()=>{choice=i;for(const y of id('palette').children)y.classList.toggle('chosen',y===b);status('Выбрано '+x)};id('palette').append(b)});
      id('check').onclick=()=>{let right=pattern.filter((v,i)=>values[i]===v).length;if(right===12)done();else if(!--attempts)lost('Узор не совпал');else status('Совпало '+right+' из 12')};
    }count()
  }
  function ice(){
   const rows=6+level,path=[rand(4)];
   for(let i=1;i<rows;i++)path.push(Math.max(0,Math.min(3,path.at(-1)+rand(3)-1)));
   let pos=0,locked=true;
   const c=board(rows*4,4,(i,b)=>{
    if(locked||Math.floor(i/4)!==pos||pos>0&&Math.abs(i%4-path[pos-1])>1)return;
    if(i%4!==path[pos]){if(!--lives)return lost('Лёд треснул');locked=true;b.textContent='💦';after(ice,550);return}
    b.textContent='👣';b.style.background='#387761';
    if(++pos===rows){locked=true;if(level++===5)done();else after(ice,400)}
   });
   if(level===1&&lives===3)clock(65);status('Этап '+level+'/5 · ♥ '+lives+' · Запомни путь сверху');
   c.forEach((b,i)=>{b.style.aspectRatio='2.3';b.style.minHeight='25px';b.textContent=path[Math.floor(i/4)]===i%4?'🧊':'💢'});
   after(()=>{locked=false;c.forEach(b=>b.textContent='🧊');status('Сверху вниз · ♥ '+lives+' · Этап '+level)},Math.max(1500,3300-p*65-level*150))
  }
  function snow(){
   const need=59+p;clock(60);
   function report(){status(`Попадания ${points}/${need} · ♥ ${lives}`)}report();
   const c=board(9,3,(i,b)=>{if(!b.firstChild)return;const friend=b.dataset.friend==='yes';b.replaceChildren();if(friend){if(--lives<=0)return lost('Коч Братан обиделся')}else if(++points>=need)return done();report()});
   function spawn(){
    const slots=c.filter(b=>!b.firstChild);
    if(slots.length){const b=slots[rand(slots.length)],friend=rand(5)===0,im=new Image();
     b.dataset.friend=friend?'yes':'no';im.src='assets/ny27/'+(friend?1:[0,3,4][rand(3)])+'.png';im.style='width:100%;height:100%;object-fit:contain;pointer-events:none';b.append(im);after(()=>im.remove(),930-p*20)}
    after(spawn,550-p*7)
   }spawn()
  }
  function arcade(){
   const drive=k===3,need=drive?24+Math.floor(p/2):84+p;
   const canvas=document.createElement('canvas');canvas.width=800;canvas.height=1000;id('field').replaceChildren(canvas);
   const g=canvas.getContext('2d');g.scale(2,2);let x=200,y=drive?250:448,tx=x,ty=y,vx=0,vy=0,items=[],slow=0,spawn=0,inv=0,prev=performance.now(),target=[35,42];
   const photo=new Image();photo.src='assets/ny27/5.png';
   const move=e=>{const r=canvas.getBoundingClientRect();tx=Math.min(380,Math.max(20,(e.clientX-r.left)*400/r.width));if(drive)ty=Math.max(24,Math.min(475,(e.clientY-r.top)*500/r.height))};
   canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);move(e)};canvas.onpointermove=move;
   const text=(s,x,y,size)=>{g.font=size+'px "Segoe UI Emoji",system-ui';g.textAlign='center';g.textBaseline='middle';g.fillStyle='#fff';g.fillText(s,x,y)};
   const rect=(x,y,w,h,c)=>{g.fillStyle=c;g.fillRect(x,y,w,h)};
   const cars=Array.from({length:4},(_,i)=>({x:i*104,y:93+i*103,s:(i%2?1:-1)*(75+p*3+i*6)}));
   const banks=[[109,140],[288,248],[107,353],[315,430]];
   function draw(t){
    if(stopped)return;const dt=Math.min(.05,(t-prev)/1000);prev=t;
    rect(0,0,400,500,'#122934');
    if(drive){
     for(let i=0;i<5;i++)for(let j=0;j<4;j++){rect(12+j*100,12+i*100,73,59,'#2c454e');text('🏠',48+j*100,40+i*100,27)}
     rect(0,200,180,45,'#557583');rect(260,310,140,49,'#557583');
     const slip=y>=200&&y<245&&x<180||y>=310&&y<359&&x>260;
     const dist=Math.max(1,Math.hypot(tx-x,ty-y)),speed=Math.min(158,dist*5),z=Math.min(1,dt*(slip?1.1:9));
     vx+=(speed*(tx-x)/dist-vx)*z;vy+=(speed*(ty-y)/dist-vy)*z;
     x=Math.max(14,Math.min(386,x+vx*dt));y=Math.max(17,Math.min(482,y+vy*dt));
     const bump=(a,b)=>{if(t>inv&&Math.hypot(a-x,b-y)<26){inv=t+950;vx=vy=0;x=tx=200;y=ty=250;lives--}};
     banks.forEach(([a,b])=>{text('⛄',a,b,26);bump(a,b)});
     for(const c of cars){c.x=(c.x+c.s*dt+420)%420;text('🚙',c.x,c.y,26);bump(c.x,c.y)}
     g.beginPath();g.arc(...target,22,0,Math.PI*2);g.fillStyle='#efc057';g.fill();text('🎁',...target,24);
     if(Math.hypot(target[0]-x,target[1]-y)<27){
       points++;const choices=[];for(let i=0;i<5;i++)for(let j=0;j<4;j++){let a=48+j*100,b=40+i*100;if(Math.hypot(x-a,y-b)>190)choices.push([a,b])}
       target=choices[rand(choices.length)]
     }
     text(t<inv?'🛡':'🚗',x,y,32)
    }else{
     for(let j=0;j<48;j++)rect(j*137%400,(j*89+t*.03)%500,2,2,'#b4d4da');
     rect(0,471,400,30,'#bed6dd');
     x+=Math.sign(tx-x)*Math.min(Math.abs(tx-x),dt*(t<slow?150:560));
     if(t>spawn){items.push({x:20+rand(360),y:-15,type:rand(10),s:178+p*4+rand(50)+(t-begin)*.0013});spawn=t+385-p*4}
     if(photo.naturalWidth)g.drawImage(photo,x-22,430,44,58);
     text('🧺',x,429,49);
     for(const a of items){
       a.y+=a.s*dt;text(a.type<7?'🍊':a.type<9?'💣':'❄',a.x,a.y,27);
       if(a.y>407&&a.y<443&&Math.abs(x-a.x)<32){a.y=600;if(a.type<7)points++;else if(a.type<9)lives--;else slow=t+2500}
     }items=items.filter(a=>a.y<530)
    }
    status(`${points} / ${need} · ♥ ${lives}${slow>t?' · Замедление':''}`);
    if(lives<=0)return lost('Жизни закончились');
    if(points>=need)return done();frame=requestAnimationFrame(draw)
   }
   const begin=performance.now();clock(drive?95:80);frame=requestAnimationFrame(draw)
  }
function catTrail(){
    let round=1,locked=true,cursor=0,path=[];
    const cells=board(16,4,(i,b)=>{
      if(locked)return;
      if(i!==path[cursor])return lost('Кот ушёл по другому следу');
      b.textContent='🐾';
      if(++cursor===path.length){
        locked=true;
        if(round===3)return done();
        round++;after(show,700)
      }else status('След '+cursor+' / '+path.length)
    });
    function show(){
      cursor=0;
      path=shuffle([...cells.keys()]).slice(0,round+2);
      cells.forEach(b=>b.textContent='🎁');
      status('Раунд '+round+' / 3 · Запоминай следы');
      const step=800-round*90;
      path.forEach((v,j)=>{
        after(()=>cells[v].textContent='🐈',600+j*step);
        after(()=>cells[v].textContent='🎁',600+j*step+step-90)
      });
      after(()=>{locked=false;status('Повтори путь · 0 / '+path.length)},600+path.length*step)
    }
    show()
  }
  function chimes(){
    const field=id('field');
    field.innerHTML='<button class="dial" id="star" aria-label="Остановить стрелку"><span>★</span><i></i></button>';
    const face=id('star'),hand=face.querySelector('i');
    const marks=Array.from({length:12},(_,i)=>{
      const b=document.createElement('b'),a=i*Math.PI/6;
      b.textContent=i||12;
      b.style.left=50+39*Math.sin(a)+'%';b.style.top=50-39*Math.cos(a)+'%';
      face.append(b);return b
    });
    let target=0,pos=0,moving=false;
    function stage(){
      target=(pos+6+rand(5))%12;
      marks.forEach((b,i)=>b.classList.toggle('lit',i===target));
      status('Поймай '+(target||12)+' · '+points+' / 3 · ♥ '+lives);
      moving=true;tick()
    }
    function tick(){
      if(!moving)return;
      pos=(pos+1)%12;hand.style.transform='rotate('+pos*30+'deg)';
      id('clock').textContent=pos||12;
      after(tick,420-points*65)
    }
    face.onclick=()=>{
      if(!moving)return;
      moving=false;
      if(pos===target){
        if(++points===3)return done();
        status('В точку! · '+points+' / 3')
      }else{
        if(!--lives)return lost('Куранты стихли');
        status('Мимо · ♥ '+lives)
      }
      after(stage,750)
    };
    stage()
  }
  function blizzard(){
    let target=-1,ready=false,turn=0;
    // SVG keeps the gold visible even on systems that render snowflakes as color emoji.
    const arms=Array.from({length:6},(_,i)=>'<path transform="rotate('+i*60+' 16 16)" d="M16 16V3M11.8 6.5 16 10.7 20.2 6.5"/>').join('');
    const icon=(shape,color)=>'<svg aria-hidden="true" viewBox="0 0 32 32" style="display:block;width:58%;height:58%;margin:auto;pointer-events:none;color:'+color+'">'+shape+'</svg>';
    const snow='<g fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">'+arms+'</g>';
    const gold=icon(snow,'#ffcb54'),white=icon(snow,'#dae6ed');
    const star=icon('<path fill="currentColor" d="M16 1 Q18 14 31 16 Q18 18 16 31 Q14 18 1 16 Q14 14 16 1Z"/>','#ffcb54');
    const cells=board(20,5,(i,b)=>{
      if(!ready)return;
      ready=false;
      b.setAttribute('aria-label',i===target?'Поймано':'Мимо');
      if(i===target){
        b.textContent='✓';
        if(++points===6)return done()
      }else{
        b.textContent='×';
        if(!--lives)return lost('Снежинка растаяла')
      }
      report()
    });
    function report(){status('Поймано '+points+' / 6 · ♥ '+lives);id('clock').textContent=turn+' / 10'}
    function flip(){
      if(++turn>10)return lost('Метель закончилась');
      const prev=target;
      target=(prev+1+rand(19))%20;
      const lure=(target+1+rand(19))%20;
      cells.forEach((b,i)=>{
        const label=i===target?'Золотая снежинка':i===lure?'Звезда':'Белая снежинка';
        if(b.getAttribute('aria-label')===label && b.firstElementChild)return;
        b.setAttribute('aria-label',label);
        b.innerHTML=i===target?gold:i===lure?star:white;
      });
      ready=true;report();after(flip,1100-turn*35)
    }
    flip()
  }
  function windows(){
    const cells=board(9,3,i=>{
      toggle(i);paint();
      if(lit.every(Boolean))return done();
      if(!moves)status('Ходы закончились · попробуй сначала')
    });
    function toggle(i){
      for(const delta of [0,3,-3,1,-1]){
        const j=i+delta;
        if(j>=0&&j<9&&(Math.abs(delta)!==1||Math.floor(j/3)===Math.floor(i/3)))lit[j]=!lit[j]
      }
      moves--
    }
    function paint(){
      status('Горит '+lit.filter(Boolean).length+' / 9 · Ходов '+moves);
      cells.forEach((b,i)=>{
        b.disabled=!moves;b.classList.toggle('lit',lit[i]);
        b.setAttribute('aria-pressed',String(lit[i]))
      })
    }
    // Reversing the same switches always solves this board within the limit.
    const lit=Array(9).fill(true);let moves=7;
    shuffle([...cells.keys()]).slice(0,5+rand(3)).forEach(toggle);
    const initial=lit.slice();
    cells.forEach(b=>b.classList.add('nyWindow'));
    const reset=document.createElement('button');
    reset.textContent='Вернуть исходный узор';
    reset.onclick=()=>{moves=7;lit.splice(0,9,...initial);paint()};
    id('field').append(reset);moves=7;paint()
  }

  function egg(){
    const index=k-7;
    shell(['Повтори путь кота по подаркам в том же порядке. Три раунда, одна ошибка — и кот сбежит.','Повтори последовательность огней по памяти.','Тайное послание расшифровано.','Нажми на циферблат, когда стрелка укажет на золотую цифру. Попади трижды. С каждым попаданием часы идут быстрее.','Поймай шесть золотых снежинок за десять раундов. Звёзды обманчивы. Один клик за раунд, три жизни.','Зажги все окна за семь ходов. Каждый выключатель меняет и соседние окна по вертикали и горизонтали.'][index]);
    if(index===0)return catTrail()
    if(index===1){
     const seq=Array.from({length:7},()=>rand(4));let cursor=0,wait=true;
     const play=()=>{cursor=0;wait=true;status('Запоминай');seq.forEach((v,i)=>after(()=>c[v].animate([{background:'#ffce75'},{background:'#273941'}],450),i*600));after(()=>{wait=false;status('Повтори')},4350)};
     const c=board(4,4,(i,b)=>{if(wait)return;if(i!==seq[cursor])return play();status(++cursor+' / 7');if(cursor===7)done()});c.forEach((b,i)=>b.textContent=['🔴','🟢','🔵','🟡'][i]);after(play,600)
    }
    if(index===2)return done();
    if(index===3)return chimes()
    if(index===4)return blizzard()
    if(index===5)return windows()
  }
  function start(){if(k>=7)return egg();shell(info(k,d,h));const game=[arcade,pairs,tree,arcade,snow,puzzle,ice][k];id('field').innerHTML='<button id="go" class="primary">Поехали!</button>';id('go').onclick=game}
  start();return stop
 }
 return {run,info}
})();
