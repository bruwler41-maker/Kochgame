// Экономические данные, общие для сервера: доходы персонажей, банки, боссы, скины.
// Значения должны совпадать с клиентскими CHARACTERS_DATA / WORLD2_CHARACTERS_DATA /
// WORLD3_CHARACTERS_DATA и SKINS_DATA в index.html.

const RARITY_MULT = [1, 1.2, 1.5, 1.9, 2.5, 3.4, 4.8];
const CHAR_INCOME_WEIGHT = 0.5;
const BUSINESS_INCOME_WEIGHT = 0.35;
const BUSINESS_OFFLINE_RATE = 0.1;
const MAX_CHAR_LEVEL = 100;
// Мир 3 — эндгейм: доход намеренно ниже, чтобы 1 трлн накапливался заметно дольше.
const WORLD3_INCOME_MULT = 0.02;

const WORLD_CHARACTERS = {
  1: [
    { id: 'koch', baseIncome: 6, incomeGrowth: 1.26, rarity: 1, bankSeconds: 600, skillBonus: 0.25 },
    { id: 'kabel', baseIncome: 115, incomeGrowth: 1.28, rarity: 2, bankSeconds: 600, skillBonus: 0.30 },
    { id: 'tymofey', baseIncome: 1850, incomeGrowth: 1.30, rarity: 3, bankSeconds: 600, skillBonus: 0.35 },
    { id: 'ronnie', baseIncome: 29000, incomeGrowth: 1.32, rarity: 4, bankSeconds: 600, skillBonus: 0.40 },
    { id: 'panther', baseIncome: 480000, incomeGrowth: 1.35, rarity: 4, bankSeconds: 600, skillBonus: 0.50 },
    { id: 'boss_bog', baseIncome: 2000000, incomeGrowth: 1.0, rarity: 4, bankSeconds: 900, skillBonus: 0, isBoss: true }
  ],
  2: [
    { id: 'ne_nado', baseIncome: 7, incomeGrowth: 1.25, rarity: 0, bankSeconds: 600, skillBonus: 0.25 },
    { id: 'lopata', baseIncome: 85, incomeGrowth: 1.27, rarity: 1, bankSeconds: 600, skillBonus: 0.30 },
    { id: 'pereday_privet', baseIncome: 1150, incomeGrowth: 1.29, rarity: 3, bankSeconds: 600, skillBonus: 0.35 },
    { id: 'fidi_midi', baseIncome: 15500, incomeGrowth: 1.31, rarity: 4, bankSeconds: 600, skillBonus: 0.40 },
    { id: 'maksym', baseIncome: 210000, incomeGrowth: 1.33, rarity: 4, bankSeconds: 600, skillBonus: 0.45 },
    { id: 'prizrak', baseIncome: 2900000, incomeGrowth: 1.35, rarity: 4, bankSeconds: 600, skillBonus: 0.55 },
    { id: 'boss_pallaich', baseIncome: 200000000, incomeGrowth: 1.0, rarity: 4, bankSeconds: 900, skillBonus: 0, isBoss: true }
  ],
  3: [
    { id: 'w3_el_kochitos', baseIncome: 20000000, incomeGrowth: 1.26, rarity: 0, bankSeconds: 600, skillBonus: 0.25 },
    { id: 'w3_el_patronus', baseIncome: 120000000, incomeGrowth: 1.27, rarity: 1, bankSeconds: 600, skillBonus: 0.30 },
    { id: 'w3_timodzhons', baseIncome: 800000000, incomeGrowth: 1.28, rarity: 2, bankSeconds: 600, skillBonus: 0.35 },
    { id: 'w3_balerina_panterina', baseIncome: 6000000000, incomeGrowth: 1.29, rarity: 3, bankSeconds: 600, skillBonus: 0.40 },
    { id: 'w3_panterina_ebina', baseIncome: 40000000000, incomeGrowth: 1.30, rarity: 4, bankSeconds: 600, skillBonus: 0.50 },
    { id: 'boss_la_suicide', baseIncome: 50000000000, incomeGrowth: 1.0, rarity: 4, bankSeconds: 900, skillBonus: 0, isBoss: true }
  ]
};

const WORLD_ITEMS_BONUS = {
  1: {
    item_birch_leaf: 0.03,
    item_school_badge: 0.04,
    item_gold_coin: 0.06,
    item_silver_ring: 0.08,
    item_cheese_box: 0.10,
    item_tactical_vest: 0.13,
    item_banya_hat: 0.16,
    item_gold_ingot: 0.20,
    item_panther_glasses: 0.25,
    item_odintsovo_crown: 0.35
  },
  2: {
    w2_item_glasses: 0.04,
    w2_item_shovel: 0.06,
    w2_item_megaphone: 0.09,
    w2_item_midi: 0.14,
    w2_item_doll: 0.22,
    w2_item_ghillie: 0.35
  },
  3: {
    w3_item_birch_broom: 0.03,
    w3_item_steam_crystal: 0.05,
    w3_item_tactical_mouse: 0.06,
    w3_item_neon_hoodie: 0.08,
    w3_item_golden_deagle: 0.15,
    w3_item_copper_pickaxe: 0.09,
    w3_item_ore_lamp: 0.11,
    w3_item_copper_crown: 0.16,
    w3_item_cottage_key: 0.10,
    w3_item_coffee_gold: 0.12,
    w3_item_husband_card: 0.18,
    w3_item_brain_crown: 0.30
  }
};

const ACHIEVEMENT_BONUS = {
  ach_first_char: 0.05,
  ach_5_biz: 0.08,
  ach_10_cases: 0.10,
  ach_millionaire: 0.12,
  ach_billionaire: 0.15
};

const WORLD_BOSSES = {
  1: {
    id: 'boss_bog',
    world: 1,
    name: 'Бог',
    title: 'Босс Мира 1',
    photo: 'assets/bosses/boss_w1_bog.webp?v=2',
    cost: 250000000,
    cooldownMs: 10 * 60 * 1000,
    desc: 'Все герои Одинцово несут Бога к кушетке. Он вырывается — удержи его в выделенной зоне.'
  },
  2: {
    id: 'boss_pallaich',
    world: 2,
    name: 'Паллаич Движухин',
    title: 'Босс Мира 2',
    photo: 'assets/bosses/boss_w2_pallaich.webp?v=2',
    cost: 100000000000,
    cooldownMs: 10 * 60 * 1000,
    desc: 'Управляй Призраком Бахмута и уклоняйся от лазеров из глаз 60 секунд.'
  },
  3: {
    id: 'boss_la_suicide',
    world: 3,
    name: 'Ла Суицид Комбинасьёнэ',
    title: 'Босс Мира 3',
    photo: 'assets/bosses/boss_w3_la_suicide.webp?v=2',
    cost: 5000000000000,
    cooldownMs: 10 * 60 * 1000,
    desc: 'Пройди 10 волн аркадной перестрелки. На все волны — только 3 промаха.'
  }
};

const WORLD_UNLOCK_COST = {
  2: 1000000000,
  3: 1000000000000
};

const SKINS = [
  { id: 'skin_kobigul', name: 'Кобигуль', charId: 'kabel', photo: 'assets/skins/skin_guli_kobigul.webp?v=2', price: 75000, desc: 'Гули-коллекция: Кабэль примеряет белые волосы и кагуне.' },
  { id: 'skin_koch_kaneki', name: 'Коч Канеки', charId: 'koch', photo: 'assets/skins/skin_guli_koch_kaneki.webp?v=2', price: 3000, desc: 'Гули-коллекция: Коч Братан становится Кочем Канеки.' },
  { id: 'skin_timogul', name: 'Тимогуль', charId: 'tymofey', photo: 'assets/skins/skin_guli_timogul.webp?v=2', price: 1350000, desc: 'Гули-коллекция: Тымофэй с кагуне и тактическим жилетом.' },
  { id: 'skin_ronnie', name: 'Ронни КанекоВИЧ', charId: 'ronnie', photo: 'assets/skins/skin_guli_ronnie.webp?v=2', price: 22500000, desc: 'Гули-коллекция: Ронни Макаронни в образе Канеки.' },
  { id: 'skin_panteragul', name: 'ПантераГуль', charId: 'panther', photo: 'assets/skins/skin_guli_panteragul.webp?v=2', price: 360000000, desc: 'Гули-коллекция: Пантера с белыми волосами и кагуне.' },
  { id: 'skin_boss_bob', name: 'Боб', charId: 'boss_bog', photo: 'assets/skins/skin_boss_bob.webp?v=2', price: 2500000000, desc: 'Скин босса: ананас Боб с очками и маской «БОГ».', requiresBoss: 1 }
];

module.exports = {
  RARITY_MULT,
  CHAR_INCOME_WEIGHT,
  BUSINESS_INCOME_WEIGHT,
  BUSINESS_OFFLINE_RATE,
  MAX_CHAR_LEVEL,
  WORLD_CHARACTERS,
  WORLD_ITEMS_BONUS,
  ACHIEVEMENT_BONUS,
  WORLD_BOSSES,
  WORLD_UNLOCK_COST,
  WORLD3_INCOME_MULT,
  SKINS
};
