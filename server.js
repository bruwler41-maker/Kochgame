'use strict';

const express = require('express');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const { Pool } = require('pg');
const GAME_DATA = require('./game-data');
const NY27=require('./ny-core');
GAME_DATA.WORLD_CHARACTERS[1].push(NY27.hero);
GAME_DATA.SKINS.push(...NY27.skins);

const app = express();
const PORT = process.env.PORT || 3000;

// Секрет для подписи токенов сессий должен быть стабильным между рестартами,
// иначе все игроки разлогиниваются при каждом обновлении сервера.
function getSessionSecret() {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  const secretFile = path.join(__dirname, 'data', '.session_secret');
  try {
    if (fs.existsSync(secretFile)) {
      const existing = fs.readFileSync(secretFile, 'utf8').trim();
      if (existing) return existing;
    }
    const generated = crypto.randomBytes(32).toString('hex');
    fs.mkdirSync(path.dirname(secretFile), { recursive: true });
    fs.writeFileSync(secretFile, generated, { mode: 0o600 });
    return generated;
  } catch (e) {
    return crypto.randomBytes(32).toString('hex');
  }
}
const SESSION_SECRET = getSessionSecret();
const ADMIN_LOGIN = 'KOCHBRATAN';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
const SC_PLAYLIST_SHORT_URL = 'https://soundcloud.com/nikita-piterskij/sets/kobildzhon-golda-plejlist';
const WEEKLY_MULTIPLIERS = { 1: 3.0, 2: 2.3, 3: 1.7 };
const WEEKLY_DURATION_MS = 24 * 3600 * 1000;

// Допустимые сущности игры (серверная валидация, чтобы нельзя было выдать несуществующие объекты)
const VALID_W1_CHARS = ['koch', 'kabel', 'tymofey', 'ronnie', 'panther'];
const VALID_W2_CHARS = ['ne_nado', 'lopata', 'pereday_privet', 'fidi_midi', 'maksym', 'prizrak'];
const MAX_CHAR_LEVEL = 100;

// Конфигурации персонажей для серверной автопрокачки (точно совпадают с клиентом)
const W1_CHAR_CONFIGS = [
  { id: 'koch',    name: 'Коч Братан',      baseCost: 100,      costGrowth: 1.38 },
  { id: 'kabel',   name: 'Кабэль',          baseCost: 2500,     costGrowth: 1.40 },
  { id: 'tymofey', name: 'Тымофэй',         baseCost: 45000,    costGrowth: 1.42 },
  { id: 'ronnie',  name: 'Ронни Макаронни', baseCost: 750000,   costGrowth: 1.44 },
  { id: 'panther', name: 'Пантера',         baseCost: 12000000, costGrowth: 1.46 }
];
const W2_CHAR_CONFIGS = [
  { id: 'ne_nado',        name: 'Не надо',         baseCost: 100,      costGrowth: 1.32 },
  { id: 'lopata',         name: 'Лопата челендж',  baseCost: 1600,     costGrowth: 1.34 },
  { id: 'pereday_privet', name: 'Передай привет',  baseCost: 24000,    costGrowth: 1.35 },
  { id: 'fidi_midi',      name: 'Фиди миди',       baseCost: 350000,   costGrowth: 1.37 },
  { id: 'maksym',         name: 'Максым Блэднов',  baseCost: 4800000,  costGrowth: 1.38 },
  { id: 'prizrak',        name: 'Призрак Бахмута', baseCost: 65000000, costGrowth: 1.40 }
];
const W3_CHAR_CONFIGS = [
  { id: 'w3_el_kochitos',       name: 'Эль Кочитос',        rarity: 0 },
  { id: 'w3_el_patronus',       name: 'Эль Патронусы',      rarity: 1 },
  { id: 'w3_timodzhons',        name: 'Тимоджоны',          rarity: 2 },
  { id: 'w3_balerina_panterina',name: 'Балерина Пантерина', rarity: 3 },
  { id: 'w3_panterina_ebina',   name: 'ПантеринаЕбина',     rarity: 4 }
];
const VALID_W3_CHARS = W3_CHAR_CONFIGS.map(c => c.id);
const VALID_W3_ITEMS = [
  'w3_item_birch_broom', 'w3_item_steam_crystal', 'w3_item_tactical_mouse', 'w3_item_neon_hoodie',
  'w3_item_golden_deagle', 'w3_item_copper_pickaxe', 'w3_item_ore_lamp', 'w3_item_copper_crown',
  'w3_item_cottage_key', 'w3_item_coffee_gold', 'w3_item_husband_card', 'w3_item_brain_crown',
  'w3_boost_steam', 'w3_boost_energy', 'w3_boost_adrenaline', 'w3_boost_coffee'
];
const activeUpgradeLocks = new Set();

// =========================================================================
// ПАСХАЛКИ: единый часовой пояс и каталог секретов
// =========================================================================
const KYIV_TZ = 'Europe/Kyiv';

// Награды и редкости. Часовые пасхалки (clock_*) проверяются только на сервере
// по киевскому времени. Остальные (secret_*) открываются взаимодействием в UI.
const EASTER_EGGS = {
  clock_match:    { key: 'clock_match',    name: 'Совпадение',                 rarity: 'common',    percent: 10, limit: 'repeat' },
  clock_sequence: { key: 'clock_sequence', name: 'Числовая последовательность', rarity: 'uncommon',  percent: 12, limit: 'repeat' },
  clock_perfect:  { key: 'clock_perfect',  name: 'Идеальный порядок',           rarity: 'uncommon',  percent: 17, limit: 'repeat',  boost: { bonus: 0.05, durationSec: 600 } },
  clock_midnight: { key: 'clock_midnight', name: 'Полночь',                     rarity: 'mythic',    percent: 50, limit: 'monthly', boost: { bonus: 0.50, durationSec: 900 } },
  secret_dot:      { key: 'secret_dot',      name: 'Точка на радаре',   rarity: 'rare',      percent: 12, limit: 'once' },
  secret_cat:      { key: 'secret_cat',      name: 'Кот на крыше',      rarity: 'uncommon',  percent: 10, limit: 'once' },
  secret_seven:    { key: 'secret_seven',    name: 'Счастливая семёрка', rarity: 'epic',      percent: 17, limit: 'once', boost: { bonus: 0.17, durationSec: 600 } },
  secret_code:     { key: 'secret_code',     name: 'Код Братана',        rarity: 'legendary', percent: 25, limit: 'once', boost: { bonus: 0.25, durationSec: 900 } },
  secret_elements: { key: 'secret_elements', name: 'Пять стихий',        rarity: 'rare',      percent: 30, limit: 'once' }
};
const CLOCK_EGG_KEYS = new Set(['clock_match', 'clock_sequence', 'clock_perfect', 'clock_midnight']);

function getEggNowMs() { return Date.now(); }

const VALID_W1_RESOURCES = ['venik', 'gold', 'silver', 'pizza', 'cottage'];
const VALID_W1_ITEMS = [
  'item_birch_leaf', 'item_school_badge', 'item_gold_coin', 'item_silver_ring',
  'item_cheese_box', 'item_tactical_vest', 'item_banya_hat', 'item_gold_ingot',
  'item_panther_glasses', 'item_odintsovo_crown', 'boost_kvass', 'boost_cheese_rush', 'boost_vip_party'
];
const VALID_W2_ITEMS = [
  'w2_item_glasses', 'w2_item_shovel', 'w2_item_megaphone', 'w2_item_midi',
  'w2_item_doll', 'w2_item_ghillie', 'w2_boost_tea', 'w2_boost_remix'
];

app.use(express.json({ limit: '1.5mb' }));
const publicFiles = new Set(['/', '/index.html', '/manifest.webmanifest', '/sw.js',
  '/winter.css', '/winter.svg', '/ny.css', '/ny-core.js', '/ny-games.js', '/ny.js', '/mail.js']);
const publicMedia = /^\/(?:assets|icons)\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+\.(?:webp|png|jpg|jpeg|svg|m4a|mp3|ogg|wav)$/;
const serveGameFile = express.static(__dirname, {
  setHeaders: (res, filePath) => {
    if (filePath.endsWith('.html') || filePath.endsWith('.webmanifest') || filePath.endsWith('sw.js')) {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
    }
  }
});
app.use((req,res,next)=>{
  if (publicFiles.has(req.path) || publicMedia.test(req.path)) return serveGameFile(req,res,next);
  if (req.path === '/healthz' || req.path.startsWith('/api/')) return next();
  return res.status(404).end();
});

let dbReady = false;
app.get('/healthz', (req, res) => {
  res.status(200).json({ ok: true, dbReady });
});
app.use('/api', (req, res, next) => {
  if (!dbReady) return res.status(503).json({ error: 'Сервер запускается. Попробуйте через несколько секунд.' });
  next();
});

// =========================================================================
// 1. ХЕШИРОВАНИЕ ПАРОЛЕЙ (SCRYPT) И ЗАЩИТА ОТ БРУТФОРСА
// =========================================================================
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

function generateSessionToken() {
  return crypto.randomBytes(32).toString('hex');
}

function hashToken(token) {
  return crypto.createHmac('sha256', SESSION_SECRET).update(token).digest('hex');
}

// Ограничение частоты попыток входа (защита от подбора пароля)
const rateLimits = new Map();
function checkRateLimit(key, maxAttempts = 10, windowMs = 15 * 60 * 1000) {
  const now = Date.now();
  const entry = rateLimits.get(key);
  if (!entry || now > entry.resetAt) {
    rateLimits.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true };
  }
  if (entry.count >= maxAttempts) {
    const minsLeft = Math.ceil((entry.resetAt - now) / 60000);
    return { allowed: false, minsLeft };
  }
  entry.count += 1;
  return { allowed: true };
}

function resetRateLimit(key) {
  rateLimits.delete(key);
}

// =========================================================================
// 2. СЛОЙ БАЗЫ ДАННЫХ (POSTGRESQL НА RENDER + ЛОКАЛЬНЫЙ ФАЙЛ КАК FALLBACK)
// =========================================================================
const usePostgres = Boolean(process.env.DATABASE_URL);
let pool = null;

// Локальное хранилище, если DATABASE_URL не задан (для локального запуска)
const DATA_DIR = path.join(__dirname, 'data');
const LOCAL_DB_FILE = path.join(DATA_DIR, 'db.json');
let localDb = { users: [], sessions: [], promos: [], promo_redemptions: [], admin_logs: [], visitors: [], weekly_rewards: [], weekly_snapshots: [], easter_eggs: [], nextId: 1 };
const activeVisitors = new Map(); // visitorId -> lastSeenTimestamp (онлайн сейчас)
const knownVisitors = new Set();  // кэш уже записанных в БД посетителей

function loadLocalDb() {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    if (fs.existsSync(LOCAL_DB_FILE)) {
      localDb = JSON.parse(fs.readFileSync(LOCAL_DB_FILE, 'utf8'));
      if (!Array.isArray(localDb.visitors)) localDb.visitors = [];
      if (!Array.isArray(localDb.weekly_rewards)) localDb.weekly_rewards = [];
      if (!Array.isArray(localDb.weekly_snapshots)) localDb.weekly_snapshots = [];
      if (!Array.isArray(localDb.easter_eggs)) localDb.easter_eggs = [];
      (localDb.users || []).forEach(u => {
        if (!Number.isFinite(Number(u.w3_balance))) {
          u.w3_balance = Math.max(0, Number(u.game_state?.world3?.money) || 0);
        }
      });
      localDb.easter_eggs.forEach(e => {
        if (!e.occurrence_key) e.occurrence_key = 'once';
        if (!Number.isFinite(Number(e.balance_before))) e.balance_before = 0;
        if (!Number.isFinite(Number(e.percent))) e.percent = 0;
      });
    }
  } catch (e) {
    console.error('Ошибка чтения локальной БД:', e);
  }
}

function saveLocalDb() {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmp = `${LOCAL_DB_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(localDb, null, 2), 'utf8');
    fs.renameSync(tmp, LOCAL_DB_FILE);
  } catch (e) {
    console.error('Ошибка записи локальной БД:', e);
  }
}

async function initDatabase() {
  if (usePostgres) {
    pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: process.env.PGSSL === 'false' ? false : { rejectUnauthorized: false }
    });
    await pool.query(`
      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        nickname VARCHAR(32) NOT NULL,
        nickname_lower VARCHAR(32) NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        role VARCHAR(16) NOT NULL DEFAULT 'user',
        avatar TEXT,
        game_state JSONB NOT NULL DEFAULT '{}'::jsonb,
        pending_patches JSONB NOT NULL DEFAULT '[]'::jsonb,
        w1_balance DOUBLE PRECISION NOT NULL DEFAULT 120,
        w2_balance DOUBLE PRECISION NOT NULL DEFAULT 250,
        w3_balance DOUBLE PRECISION NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      ALTER TABLE users ADD COLUMN IF NOT EXISTS w3_balance DOUBLE PRECISION;
      UPDATE users SET w3_balance = COALESCE((game_state->'world3'->>'money')::double precision, 0)
      WHERE w3_balance IS NULL;
      ALTER TABLE users ALTER COLUMN w3_balance SET DEFAULT 0;
      UPDATE users SET w3_balance = 0 WHERE w3_balance IS NULL;
      ALTER TABLE users ALTER COLUMN w3_balance SET NOT NULL;
      CREATE TABLE IF NOT EXISTS sessions (
        token_hash VARCHAR(128) PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        expires_at TIMESTAMPTZ NOT NULL
      );
      CREATE TABLE IF NOT EXISTS promos (
        id SERIAL PRIMARY KEY,
        code VARCHAR(40) NOT NULL UNIQUE,
        reward_type VARCHAR(24) NOT NULL,
        reward_world INTEGER NOT NULL DEFAULT 1,
        reward_target VARCHAR(64),
        reward_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
        max_uses INTEGER NOT NULL DEFAULT 1,
        used_count INTEGER NOT NULL DEFAULT 0,
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        created_by VARCHAR(32) NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE TABLE IF NOT EXISTS promo_redemptions (
        id SERIAL PRIMARY KEY,
        promo_id INTEGER NOT NULL REFERENCES promos(id) ON DELETE CASCADE,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        redeemed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (promo_id, user_id)
      );
      CREATE TABLE IF NOT EXISTS admin_logs (
        id SERIAL PRIMARY KEY,
        admin_nickname VARCHAR(32) NOT NULL,
        target_nickname VARCHAR(32),
        action VARCHAR(64) NOT NULL,
        details TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE TABLE IF NOT EXISTS game_visitors (
        visitor_id VARCHAR(64) PRIMARY KEY,
        first_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE TABLE IF NOT EXISTS weekly_snapshots (
        week_key VARCHAR(16) NOT NULL,
        world INTEGER NOT NULL,
        finalized_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (week_key, world)
      );
      CREATE TABLE IF NOT EXISTS weekly_rewards (
        id SERIAL PRIMARY KEY,
        week_key VARCHAR(16) NOT NULL,
        world INTEGER NOT NULL,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        rank INTEGER NOT NULL,
        multiplier DOUBLE PRECISION NOT NULL,
        awarded_at TIMESTAMPTZ,
        expires_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (week_key, world, user_id),
        UNIQUE (week_key, world, rank)
      );
      CREATE TABLE IF NOT EXISTS easter_eggs (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        egg_key VARCHAR(40) NOT NULL,
        rarity VARCHAR(16) NOT NULL,
        reward_world INTEGER NOT NULL DEFAULT 1,
        reward_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
        balance_before DOUBLE PRECISION NOT NULL DEFAULT 0,
        percent DOUBLE PRECISION NOT NULL DEFAULT 0,
        occurrence_key VARCHAR(64) NOT NULL DEFAULT 'once',
        found_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    await pool.query(`
      ALTER TABLE easter_eggs ADD COLUMN IF NOT EXISTS balance_before DOUBLE PRECISION NOT NULL DEFAULT 0;
      ALTER TABLE easter_eggs ADD COLUMN IF NOT EXISTS percent DOUBLE PRECISION NOT NULL DEFAULT 0;
      ALTER TABLE easter_eggs ADD COLUMN IF NOT EXISTS occurrence_key VARCHAR(64) NOT NULL DEFAULT 'once';
      DO $$
      DECLARE c record;
      BEGIN
        FOR c IN
          SELECT conname FROM pg_constraint
          WHERE conrelid = 'easter_eggs'::regclass AND contype = 'u'
            AND pg_get_constraintdef(oid) = 'UNIQUE (user_id, egg_key)'
        LOOP
          EXECUTE 'ALTER TABLE easter_eggs DROP CONSTRAINT ' || quote_ident(c.conname);
        END LOOP;
      END $$;
      CREATE UNIQUE INDEX IF NOT EXISTS easter_eggs_user_egg_occurrence_uniq ON easter_eggs (user_id, egg_key, occurrence_key);
    `);
    console.log('✅ Подключено к PostgreSQL');
  } else {
    loadLocalDb();
    console.log('⚠️ DATABASE_URL не задан — используется локальное хранилище data/db.json');
  }

  await initMail();
  await ensureAdminAccount();
  await ensureWeeklyRewardsFinalized();
}

async function ensureAdminAccount() {
  if (!ADMIN_PASSWORD) {
    console.warn('⚠️ Переменная ADMIN_PASSWORD не задана! Задайте ADMIN_PASSWORD в настройках Render для входа под KOCHBRATAN.');
    return;
  }
  const lower = ADMIN_LOGIN.toLowerCase();
  const pwHash = hashPassword(ADMIN_PASSWORD);

  if (usePostgres) {
    const existing = await pool.query('SELECT id FROM users WHERE nickname_lower = $1', [lower]);
    if (existing.rows.length === 0) {
      await pool.query(
        `INSERT INTO users (nickname, nickname_lower, password_hash, role, game_state, w1_balance, w2_balance, w3_balance)
         VALUES ($1, $2, $3, 'admin', $4::jsonb, 120, 250, 0)`,
        [ADMIN_LOGIN, lower, pwHash, JSON.stringify({})]
      );
      console.log(`✅ Создан аккаунт администратора ${ADMIN_LOGIN}`);
    } else {
      await pool.query(
        `UPDATE users SET role = 'admin', password_hash = $1 WHERE nickname_lower = $2`,
        [pwHash, lower]
      );
      console.log(`✅ Права администратора ${ADMIN_LOGIN} подтверждены`);
    }
  } else {
    let admin = localDb.users.find(u => u.nickname_lower === lower);
    if (!admin) {
      admin = {
        id: localDb.nextId++,
        nickname: ADMIN_LOGIN,
        nickname_lower: lower,
        password_hash: pwHash,
        role: 'admin',
        avatar: null,
        game_state: {},
        pending_patches: [],
        w1_balance: 120,
        w2_balance: 250,
        w3_balance: 0,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      };
      localDb.users.push(admin);
    } else {
      admin.role = 'admin';
      admin.password_hash = pwHash;
    }
    saveLocalDb();
  }
}

// =========================================================================
// 3. ПРИМЕНЕНИЕ СЕРВЕРНЫХ ПАТЧЕЙ (ВЫДАЧА/СНЯТИЕ ОТ АДМИНА И ПРОМОКОДЫ)
// =========================================================================
function createBossesDefault() {
  const out = {};
  [1, 2, 3].forEach(w => {
    out[w] = { defeated: false, defeatedAt: 0, nextAttemptAt: 0, attemptAt: 0, attempts: 0, wins: 0 };
  });
  return out;
}

function createWorld3ChallengesDefault() {
  const out = {};
  ['w3_ch_kochitos', 'w3_ch_patronus', 'w3_ch_timodzhons', 'w3_ch_balerina', 'w3_ch_panterina'].forEach(id => {
    out[id] = { nextAvailableAt: 0, bestScore: 0, wins: 0, history: [] };
  });
  return out;
}

function createWorld3Default() {
  return {
    money: 1000000000,
    xp: 0,
    playerLevel: 1,
    chars: {},
    businesses: {},
    inventory: {},
    caseHistory: [],
    permCaseBonus: 0,
    activeBoosts: [],
    stats: { totalEarned: 0, casesOpened: 0 },
    challenges: createWorld3ChallengesDefault(),
    completedQuests: []
  };
}

function createSkinsDefault() {
  return { owned: [], equipped: {} };
}

function ensureWorldBanks(worldObj, worldNum) {
  if (!worldObj || typeof worldObj !== 'object') return;
  if (!worldObj.chars || typeof worldObj.chars !== 'object') worldObj.chars = {};
  const list = GAME_DATA.WORLD_CHARACTERS[worldNum] || [];
  list.forEach(c => {
    const cs = worldObj.chars[c.id];
    if (!cs || typeof cs !== 'object') return;
    if (!Number.isFinite(Number(cs.bank))) cs.bank = 0;
    if (!Number.isFinite(Number(cs.bankAt)) || Number(cs.bankAt) <= 0) cs.bankAt = Date.now();
  });
}

function charTombstoneKey(world, charId) {
  const w = [1, 2, 3].includes(Number(world)) ? Number(world) : 1;
  return `${w}:${charId}`;
}

function ensureStateSkeleton(gs) {
  const s = (gs && typeof gs === 'object') ? { ...gs } : {};
  if (!Number.isFinite(Number(s.money))) s.money = 120;
  if (!s.chars || typeof s.chars !== 'object') s.chars = {};
  if (!s.resources || typeof s.resources !== 'object') s.resources = { venik: 0, gold: 0, silver: 0, pizza: 0, cottage: 0 };
  if (!s.inventory || typeof s.inventory !== 'object') s.inventory = {};
  const cleanTombstones = {};
  if (s.charTombstones && typeof s.charTombstones === 'object') {
    Object.entries(s.charTombstones).forEach(([key, value]) => {
      const ts = Number(value);
      if (key && Number.isFinite(ts) && ts >= 0) cleanTombstones[key] = ts;
    });
  }
  s.charTombstones = cleanTombstones;
  const cleanPurchases = {};
  if (s.charPurchases && typeof s.charPurchases === 'object') {
    Object.entries(s.charPurchases).forEach(([key, value]) => {
      const ts = Number(value);
      if (key && Number.isFinite(ts) && ts >= 0) cleanPurchases[key] = ts;
    });
  }
  s.charPurchases = cleanPurchases;
  if (!s.world2 || typeof s.world2 !== 'object') s.world2 = { money: 250, chars: {}, businesses: {}, inventory: {} };
  if (!Number.isFinite(Number(s.world2.money))) s.world2.money = 250;
  if (!s.world2.chars || typeof s.world2.chars !== 'object') s.world2.chars = {};
  if (!s.world2.inventory || typeof s.world2.inventory !== 'object') s.world2.inventory = {};
  s.world2Unlocked = Boolean(s.world2Unlocked);

  if (!s.world3 || typeof s.world3 !== 'object') s.world3 = createWorld3Default();
  if (!Number.isFinite(Number(s.world3.money))) s.world3.money = 1000000000;
  if (!s.world3.chars || typeof s.world3.chars !== 'object') s.world3.chars = {};
  if (!s.world3.businesses || typeof s.world3.businesses !== 'object') s.world3.businesses = {};
  if (!s.world3.inventory || typeof s.world3.inventory !== 'object') s.world3.inventory = {};
  if (!s.world3.challenges || typeof s.world3.challenges !== 'object') s.world3.challenges = createWorld3ChallengesDefault();
  const w3ChDefaults = createWorld3ChallengesDefault();
  Object.keys(w3ChDefaults).forEach(id => {
    if (!s.world3.challenges[id] || typeof s.world3.challenges[id] !== 'object') {
      s.world3.challenges[id] = w3ChDefaults[id];
    } else {
      s.world3.challenges[id] = { ...w3ChDefaults[id], ...s.world3.challenges[id] };
      if (!Array.isArray(s.world3.challenges[id].history)) s.world3.challenges[id].history = [];
    }
  });
  if (!Array.isArray(s.world3.completedQuests)) s.world3.completedQuests = [];
  s.world3Unlocked = Boolean(s.world3Unlocked);

  if (!s.bosses || typeof s.bosses !== 'object') s.bosses = createBossesDefault();
  [1, 2, 3].forEach(w => {
    if (!s.bosses[w] || typeof s.bosses[w] !== 'object') s.bosses[w] = createBossesDefault()[w];
    else s.bosses[w] = { ...createBossesDefault()[w], ...s.bosses[w] };
    const bossCap = GAME_DATA.WORLD_BOSSES[w]?.cooldownMs || 10 * 60 * 1000;
    if (Number(s.bosses[w].nextAttemptAt) > Date.now() + bossCap) {
      s.bosses[w].nextAttemptAt = Date.now() + bossCap;
    }
  });

  // Побеждённый босс всегда остаётся в коллекции, даже если старый клиент
  // прислал состояние без его персонажа.
  [1, 2, 3].forEach(world => {
    if (!s.bosses[world]?.defeated) return;
    const boss = getBossCharData(world);
    const w = getWorldObj(s, world);
    if (!boss || !w) return;
    if (!w.chars || typeof w.chars !== 'object') w.chars = {};
    if (!w.chars[boss.id] || (Number(w.chars[boss.id].level) || 0) <= 0) {
      w.chars[boss.id] = {
        level: 1, rarity: Number(boss.rarity) || 4,
        skillReadyAt: 0, skillActiveUntil: 0,
        bank: 0, bankAt: Date.now()
      };
    }
  });

  if (!s.skins || typeof s.skins !== 'object') s.skins = createSkinsDefault();
  if (!Array.isArray(s.skins.owned)) s.skins.owned = [];
  if (!s.skins.equipped || typeof s.skins.equipped !== 'object') s.skins.equipped = {};
  s.skins.owned = s.skins.owned.filter(id => GAME_DATA.SKINS.some(x => x.id === id));

  [s, s.world2, s.world3].forEach(w => {
    if (!w || !w.chars || typeof w.chars !== 'object') return;
    Object.values(w.chars).forEach(cs => {
      if (!cs || typeof cs !== 'object') return;
      const r = Number(cs.rarity);
      if (Number.isFinite(r) && r > 4) {
        if (!(Number(cs.rarityMult) > 0)) cs.rarityMult = GAME_DATA.RARITY_MULT[r] || GAME_DATA.RARITY_MULT[4];
        cs.rarity = 4;
      }
      if (Number(cs.rarityMult) > 0) cs.rarityMult = Number(cs.rarityMult);
    });
  });

  ensureWorldBanks(s, 1);
  if (s.world2Unlocked) ensureWorldBanks(s.world2, 2);
  if (s.world3Unlocked) ensureWorldBanks(s.world3, 3);
  return s;
}

function applyPatchToState(rawState, patch) {
  const s = ensureStateSkeleton(rawState);
  let note = patch.note || '';

  if (patch.type === 'reset_all') {
    return {
      state: {
        saveVersion: 3,
        activeWorld: 1,
        world2Unlocked: false,
        money: 120,
        xp: 0,
        playerLevel: 1,
        chars: {},
        charTombstones: {},
        charPurchases: {},
        businesses: {},
        resources: { venik: 0, gold: 0, silver: 0, pizza: 0, cottage: 0 },
        inventory: {},
        caseHistory: [],
        permCaseBonus: 0,
        activeBoosts: [],
        completedQuests: [],
        achievements: [],
        daily: { streak: 0, lastClaimDate: null },
        stats: { totalEarned: 0, casesOpened: 0, ronniePizzasBought: 0 },
        world2: {
          money: 250,
          xp: 0,
          playerLevel: 1,
          chars: {},
          businesses: {},
          inventory: {},
          caseHistory: [],
          permCaseBonus: 0,
          activeBoosts: [],
          challenges: {
            lopata: { nextAvailableAt: 0, bestScore: 0, history: [] },
            prizrak: { nextAvailableAt: 0, bestScore: 0, history: [] }
          },
          stats: { totalEarned: 0, casesOpened: 0 }
        },
        world3Unlocked: false,
        world3: createWorld3Default(),
        bosses: createBossesDefault(),
        skins: createSkinsDefault(),
        lastSavedAt: Date.now()
      },
      note
    };
  }

  if (patch.type === 'flakes') {
    NY27.data(s).flakes += patch.amount;
  } else if (patch.type === 'money') {
    const amt = Number(patch.amount) || 0;
    if (patch.world === 2) {
      s.world2.money = Math.max(0, (Number(s.world2.money) || 0) + amt);
    } else if (patch.world === 3) {
      s.world3.money = Math.max(0, (Number(s.world3.money) || 0) + amt);
    } else {
      s.money = Math.max(0, (Number(s.money) || 0) + amt);
    }
  } else if (patch.type === 'char') {
    const cid = patch.charId;
    const target = patch.world === 2 ? s.world2 : patch.world === 3 ? s.world3 : s;
    const defRarity = patch.world === 2 ? 0 : 1;
    if (!target.chars[cid]) target.chars[cid] = { level: 0, rarity: defRarity, skillReadyAt: 0, skillActiveUntil: 0, bank: 0, bankAt: Date.now() };
    if(cid===NY27.hero.id)target.chars[cid].rarityMult=NY27.hero.rarityMult;
    if (Number.isFinite(Number(patch.rarity))) target.chars[cid].rarity = Number(patch.rarity);
    if (!s.charTombstones || typeof s.charTombstones !== 'object') s.charTombstones = {};
    if (!s.charPurchases || typeof s.charPurchases !== 'object') s.charPurchases = {};
    const key = charTombstoneKey(patch.world, cid);
    s.charPurchases[key] = Math.max(Date.now(), (Number(s.charTombstones[key]) || 0) + 1);
    s.charTombstones[key] = 0;
    if ((target.chars[cid].level || 0) <= 0) target.chars[cid].level = 1;
  } else if (patch.type === 'boss') {
    const world = [1, 2, 3].includes(Number(patch.world)) ? Number(patch.world) : 1;
    const boss = GAME_DATA.WORLD_BOSSES[world];
    if (boss) {
      if (!s.bosses || typeof s.bosses !== 'object') s.bosses = createBossesDefault();
      const b = s.bosses[world] && typeof s.bosses[world] === 'object' ? s.bosses[world] : createBossesDefault()[world];
      b.defeated = true;
      b.defeatedAt = Date.now();
      b.nextAttemptAt = 0;
      b.attemptAt = 0;
      b.wins = Math.max(1, Number(b.wins) || 0);
      s.bosses[world] = b;
      if (world === 2) s.world2Unlocked = true;
      if (world === 3) s.world3Unlocked = true;
      addBossChar(s, world, Date.now());
    }
  } else if (patch.type === 'remove_char') {
    const cid = patch.charId;
    const target = patch.world === 2 ? s.world2 : patch.world === 3 ? s.world3 : s;
    if (!s.charTombstones || typeof s.charTombstones !== 'object') s.charTombstones = {};
    s.charTombstones[charTombstoneKey(patch.world, cid)] = Date.now();
    if (target.chars[cid]) {
      target.chars[cid].level = 0;
      target.chars[cid].skillReadyAt = 0;
      target.chars[cid].skillActiveUntil = 0;
      target.chars[cid].bank = 0;
      target.chars[cid].bankAt = Date.now();
    }
  } else if (patch.type === 'remove_boss') {
    const world = [1, 2, 3].includes(Number(patch.world)) ? Number(patch.world) : 1;
    const boss = GAME_DATA.WORLD_BOSSES[world];
    if (boss) {
      if (!s.bosses || typeof s.bosses !== 'object') s.bosses = createBossesDefault();
      const b = s.bosses[world] && typeof s.bosses[world] === 'object' ? s.bosses[world] : createBossesDefault()[world];
      b.defeated = false;
      b.defeatedAt = 0;
      b.nextAttemptAt = 0;
      b.attemptAt = 0;
      b.wins = 0;
      s.bosses[world] = b;
      const target = getWorldObj(s, world);
      const cs = target?.chars?.[boss.id];
      if (cs) {
        cs.level = 0;
        cs.skillReadyAt = 0;
        cs.skillActiveUntil = 0;
        cs.bank = 0;
        cs.bankAt = Date.now();
      }
    }
  } else if (patch.type === 'reset_boss_timer') {
    const world = [1, 2, 3].includes(Number(patch.world)) ? Number(patch.world) : 1;
    if (s.bosses?.[world]) {
      s.bosses[world].nextAttemptAt = 0;
      s.bosses[world].attemptAt = 0;
    }
  } else if (patch.type === 'item') {
    const qty = Math.max(1, Math.floor(Number(patch.amount) || 1));
    if (patch.world === 2) {
      s.world2.inventory[patch.itemId] = (s.world2.inventory[patch.itemId] || 0) + qty;
    } else if (patch.world === 3) {
      s.world3.inventory[patch.itemId] = (s.world3.inventory[patch.itemId] || 0) + qty;
    } else {
      s.inventory[patch.itemId] = (s.inventory[patch.itemId] || 0) + qty;
    }
  } else if (patch.type === 'resource') {
    const qty = Math.max(1, Math.floor(Number(patch.amount) || 1));
    s.resources[patch.itemId] = (s.resources[patch.itemId] || 0) + qty;
  }

  return { state: s, note };
}

function applyAllPatches(rawState, patches) {
  // Deep clone: patches must never mutate the stored game_state while merely
  // previewing it (admin lists, character picker) or they would be applied twice.
  let s = ensureStateSkeleton(JSON.parse(JSON.stringify(rawState || {})));
  const notes = [];
  if (Array.isArray(patches)) {
    for (const p of patches) {
      const res = applyPatchToState(s, p);
      s = res.state;
      if (res.note) notes.push(res.note);
    }
  }
  return { state: s, notes };
}

function extractBalances(gs) {
  const s = ensureStateSkeleton(gs);
  return {
    w1: Math.max(0, Number(s.money) || 0),
    w2: Math.max(0, Number(s.world2?.money) || 0),
    w3: Math.max(0, Number(s.world3?.money) || 0)
  };
}

// =========================================================================
// 3.3. БАНКИ ПЕРСОНАЖЕЙ (СЕРВЕРНЫЙ УЧЁТ, ЗАЩИТА ОТ ДУБЛИРОВАНИЯ)
// =========================================================================
function getWorldObj(s, world) {
  if (world === 1) return s;
  if (world === 2) return s.world2;
  if (world === 3) return s.world3;
  return null;
}

function getWorldMoney(s, world) {
  const w = getWorldObj(s, world);
  return Math.max(0, Number(w?.money) || 0);
}

function getPermanentMultiplier(s, world) {
  const w = getWorldObj(s, world);
  if (!w) return 1;
  let add = Math.max(0, (Number(w.playerLevel) || 1) - 1) * 0.03 + (Number(w.permCaseBonus) || 0);
  if (world === 1) {
    (Array.isArray(s.achievements) ? s.achievements : []).forEach(id => { add += GAME_DATA.ACHIEVEMENT_BONUS[id] || 0; });
    Object.entries(GAME_DATA.WORLD_ITEMS_BONUS[1]).forEach(([id, bonus]) => {
      if ((Number(s.inventory?.[id]) || 0) > 0) add += bonus;
    });
  } else if (world === 2) {
    Object.entries(GAME_DATA.WORLD_ITEMS_BONUS[2]).forEach(([id, bonus]) => {
      if ((Number(w.inventory?.[id]) || 0) > 0) add += bonus;
    });
  } else if (world === 3) {
    Object.entries(GAME_DATA.WORLD_ITEMS_BONUS[3] || {}).forEach(([id, bonus]) => {
      if ((Number(w.inventory?.[id]) || 0) > 0) add += bonus;
    });
  }
  return 1 + add;
}

function getTemporaryMultiplier(s, world, nowMs) {
  const w = getWorldObj(s, world);
  if (!w) return 1;
  let add = 0;
  (GAME_DATA.WORLD_CHARACTERS[world] || []).forEach(c => {
    const cs = w.chars?.[c.id];
    if (cs && (Number(cs.skillActiveUntil) || 0) > nowMs) add += Number(c.skillBonus) || 0;
  });
  const boosts = world === 1 ? (s.activeBoosts || []) : (w.activeBoosts || []);
  NY27.active(boosts,nowMs).forEach(b => {
    if ((Number(b.until) || 0) > nowMs) add += Number(b.bonus) || 0;
  });
  return 1 + add;
}

function getCharRate(c, cs, permMult, tempMult, weeklyMult) {
  const level = Math.floor(Number(cs.level) || 0);
  if (level <= 0) return 0;
  const rarity = Math.min(GAME_DATA.RARITY_MULT.length - 1, Math.max(0, Math.floor(Number(cs.rarity ?? c.rarity) || 0)));
  const legacyMult = Number(cs.rarityMult);
  const rarityMult = Number.isFinite(legacyMult) && legacyMult > 0 ? legacyMult : GAME_DATA.RARITY_MULT[rarity];
  const base = c.baseIncome * Math.pow(c.incomeGrowth, level - 1) * rarityMult * GAME_DATA.CHAR_INCOME_WEIGHT;
  return Math.max(0, base * permMult * tempMult * weeklyMult);
}

function getBankLimit(rate, c) {
  return Math.max(100, rate * (Number(c.bankSeconds) || 600));
}

function accrueWorldBanks(s, world, nowMs, weeklyMult = 1, maxElapsedSec = 60) {
  const w = getWorldObj(s, world);
  if (!w || !w.chars) return 0;
  const perm = getPermanentMultiplier(s, world);
  const temp = getTemporaryMultiplier(s, world, nowMs);
  let changed = 0;
  (GAME_DATA.WORLD_CHARACTERS[world] || []).forEach(c => {
    const cs = w.chars[c.id];
    if (!cs || (Number(cs.level) || 0) <= 0) return;
    if (!Number.isFinite(Number(cs.bank))) cs.bank = 0;
    if (!Number.isFinite(Number(cs.bankAt)) || Number(cs.bankAt) <= 0) cs.bankAt = nowMs;
    const rate = getCharRate(c, cs, perm, temp, weeklyMult) * (world === 3 ? (GAME_DATA.WORLD3_INCOME_MULT || 1) : 1);
    if (rate <= 0) { cs.bankAt = nowMs; return; }
    const limit = getBankLimit(rate, c);
    if (Number(cs.bank) < limit) {
      const elapsed = Math.max(0, Math.min(maxElapsedSec, (nowMs - Number(cs.bankAt)) / 1000));
      cs.bank = Math.min(limit, Number(cs.bank) + rate * elapsed);
      changed++;
    }
    cs.bankAt = nowMs;
  });
  return changed;
}

function accrueAllBanks(s, nowMs, weekly) {
  const w1 = weekly?.active?.[1]?.multiplier || 1;
  const w2 = weekly?.active?.[2]?.multiplier || 1;
  const w3 = weekly?.active?.[3]?.multiplier || 1;
  accrueWorldBanks(s, 1, nowMs, w1, 60);
  if (s.world2Unlocked) accrueWorldBanks(s, 2, nowMs, w2, 60);
  if (s.world3Unlocked) accrueWorldBanks(s, 3, nowMs, w3, 60);
}

// Персонажи не зарабатывают офлайн: при загрузке профиля банки начинают
// копиться заново с текущего момента, уже накопленное сохраняется.
function resetBankClocks(s, nowMs) {
  [1, 2, 3].forEach(world => {
    const w = getWorldObj(s, world);
    if (!w || !w.chars || typeof w.chars !== 'object') return;
    Object.values(w.chars).forEach(cs => {
      if (cs && typeof cs === 'object') cs.bankAt = nowMs;
    });
  });
}

// Переносит серверные банки в присланное клиентом состояние и обнуляет
// попытки клиента «дорисовать» банк. Новые/прокачанные персонажи начинают
// копить с текущего момента, без ретроактивного начисления.
function mergeServerBanks(prevState, newState, nowMs) {
  const worlds = [1];
  if (newState.world2Unlocked) worlds.push(2);
  if (newState.world3Unlocked) worlds.push(3);
  worlds.forEach(world => {
    const pw = getWorldObj(prevState, world);
    const nw = getWorldObj(newState, world);
    if (!nw) return;
    if (!nw.chars || typeof nw.chars !== 'object') nw.chars = {};
    (GAME_DATA.WORLD_CHARACTERS[world] || []).forEach(c => {
      const nc = nw.chars[c.id];
      if (!nc || typeof nc !== 'object') return;
      const pc = pw?.chars?.[c.id];
      const pl = Number(pc?.level) || 0;
      const nl = Number(nc.level) || 0;
      if (nl <= 0) { nc.bank = 0; nc.bankAt = nowMs; return; }
      if (pl <= 0 || !Number.isFinite(Number(pc?.bank))) { nc.bank = 0; nc.bankAt = nowMs; return; }
      const prevBank = Math.max(0, Number(pc.bank) || 0);
      const clientBank = Math.max(0, Number(nc.bank) || 0);
      // Клиент может только уменьшить банк (сбор), но не дорисовать его.
      // Если банк уменьшен — значит, сбор прошёл офлайн; не выдаём его повторно.
      const collectedOffline = nl === pl && clientBank < prevBank;
      nc.bank = Math.min(prevBank, clientBank);
      nc.bankAt = collectedOffline ? nowMs : (nl === pl ? (Number(pc.bankAt) || nowMs) : nowMs);
    });
  });
}

// Старый клиент (или частичное сохранение) не должен откатывать прогресс:
// уровни, открытые миры, побеждённых боссов, скины и достижения только растут.
function hasMeaningfulProgress(s) {
  if (!s || typeof s !== 'object') return false;
  if ((Number(s.money) || 0) > 120) return true;
  if ((Number(s.xp) || 0) > 0 || (Number(s.playerLevel) || 1) > 1) return true;
  if (Object.values(s.chars || {}).some(c => (Number(c && c.level) || 0) > 0)) return true;
  if (Object.values(s.businesses || {}).some(b => (Number(b && b.level) || 0) > 0)) return true;
  if (s.world2Unlocked || s.world3Unlocked) return true;
  if (Array.isArray(s.achievements) && s.achievements.length) return true;
  if (Array.isArray(s.completedQuests) && s.completedQuests.length) return true;
  if (Object.keys(s.inventory || {}).length) return true;
  const w2 = s.world2 || {};
  if ((Number(w2.money) || 0) > 250) return true;
  if (Object.values(w2.chars || {}).some(c => (Number(c && c.level) || 0) > 0)) return true;
  if (Object.values(w2.businesses || {}).some(b => (Number(b && b.level) || 0) > 0)) return true;
  const w3 = s.world3 || {};
  if ((Number(w3.money) || 0) > 1000000000) return true;
  if (Object.values(w3.chars || {}).some(c => (Number(c && c.level) || 0) > 0)) return true;
  if (Object.values(w3.businesses || {}).some(b => (Number(b && b.level) || 0) > 0)) return true;
  if (Object.values(s.bosses || {}).some(b => b && b.defeated)) return true;
  if (s.skins && Array.isArray(s.skins.owned) && s.skins.owned.length) return true;
  return false;
}

function enforceCharTombstones(prevState, newState) {
  if (!newState || typeof newState !== 'object') return;
  const prevT = prevState && typeof prevState.charTombstones === 'object' ? prevState.charTombstones : {};
  const nextT = newState.charTombstones && typeof newState.charTombstones === 'object' ? { ...newState.charTombstones } : {};
  const keys = new Set([...Object.keys(prevT), ...Object.keys(nextT)]);
  const nextPurchases = newState.charPurchases && typeof newState.charPurchases === 'object' ? newState.charPurchases : {};
  keys.forEach(key => {
    const hasNext = Object.prototype.hasOwnProperty.call(nextT, key);
    const nextValue = hasNext ? Number(nextT[key]) : null;
    const prevValue = Number(prevT[key]) || 0;
    const purchasedAt = Number(nextPurchases[key]) || 0;
    if (hasNext && Number.isFinite(nextValue) && nextValue === 0 && purchasedAt > prevValue) {
      nextT[key] = 0;
      return;
    }
    const ts = Math.max(prevValue, Number.isFinite(nextValue) ? nextValue : 0);
    if (!(ts > 0)) return;
    const sep = key.indexOf(':');
    const world = sep >= 0 ? Number(key.slice(0, sep)) : 1;
    const charId = sep >= 0 ? key.slice(sep + 1) : '';
    const target = getWorldObj(newState, world);
    const cs = target?.chars?.[charId];
    if (cs) {
      cs.level = 0;
      cs.skillReadyAt = 0;
      cs.skillActiveUntil = 0;
      cs.bank = 0;
      cs.bankAt = Date.now();
    }
    nextT[key] = ts;
  });
  newState.charTombstones = nextT;
}

// Only new guest imports use this cap. Existing account grants stay on the server.
function validateGuestEvent(state, now) {
  const n = state.ny27;
  if (!n) return;
  if (typeof n !== 'object' || Array.isArray(n) || !n.days || !n.gifts || !Array.isArray(n.eggs)) {
    delete state.ny27;
    return;
  }
  const uniqueIds = (list, count) => [...new Set((Array.isArray(list) ? list : [])
    .filter(id => Number.isInteger(id) && id >= 0 && id < count))];
  const day = NY27.number(now);
  n.eggs = day < 0 ? [] : uniqueIds(n.eggs, NY27.eggs.length);
  n.welcomeClaimed = day >= 0 && n.welcomeClaimed === true;
  let earned = n.eggs.length * 100 + (n.welcomeClaimed ? 50 : 0);
  for (let i = 0; i < 14 && i <= day; i++) {
    earned += uniqueIds(n.days[i]?.tasks, 3).length * 50;
  }
  n.spins = Math.min(Math.floor(earned / 50), Number.isSafeInteger(n.spins) && n.spins > 0 ? n.spins : 0);
  n.flakes = Math.min(earned - 50 * n.spins, Number.isSafeInteger(n.flakes) && n.flakes > 0 ? n.flakes : 0);
}

function mergeProgressFromPrev(prevState, newState, incoming, pending=[]) {
  if (!prevState || !newState) return;
  const prev=NY27.data(prevState), next=NY27.data(newState);
  const day=NY27.number(Date.now());
  if(day>=0&&day<14){
    const a=NY27.shift(prevState,day),b=NY27.shift(newState,day);
    for(const key of ['seconds','skills','banks'])a[key]=Math.max(a[key],Math.min(2000,Number(b[key])||0));
  }
  prev.releaseGuideSeen = prev.releaseGuideSeen === true || next.releaseGuideSeen === true;
  newState.ny27=prev;
  // Incoming already contains the grants. Only restore them when using the stored event ledger.
  if(newState.ny27===prev)for(const patch of pending||[])if(patch.type==='flakes')prev.flakes+=patch.amount;
  if(prevState.daily?.lastClaimDate)newState.daily=prevState.daily;
  if (!hasMeaningfulProgress(newState) && hasMeaningfulProgress(prevState)) {
    newState.money = Math.max(0, Number(prevState.money) || 0);
    if (newState.world2 && prevState.world2) newState.world2.money = Math.max(0, Number(prevState.world2.money) || 0);
    if (newState.world3 && prevState.world3) newState.world3.money = Math.max(0, Number(prevState.world3.money) || 0);
  }
  if (prevState.world2Unlocked) newState.world2Unlocked = true;
  if (prevState.world3Unlocked) newState.world3Unlocked = true;
  // Старый клиент может не знать о побеждённом боссе — не теряем его персонажа.
  [1, 2, 3].forEach(world => {
    if (!prevState.bosses?.[world]?.defeated) return;
    const bossId = GAME_DATA.WORLD_BOSSES[world]?.id;
    const pw = getWorldObj(prevState, world);
    const nw = getWorldObj(newState, world);
    if (bossId && pw?.chars?.[bossId] && nw && (!nw.chars || typeof nw.chars !== 'object')) nw.chars = {};
    if (bossId && pw?.chars?.[bossId] && nw && !nw.chars[bossId]) nw.chars[bossId] = { ...pw.chars[bossId] };
  });
  if (incoming && incoming.money === undefined && Number.isFinite(Number(prevState.money))) {
    newState.money = Number(prevState.money);
  }

  if (incoming && incoming.world2 === undefined && prevState.world2) {
    newState.world2 = prevState.world2;
  } else if (incoming && incoming.world2 && incoming.world2.money === undefined && prevState.world2) {
    newState.world2.money = Number(prevState.world2.money) || 0;
  }
  if (incoming && incoming.world3 === undefined && prevState.world3) {
    newState.world3 = prevState.world3;
  } else if (incoming && incoming.world3 && incoming.world3.money === undefined && prevState.world3) {
    newState.world3.money = Number(prevState.world3.money) || 0;
  }
  if (incoming && incoming.bosses === undefined && prevState.bosses) {
    newState.bosses = prevState.bosses;
  }
  // Таймеры боссов — серверные. Старый клиент не должен вернуть отменённую
  // перезарядку или затереть сброс, сделанный администратором.
  [1, 2, 3].forEach(world => {
    const pb = prevState.bosses?.[world];
    const nb = newState.bosses?.[world];
    if (!pb || !nb) return;
    nb.nextAttemptAt = Number(pb.nextAttemptAt) || 0;
    nb.attemptAt = Number(pb.attemptAt) || 0;
  });
  if (incoming && incoming.skins === undefined && prevState.skins) {
    newState.skins = prevState.skins;
  }

  const mergeCharMap = (prevChars, nextChars) => {
    if (!nextChars || typeof nextChars !== 'object') nextChars = {};
    Object.keys(prevChars || {}).forEach(id => {
      const p = prevChars[id];
      const n = nextChars[id];
      if (!p || typeof p !== 'object') return;
      if (!n || typeof n !== 'object') {
        nextChars[id] = { ...p };
        return;
      }
      n.level = Math.max(Number(n.level) || 0, Number(p.level) || 0);
      if (!Number.isFinite(Number(n.rarity))) n.rarity = p.rarity;
      if (!Number.isFinite(Number(n.bank))) n.bank = Number(p.bank) || 0;
      if (!Number.isFinite(Number(n.bankAt)) || Number(n.bankAt) <= 0) n.bankAt = Number(p.bankAt) || Date.now();
    });
    return nextChars;
  };
  const mergeBizMap = (prevBiz, nextBiz) => {
    if (!nextBiz || typeof nextBiz !== 'object') nextBiz = {};
    Object.keys(prevBiz || {}).forEach(id => {
      const p = prevBiz[id];
      const n = nextBiz[id];
      if (!p || typeof p !== 'object') return;
      if (!n || typeof n !== 'object') {
        nextBiz[id] = { ...p };
        return;
      }
      n.level = Math.max(Number(n.level) || 0, Number(p.level) || 0);
      const upgrades = Array.from(new Set([...(Array.isArray(p.upgrades) ? p.upgrades : []), ...(Array.isArray(n.upgrades) ? n.upgrades : [])]));
      n.upgrades = upgrades;
    });
    return nextBiz;
  };

  newState.chars = mergeCharMap(prevState.chars, newState.chars);
  newState.businesses = mergeBizMap(prevState.businesses, newState.businesses);
  if (prevState.world2) {
    if (!newState.world2 || typeof newState.world2 !== 'object') newState.world2 = {};
    newState.world2.chars = mergeCharMap(prevState.world2.chars, newState.world2.chars);
    newState.world2.businesses = mergeBizMap(prevState.world2.businesses, newState.world2.businesses);
    if (!newState.world2.challenges || typeof newState.world2.challenges !== 'object') {
      newState.world2.challenges = {};
    }
    ['lopata', 'prizrak'].forEach(k => {
      const p = prevState.world2.challenges?.[k];
      if (!p || typeof p !== 'object') return;
      const n = newState.world2.challenges[k];
      if (!n || typeof n !== 'object') {
        newState.world2.challenges[k] = { ...p };
        return;
      }
      n.nextAvailableAt = Math.max(Number(n.nextAvailableAt) || 0, Number(p.nextAvailableAt) || 0);
      n.bestScore = Math.max(Number(n.bestScore) || 0, Number(p.bestScore) || 0);
    });
  }
  if (prevState.world3) {
    if (!newState.world3 || typeof newState.world3 !== 'object') newState.world3 = {};
    newState.world3.chars = mergeCharMap(prevState.world3.chars, newState.world3.chars);
    newState.world3.businesses = mergeBizMap(prevState.world3.businesses, newState.world3.businesses);
    if (!newState.world3.inventory || typeof newState.world3.inventory !== 'object') {
      newState.world3.inventory = { ...(prevState.world3.inventory || {}) };
    }
    newState.world3.permCaseBonus = Math.max(Number(newState.world3.permCaseBonus) || 0, Number(prevState.world3.permCaseBonus) || 0);
    if (!newState.world3.challenges || typeof newState.world3.challenges !== 'object') {
      newState.world3.challenges = {};
    }
    ['w3_ch_kochitos', 'w3_ch_patronus', 'w3_ch_timodzhons', 'w3_ch_balerina', 'w3_ch_panterina'].forEach(k => {
      const p = prevState.world3.challenges?.[k];
      if (!p || typeof p !== 'object') return;
      const n = newState.world3.challenges[k];
      if (!n || typeof n !== 'object') {
        newState.world3.challenges[k] = { ...p };
        return;
      }
      n.nextAvailableAt = Math.max(Number(n.nextAvailableAt) || 0, Number(p.nextAvailableAt) || 0);
      n.bestScore = Math.max(Number(n.bestScore) || 0, Number(p.bestScore) || 0);
      n.wins = Math.max(Number(n.wins) || 0, Number(p.wins) || 0);
      const ph = Array.isArray(p.history) ? p.history : [];
      const nh = Array.isArray(n.history) ? n.history : [];
      const seenHistory = new Set();
      n.history = [...nh, ...ph].filter(h => {
        const key = `${h && h.at}|${h && h.success}|${h && h.score}|${h && h.reward}`;
        if (seenHistory.has(key)) return false;
        seenHistory.add(key);
        return true;
      }).slice(0, 10);
    });
    const prevQuests = Array.isArray(prevState.world3.completedQuests) ? prevState.world3.completedQuests : [];
    const newQuests = Array.isArray(newState.world3.completedQuests) ? newState.world3.completedQuests : [];
    newState.world3.completedQuests = Array.from(new Set([...prevQuests, ...newQuests]));
  }

  if (!newState.bosses || typeof newState.bosses !== 'object') newState.bosses = {};
  [1, 2, 3].forEach(w => {
    const pb = prevState.bosses?.[w];
    if (!pb || typeof pb !== 'object') return;
    const nb = newState.bosses[w];
    if (!nb || typeof nb !== 'object') { newState.bosses[w] = { ...pb }; return; }
    if (pb.defeated) {
      nb.defeated = true;
      nb.defeatedAt = Number(pb.defeatedAt) || Number(nb.defeatedAt) || 0;
      nb.wins = Math.max(Number(pb.wins) || 0, Number(nb.wins) || 0);
    }
  });

  if (!newState.skins || typeof newState.skins !== 'object') newState.skins = {};
  const prevOwned = Array.isArray(prevState.skins?.owned) ? prevState.skins.owned : [];
  const nextOwned = Array.isArray(newState.skins.owned) ? newState.skins.owned : [];
  newState.skins.owned = Array.from(new Set([...prevOwned, ...nextOwned]));
  const incomingSkins = incoming && incoming.skins && typeof incoming.skins === 'object';
  if (!newState.skins.equipped || typeof newState.skins.equipped !== 'object' || !incomingSkins || incoming.skins.equipped === undefined) {
    newState.skins.equipped = { ...(prevState.skins?.equipped || {}) };
  }

  ['achievements', 'completedQuests'].forEach(k => {
    const prev = Array.isArray(prevState[k]) ? prevState[k] : [];
    const next = Array.isArray(newState[k]) ? newState[k] : [];
    newState[k] = Array.from(new Set([...prev, ...next]));
  });
  newState.playerLevel = Math.max(Number(prevState.playerLevel) || 1, Number(newState.playerLevel) || 1);
  if (prevState.world2 && newState.world2) newState.world2.playerLevel = Math.max(Number(prevState.world2.playerLevel) || 1, Number(newState.world2.playerLevel) || 1);
  if (prevState.world3 && newState.world3) newState.world3.playerLevel = Math.max(Number(prevState.world3.playerLevel) || 1, Number(newState.world3.playerLevel) || 1);
  if (prevState.stats && newState.stats) {
    newState.stats.totalEarned = Math.max(Number(prevState.stats.totalEarned) || 0, Number(newState.stats.totalEarned) || 0);
  }
  const prevPurchases = prevState.charPurchases && typeof prevState.charPurchases === 'object' ? prevState.charPurchases : {};
  const nextPurchases = newState.charPurchases && typeof newState.charPurchases === 'object' ? { ...newState.charPurchases } : {};
  new Set([...Object.keys(prevPurchases), ...Object.keys(nextPurchases)]).forEach(key => {
    nextPurchases[key] = Math.max(Number(prevPurchases[key]) || 0, Number(nextPurchases[key]) || 0);
  });
  newState.charPurchases = nextPurchases;
  enforceCharTombstones(prevState, newState);
}

function reapplyRemoveCharPatches(s, patches, nowMs) {
  (patches || []).forEach((p,index) => {
    if (!p) return;
    if (p.type === 'remove_boss') {
      const world = [1, 2, 3].includes(Number(p.world)) ? Number(p.world) : 1;
      const boss = GAME_DATA.WORLD_BOSSES[world];
      if (!boss) return;
      if (s.bosses?.[world]) {
        s.bosses[world].defeated = false;
        s.bosses[world].defeatedAt = 0;
        s.bosses[world].nextAttemptAt = 0;
        s.bosses[world].attemptAt = 0;
        s.bosses[world].wins = 0;
      }
      const target = getWorldObj(s, world);
      const cs = target?.chars?.[boss.id];
      if (cs) {
        cs.level = 0;
        cs.skillReadyAt = 0;
        cs.skillActiveUntil = 0;
        cs.bank = 0;
        cs.bankAt = nowMs;
      }
      return;
    }
    if (p.type === 'reset_boss_timer') {
      const world = [1, 2, 3].includes(Number(p.world)) ? Number(p.world) : 1;
      if (s.bosses?.[world]) {
        s.bosses[world].nextAttemptAt = 0;
        s.bosses[world].attemptAt = 0;
      }
      return;
    }
    if (p.type !== 'remove_char') return;
    if(patches.slice(index+1).some(x=>x.type==='char'&&x.world===p.world&&x.charId===p.charId))return;
    if (!s.charTombstones || typeof s.charTombstones !== 'object') s.charTombstones = {};
    s.charTombstones[charTombstoneKey(p.world, p.charId)] = nowMs;
    const target = p.world === 2 ? s.world2 : p.world === 3 ? s.world3 : s;
    const cs = target?.chars?.[p.charId];
    if (cs) {
      cs.level = 0;
      cs.skillReadyAt = 0;
      cs.skillActiveUntil = 0;
      cs.bank = 0;
      cs.bankAt = nowMs;
    }
  });
}

function collectBanks(s, world, charId, nowMs, weeklyMult = 1) {
  const w = getWorldObj(s, world);
  if (!w) return { collected: 0, count: 0 };
  accrueWorldBanks(s, world, nowMs, weeklyMult, 60);
  const ids = charId
    ? [charId]
    : (GAME_DATA.WORLD_CHARACTERS[world] || []).map(c => c.id);
  let collected = 0;
  let count = 0;
  ids.forEach(id => {
    const cs = w.chars?.[id];
    if (!cs || (Number(cs.level) || 0) <= 0) return;
    const amt = Math.floor(Math.max(0, Number(cs.bank) || 0));
    if (amt > 0) {
      w.money = Math.max(0, Number(w.money) || 0) + amt;
      cs.bank = Math.max(0, Number(cs.bank) - amt);
      collected += amt;
      count++;
    } else {
      cs.bank = Math.max(0, Number(cs.bank) || 0);
    }
    cs.bankAt = nowMs;
  });
  if (collected > 0) {
    if (!w.stats || typeof w.stats !== 'object') w.stats = {};
    w.stats.totalEarned = (Number(w.stats.totalEarned) || 0) + collected;
  }
  return { collected, count };
}

function allNormalCharsOwned(s, world) {
  const w = getWorldObj(s, world);
  if (!w) return false;
  const list = (GAME_DATA.WORLD_CHARACTERS[world] || []).filter(c => !c.isBoss&&!c.event);
  return list.length > 0 && list.every(c => (Number(w.chars?.[c.id]?.level) || 0) > 0);
}

function getBossCharData(world) {
  return (GAME_DATA.WORLD_CHARACTERS[world] || []).find(c => c.isBoss) || null;
}

function addBossChar(s, world, nowMs) {
  const boss = GAME_DATA.WORLD_BOSSES[world];
  const charData = getBossCharData(world);
  const w = getWorldObj(s, world);
  if (!boss || !charData || !w) return null;
  if (!w.chars || typeof w.chars !== 'object') w.chars = {};
  const cs = w.chars[boss.id] && typeof w.chars[boss.id] === 'object' ? w.chars[boss.id] : {};
  cs.level = 1;
  cs.rarity = charData.rarity;
  cs.skillReadyAt = 0;
  cs.skillActiveUntil = 0;
  cs.bank = 0;
  cs.bankAt = nowMs;
  w.chars[boss.id] = cs;
  return cs;
}

// =========================================================================
// 3.4. ПАСХАЛКИ: КИЕВСКОЕ ВРЕМЯ, НАГРАДЫ И КОЛЛЕКЦИЯ
// =========================================================================
function pad2(n) {
  return String(n).padStart(2, '0');
}

// Возвращает текущие часы/минуты/секунды именно в Europe/Kyiv (с учётом DST).
// Никаких ручных смещений UTC+2/UTC+3 — только системная база часовых поясов.
function getKyivTimeParts(dateObj = new Date()) {
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: KYIV_TZ,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  });
  const parts = {};
  for (const p of fmt.formatToParts(dateObj)) {
    if (p.type !== 'literal') parts[p.type] = p.value;
  }
  const hh = Number(parts.hour) % 24;
  const mm = Number(parts.minute);
  const ss = Number(parts.second);
  return {
    hh, mm, ss,
    hhStr: pad2(hh), mmStr: pad2(mm), ssStr: pad2(ss),
    dateKey: `${parts.year}-${parts.month}-${parts.day}`
  };
}

// Определяет, какая часовая пасхалка соответствует переданному времени.
// Полночь проверяется первой, чтобы 00:00:00 не считалось обычным «Совпадением».
function getKyivClockEggKey(parts) {
  if (parts.hh === 0 && parts.mm === 0 && parts.ss === 0) return 'clock_midnight';
  if (parts.hh === 11 && parts.mm === 22 && parts.ss === 33) return 'clock_sequence';
  if (parts.hh === 12 && parts.mm === 34 && parts.ss === 56) return 'clock_perfect';
  if (parts.hh === parts.mm && parts.mm === parts.ss) return 'clock_match';
  return null;
}

// Клик по часам и запрос до сервера не обязаны укладываться в одну секунду.
// Даём небольшое окно, но ключ occurrence считаем по реальной совпавшей секунде,
// чтобы повторный клик в том же окне не выдал награду ещё раз.
const CLOCK_EGG_GRACE_SEC = 3;
function findKyivClockEggMatch(requestedKey, nowMs) {
  for (let offset = 0; offset <= CLOCK_EGG_GRACE_SEC; offset++) {
    const parts = getKyivTimeParts(new Date(nowMs - offset * 1000));
    if (getKyivClockEggKey(parts) === requestedKey) return parts;
  }
  return null;
}

// Ключ конкретного срабатывания: 'once' — раз на аккаунт, 'month:YYYY-MM' — раз в месяц,
// 'at:<дата и время>' — каждое новое совпадение. Уникальный индекс в БД не даёт
// повторному запросу выдать награду или бонус ещё раз.
function getEggOccurrenceKey(cfg, kyiv) {
  if (cfg.limit === 'monthly') return `month:${kyiv.dateKey.slice(0, 7)}`;
  if (cfg.limit === 'repeat') return `at:${kyiv.dateKey}T${kyiv.hhStr}:${kyiv.mmStr}:${kyiv.ssStr}`;
  return 'once';
}

// Начисляет награду пасхалки в мир, где она найдена. Процент берётся от текущего
// баланса этого мира непосредственно перед начислением, результат округляется вниз.
function applyEasterEggReward(rawState, cfg, nowMs = Date.now()) {
  const s = ensureStateSkeleton(rawState);
  const world = (Number(s.activeWorld) === 3 && s.world3Unlocked) ? 3
    : (Number(s.activeWorld) === 2 && s.world2Unlocked) ? 2 : 1;
  const target = world === 3 ? s.world3 : world === 2 ? s.world2 : s;
  const balanceBefore = Math.max(0, Number(target.money) || 0);
  const percent = Math.max(0, Number(cfg.percent) || 0);
  const amount = Math.floor(balanceBefore * percent / 100);

  target.money = balanceBefore + amount;
  if (!target.stats || typeof target.stats !== 'object') target.stats = { totalEarned: 0, casesOpened: 0 };
  target.stats.totalEarned = (Number(target.stats.totalEarned) || 0) + amount;

  if (!Array.isArray(target.activeBoosts)) target.activeBoosts = [];
  target.activeBoosts = target.activeBoosts.filter(b => b && Number(b.until) > nowMs);
  if (cfg.boost) {
    target.activeBoosts.push({ id: `egg_${cfg.key}`, name: cfg.name, bonus: cfg.boost.bonus, until: nowMs + cfg.boost.durationSec * 1000 });
  }

  return { state: s, world, amount, balanceBefore, percent };
}

function mapEggRow(row) {
  const cfg = EASTER_EGGS[row.egg_key] || {};
  return {
    key: row.egg_key,
    name: cfg.name || row.egg_key,
    rarity: row.rarity || cfg.rarity || 'common',
    rewardWorld: Number(row.reward_world) || 1,
    rewardAmount: Number(row.reward_amount) || 0,
    rewardPercent: Number(row.percent) || 0,
    balanceBefore: Number(row.balance_before) || 0,
    occurrenceKey: row.occurrence_key || 'once',
    foundAt: row.found_at instanceof Date ? row.found_at.toISOString() : row.found_at
  };
}

async function listUserEasterEggs(userId) {
  if (usePostgres) {
    const r = await pool.query(
      'SELECT egg_key, rarity, reward_world, reward_amount, balance_before, percent, occurrence_key, found_at FROM easter_eggs WHERE user_id = $1 ORDER BY found_at ASC',
      [userId]
    );
    return r.rows.map(mapEggRow);
  }
  return localDb.easter_eggs
    .filter(e => e.user_id === userId)
    .sort((a, b) => new Date(a.found_at) - new Date(b.found_at))
    .map(mapEggRow);
}

function sanitizeUserPublic(u) {
  const gs = ensureStateSkeleton(u.game_state);
  return {
    id: u.id,
    nickname: u.nickname,
    avatar: u.avatar || null,
    role: u.role || 'user',
    isAdmin: u.role === 'admin',
    isModerator: u.role === 'moderator',
    w1Balance: Math.max(0, Number(u.w1_balance ?? gs.money) || 0),
    w2Balance: Math.max(0, Number(u.w2_balance ?? gs.world2?.money) || 0),
    w3Balance: Math.max(0, Number(u.w3_balance ?? gs.world3?.money) || 0),
    createdAt: u.created_at
  };
}

// =========================================================================
// 3.5. ЕДИНОЕ СЕРВЕРНОЕ РАСПИСАНИЕ НЕДЕЛЬ И ЕЖЕНЕДЕЛЬНЫЕ НАГРАДЫ ТОП-3
// =========================================================================
function formatUtcDateKey(dateObj) {
  const y = dateObj.getUTCFullYear();
  const m = String(dateObj.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getServerWeekInfo(nowDate = new Date()) {
  const utcDay = nowDate.getUTCDay(); // 0=Sun, 1=Mon, ...
  const daysSinceMonday = (utcDay + 6) % 7;
  const currentMonday = new Date(Date.UTC(
    nowDate.getUTCFullYear(),
    nowDate.getUTCMonth(),
    nowDate.getUTCDate() - daysSinceMonday,
    0, 0, 0, 0
  ));
  const nextMonday = new Date(currentMonday.getTime() + 7 * 24 * 3600 * 1000);
  const prevMonday = new Date(currentMonday.getTime() - 7 * 24 * 3600 * 1000);
  return {
    serverNow: nowDate.getTime(),
    currentWeekKey: formatUtcDateKey(currentMonday),
    previousWeekKey: formatUtcDateKey(prevMonday),
    nextResetAt: nextMonday.toISOString(),
    weekEndsInSec: Math.max(0, Math.floor((nextMonday.getTime() - nowDate.getTime()) / 1000))
  };
}

// Автоматическое подведение итогов завершившейся недели (раздельно для Миров 1, 2 и 3)
// Правило разрешения ничьей: больший баланс -> более ранняя дата регистрации -> меньший ID
let finalizedWeek = null;
let finalizingWeek = null;
async function ensureWeeklyRewardsFinalized() {
  const { previousWeekKey } = getServerWeekInfo();
  if (previousWeekKey === finalizedWeek) return;
  if (finalizingWeek) {
    await finalizingWeek;
    if (previousWeekKey === finalizedWeek) return;
  }
  const work = finalizeWeek(previousWeekKey);
  finalizingWeek = work;
  try {
    if (await work) finalizedWeek = previousWeekKey;
  } finally {
    if (finalizingWeek === work) finalizingWeek = null;
  }
}

async function finalizeWeek(previousWeekKey) {
  let complete = true;

  for (const world of [1, 2, 3]) {
    if (usePostgres) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const snap = await client.query(
          'SELECT 1 FROM weekly_snapshots WHERE week_key = $1 AND world = $2 FOR UPDATE',
          [previousWeekKey, world]
        );
        if (snap.rows.length > 0) {
          await client.query('COMMIT');
          continue;
        }
        const col = world === 2 ? 'w2_balance' : world === 3 ? 'w3_balance' : 'w1_balance';
        const top = await client.query(
          `SELECT id FROM users
           WHERE ${col} > 0
           ORDER BY ${col} DESC, created_at ASC, id ASC
           LIMIT 3`
        );
        for (let i = 0; i < top.rows.length; i++) {
          const rank = i + 1;
          const mult = WEEKLY_MULTIPLIERS[rank];
          await client.query(
            `INSERT INTO weekly_rewards (week_key, world, user_id, rank, multiplier)
             VALUES ($1, $2, $3, $4, $5)
             ON CONFLICT (week_key, world, user_id) DO NOTHING`,
            [previousWeekKey, world, top.rows[i].id, rank, mult]
          );
        }
        await client.query(
          'INSERT INTO weekly_snapshots (week_key, world) VALUES ($1, $2) ON CONFLICT DO NOTHING',
          [previousWeekKey, world]
        );
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK');
        complete = false;
        console.error(`Weekly finalize error (W${world}):`, err);
      } finally {
        client.release();
      }
    } else {
      const exists = localDb.weekly_snapshots.some(s => s.week_key === previousWeekKey && s.world === world);
      if (exists) continue;
      const getBalance = u => Number(world === 2 ? u.w2_balance : world === 3 ? u.w3_balance : u.w1_balance) || 0;
      const top = [...localDb.users]
        .filter(u => getBalance(u) > 0)
        .sort((a, b) => {
          const balDiff = getBalance(b) - getBalance(a);
          if (balDiff !== 0) return balDiff;
          const timeDiff = new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
          if (timeDiff !== 0) return timeDiff;
          return a.id - b.id;
        })
        .slice(0, 3);
      top.forEach((u, idx) => {
        const rank = idx + 1;
        localDb.weekly_rewards.push({
          id: localDb.nextId++,
          week_key: previousWeekKey,
          world,
          user_id: u.id,
          rank,
          multiplier: WEEKLY_MULTIPLIERS[rank],
          awarded_at: null,
          expires_at: null,
          created_at: new Date().toISOString()
        });
      });
      localDb.weekly_snapshots.push({ week_key: previousWeekKey, world, finalized_at: new Date().toISOString() });
      saveLocalDb();
    }
  }
  return complete;
}

// Активация (один раз!) и получение активных еженедельных наград игрока по серверному времени
async function getAndActivateUserWeeklyRewards(userId) {
  await ensureWeeklyRewardsFinalized();
  const nowMs = Date.now();
  const active = { 1: null, 2: null, 3: null };
  const newlyActivated = [];

  if (usePostgres) {
    // Most players have no weekly bonus. No transaction or row locks are needed for them.
    const rewards = await pool.query(
      'SELECT 1 FROM weekly_rewards WHERE user_id = $1 AND (expires_at IS NULL OR expires_at > NOW()) LIMIT 1',
      [userId]
    );
    if (!rewards.rows.length) return { active, newlyActivated, serverNow: nowMs };
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      // Активируем ещё не полученные награды (24 часа с момента первого получения)
      const pending = await client.query(
        `SELECT * FROM weekly_rewards
         WHERE user_id = $1 AND expires_at IS NULL
         ORDER BY created_at DESC
         FOR UPDATE`,
        [userId]
      );
      for (const row of pending.rows) {
        const awardedAt = new Date(nowMs);
        const expiresAt = new Date(nowMs + WEEKLY_DURATION_MS);
        await client.query(
          'UPDATE weekly_rewards SET awarded_at = $1, expires_at = $2 WHERE id = $3',
          [awardedAt, expiresAt, row.id]
        );
        newlyActivated.push({
          world: row.world,
          rank: row.rank,
          multiplier: Number(row.multiplier),
          weekKey: row.week_key
        });
      }

      const activeRes = await client.query(
        `SELECT * FROM weekly_rewards
         WHERE user_id = $1 AND expires_at > NOW()
         ORDER BY multiplier DESC, expires_at DESC`,
        [userId]
      );
      for (const row of activeRes.rows) {
        if (!active[row.world]) {
          const expMs = new Date(row.expires_at).getTime();
          active[row.world] = {
            weekKey: row.week_key,
            world: row.world,
            rank: row.rank,
            multiplier: Number(row.multiplier),
            awardedAt: row.awarded_at,
            expiresAt: row.expires_at,
            expiresAtMs: expMs,
            remainingSec: Math.max(0, Math.floor((expMs - nowMs) / 1000))
          };
        }
      }
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      console.error('Weekly reward activation error:', err);
    } finally {
      client.release();
    }
  } else {
    let changed = false;
    for (const r of localDb.weekly_rewards) {
      if (r.user_id === userId && !r.expires_at) {
        r.awarded_at = new Date(nowMs).toISOString();
        r.expires_at = new Date(nowMs + WEEKLY_DURATION_MS).toISOString();
        changed = true;
        newlyActivated.push({ world: r.world, rank: r.rank, multiplier: Number(r.multiplier), weekKey: r.week_key });
      }
    }
    if (changed) saveLocalDb();

    for (const world of [1, 2, 3]) {
      const match = localDb.weekly_rewards
        .filter(r => r.user_id === userId && r.world === world && r.expires_at && new Date(r.expires_at).getTime() > nowMs)
        .sort((a, b) => Number(b.multiplier) - Number(a.multiplier))[0];
      if (match) {
        const expMs = new Date(match.expires_at).getTime();
        active[world] = {
          weekKey: match.week_key,
          world: match.world,
          rank: match.rank,
          multiplier: Number(match.multiplier),
          awardedAt: match.awarded_at,
          expiresAt: match.expires_at,
          expiresAtMs: expMs,
          remainingSec: Math.max(0, Math.floor((expMs - nowMs) / 1000))
        };
      }
    }
  }

  return { active, newlyActivated, serverNow: nowMs };
}

function validateNickname(nick) {
  if (typeof nick !== 'string') return 'Укажите никнейм.';
  const trimmed = nick.trim();
  if (trimmed.length < 3 || trimmed.length > 20) return 'Никнейм должен быть от 3 до 20 символов.';
  if (!/^[a-zA-Zа-яА-ЯёЁ0-9_-]+$/.test(trimmed)) return 'Никнейм может содержать только буквы, цифры, _ и -.';
  return null;
}

// =========================================================================
// 4. MIDDLEWARE АВТОРИЗАЦИИ И АДМИНА
// =========================================================================
function getTokenFromReq(req) {
  const auth = req.headers.authorization || '';
  if (auth.startsWith('Bearer ')) return auth.slice(7).trim();
  return null;
}

async function getUserByToken(token) {
  if (!token) return null;
  const tokenHash = hashToken(token);
  const now = new Date();

  if (usePostgres) {
    const res = await pool.query(
      `SELECT u.* FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = $1 AND s.expires_at > NOW()`,
      [tokenHash]
    );
    return res.rows[0] || null;
  } else {
    const sess = localDb.sessions.find(s => s.token_hash === tokenHash && new Date(s.expires_at) > now);
    if (!sess) return null;
    return localDb.users.find(u => u.id === sess.user_id) || null;
  }
}

async function requireAuth(req, res, next) {
  try {
    const token = getTokenFromReq(req);
    const user = await getUserByToken(token);
    if (!user) return res.status(401).json({ error: 'Требуется авторизация.' });
    req.user = user;
    req.token = token;
    next();
  } catch (e) {
    res.status(500).json({ error: 'Ошибка проверки сессии.' });
  }
}

function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Доступ запрещён. Только для администратора.' });
  }
  next();
}

function requireStaff(req, res, next) {
  if (!req.user || (req.user.role !== 'admin' && req.user.role !== 'moderator')) {
    return res.status(403).json({ error: 'Доступ запрещён. Только для администратора или модератора.' });
  }
  next();
}

async function createSession(userId) {
  const token = generateSessionToken();
  const tokenHash = hashToken(token);
  const expiresAt = new Date(Date.now() + 30 * 24 * 3600 * 1000);
  if (usePostgres) {
    await pool.query(
      'INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)',
      [tokenHash, userId, expiresAt]
    );
  } else {
    localDb.sessions.push({
      token_hash: tokenHash,
      user_id: userId,
      created_at: new Date().toISOString(),
      expires_at: expiresAt.toISOString()
    });
    saveLocalDb();
  }
  return token;
}

async function addAdminLog(adminNick, targetNick, action, details) {
  if (usePostgres) {
    await pool.query(
      'INSERT INTO admin_logs (admin_nickname, target_nickname, action, details) VALUES ($1, $2, $3, $4)',
      [adminNick, targetNick || null, action, details]
    );
  } else {
    localDb.admin_logs.unshift({
      id: localDb.nextId++,
      admin_nickname: adminNick,
      target_nickname: targetNick || null,
      action,
      details,
      created_at: new Date().toISOString()
    });
    if (localDb.admin_logs.length > 200) localDb.admin_logs.pop();
    saveLocalDb();
  }
}

// =========================================================================
// 5. РОУТЫ РЕГИСТРАЦИИ, АВТОРИЗАЦИИ И ПРОФИЛЯ
// =========================================================================
app.post('/api/auth/register', async (req, res) => {
  try {
    const ip = req.ip || 'unknown';
    const rl = checkRateLimit(`reg:${ip}`, 10, 15 * 60 * 1000);
    if (!rl.allowed) return res.status(429).json({ error: `Слишком много попыток. Подождите ${rl.minsLeft} мин.` });

    const { nickname, password, initialState } = req.body || {};
    const nickErr = validateNickname(nickname);
    if (nickErr) return res.status(400).json({ error: nickErr });
    if (typeof password !== 'string' || password.length < 6 || password.length > 64) {
      return res.status(400).json({ error: 'Пароль должен быть от 6 до 64 символов.' });
    }

    const cleanNick = nickname.trim();
    const lower = cleanNick.toLowerCase();
    const pwHash = hashPassword(password);
    const safeState = ensureStateSkeleton(initialState);
    validateGuestEvent(safeState, Date.now());
    resetBankClocks(safeState, Date.now());
    const bal = extractBalances(safeState);

    let user;
    if (usePostgres) {
      const exists = await pool.query('SELECT id FROM users WHERE nickname_lower = $1', [lower]);
      if (exists.rows.length > 0) return res.status(409).json({ error: 'Этот никнейм уже занят.' });
      const ins = await pool.query(
        `INSERT INTO users (nickname, nickname_lower, password_hash, role, game_state, w1_balance, w2_balance, w3_balance)
         VALUES ($1, $2, $3, 'user', $4::jsonb, $5, $6, $7) RETURNING *`,
        [cleanNick, lower, pwHash, JSON.stringify(safeState), bal.w1, bal.w2, bal.w3]
      );
      user = ins.rows[0];
    } else {
      if (localDb.users.some(u => u.nickname_lower === lower)) {
        return res.status(409).json({ error: 'Этот никнейм уже занят.' });
      }
      user = {
        id: localDb.nextId++,
        nickname: cleanNick,
        nickname_lower: lower,
        password_hash: pwHash,
        role: 'user',
        avatar: null,
        game_state: safeState,
        pending_patches: [],
        w1_balance: bal.w1,
        w2_balance: bal.w2,
        w3_balance: bal.w3,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      };
      localDb.users.push(user);
      saveLocalDb();
    }

    const token = await createSession(user.id);
    res.json({ token, user: sanitizeUserPublic(user), gameState: user.game_state, easterEggs: [] });
  } catch (e) {
    console.error('Register error:', e);
    res.status(500).json({ error: 'Ошибка регистрации.' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const ip = req.ip || 'unknown';
    const { nickname, password } = req.body || {};
    const lower = typeof nickname === 'string' ? nickname.trim().toLowerCase() : '';
    const rl = checkRateLimit(`login:${ip}:${lower}`, 8, 10 * 60 * 1000);
    if (!rl.allowed) return res.status(429).json({ error: `Слишком много неудачных попыток. Попробуйте через ${rl.minsLeft} мин.` });

    if (!lower || typeof password !== 'string') {
      return res.status(400).json({ error: 'Введите никнейм и пароль.' });
    }

    let user;
    if (usePostgres) {
      const r = await pool.query('SELECT * FROM users WHERE nickname_lower = $1', [lower]);
      user = r.rows[0];
    } else {
      user = localDb.users.find(u => u.nickname_lower === lower);
    }

    if (!user || !verifyPassword(password, user.password_hash)) {
      return res.status(401).json({ error: 'Неверный никнейм или пароль.' });
    }

    resetRateLimit(`login:${ip}:${lower}`);

    // Применяем отложенные патчи (если админ выдавал награды пока игрок был офлайн)
    const { state: patchedState, notes } = applyAllPatches(user.game_state, user.pending_patches);
    resetBankClocks(patchedState, Date.now());
    const bal = extractBalances(patchedState);
    if (usePostgres) {
      await pool.query(
        `UPDATE users SET game_state = $1::jsonb, pending_patches = '[]'::jsonb, w1_balance = $2, w2_balance = $3, w3_balance = $4, updated_at = NOW() WHERE id = $5`,
        [JSON.stringify(patchedState), bal.w1, bal.w2, bal.w3, user.id]
      );
    } else {
      user.game_state = patchedState;
      user.pending_patches = [];
      user.w1_balance = bal.w1;
      user.w2_balance = bal.w2;
      user.w3_balance = bal.w3;
      saveLocalDb();
    }
    user.game_state = patchedState;
    user.w1_balance = bal.w1;
    user.w2_balance = bal.w2;
    user.w3_balance = bal.w3;

    const token = await createSession(user.id);
    const weekly = await getAndActivateUserWeeklyRewards(user.id);
    const allNotes = [...notes];
    weekly.newlyActivated.forEach(w => {
      allNotes.push(`🏆 Недельная награда (Мир ${w.world}): ${w.rank} место — множитель ×${w.multiplier} на 24 часа!`);
    });
    res.json({
      token,
      user: sanitizeUserPublic(user),
      gameState: user.game_state,
      notifications: allNotes,
      weeklyRewards: weekly.active,
      serverNow: weekly.serverNow,
      easterEggs: await listUserEasterEggs(user.id)
    });
  } catch (e) {
    console.error('Login error:', e);
    res.status(500).json({ error: 'Ошибка входа.' });
  }
});

app.post('/api/auth/logout', requireAuth, async (req, res) => {
  try {
    const tokenHash = hashToken(req.token);
    if (usePostgres) {
      await pool.query('DELETE FROM sessions WHERE token_hash = $1', [tokenHash]);
    } else {
      localDb.sessions = localDb.sessions.filter(s => s.token_hash !== tokenHash);
      saveLocalDb();
    }
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: 'Ошибка выхода.' });
  }
});

app.get('/api/auth/me', requireAuth, async (req, res) => {
  try {
    const user = req.user;
    const { state: patchedState, notes } = applyAllPatches(user.game_state, user.pending_patches);
    resetBankClocks(patchedState, Date.now());
    const bal = extractBalances(patchedState);
    if (usePostgres) {
      await pool.query(
        `UPDATE users SET game_state = $1::jsonb, pending_patches = '[]'::jsonb, w1_balance = $2, w2_balance = $3, w3_balance = $4, updated_at = NOW() WHERE id = $5`,
        [JSON.stringify(patchedState), bal.w1, bal.w2, bal.w3, user.id]
      );
    } else {
      user.game_state = patchedState;
      user.pending_patches = [];
      user.w1_balance = bal.w1;
      user.w2_balance = bal.w2;
      user.w3_balance = bal.w3;
      saveLocalDb();
    }
    const weekly = await getAndActivateUserWeeklyRewards(user.id);
    const allNotes = [...notes];
    weekly.newlyActivated.forEach(w => {
      allNotes.push(`🏆 Недельная награда (Мир ${w.world}): ${w.rank} место — множитель ×${w.multiplier} на 24 часа!`);
    });
    res.json({
      user: sanitizeUserPublic({ ...user, w1_balance: bal.w1, w2_balance: bal.w2, w3_balance: bal.w3 }),
      gameState: patchedState,
      notifications: allNotes,
      weeklyRewards: weekly.active,
      serverNow: weekly.serverNow,
      easterEggs: await listUserEasterEggs(user.id)
    });
  } catch (e) {
    res.status(500).json({ error: 'Ошибка загрузки профиля.' });
  }
});

// Синхронизация игрового прогресса с сервером (с сохранением админских патчей)
app.post('/api/game/sync', requireAuth, async (req, res) => {
  try {
    const incoming = req.body?.gameState;
    if (!incoming || typeof incoming !== 'object') {
      return res.status(400).json({ error: 'Некорректные данные сохранения.' });
    }

    const weekly = await getAndActivateUserWeeklyRewards(req.user.id);
    const nowMs = Date.now();
    let collection, eventResult, eventError;
    const action = req.body.eventAction;
    const clientSpins = incoming.ny27?.spins || 0;
    if (action && req.body.collect) throw httpError(400, 'Выбери одно действие.');
    const settleBanks = (state) => {
      accrueAllBanks(state, nowMs, weekly);
      if (action) {
        // Apply against the merged server ledger while the account row is locked.
        if (state.ny27?.spins > clientSpins || notes.length) {
          eventError = 'Прогресс обновлён. Повтори действие.';
          return;
        }
        try {
          eventResult = applyWinterAction(state, action, nowMs);
        } catch (err) {
          if (err.status !== 400) throw err;
          eventError = err.message;
        }
        return;
      }
      const request = req.body.collect;
      if (!request) return;
      const world = requireWorld(request.world);
      const charId = request.charId ?? null;
      if (world !== 1 && !state['world'+world+'Unlocked']) throw httpError(403, 'Мир закрыт.');
      if (charId !== null && !GAME_DATA.WORLD_CHARACTERS[world].some(c => c.id === charId)) {
        throw httpError(400, 'Неизвестный персонаж.');
      }
      collection = collectBanks(state, world, charId, nowMs, worldWeeklyMult(weekly,world));
    };
    let finalState = incoming;
    let notes = [];
    if (usePostgres) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const row = await client.query('SELECT game_state, pending_patches FROM users WHERE id = $1 FOR UPDATE', [req.user.id]);
        const patches = row.rows[0]?.pending_patches || [];
        const prevState = ensureStateSkeleton(row.rows[0]?.game_state || {});
        const applied = applyAllPatches(incoming, patches);
        finalState = applied.state;
        notes = applied.notes;
        const hasReset = patches.some(p => p && p.type === 'reset_all');
        if (!hasReset) mergeProgressFromPrev(prevState, finalState, incoming, patches);
        reapplyRemoveCharPatches(finalState, patches, nowMs);
        mergeServerBanks(prevState, finalState, nowMs);
        settleBanks(finalState);
        const bal = extractBalances(finalState);
        await client.query(
          `UPDATE users SET game_state = $1::jsonb, pending_patches = '[]'::jsonb, w1_balance = $2, w2_balance = $3, w3_balance = $4, updated_at = NOW() WHERE id = $5`,
          [JSON.stringify(finalState), bal.w1, bal.w2, bal.w3, req.user.id]
        );
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    } else {
      const u = localDb.users.find(x => x.id === req.user.id);
      const prevState = ensureStateSkeleton(u.game_state || {});
      const applied = applyAllPatches(incoming, u.pending_patches);
      finalState = applied.state;
      notes = applied.notes;
      const hasReset = (u.pending_patches || []).some(p => p && p.type === 'reset_all');
      if (!hasReset) mergeProgressFromPrev(prevState, finalState, incoming, u.pending_patches);
      reapplyRemoveCharPatches(finalState, u.pending_patches, nowMs);
      mergeServerBanks(prevState, finalState, nowMs);
      settleBanks(finalState);
      const bal = extractBalances(finalState);
      u.game_state = finalState;
      u.pending_patches = [];
      u.w1_balance = bal.w1;
      u.w2_balance = bal.w2;
      u.w3_balance = bal.w3;
      u.updated_at = new Date().toISOString();
      saveLocalDb();
    }

    const allNotes = [...notes];
    weekly.newlyActivated.forEach(w => {
      allNotes.push(`🏆 Недельная награда (Мир ${w.world}): ${w.rank} место — множитель ×${w.multiplier} на 24 часа!`);
    });
    res.json({
      ok: true,
      patched: notes.length > 0,
      collection, eventResult, eventError,
      gameState: finalState,
      notifications: allNotes,
      weeklyRewards: weekly.active,
      serverNow: weekly.serverNow
    });
  } catch (e) {
    console.error('Sync error:', e);
    res.status(e.status || 500).json({error:e.status?e.message:'Ошибка синхронизации.'});
  }
});

// =========================================================================
// 3.5. БАНКИ, БОССЫ, ОТКРЫТИЕ МИРОВ И СКИНЫ (СЕРВЕРНЫЕ ОПЕРАЦИИ)
// =========================================================================
function httpError(status, message) {
  const e = new Error(message);
  e.status = status;
  return e;
}

async function mutateUserGameState(userId, mutator) {
  const weekly = await getAndActivateUserWeeklyRewards(userId);
  const nowMs = Date.now();
  const ctx = { weekly, nowMs };
  if (usePostgres) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const row = await client.query('SELECT game_state, pending_patches FROM users WHERE id = $1 FOR UPDATE', [userId]);
      if (!row.rows.length) throw httpError(404, 'Пользователь не найден.');
      const applied = applyAllPatches(row.rows[0].game_state || {}, row.rows[0].pending_patches || []);
      const state = applied.state;
      const result = await mutator(state, ctx);
      const bal = extractBalances(state);
      await client.query(
        `UPDATE users SET game_state = $1::jsonb, pending_patches = '[]'::jsonb, w1_balance = $2, w2_balance = $3, w3_balance = $4, updated_at = NOW() WHERE id = $5`,
        [JSON.stringify(state), bal.w1, bal.w2, bal.w3, userId]
      );
      await client.query('COMMIT');
      return { state, result, notes: applied.notes, weekly };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }
  const u = localDb.users.find(x => x.id === userId);
  if (!u) throw httpError(404, 'Пользователь не найден.');
  const applied = applyAllPatches(u.game_state || {}, u.pending_patches || []);
  const state = applied.state;
  const result = await mutator(state, ctx);
  const bal = extractBalances(state);
  u.game_state = state;
  u.pending_patches = [];
  u.w1_balance = bal.w1;
  u.w2_balance = bal.w2;
  u.w3_balance = bal.w3;
  u.updated_at = new Date().toISOString();
  saveLocalDb();
  return { state, result, notes: applied.notes, weekly };
}

function worldWeeklyMult(weekly, world) {
  return Number(weekly?.active?.[world]?.multiplier) || 1;
}

function requireWorld(world) {
  if (![1, 2, 3].includes(world)) throw httpError(400, 'Неизвестный мир.');
  return world;
}

function applyWinterAction(state, action, nowMs) {
  const world = requireWorld(Number(action.world));
  let result;
  try {
    result = NY27.apply(state, {...action,world}, nowMs, ()=>crypto.randomInt(1000000)/1000000);
  } catch (err) { throw httpError(400,err.message); }
  if (result.xp) applyXpServer(getWorldObj(state,world),result.xp,world);
  return result;
}

// Keep the previous endpoint for clients with cached scripts.
app.post('/api/ny27',requireAuth,async(req,res)=>{
  try{
    const {state,result}=await mutateUserGameState(req.user.id,(s,ctx)=>applyWinterAction(s,req.body||{},ctx.nowMs));
    res.json({gameState:state,result,serverNow:Date.now()});
  }catch(e){res.status(400).json({error:e.message})}
});
app.post('/api/banks/collect', requireAuth, async (req, res) => {
  try {
    const world = requireWorld(Number(req.body?.world) || 1);
    const charId = req.body?.charId ? String(req.body.charId) : null;
    const { state, result, notes } = await mutateUserGameState(req.user.id, async (s, ctx) => {
      if (world === 2 && !s.world2Unlocked) throw httpError(403, 'Мир 2 ещё не открыт.');
      if (world === 3 && !s.world3Unlocked) throw httpError(403, 'Мир 3 ещё не открыт.');
      if (charId && !(GAME_DATA.WORLD_CHARACTERS[world] || []).some(c => c.id === charId)) {
        throw httpError(400, 'Неизвестный персонаж.');
      }
      return collectBanks(s, world, charId, ctx.nowMs, worldWeeklyMult(ctx.weekly, world));
    });
    res.json({
      ok: true,
      collected: result.collected,
      count: result.count,
      gameState: state,
      notifications: notes,
      serverNow: Date.now()
    });
  } catch (e) {
    res.status(e.status || 500).json({ error: e.message || 'Ошибка сбора банка.' });
  }
});

app.post('/api/boss/start', requireAuth, async (req, res) => {
  try {
    const world = requireWorld(Number(req.body?.world) || 1);
    const { state, result, notes } = await mutateUserGameState(req.user.id, async (s, ctx) => {
      if (world === 2 && !s.world2Unlocked) throw httpError(403, 'Мир 2 ещё не открыт.');
      if (world === 3 && !s.world3Unlocked) throw httpError(403, 'Мир 3 ещё не открыт.');
      const boss = GAME_DATA.WORLD_BOSSES[world];
      const b = s.bosses[world] || {};
      if (b.defeated) throw httpError(400, 'Этот босс уже побеждён.');
      if (Number(b.nextAttemptAt) > ctx.nowMs) {
        const left = Math.ceil((Number(b.nextAttemptAt) - ctx.nowMs) / 1000);
        throw httpError(429, `Следующая попытка через ${Math.floor(left / 60)} мин ${left % 60} сек.`);
      }
      if (!allNormalCharsOwned(s, world)) throw httpError(400, 'Сначала соберите всех обычных персонажей этого мира.');
      const w = getWorldObj(s, world);
      const money = Math.max(0, Number(w?.money) || 0);
      if (money < boss.cost) throw httpError(400, `Нужно $${boss.cost.toLocaleString('en-US')} для доступа к боссу.`);
      w.money = money - boss.cost;
      b.attemptAt = ctx.nowMs;
      b.attempts = (Number(b.attempts) || 0) + 1;
      s.bosses[world] = b;
      return { boss, cost: boss.cost };
    });
    res.json({ ok: true, boss: result.boss, cost: result.cost, gameState: state, notifications: notes, serverNow: Date.now() });
  } catch (e) {
    res.status(e.status || 500).json({ error: e.message || 'Ошибка старта боя.' });
  }
});

app.post('/api/boss/complete', requireAuth, async (req, res) => {
  try {
    const world = requireWorld(Number(req.body?.world) || 1);
    const won = Boolean(req.body?.won);
    const { state, result, notes } = await mutateUserGameState(req.user.id, async (s, ctx) => {
      const boss = GAME_DATA.WORLD_BOSSES[world];
      const b = s.bosses[world] || {};
      if (b.defeated) {
        return { won: true, alreadyDefeated: true, boss, bossChar: null };
      }
      if (!Number(b.attemptAt) || ctx.nowMs - Number(b.attemptAt) > 15 * 60 * 1000) {
        throw httpError(400, 'Нет активной попытки боя.');
      }
      let bossChar = null;
      if (won) {
        b.defeated = true;
        b.defeatedAt = ctx.nowMs;
        b.nextAttemptAt = 0;
        b.wins = (Number(b.wins) || 0) + 1;
        bossChar = addBossChar(s, world, ctx.nowMs);
      } else {
        b.nextAttemptAt = ctx.nowMs + boss.cooldownMs;
      }
      b.attemptAt = 0;
      s.bosses[world] = b;
      return { won, alreadyDefeated: false, boss, bossChar };
    });
    res.json({ ok: true, ...result, gameState: state, notifications: notes, serverNow: Date.now() });
  } catch (e) {
    res.status(e.status || 500).json({ error: e.message || 'Ошибка завершения боя.' });
  }
});

app.post('/api/world/unlock', requireAuth, async (req, res) => {
  try {
    const world = Number(req.body?.world) === 3 ? 3 : 2;
    const { state, result, notes } = await mutateUserGameState(req.user.id, async (s) => {
      if (world === 2) {
        if (s.world2Unlocked) return { world: 2, already: true };
        if (!s.bosses[1]?.defeated) throw httpError(400, 'Сначала победите босса Мира 1 — «Бога».');
        const cost = GAME_DATA.WORLD_UNLOCK_COST[2];
        const money = Math.max(0, Number(s.money) || 0);
        if (money < cost) throw httpError(400, 'Недостаточно денег в Мире 1 для покупки Мира 2.');
        s.money = money - cost;
        s.world2Unlocked = true;
        s.activeWorld = 2;
        if (!s.world2 || typeof s.world2 !== 'object') s.world2 = { money: 250, chars: {}, businesses: {}, inventory: {} };
        return { world: 2, already: false, cost };
      }
      if (s.world3Unlocked) return { world: 3, already: true };
      if (!s.bosses[2]?.defeated) throw httpError(400, 'Сначала победите босса Мира 2 — «Паллаича Движухина».');
      const cost = GAME_DATA.WORLD_UNLOCK_COST[3];
      const money = Math.max(0, Number(s.world2?.money) || 0);
      if (money < cost) throw httpError(400, 'Нужен 1 триллион в Мире 2 для покупки Мира 3.');
      s.world2.money = money - cost;
      s.world3Unlocked = true;
      s.activeWorld = 3;
      if (!s.world3 || typeof s.world3 !== 'object') s.world3 = createWorld3Default();
      return { world: 3, already: false, cost };
    });
    res.json({ ok: true, ...result, gameState: state, notifications: notes, serverNow: Date.now() });
  } catch (e) {
    res.status(e.status || 500).json({ error: e.message || 'Ошибка открытия мира.' });
  }
});

app.post('/api/skins/buy', requireAuth, async (req, res) => {
  try {
    const skinId = String(req.body?.skinId || '');
    const { state, result, notes } = await mutateUserGameState(req.user.id, async (s) => {
      const skin = GAME_DATA.SKINS.find(x => x.id === skinId);
      if (!skin||skin.event) throw httpError(404, 'Скин недоступен для покупки.');
      if (!s.skins || typeof s.skins !== 'object') s.skins = createSkinsDefault();
      if (s.skins.owned.includes(skinId)) throw httpError(400, 'Скин уже куплен.');
      if ((Number(s.chars?.[skin.charId]?.level) || 0) <= 0) throw httpError(400, 'Сначала наймите персонажа для этого скина.');
      if (skin.requiresBoss && !s.bosses?.[skin.requiresBoss]?.defeated) throw httpError(400, 'Сначала победите босса для этого скина.');
      const money = Math.max(0, Number(s.money) || 0);
      if (money < skin.price) throw httpError(400, 'Недостаточно денег для покупки скина.');
      s.money = money - skin.price;
      s.skins.owned.push(skinId);
      return { skin };
    });
    res.json({ ok: true, skin: result.skin, gameState: state, notifications: notes, serverNow: Date.now() });
  } catch (e) {
    res.status(e.status || 500).json({ error: e.message || 'Ошибка покупки скина.' });
  }
});

app.post('/api/skins/equip', requireAuth, async (req, res) => {
  try {
    const skinId = req.body?.skinId ? String(req.body.skinId) : null;
    const charId = String(req.body?.charId || '');
    const { state, result, notes } = await mutateUserGameState(req.user.id, async (s) => {
      if (!s.skins || typeof s.skins !== 'object') s.skins = createSkinsDefault();
      if (!s.skins.equipped || typeof s.skins.equipped !== 'object') s.skins.equipped = {};
      if (!skinId) {
        if (!charId) throw httpError(400, 'Не указан персонаж.');
        delete s.skins.equipped[charId];
        return { charId, skinId: null };
      }
      const skin = GAME_DATA.SKINS.find(x => x.id === skinId);
      if (!skin) throw httpError(404, 'Скин не найден.');
      if (!s.skins.owned.includes(skinId)) throw httpError(400, 'Скин не куплен.');
      if (charId && skin.charId !== charId) throw httpError(400, 'Скин не подходит этому персонажу.');
      s.skins.equipped[skin.charId] = skinId;
      return { charId: skin.charId, skinId };
    });
    res.json({ ok: true, ...result, gameState: state, notifications: notes, serverNow: Date.now() });
  } catch (e) {
    res.status(e.status || 500).json({ error: e.message || 'Ошибка экипировки скина.' });
  }
});

// Последовательная массовая прокачка всех купленных персонажей игрока (атомарно на сервере)
function applyXpServer(targetObj, amount, worldNum) {
  const growth = worldNum === 3 ? 1.45 : worldNum === 2 ? 1.34 : 1.42;
  targetObj.xp = Math.max(0, Number(targetObj.xp) || 0) + amount;
  targetObj.playerLevel = Math.max(1, Math.floor(Number(targetObj.playerLevel) || 1));
  let guard = 0;
  while (guard < 500) {
    guard++;
    const needed = Math.floor(100 * Math.pow(growth, targetObj.playerLevel - 1));
    if (targetObj.xp >= needed) {
      targetObj.xp -= needed;
      targetObj.playerLevel += 1;
    } else {
      break;
    }
  }
}

function runServerMassUpgrade(rawState, worldNum) {
  const s = ensureStateSkeleton(rawState);
  const isW2 = worldNum === 2;
  const configs = isW2 ? W2_CHAR_CONFIGS : [...W1_CHAR_CONFIGS,NY27.hero];
  const worldObj = isW2 ? s.world2 : s;
  const charsObj = worldObj.chars;

  let money = Math.max(0, Number(worldObj.money) || 0);
  const ownedConfigs = configs.filter(c => (charsObj[c.id]?.level || 0) > 0);
  const upgradedIds = new Set();
  const newlyMaxedNames = [];
  let totalUpgrades = 0;
  let totalSpent = 0;
  let safety = 0;

  while (safety < 5000) {
    safety++;
    let boughtInPass = false;

    for (const c of ownedConfigs) {
      const cs = charsObj[c.id];
      const lvl = Math.floor(Number(cs.level) || 0);
      if (lvl <= 0 || lvl >= MAX_CHAR_LEVEL) continue;

      const cost = Math.floor(c.baseCost * Math.pow(c.costGrowth, lvl));
      if (!Number.isFinite(cost) || cost <= 0) continue;

      if (money >= cost) {
        money = Math.max(0, money - cost);
        cs.level = lvl + 1;
        totalSpent += cost;
        totalUpgrades += 1;
        upgradedIds.add(c.id);
        applyXpServer(worldObj, 15, worldNum);
        if (cs.level >= MAX_CHAR_LEVEL) {
          newlyMaxedNames.push(c.name);
        }
        boughtInPass = true;
      }
    }

    if (!boughtInPass) break;
  }

  worldObj.money = money;

  const allMaxedNames = ownedConfigs
    .filter(c => (charsObj[c.id]?.level || 0) >= MAX_CHAR_LEVEL)
    .map(c => c.name);

  let minNextCost = null;
  for (const c of ownedConfigs) {
    const lvl = Math.floor(Number(charsObj[c.id]?.level) || 0);
    if (lvl > 0 && lvl < MAX_CHAR_LEVEL) {
      const cost = Math.floor(c.baseCost * Math.pow(c.costGrowth, lvl));
      if (minNextCost === null || cost < minNextCost) minNextCost = cost;
    }
  }

  return {
    state: s,
    report: {
      world: worldNum,
      ownedCount: ownedConfigs.length,
      upgradedCharsCount: upgradedIds.size,
      totalUpgrades,
      totalSpent,
      remainingMoney: money,
      maxedChars: allMaxedNames,
      newlyMaxedChars: newlyMaxedNames,
      minNextCost
    }
  };
}

app.post('/api/game/upgrade-all-chars', requireAuth, async (req, res) => {
  const userId = req.user.id;
  if (activeUpgradeLocks.has(userId)) {
    return res.status(429).json({ error: 'Прокачка уже выполняется, подождите секунду.' });
  }
  activeUpgradeLocks.add(userId);

  try {
    const worldNum = Number(req.body?.world) === 2 ? 2 : 1;
    let resultState = null;
    let report = null;

    if (usePostgres) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const row = await client.query('SELECT game_state, pending_patches FROM users WHERE id = $1 FOR UPDATE', [userId]);
        const current = row.rows[0];
        if (!current) {
          await client.query('ROLLBACK');
          return res.status(404).json({ error: 'Аккаунт не найден.' });
        }
        const baseState = applyAllPatches(current.game_state, current.pending_patches).state;
        if (worldNum === 2 && !baseState.world2Unlocked) {
          await client.query('ROLLBACK');
          return res.status(400).json({ error: 'Второй мир ещё не открыт.' });
        }
        const out = runServerMassUpgrade(baseState, worldNum);
        resultState = out.state;
        report = out.report;
        const bal = extractBalances(resultState);
        await client.query(
          `UPDATE users SET game_state = $1::jsonb, pending_patches = '[]'::jsonb, w1_balance = $2, w2_balance = $3, w3_balance = $4, updated_at = NOW() WHERE id = $5`,
          [JSON.stringify(resultState), bal.w1, bal.w2, bal.w3, userId]
        );
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    } else {
      const u = localDb.users.find(x => x.id === userId);
      if (!u) return res.status(404).json({ error: 'Аккаунт не найден.' });
      const baseState = applyAllPatches(u.game_state, u.pending_patches).state;
      if (worldNum === 2 && !baseState.world2Unlocked) {
        return res.status(400).json({ error: 'Второй мир ещё не открыт.' });
      }
      const out = runServerMassUpgrade(baseState, worldNum);
      resultState = out.state;
      report = out.report;
      const bal = extractBalances(resultState);
      u.game_state = resultState;
      u.pending_patches = [];
      u.w1_balance = bal.w1;
      u.w2_balance = bal.w2;
      u.w3_balance = bal.w3;
      u.updated_at = new Date().toISOString();
      saveLocalDb();
    }

    res.json({ ok: true, gameState: resultState, report });
  } catch (e) {
    console.error('Mass upgrade error:', e);
    res.status(500).json({ error: 'Ошибка при массовой прокачке персонажей.' });
  } finally {
    activeUpgradeLocks.delete(userId);
  }
});

// Смена никнейма
app.put('/api/profile/nickname', requireAuth, async (req, res) => {
  try {
    const newNick = req.body?.nickname;
    const err = validateNickname(newNick);
    if (err) return res.status(400).json({ error: err });
    const clean = newNick.trim();
    const lower = clean.toLowerCase();

    if (req.user.role === 'admin' && lower !== ADMIN_LOGIN.toLowerCase()) {
      return res.status(400).json({ error: 'Никнейм главного администратора изменить нельзя.' });
    }

    if (usePostgres) {
      const dup = await pool.query('SELECT id FROM users WHERE nickname_lower = $1 AND id <> $2', [lower, req.user.id]);
      if (dup.rows.length > 0) return res.status(409).json({ error: 'Этот никнейм уже занят другим игроком.' });
      await pool.query('UPDATE users SET nickname = $1, nickname_lower = $2, updated_at = NOW() WHERE id = $3', [clean, lower, req.user.id]);
    } else {
      if (localDb.users.some(u => u.nickname_lower === lower && u.id !== req.user.id)) {
        return res.status(409).json({ error: 'Этот никнейм уже занят другим игроком.' });
      }
      const u = localDb.users.find(x => x.id === req.user.id);
      u.nickname = clean;
      u.nickname_lower = lower;
      saveLocalDb();
    }
    res.json({ ok: true, nickname: clean });
  } catch (e) {
    res.status(500).json({ error: 'Ошибка смены никнейма.' });
  }
});

// Смена пароля (с проверкой текущего)
app.put('/api/profile/password', requireAuth, async (req, res) => {
  try {
    const { currentPassword, newPassword, confirmPassword } = req.body || {};
    if (!currentPassword || !verifyPassword(currentPassword, req.user.password_hash)) {
      return res.status(400).json({ error: 'Текущий пароль указан неверно.' });
    }
    if (typeof newPassword !== 'string' || newPassword.length < 6 || newPassword.length > 64) {
      return res.status(400).json({ error: 'Новый пароль должен быть от 6 до 64 символов.' });
    }
    if (newPassword !== confirmPassword) {
      return res.status(400).json({ error: 'Подтверждение пароля не совпадает.' });
    }

    const newHash = hashPassword(newPassword);
    if (usePostgres) {
      await pool.query('UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2', [newHash, req.user.id]);
    } else {
      const u = localDb.users.find(x => x.id === req.user.id);
      u.password_hash = newHash;
      saveLocalDb();
    }
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: 'Ошибка смены пароля.' });
  }
});

// Загрузка / замена аватарки (JPG, PNG, WEBP, ограничение размера)
app.put('/api/profile/avatar', requireAuth, async (req, res) => {
  try {
    const { avatar } = req.body || {};
    if (typeof avatar !== 'string' || !/^data:image\/(jpeg|jpg|png|webp);base64,/.test(avatar)) {
      return res.status(400).json({ error: 'Поддерживаются только изображения JPG, PNG и WEBP.' });
    }
    if (avatar.length > 550 * 1024) {
      return res.status(400).json({ error: 'Файл слишком большой. Максимальный размер ~400 КБ.' });
    }

    if (usePostgres) {
      await pool.query('UPDATE users SET avatar = $1, updated_at = NOW() WHERE id = $2', [avatar, req.user.id]);
    } else {
      const u = localDb.users.find(x => x.id === req.user.id);
      u.avatar = avatar;
      saveLocalDb();
    }
    res.json({ ok: true, avatar });
  } catch (e) {
    res.status(500).json({ error: 'Ошибка сохранения аватарки.' });
  }
});

app.delete('/api/profile/avatar', requireAuth, async (req, res) => {
  try {
    if (usePostgres) {
      await pool.query('UPDATE users SET avatar = NULL, updated_at = NOW() WHERE id = $1', [req.user.id]);
    } else {
      const u = localDb.users.find(x => x.id === req.user.id);
      u.avatar = null;
      saveLocalDb();
    }
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: 'Ошибка удаления аватарки.' });
  }
});

// =========================================================================
// 6. ПРОМОКОДЫ (СЕРВЕРНАЯ ПРОВЕРКА И ТРАНЗАКЦИОННАЯ ВЫДАЧА)
// =========================================================================
app.post('/api/promo/redeem', requireAuth, async (req, res) => {
  try {
    const rawCode = typeof req.body?.code === 'string' ? req.body.code.trim().toUpperCase() : '';
    if (!rawCode) return res.status(400).json({ error: 'Введите промокод.' });

    if (usePostgres) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const pRes = await client.query('SELECT * FROM promos WHERE UPPER(code) = $1 FOR UPDATE', [rawCode]);
        const promo = pRes.rows[0];
        if (!promo) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'Промокод не найден.' }); }
        if (!promo.is_active) { await client.query('ROLLBACK'); return res.status(400).json({ error: 'Этот промокод отключён.' }); }
        if (promo.used_count >= promo.max_uses) { await client.query('ROLLBACK'); return res.status(400).json({ error: 'Лимит активаций промокода исчерпан.' }); }

        const usedCheck = await client.query('SELECT id FROM promo_redemptions WHERE promo_id = $1 AND user_id = $2', [promo.id, req.user.id]);
        if (usedCheck.rows.length > 0) { await client.query('ROLLBACK'); return res.status(400).json({ error: 'Вы уже активировали этот промокод.' }); }

        const uRes = await client.query('SELECT game_state, pending_patches FROM users WHERE id = $1 FOR UPDATE', [req.user.id]);
        const base = applyAllPatches(uRes.rows[0].game_state, uRes.rows[0].pending_patches).state;
        const patch = {
          type: promo.reward_type,
          world: promo.reward_world,
          amount: Number(promo.reward_amount),
          charId: promo.reward_target,
          itemId: promo.reward_target
        };
        const { state: updatedState } = applyPatchToState(base, patch);
        const bal = extractBalances(updatedState);

        await client.query('INSERT INTO promo_redemptions (promo_id, user_id) VALUES ($1, $2)', [promo.id, req.user.id]);
        await client.query('UPDATE promos SET used_count = used_count + 1 WHERE id = $1', [promo.id]);
        await client.query(
          `UPDATE users SET game_state = $1::jsonb, pending_patches = '[]'::jsonb, w1_balance = $2, w2_balance = $3, w3_balance = $4, updated_at = NOW() WHERE id = $5`,
          [JSON.stringify(updatedState), bal.w1, bal.w2, bal.w3, req.user.id]
        );
        await client.query('COMMIT');
        res.json({ ok: true, message: `Промокод ${promo.code} активирован!`, gameState: updatedState });
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    } else {
      const promo = localDb.promos.find(p => p.code.toUpperCase() === rawCode);
      if (!promo) return res.status(404).json({ error: 'Промокод не найден.' });
      if (!promo.is_active) return res.status(400).json({ error: 'Этот промокод отключён.' });
      if (promo.used_count >= promo.max_uses) return res.status(400).json({ error: 'Лимит активаций промокода исчерпан.' });
      if (localDb.promo_redemptions.some(r => r.promo_id === promo.id && r.user_id === req.user.id)) {
        return res.status(400).json({ error: 'Вы уже активировали этот промокод.' });
      }
      const u = localDb.users.find(x => x.id === req.user.id);
      const base = applyAllPatches(u.game_state, u.pending_patches).state;
      const { state: updatedState } = applyPatchToState(base, {
        type: promo.reward_type,
        world: promo.reward_world,
        amount: Number(promo.reward_amount),
        charId: promo.reward_target,
        itemId: promo.reward_target
      });
      const bal = extractBalances(updatedState);
      u.game_state = updatedState;
      u.pending_patches = [];
      u.w1_balance = bal.w1;
      u.w2_balance = bal.w2;
      u.w3_balance = bal.w3;
      promo.used_count += 1;
      localDb.promo_redemptions.push({ id: localDb.nextId++, promo_id: promo.id, user_id: req.user.id, redeemed_at: new Date().toISOString() });
      saveLocalDb();
      res.json({ ok: true, message: `Промокод ${promo.code} активирован!`, gameState: updatedState });
    }
  } catch (e) {
    console.error('Promo redeem error:', e);
    res.status(500).json({ error: 'Ошибка активации промокода.' });
  }
});

// =========================================================================
// 6.5. ПАСХАЛКИ: СЕРВЕРНОЕ ВРЕМЯ, КОЛЛЕКЦИЯ И АТОМАРНАЯ ВЫДАЧА НАГРАД
// =========================================================================

// Публичное серверное время в киевском поясе — используется для отображения часов.
app.get('/api/time', (req, res) => {
  const now = new Date(getEggNowMs());
  const k = getKyivTimeParts(now);
  res.json({
    serverNow: now.getTime(),
    timezone: KYIV_TZ,
    kyiv: { h: k.hh, m: k.mm, s: k.ss, date: k.dateKey }
  });
});


// Коллекция найденных пасхалок текущего аккаунта
app.get('/api/easter-eggs', requireAuth, async (req, res) => {
  try {
    const easterEggs = await listUserEasterEggs(req.user.id);
    res.json({ easterEggs, serverNow: Date.now() });
  } catch (e) {
    res.status(500).json({ error: 'Ошибка загрузки коллекции пасхалок.' });
  }
});

// Обнаружение пасхалки. Часовые пасхалки проверяются ТОЛЬКО по серверному времени.
// Награда и запись об открытии сохраняются в одной транзакции, повторная выдача невозможна.
app.post('/api/easter-eggs/claim', requireAuth, async (req, res) => {
  try {
    const key = typeof req.body?.eggKey === 'string' ? req.body.eggKey.trim() : '';
    const cfg = EASTER_EGGS[key];
    if (!cfg) return res.status(400).json({ error: 'Неизвестный секрет.' });

    const nowMs = getEggNowMs();
    const kyiv = getKyivTimeParts(new Date(nowMs));

    // Защита от подделки времени: для часовых пасхалок сверяем реальное киевское время сервера.
    // Небольшое окно компенсирует задержку клика/сети, не позволяя подделать время.
    let matchedKyiv = kyiv;
    if (CLOCK_EGG_KEYS.has(key)) {
      matchedKyiv = findKyivClockEggMatch(key, nowMs);
      if (!matchedKyiv) {
        return res.status(409).json({
          error: 'Сейчас неподходящая секунда для этого секрета.',
          serverNow: nowMs,
          kyiv: { h: kyiv.hh, m: kyiv.mm, s: kyiv.ss }
        });
      }
    }

    const occurrenceKey = getEggOccurrenceKey(cfg, matchedKyiv);
    const foundAtIso = new Date(nowMs).toISOString();

    if (usePostgres) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const uRes = await client.query('SELECT game_state, pending_patches FROM users WHERE id = $1 FOR UPDATE', [req.user.id]);
        if (!uRes.rows[0]) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'Аккаунт не найден.' }); }
        const user = uRes.rows[0];

        const dup = await client.query(
          `SELECT egg_key, rarity, reward_world, reward_amount, balance_before, percent, occurrence_key, found_at
             FROM easter_eggs WHERE user_id = $1 AND egg_key = $2 AND occurrence_key = $3`,
          [req.user.id, key, occurrenceKey]
        );
        if (dup.rows.length > 0) {
          await client.query('COMMIT');
          const easterEggs = await listUserEasterEggs(req.user.id);
          return res.json({ ok: true, alreadyFound: true, egg: mapEggRow(dup.rows[0]), easterEggs, serverNow: nowMs });
        }

        // Награда считается от серверного состояния, присланная клиентом сумма игнорируется.
        const base = applyAllPatches(user.game_state, user.pending_patches).state;
        const { state: rewarded, world, amount, balanceBefore, percent } = applyEasterEggReward(base, cfg, nowMs);
        const bal = extractBalances(rewarded);

        await client.query(
          `INSERT INTO easter_eggs (user_id, egg_key, rarity, reward_world, reward_amount, balance_before, percent, occurrence_key, found_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
          [req.user.id, key, cfg.rarity, world, amount, balanceBefore, percent, occurrenceKey, foundAtIso]
        );
        await client.query(
          `UPDATE users SET game_state = $1::jsonb, pending_patches = '[]'::jsonb, w1_balance = $2, w2_balance = $3, w3_balance = $4, updated_at = NOW() WHERE id = $5`,
          [JSON.stringify(rewarded), bal.w1, bal.w2, bal.w3, req.user.id]
        );
        await client.query('COMMIT');

        const easterEggs = await listUserEasterEggs(req.user.id);
        res.json({
          ok: true,
          alreadyFound: false,
          egg: {
            key, name: cfg.name, rarity: cfg.rarity,
            rewardWorld: world, rewardAmount: amount, rewardPercent: percent, balanceBefore,
            boost: cfg.boost || null, foundAt: foundAtIso, occurrenceKey
          },
          gameState: rewarded,
          easterEggs,
          serverNow: nowMs
        });
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    } else {
      const user = localDb.users.find(u => u.id === req.user.id);
      if (!user) return res.status(404).json({ error: 'Аккаунт не найден.' });
      const dup = localDb.easter_eggs.find(e => e.user_id === req.user.id && e.egg_key === key && (e.occurrence_key || 'once') === occurrenceKey);
      if (dup) {
        const easterEggs = await listUserEasterEggs(req.user.id);
        return res.json({ ok: true, alreadyFound: true, egg: mapEggRow(dup), easterEggs, serverNow: nowMs });
      }
      const base = applyAllPatches(user.game_state, user.pending_patches).state;
      const { state: rewarded, world, amount, balanceBefore, percent } = applyEasterEggReward(base, cfg, nowMs);
      const bal = extractBalances(rewarded);
      user.game_state = rewarded;
      user.pending_patches = [];
      user.w1_balance = bal.w1;
      user.w2_balance = bal.w2;
      user.w3_balance = bal.w3;
      user.updated_at = new Date(nowMs).toISOString();
      localDb.easter_eggs.push({
        id: localDb.nextId++,
        user_id: req.user.id,
        egg_key: key,
        rarity: cfg.rarity,
        reward_world: world,
        reward_amount: amount,
        balance_before: balanceBefore,
        percent,
        occurrence_key: occurrenceKey,
        found_at: foundAtIso
      });
      saveLocalDb();
      const easterEggs = await listUserEasterEggs(req.user.id);
      res.json({
        ok: true,
        alreadyFound: false,
        egg: {
          key, name: cfg.name, rarity: cfg.rarity,
          rewardWorld: world, rewardAmount: amount, rewardPercent: percent, balanceBefore,
          boost: cfg.boost || null, foundAt: foundAtIso, occurrenceKey
        },
        gameState: rewarded,
        easterEggs,
        serverNow: nowMs
      });
    }
  } catch (e) {
    console.error('Easter egg claim error:', e);
    res.status(500).json({ error: 'Ошибка выдачи пасхалки.' });
  }
});

// =========================================================================
// 7. ТАБЛИЦА ЛИДЕРОВ (ПО МИРАМ 1, 2 И 3, БЕЗ ПРИВАТНЫХ ДАННЫХ)
// =========================================================================
app.get('/api/leaderboard', async (req, res) => {
  try {
    await ensureWeeklyRewardsFinalized();
    const requestedWorld = Number(req.query.world);
    const world = [1, 2, 3].includes(requestedWorld) ? requestedWorld : 1;
    const weekInfo = getServerWeekInfo();

    let myWeeklyReward = null;
    const token = getTokenFromReq(req);
    if (token) {
      const authUser = await getUserByToken(token);
      if (authUser) {
        const weekly = await getAndActivateUserWeeklyRewards(authUser.id);
        myWeeklyReward = weekly.active[world] || null;
      }
    }

    if (usePostgres) {
      const col = world === 2 ? 'w2_balance' : world === 3 ? 'w3_balance' : 'w1_balance';
      const r = await pool.query(
        `SELECT id, nickname, avatar, ${col} AS balance
         FROM users
         ORDER BY ${col} DESC, created_at ASC, id ASC
         LIMIT 50`
      );
      res.json({
        world,
        serverNow: weekInfo.serverNow,
        weekEndsInSec: weekInfo.weekEndsInSec,
        nextResetAt: weekInfo.nextResetAt,
        myWeeklyReward,
        leaders: r.rows.map((row, idx) => ({
          rank: idx + 1,
          nickname: row.nickname,
          avatar: row.avatar || null,
          balance: Number(row.balance) || 0,
          prizeMult: WEEKLY_MULTIPLIERS[idx + 1] || null
        }))
      });
    } else {
      const getBalance = u => Number(world === 2 ? u.w2_balance : world === 3 ? u.w3_balance : u.w1_balance) || 0;
      const sorted = [...localDb.users]
        .sort((a, b) => {
          const balDiff = getBalance(b) - getBalance(a);
          if (balDiff !== 0) return balDiff;
          const timeDiff = new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
          if (timeDiff !== 0) return timeDiff;
          return a.id - b.id;
        })
        .slice(0, 50);
      res.json({
        world,
        serverNow: weekInfo.serverNow,
        weekEndsInSec: weekInfo.weekEndsInSec,
        nextResetAt: weekInfo.nextResetAt,
        myWeeklyReward,
        leaders: sorted.map((u, idx) => ({
          rank: idx + 1,
          nickname: u.nickname,
          avatar: u.avatar || null,
          balance: getBalance(u),
          prizeMult: WEEKLY_MULTIPLIERS[idx + 1] || null
        }))
      });
    }
  } catch (e) {
    res.status(500).json({ error: 'Ошибка загрузки таблицы лидеров.' });
  }
});

// =========================================================================
// 7.5. РЕЗОЛВЕР ПЛЕЙЛИСТА SOUNDCLOUD (КОРОТКАЯ ССЫЛКА -> OEMBED EMBED URL)
// =========================================================================
let scPlaylistCache = { data: null, expiresAt: 0 };

app.get('/api/music/playlist', async (req, res) => {
  const directUrl = SC_PLAYLIST_SHORT_URL;
  const fallbackEmbedUrl = `https://w.soundcloud.com/player/?url=${encodeURIComponent(directUrl)}&color=%23666666&auto_play=false&hide_related=true&show_comments=false&show_user=false&show_reposts=false&show_teaser=false&visual=false`;
  try {
    const force = req.query.refresh === '1';
    if (!force && scPlaylistCache.data && Date.now() < scPlaylistCache.expiresAt) {
      return res.json(scPlaylistCache.data);
    }

    let title = 'KochGame Radio';
    let author = '';
    let embedUrl = fallbackEmbedUrl;

    try {
      const ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
      const oembedUrl = `https://soundcloud.com/oembed?format=json&url=${encodeURIComponent(directUrl)}&auto_play=false&hide_related=true&show_comments=false&show_user=false&show_reposts=false&show_teaser=false&visual=false&color=666666`;
      const oembedResp = await fetch(oembedUrl, {
        headers: { 'User-Agent': ua, 'Accept': 'application/json' }
      });
      if (oembedResp.ok) {
        const oembed = await oembedResp.json();
        if (oembed.title) title = oembed.title;
        if (oembed.author_name) author = oembed.author_name;
        const srcMatch = typeof oembed.html === 'string' ? oembed.html.match(/src="([^"]+)"/) : null;
        if (srcMatch) {
          const u = new URL(srcMatch[1].replace(/&amp;/g, '&'));
          u.searchParams.set('color', '#666666');
          u.searchParams.set('auto_play', 'false');
          u.searchParams.set('hide_related', 'true');
          u.searchParams.set('show_comments', 'false');
          u.searchParams.set('show_user', 'false');
          u.searchParams.set('show_reposts', 'false');
          u.searchParams.set('show_teaser', 'false');
          u.searchParams.set('visual', 'false');
          embedUrl = u.toString();
        }
      }
    } catch (e) {}

    const payload = {
      ok: true,
      title,
      author,
      resolvedUrl: directUrl,
      originalUrl: directUrl,
      embedUrl
    };
    scPlaylistCache = { data: payload, expiresAt: Date.now() + 20 * 60 * 1000 };
    res.json(payload);
  } catch (e) {
    res.json({
      ok: true,
      title: 'KochGame Radio',
      author: '',
      resolvedUrl: directUrl,
      originalUrl: directUrl,
      embedUrl: fallbackEmbedUrl
    });
  }
});

// =========================================================================
// 8. АДМИН-ПАНЕЛЬ (ПРОВЕРКА ПРАВ НА СЕРВЕРЕ ДЛЯ КАЖДОГО ЗАПРОСА)
// =========================================================================
app.get('/api/admin/promos', requireAuth, requireStaff, async (req, res) => {
  try {
    if (usePostgres) {
      const r = await pool.query('SELECT * FROM promos ORDER BY created_at DESC');
      res.json({ promos: r.rows });
    } else {
      res.json({ promos: localDb.promos });
    }
  } catch (e) {
    res.status(500).json({ error: 'Ошибка загрузки промокодов.' });
  }
});

app.post('/api/admin/promos', requireAuth, requireStaff, async (req, res) => {
  try {
    const { code, rewardType, rewardWorld, rewardTarget, rewardAmount, maxUses } = req.body || {};
    const cleanCode = typeof code === 'string' ? code.trim().toUpperCase() : '';
    if (cleanCode.length < 3 || cleanCode.length > 32) return res.status(400).json({ error: 'Название промокода: от 3 до 32 символов.' });
    if (!['money', 'char', 'item', 'resource'].includes(rewardType)) return res.status(400).json({ error: 'Неверный тип награды.' });
    const world = [1, 2, 3].includes(Number(rewardWorld)) ? Number(rewardWorld) : 1;
    const uses = Math.max(1, Math.min(100000, Math.floor(Number(maxUses) || 1)));
    const amount = Math.max(0, Number(rewardAmount) || 0);

    if (rewardType === 'money' && amount <= 0) return res.status(400).json({ error: 'Укажите сумму больше 0.' });
    if (rewardType === 'char') {
      const valid = world === 2 ? VALID_W2_CHARS : world === 3 ? VALID_W3_CHARS : VALID_W1_CHARS;
      if (!valid.includes(rewardTarget)) return res.status(400).json({ error: 'Неверный персонаж для выбранного мира.' });
    }
    if (rewardType === 'item') {
      const valid = world === 2 ? VALID_W2_ITEMS : world === 3 ? VALID_W3_ITEMS : VALID_W1_ITEMS;
      if (!valid.includes(rewardTarget)) return res.status(400).json({ error: 'Неверный предмет для выбранного мира.' });
    }
    if (rewardType === 'resource' && (world !== 1 || !VALID_W1_RESOURCES.includes(rewardTarget))) {
      return res.status(400).json({ error: 'Ресурсы доступны только в Мире 1.' });
    }

    if (usePostgres) {
      const dup = await pool.query('SELECT id FROM promos WHERE UPPER(code) = $1', [cleanCode]);
      if (dup.rows.length > 0) return res.status(409).json({ error: 'Промокод с таким названием уже существует.' });
      await pool.query(
        `INSERT INTO promos (code, reward_type, reward_world, reward_target, reward_amount, max_uses, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [cleanCode, rewardType, world, rewardTarget || null, amount || 1, uses, req.user.nickname]
      );
    } else {
      if (localDb.promos.some(p => p.code.toUpperCase() === cleanCode)) {
        return res.status(409).json({ error: 'Промокод с таким названием уже существует.' });
      }
      localDb.promos.unshift({
        id: localDb.nextId++,
        code: cleanCode,
        reward_type: rewardType,
        reward_world: world,
        reward_target: rewardTarget || null,
        reward_amount: amount || 1,
        max_uses: uses,
        used_count: 0,
        is_active: true,
        created_by: req.user.nickname,
        created_at: new Date().toISOString()
      });
      saveLocalDb();
    }

    await addAdminLog(req.user.nickname, null, 'CREATE_PROMO', `Создан промокод ${cleanCode} (${rewardType}, Мир ${world}, активаций: ${uses})`);
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: 'Ошибка создания промокода.' });
  }
});

app.patch('/api/admin/promos/:id/toggle', requireAuth, requireStaff, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (usePostgres) {
      const r = await pool.query('UPDATE promos SET is_active = NOT is_active WHERE id = $1 RETURNING code, is_active', [id]);
      if (!r.rows[0]) return res.status(404).json({ error: 'Промокод не найден.' });
      await addAdminLog(req.user.nickname, null, 'TOGGLE_PROMO', `Промокод ${r.rows[0].code}: ${r.rows[0].is_active ? 'включён' : 'отключён'}`);
    } else {
      const p = localDb.promos.find(x => x.id === id);
      if (!p) return res.status(404).json({ error: 'Промокод не найден.' });
      p.is_active = !p.is_active;
      saveLocalDb();
      await addAdminLog(req.user.nickname, null, 'TOGGLE_PROMO', `Промокод ${p.code}: ${p.is_active ? 'включён' : 'отключён'}`);
    }
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: 'Ошибка изменения промокода.' });
  }
});

app.delete('/api/admin/promos/:id', requireAuth, requireStaff, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (usePostgres) {
      const r = await pool.query('DELETE FROM promos WHERE id = $1 RETURNING code', [id]);
      if (!r.rows[0]) return res.status(404).json({ error: 'Промокод не найден.' });
      await addAdminLog(req.user.nickname, null, 'DELETE_PROMO', `Удалён промокод ${r.rows[0].code}`);
    } else {
      const idx = localDb.promos.findIndex(x => x.id === id);
      if (idx === -1) return res.status(404).json({ error: 'Промокод не найден.' });
      const code = localDb.promos[idx].code;
      localDb.promos.splice(idx, 1);
      saveLocalDb();
      await addAdminLog(req.user.nickname, null, 'DELETE_PROMO', `Удалён промокод ${code}`);
    }
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: 'Ошибка удаления промокода.' });
  }
});

// Общий помощник для транзакционного патча целевого игрока
function notifyChange(actor,target,body,client) {
  const role=actor.role==='admin'?'admin':'moderator';
  if(role==='moderator')body=body.replace(/^Администратор/,'Модератор');
  const style={bold:true,color:role==='admin'?'gold':'white'};
  if(client)return client.query('INSERT INTO player_mail(recipient,sender,nickname,role,body,style) VALUES($1,$2,$3,$4,$5,$6::jsonb)',
    [target.id,actor.id,actor.nickname,role,body,JSON.stringify(style)]);
  const mail=localDb.mail??=[];
  mail.push({id:(mail.at(-1)?.id||0)+1,recipient:target.id,sender:actor.id,nickname:actor.nickname,role,body,style,sent:new Date().toISOString(),seen:false});
}

app.post('/api/admin/flakes',requireAuth,requireAdmin,async(req,res)=>{
  try{
    const {nickname,amount}=req.body||{};
    if(!Number.isSafeInteger(amount)||amount<1||amount>1000000)return res.status(400).json({error:'Введи целое число от 1 до 1 000 000.'});
    const result=await applyAdminPatchToUser(req.user,nickname,{type:'flakes',amount,note:'Администратор начислил снежинки: +'+amount+' ❄'});
    if(result.error)return res.status(result.status).json({error:result.error});
    await addAdminLog(req.user.nickname,result.target.nickname,'GIVE_FLAKES','+'+amount+' ❄');
    res.json({ok:true,message:result.target.nickname+' · +'+amount+' ❄'});
  }catch(e){res.status(500).json({error:'Ошибка начисления снежинок.'})}
});

async function applyAdminPatchToUser(actor,targetNickname, patch, validatorFn) {
  const lower = typeof targetNickname === 'string' ? targetNickname.trim().toLowerCase() : '';
  if (!lower) return { error: 'Укажите никнейм игрока.', status: 400 };

  if (usePostgres) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const r = await client.query('SELECT * FROM users WHERE nickname_lower = $1 FOR UPDATE', [lower]);
      const target = r.rows[0];
      if (!target) { await client.query('ROLLBACK'); return { error: 'Игрок с таким никнеймом не найден.', status: 404 }; }
      const merged = applyAllPatches(JSON.parse(JSON.stringify(target.game_state || {})), target.pending_patches).state;
      if (validatorFn) {
        const vErr = validatorFn(merged);
        if (vErr) { await client.query('ROLLBACK'); return { error: vErr, status: 400 }; }
      }
      const nextState = applyPatchToState(merged, patch).state;
      const bal = extractBalances(nextState);
      // ВАЖНО: не пишем nextState в game_state — иначе патч применится повторно
      // при следующем /api/auth/me, /login или /api/game/sync (двойное начисление).
      // Патч остаётся в pending_patches и применяется к состоянию игрока ровно один раз.
      const nextPatches = Array.isArray(target.pending_patches) ? [...target.pending_patches, patch] : [patch];
      await client.query(
        `UPDATE users SET pending_patches = $1::jsonb, w1_balance = $2, w2_balance = $3, w3_balance = $4, updated_at = NOW() WHERE id = $5`,
        [JSON.stringify(nextPatches), bal.w1, bal.w2, bal.w3, target.id]
      );
      await notifyChange(actor,target,patch.note,client);
      await client.query('COMMIT');
      return { target, bal };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  } else {
    const target = localDb.users.find(u => u.nickname_lower === lower);
    if (!target) return { error: 'Игрок с таким никнеймом не найден.', status: 404 };
    const merged = applyAllPatches(JSON.parse(JSON.stringify(target.game_state || {})), target.pending_patches).state;
    if (validatorFn) {
      const vErr = validatorFn(merged);
      if (vErr) return { error: vErr, status: 400 };
    }
    const nextState = applyPatchToState(merged, patch).state;
    const bal = extractBalances(nextState);
    // Не перезаписываем game_state: патч ждёт в pending_patches и применится один раз.
    target.pending_patches = Array.isArray(target.pending_patches) ? [...target.pending_patches, patch] : [patch];
    target.w1_balance = bal.w1;
    target.w2_balance = bal.w2;
    target.w3_balance = bal.w3;
    notifyChange(actor,target,patch.note);
    saveLocalDb();
    return { target, bal };
  }
}

// Выдача / снятие валюты
app.post('/api/admin/currency', requireAuth, requireStaff, async (req, res) => {
  try {
    const { nickname, amount, world, mode } = req.body || {};
    const num = Number(amount);
    if (!Number.isFinite(num) || num <= 0) return res.status(400).json({ error: 'Укажите корректную сумму больше 0.' });
    const w = [1, 2, 3].includes(Number(world)) ? Number(world) : 1;
    const signed = mode === 'take' ? -num : num;
    const note = mode === 'take'
      ? `Администратор снял $${num} (Мир ${w})`
      : `Администратор начислил +$${num} (Мир ${w})`;

    const result = await applyAdminPatchToUser(req.user,nickname, { type: 'money', world: w, amount: signed, note });
    if (result.error) return res.status(result.status).json({ error: result.error });

    await addAdminLog(req.user.nickname, result.target.nickname, mode === 'take' ? 'TAKE_CURRENCY' : 'GIVE_CURRENCY', `${mode === 'take' ? 'Снято' : 'Выдано'} $${num} в Мир ${w}`);
    res.json({
      ok: true,
      message: `${mode === 'take' ? 'Снято' : 'Начислено'} $${num} игроку ${result.target.nickname} (Мир ${w}).`,
      targetNickname: result.target.nickname,
      world: w,
      balances: result.bal
    });
  } catch (e) {
    res.status(500).json({ error: 'Ошибка операции с валютой.' });
  }
});

// Выдача персонажа
app.post('/api/admin/character', requireAuth, requireStaff, async (req, res) => {
  try {
    const { nickname, world, charId } = req.body || {};
    const w = [1, 2, 3].includes(Number(world)) ? Number(world) : 1;
    const configs = w === 2 ? W2_CHAR_CONFIGS : w === 3 ? W3_CHAR_CONFIGS : req.user.role==='admin' ? [...W1_CHAR_CONFIGS,NY27.hero] : W1_CHAR_CONFIGS;
    const valid = configs.map(c => c.id);
    if (!valid.includes(charId)) return res.status(400).json({ error: 'Выбран несуществующий персонаж.' });
    const charCfg = configs.find(c => c.id === charId);

    const result = await applyAdminPatchToUser(req.user,
      nickname,
      { type: 'char', world: w, charId, rarity: charCfg?.rarity, note: `Администратор выдал персонажа «${charCfg.name}» (Мир ${w})` },
      (s) => {
        const owned = w === 2 ? (s.world2?.chars?.[charId]?.level || 0) : w === 3 ? (s.world3?.chars?.[charId]?.level || 0) : (s.chars?.[charId]?.level || 0);
        if (owned > 0) return 'У этого игрока уже есть данный персонаж.';
        return null;
      }
    );
    if (result.error) return res.status(result.status).json({ error: result.error });

    const charName = charCfg?.name || charId;
    await addAdminLog(req.user.nickname, result.target.nickname, 'GIVE_CHAR', `Выдан персонаж ${charName} (Мир ${w})`);
    res.json({ ok: true, message: `Персонаж «${charName}» выдан игроку ${result.target.nickname}.` });
  } catch (e) {
    res.status(500).json({ error: 'Ошибка выдачи персонажа.' });
  }
});

// Выдача босса: отмечает испытание пройденным и добавляет босса в коллекцию.
app.post('/api/admin/boss', requireAuth, requireStaff, async (req, res) => {
  try {
    const { nickname, world } = req.body || {};
    const w = [1, 2, 3].includes(Number(world)) ? Number(world) : 1;
    const boss = GAME_DATA.WORLD_BOSSES[w];
    if (!boss) return res.status(400).json({ error: 'Выбран несуществующий босс.' });

    const result = await applyAdminPatchToUser(req.user,
      nickname,
      { type: 'boss', world: w, note: `Администратор выдал босса (${boss.name}, Мир ${w})` },
      (s) => {
        if (s.bosses?.[w]?.defeated) return 'Этот босс уже выдан игроку.';
        return null;
      }
    );
    if (result.error) return res.status(result.status).json({ error: result.error });

    await addAdminLog(req.user.nickname, result.target.nickname, 'GIVE_BOSS', `Выдан босс ${boss.name} (Мир ${w})`);
    res.json({ ok: true, message: `Босс «${boss.name}» выдан игроку ${result.target.nickname}.` });
  } catch (e) {
    res.status(500).json({ error: 'Ошибка выдачи босса.' });
  }
});

// Забрать босса: снимает победу и убирает босса из коллекции, не трогая остальной прогресс.
app.post('/api/admin/boss/remove', requireAuth, requireStaff, async (req, res) => {
  try {
    const { nickname, world } = req.body || {};
    const w = [1, 2, 3].includes(Number(world)) ? Number(world) : 1;
    const boss = GAME_DATA.WORLD_BOSSES[w];
    if (!boss) return res.status(400).json({ error: 'Выбран несуществующий босс.' });

    const result = await applyAdminPatchToUser(req.user,
      nickname,
      { type: 'remove_boss', world: w, note: `Администратор забрал босса (${boss.name}, Мир ${w})` },
      (s) => {
        if (!s.bosses?.[w]?.defeated) return 'У этого игрока нет данного босса.';
        return null;
      }
    );
    if (result.error) return res.status(result.status).json({ error: result.error });

    await addAdminLog(req.user.nickname, result.target.nickname, 'REMOVE_BOSS', `Забран босс ${boss.name} (Мир ${w})`);
    res.json({ ok: true, message: `Босс «${boss.name}» забран у игрока ${result.target.nickname}.` });
  } catch (e) {
    console.error('Remove boss error:', e);
    res.status(500).json({ error: 'Ошибка удаления босса.' });
  }
});

// Сбросить перезарядку босса, чтобы игрок мог начать бой сразу.
app.post('/api/admin/boss/reset', requireAuth, requireStaff, async (req, res) => {
  try {
    const { nickname, world } = req.body || {};
    const w = [1, 2, 3].includes(Number(world)) ? Number(world) : 1;
    const boss = GAME_DATA.WORLD_BOSSES[w];
    if (!boss) return res.status(400).json({ error: 'Выбран несуществующий босс.' });

    const result = await applyAdminPatchToUser(req.user,
      nickname,
      { type: 'reset_boss_timer', world: w, note: `Администратор сбросил таймер босса (${boss.name}, Мир ${w})` }
    );
    if (result.error) return res.status(result.status).json({ error: result.error });

    await addAdminLog(req.user.nickname, result.target.nickname, 'RESET_BOSS_TIMER', `Сброшен таймер ${boss.name} (Мир ${w})`);
    res.json({ ok: true, message: `Таймер босса «${boss.name}» сброшен у игрока ${result.target.nickname}.` });
  } catch (e) {
    console.error('Reset boss timer error:', e);
    res.status(500).json({ error: 'Ошибка сброса таймера босса.' });
  }
});

// Просмотр персонажей конкретного игрока в выбранном мире (для удаления через админ-панель)
app.get('/api/admin/user-characters', requireAuth, requireStaff, async (req, res) => {
  try {
    const q = typeof req.query.nickname === 'string' ? req.query.nickname.trim().toLowerCase() : '';
    const world = [1, 2, 3].includes(Number(req.query.world)) ? Number(req.query.world) : 1;
    if (!q) return res.status(400).json({ error: 'Введите логин игрока.' });

    let target = null;
    if (usePostgres) {
      const exact = await pool.query('SELECT id, nickname, role, game_state, pending_patches FROM users WHERE nickname_lower = $1 LIMIT 1', [q]);
      target = exact.rows[0] || null;
    } else {
      target = localDb.users.find(u => u.nickname_lower === q) || null;
    }

    if (!target) return res.status(404).json({ error: 'Игрок с таким никнеймом не найден. Введите точный логин.' });

    const merged = applyAllPatches(target.game_state, target.pending_patches).state;
    const configs = world === 2 ? W2_CHAR_CONFIGS : world === 3 ? W3_CHAR_CONFIGS : req.user.role==='admin' ? [...W1_CHAR_CONFIGS,NY27.hero] : W1_CHAR_CONFIGS;
    const charsObj = world === 2 ? (merged.world2?.chars || {}) : world === 3 ? (merged.world3?.chars || {}) : (merged.chars || {});
    const owned = configs
      .filter(c => (charsObj[c.id]?.level || 0) > 0)
      .map(c => ({ id: c.id, name: c.name, level: Math.floor(Number(charsObj[c.id].level) || 0) }));

    res.json({
      user: { id: target.id, nickname: target.nickname, role: target.role || 'user' },
      world,
      characters: owned
    });
  } catch (e) {
    res.status(500).json({ error: 'Ошибка загрузки персонажей игрока.' });
  }
});

// Удаление персонажа у игрока (только через защищённую админ-панель)
app.post('/api/admin/character/remove', requireAuth, requireStaff, async (req, res) => {
  try {
    const { nickname, world, charId } = req.body || {};
    const w = [1, 2, 3].includes(Number(world)) ? Number(world) : 1;
    const configs = w === 2 ? W2_CHAR_CONFIGS : w === 3 ? W3_CHAR_CONFIGS : req.user.role==='admin' ? [...W1_CHAR_CONFIGS,NY27.hero] : W1_CHAR_CONFIGS;
    const charCfg = configs.find(c => c.id === charId);
    if (!charCfg) return res.status(400).json({ error: 'Выбран несуществующий персонаж.' });

    const worldName = w === 2 ? 'Тайна СВО' : w === 3 ? 'Брейново' : 'Одинцово';
    const result = await applyAdminPatchToUser(req.user,
      nickname,
      { type: 'remove_char', world: w, charId, note: `Администратор удалил персонажа «${charCfg.name}» (${worldName})` },
      (s) => {
        const owned = w === 2 ? (s.world2?.chars?.[charId]?.level || 0) : w === 3 ? (s.world3?.chars?.[charId]?.level || 0) : (s.chars?.[charId]?.level || 0);
        if (owned <= 0) return 'У этого игрока нет данного персонажа.';
        return null;
      }
    );
    if (result.error) return res.status(result.status).json({ error: result.error });

    await addAdminLog(
      req.user.nickname,
      result.target.nickname,
      'REMOVE_CHAR',
      `Удалён персонаж «${charCfg.name}» (${charId}) в мире «${worldName}»`
    );
    res.json({
      ok: true,
      message: `Персонаж «${charCfg.name}» удалён у игрока ${result.target.nickname} (${worldName}).`
    });
  } catch (e) {
    console.error('Remove char error:', e);
    res.status(500).json({ error: 'Ошибка удаления персонажа.' });
  }
});

// Выдача предметов / ресурсов
app.post('/api/admin/item', requireAuth, requireStaff, async (req, res) => {
  try {
    const { nickname, world, rewardType, itemId, amount } = req.body || {};
    const w = [1, 2, 3].includes(Number(world)) ? Number(world) : 1;
    const qty = Math.max(1, Math.min(1000, Math.floor(Number(amount) || 1)));

    if (rewardType === 'resource') {
      if (w !== 1 || !VALID_W1_RESOURCES.includes(itemId)) return res.status(400).json({ error: 'Ресурсы доступны только в Мире 1.' });
    } else {
      const valid = w === 2 ? VALID_W2_ITEMS : w === 3 ? VALID_W3_ITEMS : VALID_W1_ITEMS;
      if (!valid.includes(itemId)) return res.status(400).json({ error: 'Выбран несуществующий предмет.' });
    }

    const patchType = rewardType === 'resource' ? 'resource' : 'item';
    const result = await applyAdminPatchToUser(req.user,nickname, {
      type: patchType,
      world: w,
      itemId,
      amount: qty,
      note: `Администратор выдал ${itemId} ×${qty} (Мир ${w})`
    });
    if (result.error) return res.status(result.status).json({ error: result.error });

    await addAdminLog(req.user.nickname, result.target.nickname, 'GIVE_ITEM', `Выдано ${itemId} ×${qty} (Мир ${w})`);
    res.json({ ok: true, message: `Выдано ${itemId} ×${qty} игроку ${result.target.nickname}.` });
  } catch (e) {
    res.status(500).json({ error: 'Ошибка выдачи предмета.' });
  }
});

// Полный сброс прогресса игрока по никнейму
app.post('/api/admin/reset-player', requireAuth, requireStaff, async (req, res) => {
  try {
    const { nickname } = req.body || {};
    const result = await applyAdminPatchToUser(req.user,nickname, {
      type: 'reset_all',
      note: 'Администратор сбросил весь прогресс аккаунта'
    });
    if (result.error) return res.status(result.status).json({ error: result.error });

    await addAdminLog(
      req.user.nickname,
      result.target.nickname,
      'RESET_PLAYER',
      'Полностью сброшен весь игровой прогресс (Мир 1, 2 и 3)'
    );
    res.json({ ok: true, message: `Весь прогресс игрока ${result.target.nickname} сброшен.` });
  } catch (e) {
    res.status(500).json({ error: 'Ошибка сброса прогресса игрока.' });
  }
});

// Выдача / снятие модерки (ТОЛЬКО для администратора)
app.post('/api/admin/moderator', requireAuth, requireAdmin, async (req, res) => {
  try {
    const { nickname, mode } = req.body || {};
    const lower = typeof nickname === 'string' ? nickname.trim().toLowerCase() : '';
    if (!lower) return res.status(400).json({ error: 'Укажите никнейм аккаунта.' });
    if (mode !== 'give' && mode !== 'take') return res.status(400).json({ error: 'Неверный режим операции.' });

    const newRole = mode === 'give' ? 'moderator' : 'user';
    const notice=mode==='give'?'Администратор назначил тебя модератором.':'Администратор снял с тебя роль модератора.';
    let targetNick = '';

    if (usePostgres) {
      const r = await pool.query('SELECT id, nickname, role FROM users WHERE nickname_lower = $1', [lower]);
      const target = r.rows[0];
      if (!target) return res.status(404).json({ error: 'Игрок с таким никнеймом не найден.' });
      if (target.role === 'admin') return res.status(400).json({ error: 'Нельзя изменить роль администратора.' });
      await pool.query(`WITH changed AS (UPDATE users SET role=$1,updated_at=NOW() WHERE id=$2 AND role<>'admin' RETURNING id)
        INSERT INTO player_mail(recipient,sender,nickname,role,body,style)
        SELECT id,$3,$4,'admin',$5,'{"bold":true,"color":"gold"}'::jsonb FROM changed`,[newRole,target.id,req.user.id,req.user.nickname,notice]);
      targetNick = target.nickname;
    } else {
      const target = localDb.users.find(u => u.nickname_lower === lower);
      if (!target) return res.status(404).json({ error: 'Игрок с таким никнеймом не найден.' });
      if (target.role === 'admin') return res.status(400).json({ error: 'Нельзя изменить роль администратора.' });
      target.role = newRole;
      notifyChange(req.user,target,notice);
      target.updated_at = new Date().toISOString();
      saveLocalDb();
      targetNick = target.nickname;
    }

    await addAdminLog(
      req.user.nickname,
      targetNick,
      mode === 'give' ? 'GIVE_MODERATOR' : 'TAKE_MODERATOR',
      mode === 'give' ? 'Выдана модерка' : 'Снята модерка'
    );
    res.json({
      ok: true,
      message: mode === 'give' ? `Модерка выдана игроку ${targetNick}.` : `Модерка снята с игрока ${targetNick}.`
    });
  } catch (e) {
    res.status(500).json({ error: 'Ошибка изменения роли.' });
  }
});

// Поиск игроков по базе
app.get('/api/admin/users', requireAuth, requireStaff, async (req, res) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    let rows = [];
    if (usePostgres) {
      const r = q
        ? await pool.query('SELECT id, nickname, role, avatar, w1_balance, w2_balance, w3_balance, game_state, pending_patches, created_at FROM users WHERE nickname_lower LIKE $1 ORDER BY w1_balance DESC LIMIT 30', [`%${q}%`])
        : await pool.query('SELECT id, nickname, role, avatar, w1_balance, w2_balance, w3_balance, game_state, pending_patches, created_at FROM users ORDER BY created_at DESC LIMIT 30');
      rows = r.rows;
    } else {
      rows = localDb.users
        .filter(u => !q || u.nickname_lower.includes(q))
        .slice(0, 30);
    }

    const users = rows.map(u => {
      const merged = applyAllPatches(u.game_state, u.pending_patches).state;
      const s = ensureStateSkeleton(merged);
      const w1Chars = VALID_W1_CHARS.filter(id => (s.chars?.[id]?.level || 0) > 0);
      const w2Chars = VALID_W2_CHARS.filter(id => (s.world2?.chars?.[id]?.level || 0) > 0);
      const w3Chars = VALID_W3_CHARS.filter(id => (s.world3?.chars?.[id]?.level || 0) > 0);
      return {
        id: u.id,
        nickname: u.nickname,
        role: u.role || 'user',
        avatar: u.avatar || null,
        w1Balance: Number(u.w1_balance) || 0,
        w2Balance: Number(u.w2_balance) || 0,
        w3Balance: Number(u.w3_balance ?? s.world3?.money) || 0,
        w1Chars,
        w2Chars,
        w3Chars,
        createdAt: u.created_at
      };
    });
    res.json({ users });
  } catch (e) {
    res.status(500).json({ error: 'Ошибка поиска игроков.' });
  }
});

// Журнал действий администратора
app.get('/api/admin/logs', requireAuth, requireStaff, async (req, res) => {
  try {
    if (usePostgres) {
      const r = await pool.query('SELECT * FROM admin_logs ORDER BY created_at DESC LIMIT 80');
      res.json({ logs: r.rows });
    } else {
      res.json({ logs: localDb.admin_logs.slice(0, 80) });
    }
  } catch (e) {
    res.status(500).json({ error: 'Ошибка загрузки журнала.' });
  }
});

// Учёт посещений и текущего онлайна (вызывается клиентом при входе и каждые 20 сек)
app.post('/api/stats/ping', async (req, res) => {
  try {
    const rawId = typeof req.body?.visitorId === 'string' ? req.body.visitorId.trim() : '';
    if (!rawId || rawId.length < 6 || rawId.length > 64) {
      return res.json({ ok: true });
    }
    activeVisitors.set(rawId, Date.now());
    if (!knownVisitors.has(rawId)) {
      knownVisitors.add(rawId);
      if (usePostgres) {
        await pool.query(
          'INSERT INTO game_visitors (visitor_id, first_seen_at, last_seen_at) VALUES ($1, NOW(), NOW()) ON CONFLICT (visitor_id) DO UPDATE SET last_seen_at = NOW()',
          [rawId]
        );
      } else {
        if (!Array.isArray(localDb.visitors)) localDb.visitors = [];
        if (!localDb.visitors.includes(rawId)) {
          localDb.visitors.push(rawId);
          saveLocalDb();
        }
      }
    }
    res.json({ ok: true });
  } catch (e) {
    res.json({ ok: true });
  }
});

// Статистика игроков для админ-панели (всего за всё время + онлайн сейчас)
app.get('/api/admin/stats', requireAuth, requireStaff, async (req, res) => {
  try {
    const cutoff = Date.now() - 45000;
    for (const [id, ts] of activeVisitors.entries()) {
      if (ts < cutoff) activeVisitors.delete(id);
    }
    const onlineNow = activeVisitors.size;

    let totalPlayers = 0;
    let totalVisitors = 0;
    if (usePostgres) {
      const vRes = await pool.query('SELECT COUNT(*)::int AS cnt FROM game_visitors');
      const uRes = await pool.query('SELECT COUNT(*)::int AS cnt FROM users');
      totalVisitors = vRes.rows[0]?.cnt || 0;
      totalPlayers = uRes.rows[0]?.cnt || 0;
    } else {
      totalVisitors = Array.isArray(localDb.visitors) ? localDb.visitors.length : 0;
      totalPlayers = Array.isArray(localDb.users) ? localDb.users.length : 0;
    }

    res.json({ totalPlayers, totalVisitors, onlineNow });
  } catch (e) {
    res.status(500).json({ error: 'Ошибка загрузки статистики.' });
  }
});

const initMail = require('./mail-server')(app, {
  requireAuth, checkRateLimit, saveLocalDb, db: () => ({pool, local:localDb})
});

// Отдача главной страницы игры
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

const server = app.listen(PORT, '0.0.0.0', () => {
  console.log(`🚀 Сервер «KochGame» запущен на порту ${PORT}`);
});

initDatabase()
  .then(() => {
    dbReady = true;
    console.log('✅ База данных готова к работе');
    setInterval(() => { ensureWeeklyRewardsFinalized().catch(() => {}); }, 60 * 1000);
  })
  .catch((err) => {
    console.error('❌ Ошибка запуска сервера:', err);
    server.close(() => process.exit(1));
  });

process.on('SIGTERM', () => {
  server.close(() => process.exit(0));
});
