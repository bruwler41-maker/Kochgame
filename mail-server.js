'use strict';

module.exports = function installMail(app, { requireAuth, db, checkRateLimit, saveLocalDb }) {
  const pageSize = 20;
  async function init() {
    const {pool,local} = db();
    if (!pool) {
      local.mail ||= [];
      return;
    }
    await pool.query(`
      CREATE TABLE IF NOT EXISTS player_mail (
        id SERIAL PRIMARY KEY,
        recipient INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        sender INTEGER REFERENCES users(id) ON DELETE SET NULL,
        nickname TEXT NOT NULL,
        role TEXT NOT NULL,
        body TEXT NOT NULL,
        style JSONB NOT NULL,
        sent TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        seen BOOLEAN NOT NULL DEFAULT false
      );
      CREATE INDEX IF NOT EXISTS player_mail_inbox ON player_mail(recipient,id DESC);
      CREATE INDEX IF NOT EXISTS player_mail_new ON player_mail(recipient,id DESC) WHERE NOT seen;
    `);
  }
  function route(method, path, handler) {
    app[method]('/api/mail'+path, requireAuth, async (req,res) => {
      res.setHeader('Cache-Control','private, no-store');
      try { await handler(req,res,db()); }
      catch (error) {
        console.error('Mail error',error.message);
        res.status(500).json({error:'Почта временно недоступна. Попробуй позже.'});
      }
    });
  }
  route('get','/status',async ({user},res,{pool,local})=>{
    if(pool){
      const {rows}=await pool.query(`SELECT count(*) OVER()::int AS unread,id,nickname,role
        FROM player_mail WHERE recipient=$1 AND NOT seen ORDER BY id DESC LIMIT 1`,[user.id]);
      return res.json(rows[0]||{unread:0});
    }
    const messages=local.mail.filter(m=>m.recipient===user.id&&!m.seen);
    const {id,nickname,role}=messages.at(-1)||{};
    res.json({unread:messages.length,id,nickname,role});
  });
  route('get','',async ({user,query},res,{pool,local})=>{
    const before=Number(query.before)||2147483647;
    if(!Number.isInteger(before)||before<1||before>2147483647)return res.status(400).json({error:'Неверная страница.'});
    const rows=pool?(await pool.query(`SELECT id,nickname,role,body,style,sent,seen FROM player_mail
      WHERE recipient=$1 AND id<$2 ORDER BY id DESC LIMIT $3`,[user.id,before,pageSize+1])).rows:
      local.mail.filter(m=>m.recipient===user.id&&m.id<before).slice(-pageSize-1).reverse()
        .map(({id,nickname,role,body,style,sent,seen})=>({id,nickname,role,body,style,sent,seen}));
    res.json({messages:rows.slice(0,pageSize),more:rows.length>pageSize});
  });
  route('post','/:id/read',async ({user,params},res,{pool,local})=>{
    const id=Number(params.id);
    if(!Number.isInteger(id)||id<1||id>2147483647)return res.status(400).json({error:'Неверный номер письма.'});
    const found=pool?(await pool.query('UPDATE player_mail SET seen=true WHERE recipient=$1 AND id=$2',[user.id,id])).rowCount:
      local.mail.find(m=>m.id===id&&m.recipient===user.id);
    if(!found)return res.status(404).json({error:'Письмо не найдено.'});
    if(!pool&&!found.seen){found.seen=true;saveLocalDb();}
    res.json({ok:true});
  });
  route('post','',async ({user,body},res,{pool,local})=>{
    const admin=user.role==='admin', all=body.all===true;
    const staff=admin || user.role==='moderator';
    const message=typeof body.text==='string'?body.text.trim():'';
    const nick=typeof body.nickname==='string'?body.nickname.trim().toLowerCase():'';
    const reply=body.replyTo;
    if(all&&!staff)return res.status(403).json({error:'Рассылка доступна только администраторам и модераторам.'});
    if(!message||message.length>2000||message.includes('\0'))return res.status(400).json({error:'В письме должно быть от 1 до 2000 символов.'});
    if(reply!=null&&(!Number.isInteger(reply)||reply<1||reply>2147483647||all))return res.status(400).json({error:'Неверный ответ.'});
    if(!all&&!reply&&(!nick||nick.length>20))return res.status(400).json({error:'Введи ник получателя.'});
    if(!checkRateLimit('mail:'+user.id,admin?60:12,60000).allowed)return res.status(429).json({error:'Слишком много писем. Подожди минуту.'});
    const s=body.style||{};
    const style=staff?{bold:s.bold===true,italic:s.italic===true,large:s.large===true,
      color:['gold','mint','blue','white'].includes(s.color)?s.color:'white'}:{};
    const role=admin?'admin':user.role==='moderator'?'moderator':'user';
    let count;
    if(pool){
      const result=await pool.query(`INSERT INTO player_mail(recipient,sender,nickname,role,body,style)
        SELECT u.id,$1,$2,$3,$4,$5::jsonb FROM users u WHERE u.id<>$1 AND
        ($6::boolean OR CASE WHEN $7::integer IS NULL THEN u.nickname_lower=$8 ELSE
        u.id=(SELECT sender FROM player_mail WHERE id=$7 AND recipient=$1) END)`,
        [user.id,user.nickname,role,message,JSON.stringify(style),all,reply??null,nick]);
      count=result.rowCount;
    }else{
      const target=reply?local.mail.find(m=>m.id===reply&&m.recipient===user.id)?.sender:null;
      const recipients=local.users.filter(u=>u.id!==user.id&&(all||(reply?u.id===target:u.nickname_lower===nick)));
      const sent=new Date().toISOString();
      let id=local.mail.at(-1)?.id||0;
      for(const u of recipients)local.mail.push({id:++id,recipient:u.id,sender:user.id,nickname:user.nickname,role,body:message,style,sent,seen:false});
      count=recipients.length;
      if(count)saveLocalDb();
    }
    if(!count)return res.status(404).json({error:all?'Пока нет других игроков.':'Проверь ник. Отправить письмо себе нельзя.'});
    res.json({ok:true,count});
  });
  return init;
};
