'use strict';
const NY27=(()=>{
 const start=Date.parse('2026-12-31T00:00:00+02:00'),day=86400000,end=start+14*day;
 const number=t=>Math.floor((t-start)/day),date=t=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Kyiv',year:'numeric',month:'2-digit',day:'2-digit'}).format(t);
 const skins=[['ronnie','Hey2027'],['koch','КОЧ27'],['tymofey','Новыгей'],['kabel','С голдишкой']].map(([charId,name],i)=>({id:'ny27_'+charId,charId,name,price:Infinity,event:true,photo:'assets/ny27/'+i+'.png',desc:'Зима 2027 · награда колеса'}));
 const hero={id:'hey27',name:'эй, с новым годом!',photo:'assets/ny27/4.png',voiceUrl:'assets/ny27/hey.m4a',hasVoice:true,event:true,baseRarity:4,rarity:4,rarityMult:2.5,baseCost:2e8,baseIncome:750000,costGrowth:1.52,incomeGrowth:1.28,bankSeconds:600,skillBonus:.55,skillName:'Бой курантов',skillCooldown:270,skillDuration:4,dreamTitle:'Ивентовый герой · Зима 2027',dreamDesc:'Повышает доход героев на 55% на 4 секунды.',animClass:'anim-float'};
 const maxDuration=20;
 function duration(s,c=hero){
  if(c.id!==hero.id)return c.skillDuration;
  const repeats=Math.max(0,Math.floor(Number(s.ny27?.heroUpgrades)||0));
  return Math.min(maxDuration,hero.skillDuration+2*repeats)
 }
 const spinCounts=[1,3,5,10];
 const cashRates=[3,7];
 const prizes=[...cashRates.map((rate,i)=>['+'+rate+'% баланса',[42,15][i],'+'+rate+'%']),['Доход ×2 на 15 минут',8,'×2'],['2 кейса мира',20.5,'Кейс ×2'],['Зимний скин',13,'Скин'],[hero.name,1.5,'Герой']];
 const daily=[500,1500,4500,12000,35000,100000,300000].map((min,i)=>({min,pct:[0,3,5,7,10,12,20][i],xp:[60,100,160,240,350,500,800][i],box:[-1,0,-1,1,-1,2,3][i]}));
 const missions=['01','24','36','15','42','63','50','21','06','35','14','62','43','50'];
 const names=['Мандариновый дождь','Найди пару','Укрась ёлку','Доставка подарков','Снежная битва','Зимний пазл','Тонкий лёд'];
 const eggs=['Кошачий подарок','Электрик','Тайное послание','Звезда','Снегопад','Соседи'];
 const data=s=>s.ny27??={spins:0,flakes:0,days:{},eggs:[],gifts:{},seen:false};
 const gifts=(s,w)=>data(s).gifts[w]??={boxes:[0,0,0,0],boosts:[0,0,0]};
 const targets=d=>[600+Math.floor(d/3)*60,4+Math.floor(d/2),3+Math.floor(d/3)];
 const shift=(s,d)=>data(s).days[d]??={tasks:[],seconds:0,banks:0,skills:0};
 function active(arr,t){
  const map=new Map();
  for(const b of Array.isArray(arr)?arr:[])if(b&&b.until>t&&(!map.has(b.id)||b.until>map.get(b.id).until))map.set(b.id,b);
  return [...map.values()]
 }
 const amount=(w,i)=>Math.max(daily[i].min,Math.floor((w.money||0)*daily[i].pct/100));
 function apply(s,a,t,random=Math.random){
  const w=a.world,n=data(s),d=number(t),fail=m=>{throw Error(m)};
  if(![1,2,3].includes(w)||(w>1&&!s['world'+w+'Unlocked']))fail('Мир закрыт');
  const obj=w===1?s:s['world'+w],g=gifts(s,w);
  const cash=x=>{obj.money=(obj.money||0)+x;obj.stats??={};obj.stats.totalEarned=(obj.stats.totalEarned||0)+x};
  if(a.op==='daily'){
   s.daily??={streak:0};
   if(s.daily.lastClaimDate===date(t))fail('Уже получено');
   const i=(s.daily.streak||0)%7,r=daily[i],pay=amount(obj,i);
   cash(pay);s.daily.streak=(s.daily.streak||0)+1;s.daily.lastClaimDate=date(t);
   if(r.box>=0)g.boxes[r.box]++;
   if(i===2||i===4)g.boosts[i===2?1:2]++;
   if(i===6)g.boosts[0]++;
   return {pay,xp:r.xp}
  }
  if(a.op==='boost'){
   const i=a.index;
   if(![0,1,2].includes(i)||!g.boosts[i])fail('Нет усилителя');
   obj.activeBoosts=active(obj.activeBoosts,t);
   const bonus=i===2?2:1,id='ny_income_'+bonus;
   if(obj.activeBoosts.some(b=>b.id===id))fail('Этот бонус уже действует');
   obj.activeBoosts.push({id,bonus,name:'Доход ×'+(bonus+1),until:t+[10,15,20][i]*60000});g.boosts[i]--;return {}
  }
  if(a.op==='box'){
   const count=a.count===undefined?1:a.count;
   if(!Number.isInteger(count)||count<1||count>5||![0,1,2,3].includes(a.index)||!(g.boxes[a.index]>=count))fail('Недостаточно кейсов');
   g.boxes[a.index]-=count;return {count}
  }
  if(d<0||d>=14)fail('Событие сейчас закрыто');
  const today=shift(s,d);
  if(a.op==='welcome'){
   if(n.welcomeClaimed)return {granted:false};
   n.welcomeClaimed=true;
   n.flakes+=50;
   return {granted:true}
  }
  if(a.op==='egg'){
   if(!Number.isInteger(a.id)||!eggs[a.id]||n.eggs.includes(a.id))fail('Уже найдено');
   n.eggs.push(a.id);n.flakes+=100;return {text:'+100 ❄'}
  }
  if(a.op==='task'){
   if(a.day!==d||![0,1,2].includes(a.id)||today.tasks.includes(a.id))fail('Проверь задания нового дня');
   if(a.id===0&&![today.seconds,today.banks,today.skills].every((v,i)=>v>=targets(d)[i]))fail('Смена ещё не завершена');
   today.tasks.push(a.id);n.flakes+=50;return {text:'+50 ❄'}
  }
  if(a.op!=='spin'||n.flakes<50||n.spins!==a.spin)fail('Проверь баланс снежинок и номер вращения');
  const count=a.count===undefined?1:a.count;
  if(!spinCounts.includes(count)||n.flakes<50*count)fail('Проверь количество вращений и баланс снежинок');
  function spin(){
   let roll=random()*100;
   const sector=prizes.findIndex(p=>(roll-=p[1])<0);
   n.flakes-=50;n.spins++;
   function skin(){
    const left=skins.filter(x=>!s.skins.owned.includes(x.id));
    if(!left.length){g.boxes[3]++;return {text:'Кейс IV уровня'}}
    const x=left[Math.floor(random()*left.length)];s.skins.owned.push(x.id);return {text:x.name,photo:x.photo}
   }
   function box(){g.boxes[0]++;return {text:'Кейс мира'}}
   let result;
   if(sector<2){const pay=Math.floor(obj.money*cashRates[sector]/100);cash(pay);result={pay,text:prizes[sector][0]}}
   if(sector===2){g.boosts[1]++;result={text:prizes[2][0]}}
   if(sector===3){g.boxes[0]+=2;result={text:prizes[sector][0]}}
   if(sector===4)result=skin();
   if(sector===5){
    if(s.chars.hey27?.level){
     const before=duration(s);
     if(before>=maxDuration)result={...box(),text:'Бой курантов уже длится 20 с · Кейс мира'};
     else {
      n.heroUpgrades=(before-hero.skillDuration)/2+1;
      result={text:'Бой курантов · +2 с навсегда ('+duration(s)+' из '+maxDuration+' с)',photo:hero.photo,hero:true}
     }
    }
    else { (s.charTombstones??={})['1:hey27']=0;(s.charPurchases??={})['1:hey27']=t;s.chars.hey27={level:1,rarity:4,rarityMult:2.5,bank:0,bankAt:t,skillReadyAt:0,skillActiveUntil:0};result={text:hero.name,photo:hero.photo,hero:true}}
   }
   return {sector,...result,extra:n.spins===40?skin():null}
  }
  const rolls=Array.from({length:count},spin);
  n.last=count===1?rolls[0]:{rolls};
  return n.last
 }
 return {spinCounts,duration,maxDuration,start,day,end,number,date,skins,hero,prizes,daily,missions,names,eggs,data,gifts,active,amount,targets,shift,apply}
})();
if(typeof module!=='undefined')module.exports=NY27;
