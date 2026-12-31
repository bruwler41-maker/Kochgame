'use strict';
const mailbox=(()=>{
  const byId=id=>document.getElementById(id);
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const colors={gold:'#f4ce90',mint:'#a6dfc9',blue:'#aecff8',white:'#f6f7f8'};
  const role=m=>m.role==='admin'?'Администратор':m.role==='moderator'?'Модератор':'Не является проверенным аккаунтом';
  const from=m=>m.role==='admin'?`<strong class="mail-gold">Письмо от администратора · ${esc(m.nickname)}</strong>`:
    `<b>${esc(m.nickname)}</b>${m.role==='moderator'?' · Модератор':''}`;
  const date=m=>new Date(m.sent).toLocaleString('ru-RU',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
  let account=null,latest=0,version=0,request=0,noticeTimer;
  function badge(n){
    byId('mail-count').textContent=n>99?'99+':String(n);
    byId('mail-count').hidden=!n;
    byId('mail-open').setAttribute('aria-label',n?'Почта, непрочитанных '+n:'Почта');
  }
  async function refresh(){
    if(account!==authUser?.id){
      account=authUser?.id;latest=0;badge(0);
      byId('mail-notice').hidden=true;
    }
    if(!account||document.hidden)return;
    const key=++request,owner=account;
    try{
      const data=await apiFetch('/api/mail/status');
      if(key!==request||owner!==authUser?.id)return;
      badge(data.unread);
      const notice=byId('mail-notice');
      if(!data.unread)notice.hidden=true;
      if(data.id>latest){
        latest=data.id;
        notice.innerHTML=data.role==='admin'?from(data):'Новое письмо · '+from(data);
        notice.hidden=false;
        clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>notice.hidden=true,5500);
      }
    }catch{}
  }
  function panel(title,body,back=''){
    version++;
    openModal(`<section class="mail-panel"><div class="mail-head">${back?'<button id="mail-back" aria-label="Назад">←</button>':''}<h2>${title}</h2>
      <button aria-label="Закрыть" onclick="closeModal()">✕</button></div>${body}</section>`);
    if(back)byId('mail-back').onclick=back;
  }
  function welcome(fromInbox=false){
    panel('Добро пожаловать!',`<p>Создай аккаунт, чтобы сохранить прогресс, получать письма и участвовать в таблице лидеров.</p>
      <button class="mail-main" onclick="openAuthModal('register')">Зарегистрироваться</button>
      <button class="mail-alt" onclick="openAuthModal('login')">Уже есть аккаунт · Войти</button>
      ${fromInbox?'<button class="mail-alt" id="draft-guest">Написать черновик</button>':''}<button class="mail-link" onclick="closeModal()">Продолжить гостем</button>`);
    if(fromInbox)byId("draft-guest").onclick=()=>compose(null,[0]);
  }
  async function inbox(pages=[0]){
    if(!authUser)return welcome(true);
    byId('mail-notice').hidden=true;
    panel('Почта',`<button id="mail-write" class="mail-main">Написать письмо</button><div id="mail-list">Загрузка…</div>`);
    const list=byId('mail-list'),v=version,owner=authUser.id;
    byId('mail-write').onclick=()=>compose(null,pages);
    try{
      const {messages,more}=await apiFetch('/api/mail?before='+pages.at(-1));
      if(version!==v||authUser?.id!==owner)return;
      list.innerHTML=messages.map(m=>`<button class="mail-row ${m.seen?'':'mail-new'}"><div>${from(m)}</div><time>${date(m)}${m.seen?'':' · Новое'}</time><p>${esc(m.body.slice(0,120))}</p></button>`).join('')||
        '<p class="mail-empty">Писем пока нет. Напиши другу по его нику.</p>';
      list.querySelectorAll('.mail-row').forEach((button,i)=>button.onclick=()=>read(messages[i],pages));
      if(pages.length>1||more)list.insertAdjacentHTML('beforeend','<div class="mail-nav">'+
        (pages.length>1?'<button id="mail-prev">← Новее</button>':'')+(more?'<button id="mail-next">Старее →</button>':'')+'</div>');
      if(byId('mail-prev'))byId('mail-prev').onclick=()=>inbox(pages.slice(0,-1));
      if(byId('mail-next'))byId('mail-next').onclick=()=>inbox([...pages,messages.at(-1).id]);
      refresh();
    }catch(e){list.textContent=e.message;}
  }
  function format(el,s={}){
    el.style.color=colors[s.color]||colors.white;
    el.style.fontWeight=s.bold?'800':'400';
    el.style.fontStyle=s.italic?'italic':'normal';
    el.style.fontSize=s.large?'20px':'15px';
  }
  async function read(m,pages){
    panel('Письмо',`<div class="mail-sender">${from(m)}<p>${role(m)}</p><time>${date(m)}</time></div>
      <article id="mail-body">${esc(m.body)}</article><button class="mail-main" id="mail-answer">Ответить</button>`,()=>inbox(pages));
    format(byId('mail-body'),['admin','moderator'].includes(m.role)?m.style:{});
    byId('mail-answer').onclick=()=>compose(m,pages);
    if(!m.seen)try{
      await apiFetch('/api/mail/'+m.id+'/read',{method:'POST'});
      m.seen=true;refresh();
    }catch{showToast('Не удалось отметить письмо прочитанным','✉');}
  }
  function compose(reply,pages){
    const staff=authUser?.isAdmin || authUser?.isModerator;
    panel(reply?'Ответить':'Новое письмо',`<form id="mail-form">
      ${staff&&!reply?'<label><input type="checkbox" id="mail-all"> Всем игрокам</label>':''}
      <label id="mail-target">Кому<input id="mail-nick" type="text" placeholder="Ник игрока" maxlength="20" required autocomplete="off" value="${esc(reply?.nickname)}" ${reply?'readonly':''}></label>
      ${staff?`<div class="mail-tools">
        <label><input type="checkbox" id="mail-bold"> <b>Жирный</b></label>
        <label><input type="checkbox" id="mail-italic"> <i>Курсив</i></label>
        <label><input type="checkbox" id="mail-large"> Крупный</label>
        <select id="mail-color" aria-label="Цвет текста"><option value="white">Белый</option><option value="gold">Золотой</option><option value="mint">Мятный</option><option value="blue">Голубой</option></select></div>`:''}
      <label>Письмо<textarea id="mail-text" maxlength="2000" placeholder="Напиши сообщение…" rows="6" required></textarea></label>
      <button type="button" hidden id="ny-unseal" class="mail-alt">Распечатать тайное послание</button><time id="mail-length">0 / 2000</time><p id="mail-error" role="alert"></p>
      <button type="submit" class="mail-main" id="mail-send">Отправить</button></form>`,()=>reply?read(reply,pages):inbox(pages));
    const form=byId('mail-form'),body=byId('mail-text'),nick=byId('mail-nick'),send=byId('mail-send'),error=byId('mail-error');
    const unseal=byId('ny-unseal');
    if(!authUser){send.disabled=true;send.textContent='Для отправки войди в аккаунт'}
    unseal.onclick=()=>{if(!reply&&!all()&&!nick.value.trim()&&Winter.draft(body.value))Winter.discover(2)};
    const style=()=>staff?{bold:byId('mail-bold').checked,italic:byId('mail-italic').checked,large:byId('mail-large').checked,color:byId('mail-color').value}:{};
    const all=()=>!!byId('mail-all')?.checked;
    form.oninput=()=>{
      byId('mail-target').hidden=nick.disabled=all();
      unseal.hidden=!!reply||all()||!!nick.value.trim()||!Winter.draft(body.value);
      if(authUser)send.textContent=all()?'Отправить всем':'Отправить';
      byId('mail-length').textContent=body.value.length+' / 2000';
      format(body,style());error.textContent='';
    };
    form.onsubmit=async e=>{
      e.preventDefault();
      if(send.disabled)return;
      if(!body.value.trim()){error.textContent='Напиши сообщение.';return;}
      if(all()&&!confirm('Отправить это письмо всем зарегистрированным игрокам?'))return;
      send.disabled=true;
      const v=version;
      try{
        const result=await apiFetch('/api/mail',{method:'POST',body:JSON.stringify({nickname:nick.value,text:body.value,all:all(),style:style(),replyTo:reply?.id})});
        if(v===version&&form.isConnected&&!byId('modal-overlay').classList.contains('hidden'))closeModal();
        showToast(result.count>1?'Рассылка отправлена · '+result.count:'Письмо отправлено','✉');
      }catch(e){error.textContent=e.message;send.disabled=false;}
    };
  }
  function start(){
    byId('mail-open').onclick=byId('mail-notice').onclick=()=>inbox();
    refresh();setInterval(refresh,10000);
    document.addEventListener('visibilitychange',refresh);
    // The invitation belongs to this browser, not to a synced player profile.
    const key='kochgame.welcomeSeen.v1';
    let seen=Boolean(authUser||authToken||state.accountId);
    for(const storage of ['localStorage','sessionStorage']){
      try{
        const store=window[storage];
        if(store.getItem(key)==='1')seen=true;
        else store.setItem(key,'1');
        break;
      }catch{}
    }
    if(!seen)welcome();
    else showOfflineModalIfNeeded();
  }
  return {start,refresh,inbox};
})();
