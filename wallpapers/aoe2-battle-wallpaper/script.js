let uidCounter = 0;
const REMOTE_ASSET_BASE = "https://aoe2-battle-wallpaper.microdust.workers.dev/";

function remoteAssetUrl(path) {
    return new URL(path, REMOTE_ASSET_BASE).href;
}

// =========================================================================
// 【Wallpaper Engine 設定參數與監聽器】
// =========================================================================
const WE_CONFIG = {
    language: "auto",
    resMin: 1200,          // 資源預算下限（肉+木+金+石）
    resMax: 2400,          // 資源預算上限
    ageMinId: 0,           // 時代下限 (0: 黑暗 ~ 6: 帝王後期)
    ageMaxId: 6,           // 時代上限
    unitTypesMin: 2,       // 最少兵種種類
    unitTypesMax: 3,       // 最多兵種種類
    uuWeightMult: 2.0      // 城堡特殊兵出現機率加成倍率 (1.0 = 正常，5.0 = 必定出現)
};

window.wallpaperPropertyListener = {
    applyUserProperties: function (properties) {
        let languageChanged = false;
        if (properties.language) {
            const language = String(properties.language.value);
            if (language === "auto" || LOCALE_CODES.has(language)) {
                languageChanged = language !== WE_CONFIG.language;
                WE_CONFIG.language = language;
            } else {
                console.error("不支援的語言設定:", language);
            }
        }
        if (properties.res_min) WE_CONFIG.resMin = properties.res_min.value;
        if (properties.res_max) WE_CONFIG.resMax = properties.res_max.value;
        if (properties.age_min) WE_CONFIG.ageMinId = parseInt(properties.age_min.value, 10);
        if (properties.age_max) WE_CONFIG.ageMaxId = parseInt(properties.age_max.value, 10);
        if (properties.unit_types_min) WE_CONFIG.unitTypesMin = properties.unit_types_min.value;
        if (properties.unit_types_max) WE_CONFIG.unitTypesMax = properties.unit_types_max.value;
        if (properties.uu_weight_mult) WE_CONFIG.uuWeightMult = properties.uu_weight_mult.value;

        // 防呆校正：下限不能超過上限
        if (WE_CONFIG.resMin > WE_CONFIG.resMax) WE_CONFIG.resMin = WE_CONFIG.resMax;
        if (WE_CONFIG.ageMinId > WE_CONFIG.ageMaxId) WE_CONFIG.ageMinId = WE_CONFIG.ageMaxId;
        if (WE_CONFIG.unitTypesMin > WE_CONFIG.unitTypesMax) WE_CONFIG.unitTypesMin = WE_CONFIG.unitTypesMax;

        if (languageChanged) {
            applyLanguagePreference().catch(err => {
                console.error("切換語言失敗:", err);
            });
        } else {
            triggerPrepareNext();
        }
    }
};

// =========================================================================
// 【世界正規化系統（Normalized World Engine）】
// =========================================================================
const SPRITE_REF_TILE = 56.0;
const ISO_Y_SQUASH    = 0.58;   // 等角透視 Y 軸視覺壓縮比
const ISO_COMBAT_SQUASH = 1.4;
const GAME_SPEED = 1.7;

const SPEED_ARROW  = 7.0;
const SPEED_BOLT   = 6.0;
const SPEED_BULLET = 5.5;
const SPEED_CANNON = 4.0;
const SPEED_ROCK   = 3.5;

const ARENA_CONFIG = {
    widthTiles: 15.0,
    heightTiles: 8.5
};

const AGES = [
    { id: 0, stage: "dark", isLate: false, techTier: 0, weight: 5 },
    { id: 1, stage: "feudal", isLate: false, techTier: 0, weight: 8 },
    { id: 2, stage: "feudal", isLate: true, techTier: 1, weight: 13 },
    { id: 3, stage: "castle", isLate: false, techTier: 1, weight: 18 },
    { id: 4, stage: "castle", isLate: true, techTier: 2, weight: 24 },
    { id: 5, stage: "imperial", isLate: false, techTier: 2, weight: 18 },
    { id: 6, stage: "imperial", isLate: true, techTier: 3, weight: 14 }
];

const AGE_STAGE_INDEX = { dark: 0, feudal: 1, castle: 2, imperial: 3 };
const LOCALE_CODES = new Set(["br", "de", "en", "es", "fr", "hi", "it", "jp", "ko", "ms", "mx", "pl", "ru", "tr", "tw", "vi", "zh"]);

const AVAILABLE_UNIT_IDS = [
    4, 5, 6, 7, 8, 11, 24, 25, 36, 38, 39, 40, 41, 46, 73, 74, 75, 77, 93, 185, 207, 232, 239, 279, 
    280, 281, 282, 283, 291, 329, 330, 358, 359, 422, 432, 441, 448, 473, 474, 492, 530, 531, 534, 
    542, 546, 548, 550, 553, 554, 555, 556, 557, 558, 559, 560, 561, 567, 569, 588, 629, 692, 694, 
    725, 726, 731, 751, 752, 753, 755, 757, 759, 761, 763, 765, 771, 773, 827, 829, 866, 868, 869, 
    871, 873, 875, 876, 878, 879, 881, 882, 886, 887, 929, 1001, 1003, 1007, 1009, 1010, 1012, 1013, 
    1015, 1016, 1018, 1120, 1122, 1123, 1125, 1126, 1128, 1129, 1131, 1132, 1134, 1155, 1225, 1227, 
    1228, 1230, 1231, 1233, 1234, 1236, 1252, 1253, 1254, 1255, 1258, 1260, 1370, 1372, 1655, 1657, 
    1658, 1659, 1660, 1661, 1699, 1701, 1703, 1704, 1706, 1707, 1709, 1735, 1737, 1741, 1743, 1744, 
    1746, 1747, 1749, 1751, 1753, 1755, 1759, 1761, 1786, 1787, 1788, 1790, 1792, 1793, 1800, 1802, 
    1803, 1805, 1813, 1901, 1903, 1904, 1907, 1908, 1910, 1920, 1922, 1923, 1942, 1944, 1946, 1949, 
    1951, 1952, 1954, 1959, 1961, 1962, 1966, 1968, 1970, 1974, 1978, 2550, 2552, 2554, 2562, 2564, 
    2566, 2568, 2569, 2571, 2579, 2581, 2582, 2584, 2586, 2587, 2588, 2700, 2701, 2703, 2704, 2705, 
    2706, 2708, 2709, 2711, 2712
];
const AVAILABLE_SET = new Set(AVAILABLE_UNIT_IDS);
const SKIP_RANDOM_DRAFT_IDS = new Set([1252, 1253]);

const UNIT_GROUPS = {
    MILITIA: new Set([74, 75, 77, 473, 567]),
    SCOUT: new Set([448, 546, 441]),
    KNIGHT: new Set([38, 283, 569]),
    CAMEL: new Set([1755, 329, 330]),
    SPEAR: new Set([93, 358, 359]),
    FOOT_ARCHER: new Set([4, 24, 492, 8, 530, 73, 559, 1129, 1131, 1968, 1970, 2582, 2584]),
    SKIRMISHER: new Set([7, 6, 1155, 1010, 1012, 2569, 2571]),
    CAV_ARCHER: new Set([39, 474, 11, 561, 1007, 1009, 1231, 1233, 1952, 2708, 2709]),
    EAGLE: new Set([751, 753, 752]),
    ELEPHANT: new Set([239, 558, 873, 875, 1120, 1122, 1132, 1134, 1744, 1746]),
    BATTLE_ELEPHANT: new Set([1132, 1134]),
    SCORPION: new Set([279, 542, 1120, 1122]),
    MANGONEL: new Set([280, 550, 588]),
    TREBUCHET: new Set([1923, 1942]),
    GUNPOWDER: new Set([5, 36, 46, 557, 771, 773, 1001, 1003, 1704, 1706, 1709, 1901, 1903, 1904, 1907, 1911]),
    SLINGER: new Set([185]),
    PAIR_TRAINED: new Set([2582, 2584]),
    STABLE_UNITS: new Set([448, 546, 441, 38, 283, 569, 1755, 329, 330, 1370, 1372, 1944, 1946]),
    THUMB_RING_ELIGIBLE: new Set([
        4, 24, 492, 8, 530, 73, 559, 1129, 1131, 1968, 1970, 2582, 2584,
        39, 474, 11, 561, 1007, 1009, 1231, 1233, 1952, 2708, 2709,
        763, 765, 827, 829, 866, 868, 873, 875, 1759, 1761
    ])
};

const IGNORED_ATK_CLASSES = new Set([3, 4, 11, 13, 18, 21, 22, 26, 31, 33]);

// 特殊能力規格庫
const UNIT_ABILITIES = {
    1901: { charge: { type: "ranged_volley", count: 3, perDmg: 3, range: 4.5 } },
    1903: { charge: { type: "ranged_volley", count: 3, perDmg: 4, range: 4.8 } },
    1751: { charge: { type: "projectile_shield" } },
    1753: { charge: { type: "projectile_shield" } },
    1655: { charge: { type: "melee_charge", bonusDmg: 20 } },
    1657: { charge: { type: "melee_charge", bonusDmg: 25 } },
    1735: { charge: { type: "melee_aoe_charge", bonusDmg: 12, splashRadius: 0.85, splashRatio: 0.55 } },
    1737: { charge: { type: "melee_aoe_charge", bonusDmg: 16, splashRadius: 0.95, splashRatio: 0.60 } },
    1908: { charge: { type: "melee_shield" } },
    1910: { charge: { type: "melee_shield" } },
    // 日本武士：衝鋒速度 +25%，第一擊 +1 傷害，冷卻 30 秒
    291:  { charge: { type: "speed_charge", maxMs: 30000, triggerMinRange: 2.0, triggerMaxRange: 6.0, speedMult: 1.25, bonusDmg: 1, startReady: true } },
    560:  { charge: { type: "speed_charge", maxMs: 30000, triggerMinRange: 2.0, triggerMaxRange: 7.0, speedMult: 1.25, bonusDmg: 1, startReady: true } },
    // 阿茲特克豹勇士：擊殺單位 +1 攻擊力，上限 +4
    725:  { killBuff: { maxBonus: 4 } },
    726:  { killBuff: { maxBonus: 4 } },
    1920: { bleed: { dmg: 9, ms: 3000 } },
    1922: { bleed: { dmg: 9, ms: 3000 } },
    239:  { trample: { ratio: 0.50, flat: 0, radius: 0.60 } },
    558:  { trample: { ratio: 0.50, flat: 0, radius: 0.65 } },
    1132: { trample: { ratio: 0.25, flat: 0, radius: 0.50 } },
    1134: { trample: { ratio: 0.25, flat: 0, radius: 0.55 } },
    1746: { trample: { ratio: 0.33, flat: 0, radius: 0.85 } },
    1225: { dismountId: 1252 },
    1227: { dismountId: 1253 },
    41:   { regenPerSec: 1.5 },
    694:  { regenPerSec: 2.0 },
    1234: { ignoreArmor: true },
    1236: { ignoreArmor: true },
    1701: { armorStrip: 1 },
    1703: { armorStrip: 1 }
};

const CIV_BONUSES = {
    "Britons": (u, cfg, stageIdx) => {
        if (UNIT_GROUPS.FOOT_ARCHER.has(u.id)) {
            if (stageIdx === 2) cfg.reach += 1.0;
            else if (stageIdx >= 3) cfg.reach += 2.0;
        }
    },
    "Franks": (u, cfg, stageIdx) => {
        if (stageIdx >= 1 && cfg.isCavalry) cfg.hp = Math.round(cfg.hp * 1.20);
    },
    "Teutons": (u, cfg, stageIdx) => {
        if ((cfg.isInfantry || cfg.isCavalry) && !UNIT_GROUPS.SCOUT.has(u.id)) {
            if (stageIdx === 2) cfg.armours[4] = (cfg.armours[4] || 0) + 1;
            else if (stageIdx >= 3) cfg.armours[4] = (cfg.armours[4] || 0) + 2;
        }
    },
    "Japanese": (u, cfg, stageIdx) => {
        if (stageIdx >= 1 && cfg.isInfantry) cfg.reloadTime *= 0.75;
    },
    "Saracens": (u, cfg, stageIdx) => {
        if (stageIdx >= 1 && UNIT_GROUPS.CAMEL.has(u.id)) cfg.hp = Math.round(cfg.hp * 1.25);
    },
    "Turks": (u, cfg, stageIdx) => {
        if (cfg.isGunpowder) cfg.hp = Math.round(cfg.hp * 1.25);
        if (UNIT_GROUPS.SCOUT.has(u.id)) cfg.armours[3] = (cfg.armours[3] || 0) + 1;
    },
    "Vikings": (u, cfg, stageIdx) => {
        if (stageIdx >= 1 && cfg.isInfantry) cfg.hp = Math.round(cfg.hp * 1.20);
    },
    "Mongols": (u, cfg, stageIdx) => {
        if (UNIT_GROUPS.CAV_ARCHER.has(u.id)) cfg.reloadTime *= 0.80;
        if (stageIdx >= 2 && (UNIT_GROUPS.SCOUT.has(u.id) || [1370, 1372].includes(u.id))) {
            cfg.hp = Math.round(cfg.hp * 1.30);
        }
    },
    "Celts": (u, cfg, stageIdx) => {
        if (stageIdx >= 1 && cfg.isInfantry) cfg.speed *= 1.15;
        if (cfg.isSiege) cfg.reloadTime *= 0.80;
    },
    "Spanish": (u, cfg, stageIdx) => {
        if (cfg.isGunpowder) cfg.reloadTime *= 0.85;
    },
    "Italians": (u, cfg, stageIdx) => {
        if (UNIT_GROUPS.FOOT_ARCHER.has(u.id)) {
            cfg.armours[4] = (cfg.armours[4] || 0) + 1;
            cfg.armours[3] = (cfg.armours[3] || 0) + 1;
        }
    },
    "Hindustanis": (u, cfg, stageIdx) => {
        if (UNIT_GROUPS.CAMEL.has(u.id)) cfg.reloadTime *= 0.83;
        if (cfg.isGunpowder) {
            cfg.armours[4] = (cfg.armours[4] || 0) + 1;
            cfg.armours[3] = (cfg.armours[3] || 0) + 1;
        }
    },
    "Ethiopians": (u, cfg, stageIdx) => {
        if (UNIT_GROUPS.FOOT_ARCHER.has(u.id)) cfg.reloadTime *= 0.85;
    },
    "Malians": (u, cfg, stageIdx) => {
        if (stageIdx >= 1 && cfg.isInfantry && !UNIT_GROUPS.EAGLE.has(u.id)) {
            cfg.armours[3] = (cfg.armours[3] || 0) + stageIdx;
        }
    },
    "Khmer": (u, cfg, stageIdx) => {
        if (UNIT_GROUPS.BATTLE_ELEPHANT.has(u.id)) cfg.speed *= 1.10;
        if ([279, 542].includes(u.id)) cfg.reach += 1.0;
    },
    "Burmese": (u, cfg, stageIdx) => {
        if (stageIdx >= 1 && cfg.isInfantry) cfg.atk += stageIdx;
    },
    "Vietnamese": (u, cfg, stageIdx) => {
        if (UNIT_GROUPS.FOOT_ARCHER.has(u.id) || UNIT_GROUPS.SKIRMISHER.has(u.id) || [39, 474].includes(u.id)) {
            cfg.hp = Math.round(cfg.hp * 1.20);
        }
    },
    "Cumans": (u, cfg, stageIdx) => {
        if (stageIdx >= 1 && cfg.isCavalry) cfg.speed *= (1 + 0.05 * stageIdx);
    },
    "Lithuanians": (u, cfg, stageIdx) => {
        if (UNIT_GROUPS.SPEAR.has(u.id) || UNIT_GROUPS.SKIRMISHER.has(u.id)) cfg.speed *= 1.10;
        if ((UNIT_GROUPS.KNIGHT.has(u.id) || [1234, 1236].includes(u.id)) && stageIdx >= 2) {
            cfg.atk += (stageIdx >= 3) ? 3 : 2;
        }
    },
    "Sicilians": (u, cfg, stageIdx) => {
        if (!cfg.isSiege) cfg.bonusDmgMult = 0.67;
    },
    "Bohemians": (u, cfg, stageIdx) => {
        if (UNIT_GROUPS.SPEAR.has(u.id)) {
            cfg.bonusAttacks.forEach(b => { b.Amount = Math.round(b.Amount * 1.25); });
        }
    },
    "Dravidians": (u, cfg, stageIdx) => {
        if (UNIT_GROUPS.SKIRMISHER.has(u.id) || [873, 875].includes(u.id)) cfg.reloadTime *= 0.80;
    },
    "Bengalis": (u, cfg, stageIdx) => {
        if (UNIT_GROUPS.ELEPHANT.has(u.id)) cfg.bonusDmgMult = 0.75;
    },
    "Gurjaras": (u, cfg, stageIdx) => {
        if (stageIdx >= 1 && cfg.isCavalry) {
            const mult = (stageIdx === 1) ? 1.20 : (stageIdx === 2 ? 1.30 : 1.40);
            cfg.bonusAttacks.forEach(b => { b.Amount = Math.round(b.Amount * mult); });
        }
    },
    "Romans": (u, cfg, stageIdx) => {
        if (cfg.isInfantry) {
            cfg.armours[4] = (cfg.armours[4] || 0) + (cfg.blacksmithMeleeArmor || 0);
            cfg.armours[3] = (cfg.armours[3] || 0) + (cfg.blacksmithPierceArmor || 0);
        }
    },
    "Georgians": (u, cfg, stageIdx) => {
        if (stageIdx >= 1 && cfg.isCavalry) {
            cfg.regenPerSec = (cfg.regenPerSec || 0) + (stageIdx * 0.12);
        }
    },
    "Shu": (u, cfg, stageIdx) => {
        if (cfg.isSiege) cfg.speed *= (stageIdx >= 3 ? 1.15 : 1.10);
    },
    "Wei": (u, cfg, stageIdx) => {
        if ([1944, 1946, 1949, 1951].includes(u.id) && stageIdx >= 2) {
            cfg.hp = Math.round(cfg.hp * (stageIdx >= 3 ? 1.30 : 1.15));
        }
    },
    "Wu": (u, cfg, stageIdx) => {
        if (stageIdx >= 1 && cfg.isInfantry) {
            cfg.regenPerSec = (cfg.regenPerSec || 0) + (stageIdx * 0.17);
        }
    },
    "Jurchens": (u, cfg, stageIdx) => {
        if (stageIdx >= 1 && (cfg.isCavalry || [1901, 1903].includes(u.id))) cfg.reloadTime *= 0.83;
    },
    "Khitans": (u, cfg, stageIdx) => {
        if (cfg.isInfantry || cfg.isCavalry) {
            cfg.atk += (cfg.blacksmithMeleeAtk || 0);
        }
    }
};

const CIV_CROWN_TECH_EFFECTS = {
    "Britons": {
        silver: { apply: (u, cfg) => { if (UNIT_GROUPS.FOOT_ARCHER.has(u.id)) cfg.reach += 1.0; } },
        gold:   { apply: (u, cfg) => { if (cfg.isSiege) cfg.splashScale *= 1.25; } }
    },
    "Franks": {
        silver: { apply: (u, cfg) => { if (cfg.isCavalry) cfg.reloadTime *= 0.9; } }
    },
    "Goths": {
        silver: { apply: (u, cfg) => { if (cfg.isInfantry) cfg.atk += 1; } },
        gold:   { apply: (u, cfg) => { if (cfg.isInfantry) cfg.reloadTime *= 0.85; } }
    },
    "Teutons": {
        gold:   { apply: (u, cfg) => { if (cfg.isSiege) cfg.armours[4] = (cfg.armours[4] || 0) + 4; } }
    },
    "Japanese": {
        gold:   { apply: (u, cfg) => { if (UNIT_GROUPS.TREBUCHET.has(u.id)) cfg.reloadTime *= 0.75; } }
    },
    "Chinese": {
        gold:   { apply: (u, cfg) => {
            if ([73, 559].includes(u.id)) cfg.atk += 2;
            if (UNIT_GROUPS.SCORPION.has(u.id)) cfg.atk += 4;
            if ([1904, 1907].includes(u.id)) cfg.atk += 1;
        }}
    },
    "Byzantines": {
        gold:   { apply: (u, cfg) => {
            if ([40, 553].includes(u.id)) {
                u.addBonusAttack(1, 6);
                cfg.trample = { ratio: 0, flat: 5, radius: 0.65 };
            }
        }}
    },
    "Persians": {
        silver: { apply: (u, cfg) => { if (UNIT_GROUPS.FOOT_ARCHER.has(u.id)) cfg.reach += 1.0; } }
    },
    "Saracens": {
        gold:   { apply: (u, cfg) => { if (UNIT_GROUPS.MANGONEL.has(u.id)) cfg.atk = Math.round(cfg.atk * 1.15); } }
    },
    "Turks": {
        gold:   { apply: (u, cfg) => { if ([36, 1709].includes(u.id)) cfg.reach += 2.0; } }
    },
    "Vikings": {
        gold:   { apply: (u, cfg) => { if (UNIT_GROUPS.FOOT_ARCHER.has(u.id)) cfg.atk += 1; } }
    },
    "Mongols": {
        gold:   { apply: (u, cfg) => { if (cfg.isSiege) cfg.speed *= 1.5; } }
    },
    "Celts": {
        gold:   { apply: (u, cfg) => { if (cfg.isSiege) cfg.hp = Math.round(cfg.hp * 1.4); } }
    },
    "Spanish": {
        gold:   { apply: (u, cfg) => { if (cfg.isGunpowder) cfg.atk += 2; } }
    },
    "Aztecs": {
        silver: { apply: (u, cfg) => { if (UNIT_GROUPS.SKIRMISHER.has(u.id)) { cfg.atk += 1; cfg.reach += 1.0; } } },
        gold:   { apply: (u, cfg) => { if (cfg.isInfantry) cfg.atk += 4; } }
    },
    "Mayans": {
        silver: { apply: (u, cfg) => { if (UNIT_GROUPS.SKIRMISHER.has(u.id)) cfg.extraProjectile = true; } },
        gold:   { apply: (u, cfg) => { if (UNIT_GROUPS.EAGLE.has(u.id)) cfg.hp += 40; } }
    },
    "Huns": {
        silver: { apply: (u, cfg) => { if ([755, 757].includes(u.id)) cfg.atk += 2; } }
    },
    "Koreans": {
        gold:   { apply: (u, cfg) => {
            if (UNIT_GROUPS.MANGONEL.has(u.id)) cfg.reach += 1.0;
            if ([1904, 1907].includes(u.id)) { cfg.reach += 1.0; cfg.extraRockets = 6; }
        }}
    },
    "Italians": {
        silver: { apply: () => {} },
        gold:   { apply: (u, cfg) => {
            if (u.id === 5) {
                cfg.accuracy = Math.max(cfg.accuracy || 75, 90);
                cfg.passThroughRatio = 0.15;
            }
        }}
    },
    "Hindustanis": {
        gold:   { apply: (u, cfg) => { if ([5].includes(u.id)) cfg.reach += 2.0; } }
    },
    "Incas": {
        silver: { apply: (u, cfg) => { if (UNIT_GROUPS.SKIRMISHER.has(u.id) || UNIT_GROUPS.SLINGER.has(u.id)) { cfg.minRange = 0; if (UNIT_GROUPS.SLINGER.has(u.id)) cfg.atk += 1; } } },
        gold:   { apply: (u, cfg) => {
            if (UNIT_GROUPS.SLINGER.has(u.id) || [879, 881].includes(u.id) || UNIT_GROUPS.EAGLE.has(u.id)) {
                cfg.armours[4] = (cfg.armours[4] || 0) + 1;
                cfg.armours[3] = (cfg.armours[3] || 0) + 2;
            }
        }}
    },
    "Magyars": {
        gold:   { apply: (u, cfg) => { if (UNIT_GROUPS.CAV_ARCHER.has(u.id)) { cfg.atk += 1; cfg.reach += 1.0; } } }
    },
    "Slavs": {
        gold:   { apply: (u, cfg) => {
            if (cfg.isInfantry) cfg.trample = { ratio: 0, flat: 5, radius: 0.60 };
        }}
    },
    "Portuguese": {
        gold:   { apply: (u, cfg) => {
            if (cfg.isGunpowder) {
                cfg.projectileSpeedMult *= 1.3;
                cfg.hasBallistics = true;
                cfg.accuracy = 100;
            }
        }}
    },
    "Ethiopians": {
        gold:   { apply: (u, cfg) => { if (cfg.isSiege) cfg.splashScale *= 1.4; } }
    },
    "Malians": {
        gold:   { apply: (u, cfg) => { if (cfg.isCavalry) cfg.atk += 5; } }
    },
    "Berbers": {
        gold:   { apply: (u, cfg) => { if ([329, 330, 1007, 1009].includes(u.id)) cfg.regenPerSec = (cfg.regenPerSec || 0) + 1.5; } }
    },
    "Khmer": {
        silver: { apply: (u, cfg) => { if ([1132, 1134].includes(u.id)) cfg.atk += 3; } },
        gold:   { apply: (u, cfg) => { if (UNIT_GROUPS.SCORPION.has(u.id)) cfg.extraProjectile = true; } }
    },
    "Malay": {
        gold:   { apply: (u, cfg) => { if (UNIT_GROUPS.MILITIA.has(u.id)) cfg.atk += 2; } }
    },
    "Burmese": {
        silver: { apply: (u, cfg) => { if (cfg.isCavalry) u.addBonusAttack(15, 4); } },
        gold:   { apply: (u, cfg) => {
            if ([1132, 1134].includes(u.id)) {
                cfg.armours[4] = (cfg.armours[4] || 0) + 1;
                cfg.armours[3] = (cfg.armours[3] || 0) + 1;
            }
        }}
    },
    "Vietnamese": {
        silver: { apply: (u, cfg) => { if ([1132, 1134].includes(u.id)) cfg.hp += 100; } }
    },
    "Bulgarians": {
        silver: { apply: (u, cfg) => { if (cfg.isCavalry) cfg.reloadTime *= 0.75; } },
        gold:   { apply: (u, cfg) => { if (UNIT_GROUPS.MILITIA.has(u.id)) cfg.armours[4] = (cfg.armours[4] || 0) + 5; } }
    },
    "Tatars": {
        silver: { apply: (u, cfg) => {
            if (UNIT_GROUPS.CAV_ARCHER.has(u.id) || UNIT_GROUPS.SCOUT.has(u.id) || [1370, 1372].includes(u.id)) {
                cfg.armours[4] = (cfg.armours[4] || 0) + 1;
                cfg.armours[3] = (cfg.armours[3] || 0) + 1;
            }
        }},
        gold:   { apply: (u, cfg) => { if (UNIT_GROUPS.TREBUCHET.has(u.id)) cfg.reach += 2.0; } }
    },
    "Lithuanians": {
        gold:   { apply: (u, cfg) => { if (UNIT_GROUPS.SPEAR.has(u.id) || UNIT_GROUPS.SKIRMISHER.has(u.id)) cfg.armours[3] = (cfg.armours[3] || 0) + 2; } }
    },
    "Burgundians": {
        gold:   { apply: (u, cfg) => { if (cfg.isCavalry) cfg.atk += 1; } }
    },
    "Sicilians": {
        gold:   { apply: (u, cfg) => {
            if (UNIT_GROUPS.KNIGHT.has(u.id)) {
                cfg.armours[4] = (cfg.armours[4] || 0) + 1;
                cfg.armours[3] = (cfg.armours[3] || 0) + 2;
            }
        }}
    },
    "Poles": {
        silver: { apply: () => {} },
        gold:   { apply: (u, cfg) => {
            if (UNIT_GROUPS.SCOUT.has(u.id)) cfg.trample = { ratio: 0.33, flat: 0, radius: 0.55 };
        }}
    },
    "Bohemians": {
        silver: { apply: (u, cfg) => { if (cfg.isGunpowder) cfg.speed *= 1.15; } }
    },
    "Dravidians": {
        gold:   { apply: (u, cfg) => { if (cfg.isInfantry || cfg.isCavalry) cfg.ignoreArmor = true; } }
    },
    "Bengalis": {
        silver: { apply: (u, cfg) => { if ([1759, 1761].includes(u.id) || UNIT_GROUPS.ELEPHANT.has(u.id)) cfg.reloadTime *= 0.83; } }
    },
    "Gurjaras": {
        silver: { apply: () => {} },
        gold:   { apply: (u, cfg) => { if (cfg.isCavalry) cfg.armours[4] = (cfg.armours[4] || 0) + 4; } }
    },
    "Romans": {
        silver: { apply: (u, cfg) => { if (UNIT_GROUPS.SCORPION.has(u.id)) cfg.reloadTime *= 0.75; } },
        gold:   { apply: (u, cfg) => {
            if ((UNIT_GROUPS.MILITIA.has(u.id) || UNIT_GROUPS.KNIGHT.has(u.id) || [1790, 1792].includes(u.id)) && !u.charge) {
                u.initCharge({ type: "melee_charge", maxMs: 20000, bonusDmg: 5, startReady: true });
            }
        }}
    },
    "Armenians": {
        gold:   { apply: (u, cfg) => { if (cfg.isInfantry) cfg.hp += 30; } }
    },
    "Georgians": {
        gold:   { apply: (u, cfg) => { if (cfg.isCavalry) cfg.regenPerSec = (cfg.regenPerSec || 0) + 1.5; } }
    },
    "Shu": {
        silver: { apply: (u, cfg) => { if (UNIT_GROUPS.SPEAR.has(u.id) || [1959, 1961].includes(u.id)) cfg.hp += 20; } },
        gold:   { apply: (u, cfg) => { if (UNIT_GROUPS.FOOT_ARCHER.has(u.id) || u.id === 1962) cfg.extraProjectile = true; } }
    },
    "Wei": {
        gold:   { apply: (u, cfg) => { if (cfg.isCavalry) cfg.armours[4] = (cfg.armours[4] || 0) + 4; } }
    },
    "Wu": {
        silver: { apply: (u, cfg) => { if ([1968, 1970].includes(u.id)) cfg.atk += 2; } },
        gold:   { apply: (u, cfg) => { if (UNIT_GROUPS.TREBUCHET.has(u.id)) cfg.extraTrebRocks = 2; } }
    },
    "Jurchens": {
        gold:   { apply: (u, cfg) => { if (cfg.isSiege || u.id === 1911) cfg.splashScale *= 1.25; } }
    },
    "Khitans": {
        silver: { apply: (u, cfg) => { if (cfg.isInfantry || UNIT_GROUPS.SKIRMISHER.has(u.id)) cfg.reflectMelee = 0.25; } },
        gold:   { apply: (u, cfg) => { if (cfg.isCavalry) cfg.lifesteal = 4; } }
    },
    "Danes": {
        silver: { apply: (u, cfg) => { if (cfg.isInfantry) cfg.hamaskScale = true; } },
        gold:   { apply: (u, cfg) => { if (UNIT_GROUPS.MANGONEL.has(u.id)) cfg.reach += 1.0; } }
    },
    "Saxons": {
        gold:   { apply: (u, cfg) => { if (cfg.isInfantry) cfg.armours[3] = (cfg.armours[3] || 0) + 2; } }
    },
    "Varangians": {
        silver: { apply: (u, cfg) => {
            if (UNIT_GROUPS.KNIGHT.has(u.id)) cfg.trample = { ratio: 0.33, flat: 0, radius: 0.55 };
        }},
        gold:   { apply: (u, cfg) => {
            if ([2703, 2704].includes(u.id) && !u.charge) {
                u.initCharge({ type: "axe_throw", maxMs: 22000, range: 4.0, count: 2, perDmg: 7, startReady: true });
            }
        }}
    },
    "Mapuche": {
        silver: { apply: (u, cfg) => { if ([2562, 2564].includes(u.id) || UNIT_GROUPS.SLINGER.has(u.id) || UNIT_GROUPS.SKIRMISHER.has(u.id)) cfg.atk += 2; } }
    },
    "Muisca": {
        silver: { apply: (u, cfg) => { if (UNIT_GROUPS.FOOT_ARCHER.has(u.id) || [2550, 2552, 2554].includes(u.id)) cfg.speed *= 1.15; } },
        gold:   { apply: (u, cfg) => { if (UNIT_GROUPS.SLINGER.has(u.id)) cfg.reach += 1.0; } }
    },
    "Tupi": {
        silver: { apply: (u, cfg) => {
            if ([2550, 2552, 2554].includes(u.id) || UNIT_GROUPS.SLINGER.has(u.id)) cfg.reloadTime *= 0.80;
        }},
        gold:   { apply: (u, cfg) => {
            if (UNIT_GROUPS.FOOT_ARCHER.has(u.id)) {
                cfg.poison = { dmg: UNIT_GROUPS.PAIR_TRAINED.has(u.id) ? 2 : 5, ms: 15000 };
            }
        }}
    }
};

const UPGRADE_LINES = [
    { line: "militia", dark: 74, feudal: 75, castle: 77, imperial_early: 473, imperial_late: 567 },
    { line: "archer", feudal: 4, castle: 24, imperial_early: 492, imperial_late: 492 },
    { line: "skirmisher", feudal: 7, castle: 6, imperial_early: 6, imperial_late: 1155 },
    { line: "spearman", feudal: 93, castle: 358, imperial_early: 359, imperial_late: 359 },
    { line: "scout", feudal: 448, castle: 546, imperial_early: 441, imperial_late: 441 },
    { line: "knight", castle: 38, imperial_early: 283, imperial_late: 569 },
    { line: "camel", feudal: 1755, castle: 329, imperial_early: 330, imperial_late: 330 },
    { line: "battle_elephant", castle: 1132, imperial_early: 1134, imperial_late: 1134 },
    { line: "cavalry_archer", castle: 39, imperial_early: 474, imperial_late: 474 },
    { line: "mangonel", castle: 280, imperial_early: 550, imperial_late: 588 },
    { line: "rocket_cart", castle: 1904, imperial_early: 1907, imperial_late: 1907 },
    { line: "scorpion", castle: 279, imperial_early: 542, imperial_late: 542 },
    { line: "ram", castle: 1258, imperial_early: 422, imperial_late: 548 },
    { line: "armored_elephant", castle: 1744, imperial_early: 1746, imperial_late: 1746 },
    { line: "bombard_cannon", imperial_early: 36, imperial_late: 1709 },
    { line: "eagle", feudal: 751, castle: 753, imperial_early: 752, imperial_late: 752 },
    { line: "champi", feudal: 2550, castle: 2552, imperial_early: 2554, imperial_late: 2554 },
    { line: "mounted_xbow", castle: 2708, imperial_early: 2709, imperial_late: 2709 },
    { line: "hei_guang", castle: 1944, imperial_early: 1946, imperial_late: 1946 },
    { line: "uu_teutonic", castle: 25, imperial_early: 554, imperial_late: 554 },
    { line: "uu_longbow", castle: 8, imperial_early: 530, imperial_late: 530 },
    { line: "uu_mangudai", castle: 11, imperial_early: 561, imperial_late: 561 },
    { line: "uu_cataphract", castle: 40, imperial_early: 553, imperial_late: 553 },
    { line: "uu_berserk", castle: 41, imperial_early: 694, imperial_late: 694 },
    { line: "uu_janissary", castle: 46, imperial_early: 557, imperial_late: 557 },
    { line: "uu_chuko", castle: 73, imperial_early: 559, imperial_late: 559 },
    { line: "uu_woad", castle: 232, imperial_early: 534, imperial_late: 534 },
    { line: "uu_elephant", castle: 239, imperial_early: 558, imperial_late: 558 },
    { line: "uu_throwing_axe", castle: 281, imperial_early: 531, imperial_late: 531 },
    { line: "uu_mameluke", castle: 282, imperial_early: 556, imperial_late: 556 },
    { line: "uu_samurai", castle: 291, imperial_early: 560, imperial_late: 560 },
    { line: "uu_jaguar", castle: 725, imperial_early: 726, imperial_late: 726 },
    { line: "uu_tarkan", castle: 755, imperial_early: 757, imperial_late: 757 },
    { line: "uu_huskarl", castle: 759, imperial_early: 761, imperial_late: 761 },
    { line: "uu_plumed", castle: 763, imperial_early: 765, imperial_late: 765 },
    { line: "uu_conquistador", castle: 771, imperial_early: 773, imperial_late: 773 },
    { line: "uu_war_wagon", castle: 827, imperial_early: 829, imperial_late: 829 },
    { line: "uu_genoese", castle: 866, imperial_early: 868, imperial_late: 868 },
    { line: "uu_magyar_huszar", castle: 869, imperial_early: 871, imperial_late: 871 },
    { line: "uu_elephant_archer", castle: 873, imperial_early: 875, imperial_late: 875 },
    { line: "uu_boyar", castle: 876, imperial_early: 878, imperial_late: 878 },
    { line: "uu_kamayuk", castle: 879, imperial_early: 881, imperial_late: 881 },
    { line: "uu_organ", castle: 1001, imperial_early: 1003, imperial_late: 1003 },
    { line: "uu_camel_archer", castle: 1007, imperial_early: 1009, imperial_late: 1009 },
    { line: "uu_genitour", castle: 1010, imperial_early: 1012, imperial_late: 1012 },
    { line: "uu_gbeto", castle: 1013, imperial_early: 1015, imperial_late: 1015 },
    { line: "uu_shotel", castle: 1016, imperial_early: 1018, imperial_late: 1018 },
    { line: "uu_ballista_ele", castle: 1120, imperial_early: 1122, imperial_late: 1122 },
    { line: "uu_karambit", castle: 1123, imperial_early: 1125, imperial_late: 1125 },
    { line: "uu_arambai", castle: 1126, imperial_early: 1128, imperial_late: 1128 },
    { line: "uu_rattan", castle: 1129, imperial_early: 1131, imperial_late: 1131 },
    { line: "uu_konnik", castle: 1225, imperial_early: 1227, imperial_late: 1227 },
    { line: "uu_keshik", castle: 1228, imperial_early: 1230, imperial_late: 1230 },
    { line: "uu_kipchak", castle: 1231, imperial_early: 1233, imperial_late: 1233 },
    { line: "uu_leitis", castle: 1234, imperial_early: 1236, imperial_late: 1236 },
    { line: "uu_steppe_lancer", castle: 1370, imperial_early: 1372, imperial_late: 1372 },
    { line: "uu_coustillier", castle: 1655, imperial_early: 1657, imperial_late: 1657 },
    { line: "uu_serjeant", castle: 1658, imperial_early: 1659, imperial_late: 1659 },
    { line: "uu_obuch", castle: 1701, imperial_early: 1703, imperial_late: 1703 },
    { line: "uu_hussite_wagon", castle: 1704, imperial_early: 1706, imperial_late: 1706 },
    { line: "uu_urumi", castle: 1735, imperial_early: 1737, imperial_late: 1737 },
    { line: "uu_chakram", castle: 1741, imperial_early: 1743, imperial_late: 1743 },
    { line: "uu_ghulam", castle: 1747, imperial_early: 1749, imperial_late: 1749 },
    { line: "uu_shrivamsha", castle: 1751, imperial_early: 1753, imperial_late: 1753 },
    { line: "uu_ratha", castle: 1759, imperial_early: 1761, imperial_late: 1761 },
    { line: "uu_centurion", castle: 1790, imperial_early: 1792, imperial_late: 1792 },
    { line: "uu_monaspa", castle: 1803, imperial_early: 1805, imperial_late: 1805 },
    { line: "uu_fire_lancer", castle: 1901, imperial_early: 1903, imperial_late: 1903 },
    { line: "uu_iron_pagoda", castle: 1908, imperial_early: 1910, imperial_late: 1910 },
    { line: "uu_liao_dao", castle: 1920, imperial_early: 1922, imperial_late: 1922 },
    { line: "uu_tiger_cav", castle: 1949, imperial_early: 1951, imperial_late: 1951 },
    { line: "uu_white_feather", castle: 1959, imperial_early: 1961, imperial_late: 1961 },
    { line: "uu_fire_archer", castle: 1968, imperial_early: 1970, imperial_late: 1970 },
    { line: "uu_bolas_rider", castle: 2562, imperial_early: 2564, imperial_late: 2564 },
    { line: "uu_kona", castle: 2566, imperial_early: 2568, imperial_late: 2568 },
    { line: "uu_guecha", castle: 2569, imperial_early: 2571, imperial_late: 2571 },
    { line: "uu_temple_guard", castle: 2579, imperial_early: 2581, imperial_late: 2581 },
    { line: "uu_blackwood", castle: 2582, imperial_early: 2584, imperial_late: 2584 },
    { line: "uu_varangian", castle: 2703, imperial_early: 2704, imperial_late: 2704 },
    { line: "uu_jomsviking", castle: 2711, imperial_early: 2712, imperial_late: 2712 }
];

const UNIT_TO_LINE_MAP = {};
UPGRADE_LINES.forEach(entry => {
    Object.keys(entry).forEach(k => {
        if (k !== "line") {
            const id = entry[k];
            if (id) UNIT_TO_LINE_MAP[id] = entry.line;
        }
    });
});

const ROTATED_TIRS_KINDS = new Set([
    "arrow", "arrow_fire", "javelin", "javelin_fire",
    "dart", "dart_fire", "rocket", "bolt", "bolt_fire"
]);
const FIRE_OVERLAY_MAP = {
    arrow:   { fireKind: "arrow_fire",   offsetX: 7,  scale: 1.05 },
    javelin: { fireKind: "javelin_fire", offsetX: 9,  scale: 1.05 },
    dart:    { fireKind: "dart_fire",    offsetX: 3,  scale: 1.05 },
    bolt:    { fireKind: "bolt_fire",    offsetX: 14, scale: 1.1  }
};

let RAW_DATA_JSON = null;
const CIV_CROWN_TECHS = new Map();
let CIV_TECH_ACCESS_COUNTS = new Map();
let LOCALIZED_STRINGS = {};
let UNIT_BASE_CONFIG = {};
let LOADED_UNIT_ASSETS = {}; 
let LOADING_PROMISES = {}; 
const TECH_TREE_CACHE = new Map();

const canvas = document.getElementById('arena');
const ctx = canvas.getContext('2d');
let viewW = window.innerWidth;
let viewH = window.innerHeight;
let dpr = window.devicePixelRatio || 1;

const camera = { x: 0, y: 0, zoom: 1.0, minZoom: 0.5, maxZoom: 3.5 };
let tileScale = 56;

const arena = {
    x: 0, y: 0,
    w: ARENA_CONFIG.widthTiles,
    h: ARENA_CONFIG.heightTiles
};

function getArenaBounds(radius = 0.22) {
    return {
        minX: arena.x + 0.30 + radius,
        maxX: arena.x + arena.w - 0.30 - radius,
        minY: arena.y + 0.38 + radius,
        maxY: arena.y + arena.h - 0.08 - radius
    };
}

function applyObstacleSliding(x, y, dx, dy, radius) {
    const b = getArenaBounds(radius);
    let nextX = x + dx;
    let nextY = y + dy;

    if (nextX < b.minX) {
        nextX = b.minX;
    } else if (nextX > b.maxX) {
        nextX = b.maxX;
    }

    if (nextY < b.minY) {
        nextY = b.minY;
    } else if (nextY > b.maxY) {
        nextY = b.maxY;
    }

    return { x: nextX, y: nextY };
}

function resizeCanvas() {
    viewW = window.innerWidth;
    viewH = window.innerHeight;
    dpr = window.devicePixelRatio || 1;

    canvas.width = Math.round(viewW * dpr);
    canvas.height = Math.round(viewH * dpr);
    canvas.style.width = `${viewW}px`;
    canvas.style.height = `${viewH}px`;

    const idealScaleW = (viewW * 0.76) / ARENA_CONFIG.widthTiles;
    const idealScaleH = (viewH * 0.60) / ARENA_CONFIG.heightTiles;
    tileScale = Math.min(idealScaleW, idealScaleH);

    arena.x = (viewW / tileScale - arena.w) / 2;
    arena.y = (viewH / tileScale - arena.h) / 2 + 0.6;

    rebuildDirtFeather();
}

window.addEventListener('resize', resizeCanvas);

window.addEventListener('wheel', (e) => {
    e.preventDefault();
    const zoomFactor = e.deltaY < 0 ? 1.12 : 0.89;
    const newZoom = Math.min(camera.maxZoom, Math.max(camera.minZoom, camera.zoom * zoomFactor));
    if (newZoom !== camera.zoom) {
        const mouseX = e.clientX, mouseY = e.clientY;
        camera.x = mouseX - (mouseX - camera.x) * (newZoom / camera.zoom);
        camera.y = mouseY - (mouseY - camera.y) * (newZoom / camera.zoom);
        camera.zoom = newZoom;
    }
}, { passive: false });

canvas.addEventListener('dblclick', () => { camera.x = 0; camera.y = 0; camera.zoom = 1.0; });

function loadImg(f) {
    return new Promise((resolve, reject) => {
        const img = new Image();
        let triedRemote = false;
        img.onload = () => resolve(img);
        img.onerror = () => {
            if (!triedRemote) {
                triedRemote = true;
                img.src = remoteAssetUrl(`art/${f}`);
                return;
            }
            reject(new Error(`無法載入本機或線上圖片 art/${f}`));
        };
        img.src = `art/${f}`;
    });
}

async function fetchJsonWithRemoteFallback(localPath, remotePath) {
    let localResponse = null;
    let localError = null;
    try {
        localResponse = await fetch(localPath);
    } catch (error) {
        localError = error;
    }

    if (localResponse && localResponse.ok) return await localResponse.json();
    if (localResponse) localError = new Error(`HTTP ${localResponse.status}`);

    try {
        const remoteResponse = await fetch(remoteAssetUrl(remotePath));
        if (!remoteResponse.ok) {
            throw new Error(`HTTP ${remoteResponse.status}`);
        }
        return await remoteResponse.json();
    } catch (remoteError) {
        const localReason = localError instanceof Error ? localError.message : String(localError);
        const remoteReason = remoteError instanceof Error ? remoteError.message : String(remoteError);
        throw new Error(`無法載入 ${localPath}（${localReason}）或線上資源 ${remotePath}（${remoteReason}）`);
    }
}

async function fetchJsonFile(filename) {
    const path = filename === "data.json" ? `data/${filename}` : `art/${filename}`;
    return await fetchJsonWithRemoteFallback(path, path);
}

function getLocaleCode(language) {
    const tag = String(language || "").replace(/_/g, "-").toLowerCase();
    if (!tag) return null;
    if (tag.startsWith("zh")) {
        return /(^|-)tw($|-)|(^|-)hk($|-)|hant/.test(tag) ? "tw" : "zh";
    }
    if (tag.startsWith("pt")) return "br";
    if (tag.startsWith("es-mx")) return "mx";
    if (tag.startsWith("ja")) return "jp";

    const code = tag.split("-")[0];
    return LOCALE_CODES.has(code) ? code : null;
}

function getPreferredLocaleCode() {
    if (WE_CONFIG.language !== "auto" && LOCALE_CODES.has(WE_CONFIG.language)) {
        return WE_CONFIG.language;
    }

    const languages = [
        window.wallpaperLanguage,
        ...(navigator.languages || []),
        navigator.language,
        navigator.userLanguage
    ];
    for (const language of languages) {
        const code = getLocaleCode(language);
        if (code) return code;
    }
    return "en";
}

function getLocalizedString(stringId, fallback = "") {
    const value = LOCALIZED_STRINGS[String(stringId)];
    return (typeof value === "string" && value.trim()) ? value : fallback;
}

function getLocalizedUnitName(unit, id) {
    const fallback = unit.internal_name || `Unit ${id}`;
    const languageNameId = Number(unit.LanguageNameId);
    if (!Number.isFinite(languageNameId)) return fallback;

    return getLocalizedString(
        languageNameId,
        getLocalizedString(languageNameId + 9000, fallback)
    );
}

function getLocalizedCivName(civKey) {
    const civ = RAW_DATA_JSON && RAW_DATA_JSON.civs && RAW_DATA_JSON.civs[civKey];
    return civ
        ? getLocalizedString(civ.name_string_id, civ.internal_name || civKey)
        : civKey;
}

async function fetchDataJson(relativePath) {
    const path = `data/${relativePath}`;
    return await fetchJsonWithRemoteFallback(path, path);
}

let localeLoadId = 0;
let nextMatchPreparationId = 0;

async function loadPreferredLocaleStrings() {
    const requestId = ++localeLoadId;
    const localeCode = getPreferredLocaleCode();
    const strings = await fetchDataJson(`locales/${localeCode}/strings.json`);
    if (requestId !== localeLoadId) return false;
    LOCALIZED_STRINGS = strings;
    return true;
}

async function applyLanguagePreference() {
    const loaded = await loadPreferredLocaleStrings();
    if (!loaded || !RAW_DATA_JSON) return;
    const requestId = localeLoadId;

    buildUnitConfigsFromDataJson(RAW_DATA_JSON);
    await Promise.all([...CIV_CROWN_TECHS.keys()].map(async civKey => {
        const techTree = await ensureTechTreeLoaded(civKey);
        CIV_CROWN_TECHS.set(civKey, getCivCrownTechData(civKey, techTree));
    }));
    if (requestId !== localeLoadId) return;
    refreshCurrentMatchLocale();
    triggerPrepareNext();
}

function ensureTechTreeLoaded(civKey) {
    if (!TECH_TREE_CACHE.has(civKey)) {
        TECH_TREE_CACHE.set(civKey, fetchDataJson(`trees/${civKey.toUpperCase()}.json`));
    }
    return TECH_TREE_CACHE.get(civKey);
}

function countCivilizationTechAccess(civs) {
    const counts = new Map();
    for (const civ of Object.values(civs)) {
        for (const techId of civ.Tech || []) {
            counts.set(techId, (counts.get(techId) || 0) + 1);
        }
    }
    return counts;
}

function getCivCrownTechData(civKey, techTree) {
    const civ = RAW_DATA_JSON.civs[civKey];
    const buildings = techTree && Array.isArray(techTree.buildings) ? techTree.buildings : [];
    const castle = buildings.find(building => building.name === "Castle");
    if (!civ || !Array.isArray(civ.Tech) || !castle || !Array.isArray(castle.grid)) {
        throw new Error(`無法從 ${civKey} 科技樹讀取冠級科技`);
    }

    const getTechForRow = rowIndex => {
        const row = castle.grid[rowIndex] || [];
        const techIds = [...new Set(row
            .filter(cell => typeof cell === "string")
            .map(cell => {
                const match = /^Tech_(\d+)_/.exec(cell);
                return match ? Number(match[1]) : null;
            })
            .filter(techId => techId !== null
                && civ.Tech.includes(techId)
                && CIV_TECH_ACCESS_COUNTS.get(techId) === 1))];
        if (techIds.length !== 1) {
            throw new Error(`無法從 ${civKey} 科技樹第 ${rowIndex} 列取得唯一科技`);
        }

        const techId = techIds[0];
        const tech = RAW_DATA_JSON.data.Tech[String(techId)];
        if (!tech) throw new Error(`data.json 缺少科技 ID ${techId}`);

        const languageNameId = Number(tech.LanguageNameId);
        const fallbackName = tech.internal_name || `Tech ${techId}`;
        const name = Number.isFinite(languageNameId)
            ? getLocalizedString(languageNameId + 10000, fallbackName)
            : fallbackName;
        return { id: techId, name };
    };

    return {
        silver: getTechForRow(5),
        gold: getTechForRow(6)
    };
}

async function ensureUnitLoaded(id) {
    if (LOADED_UNIT_ASSETS[id]) return true;
    if (LOADING_PROMISES[id]) return await LOADING_PROMISES[id];

    LOADING_PROMISES[id] = (async () => {
        try {
            const [data, imgA, imgB] = await Promise.all([
                fetchJsonFile(`w${id}.json`),
                loadImg(`w${id}-a.webp`),
                loadImg(`w${id}-b.webp`)
            ]);
            if (data && data.poses && imgA && imgB) {
                LOADED_UNIT_ASSETS[id] = { data, imgA, imgB };
                return true;
            }
        } catch (error) {
            console.error(`無法載入單位 ${id} 的本機或線上素材:`, error);
        }
        return false;
    })();

    const res = await LOADING_PROMISES[id];
    delete LOADING_PROMISES[id];
    return res;
}

function drawFrameTU(img, f, x, y, customScale = 1.0) {
    if (!img || !f) return false;
    const sx = f.sx || 0, sy = f.sy || 0;
    const sw = f.sw || img.naturalWidth || img.width;
    const sh = f.sh || img.naturalHeight || img.height;
    const ax = (f.anchorX !== undefined) ? f.anchorX : (sw / 2);
    const ay = (f.anchorY !== undefined) ? f.anchorY : sh;

    const scaleFactor = customScale / SPRITE_REF_TILE;
    const dw = sw * scaleFactor;
    const dh = sh * scaleFactor;
    const dx = x - ax * scaleFactor;
    const dy = y - ay * scaleFactor;

    ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
    return true;
}

function drawSpriteProgressTU(img, pose, dir, progress, x, y, customScale = 1.0) {
    if (!img || !pose || !pose.at) return;
    const totalFrames = pose.n || Math.floor(pose.at.length / 6);
    const curFrame = Math.min(totalFrames - 1, Math.max(0, Math.floor(progress * totalFrames)));
    const dirsCount = pose.dirs || 1;
    const validDir = dirsCount > 1 ? (dir % dirsCount) : 0;
    const idx = 6 * (validDir * totalFrames + curFrame);
    const at = pose.at;

    const sx = at[idx], sy = at[idx + 1], sw = at[idx + 2], sh = at[idx + 3];
    const anchorX = at[idx + 4], anchorY = at[idx + 5];

    const scaleFactor = customScale / SPRITE_REF_TILE;
    const dw = sw * scaleFactor;
    const dh = sh * scaleFactor;
    const dx = x - anchorX * scaleFactor;
    const dy = y - anchorY * scaleFactor;

    ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
}

function drawTirsSpriteTU(img, kData, progress = 0, rollOffset = 0, scale = 1.0, offsetX = 0, offsetY = 0) {
    if (!img || !kData || !kData.at) return false;
    const totalFrames = kData.n || Math.floor(kData.at.length / 6) || 1;
    const curFrame = totalFrames > 1
        ? (Math.floor(progress * totalFrames * 2.5) + rollOffset) % totalFrames
        : 0;
    const idx = curFrame * 6;
    const at = kData.at;
    const sx = at[idx], sy = at[idx + 1], sw = at[idx + 2], sh = at[idx + 3];
    const ax = at[idx + 4], ay = at[idx + 5];

    const scaleFactor = scale / SPRITE_REF_TILE;
    ctx.drawImage(
        img, sx, sy, sw, sh,
        (offsetX - ax) * scaleFactor, (offsetY - ay) * scaleFactor,
        sw * scaleFactor, sh * scaleFactor
    );
    return true;
}

let assets = {};
let units = [];
let projectiles = [];
let effects = [];
let stuckArrows = [];
let cachedFeatheredDirt = null;

function rebuildDirtFeather() {
    if (!assets.dirt || arena.w <= 0 || arena.h <= 0) return;
    const targetPixelW = Math.round(arena.w * tileScale);
    const targetPixelH = Math.round(arena.h * tileScale);
    if (targetPixelW <= 0 || targetPixelH <= 0) return;

    const off = document.createElement('canvas');
    off.width = targetPixelW;
    off.height = targetPixelH;
    const octx = off.getContext('2d');
    octx.drawImage(assets.dirt, 0, 0, off.width, off.height);
    octx.globalCompositeOperation = 'destination-in';
    const featherRatio = 0.05;

    const gradX = octx.createLinearGradient(0, 0, off.width, 0);
    gradX.addColorStop(0, 'rgba(0,0,0,0)');
    gradX.addColorStop(featherRatio, 'rgba(0,0,0,1)');
    gradX.addColorStop(1 - featherRatio, 'rgba(0,0,0,1)');
    gradX.addColorStop(1, 'rgba(0,0,0,0)');
    octx.fillStyle = gradX;
    octx.fillRect(0, 0, off.width, off.height);

    const gradY = octx.createLinearGradient(0, 0, 0, off.height);
    gradY.addColorStop(0, 'rgba(0,0,0,0)');
    gradY.addColorStop(featherRatio, 'rgba(0,0,0,1)');
    gradY.addColorStop(1 - featherRatio, 'rgba(0,0,0,1)');
    gradY.addColorStop(1, 'rgba(0,0,0,0)');
    octx.fillStyle = gradY;
    octx.fillRect(0, 0, off.width, off.height);

    cachedFeatheredDirt = off;
}

class SkyBird {
    constructor(type = 'vulture', initialDelay = 0) {
        this.type = type;
        this.active = false;
        this.waitTimer = initialDelay;
        this.x = 0; this.y = 0; this.angle = 0; this.dir = 0;
        this.speed = 1.2; this.altitude = 1.4; this.animTimer = 0;
    }
    spawn() {
        this.active = true;
        this.animTimer = Math.random() * 1200;
        this.altitude = 1.3 + Math.random() * 0.6;
        this.speed = 1.1 + Math.random() * 0.4;

        const cx = arena.x + arena.w * 0.5;
        const cy = arena.y + arena.h * 0.5;
        const slot = Math.floor(Math.random() * 8);
        const slotAngle = slot * (Math.PI / 4) + (Math.random() - 0.5) * 0.25;
        const spawnDist = Math.max(arena.w, arena.h) * 1.5;

        this.x = cx + Math.cos(slotAngle) * spawnDist;
        this.y = cy + Math.sin(slotAngle) * (spawnDist * 0.6);

        const targetAngle = slotAngle + Math.PI + (Math.random() - 0.5) * 0.45;
        const targetX = cx + Math.cos(targetAngle) * spawnDist;
        const targetY = cy + Math.sin(targetAngle) * (spawnDist * 0.6);

        this.angle = Math.atan2(targetY - this.y, targetX - this.x);
        this.dir = (Math.round(this.angle / (Math.PI / 4)) + 8) % 8;
    }
    update(deltaSec) {
        if (!this.active) {
            this.waitTimer -= deltaSec * 1000;
            if (this.waitTimer <= 0) this.spawn();
            return;
        }
        const s = this.speed * deltaSec;
        this.x += Math.cos(this.angle) * s;
        this.y += Math.sin(this.angle) * s;
        this.animTimer += deltaSec * 1000;

        const cx = arena.x + arena.w * 0.5;
        const cy = arena.y + arena.h * 0.5;
        const currentDist = Math.hypot(this.x - cx, (this.y - cy) / 0.6);
        const boundaryDist = Math.max(arena.w, arena.h) * 1.6;
        if (currentDist > boundaryDist) {
            this.active = false;
            this.waitTimer = 12000 + Math.random() * 14000;
        }
    }
    draw() {
        if (!this.active) return;
        if (!assets.nature || !assets.natureJson || !assets.natureJson.birds) return;
        const birdPose = assets.natureJson.birds[this.type];
        const shadowPose = assets.natureJson.birds[`${this.type}_shadow`];
        if (!birdPose || !shadowPose) return;

        const progress = (this.animTimer % (birdPose.ms || 1200)) / (birdPose.ms || 1200);
        drawSpriteProgressTU(assets.nature, shadowPose, this.dir, progress, this.x, this.y, 1.0);
        drawSpriteProgressTU(assets.nature, birdPose, this.dir, progress, this.x, this.y - this.altitude, 1.0);
    }
}

let skyBirds = [
    new SkyBird('vulture', 4000 + Math.random() * 3000),
    new SkyBird('raven', 18000 + Math.random() * 8000)
];

function getDecorItems() {
    const items = (assets.decorJson && assets.decorJson.items) ? assets.decorJson.items : {};
    const parseAt = (arr) => arr ? { sx: arr[0], sy: arr[1], sw: arr[2], sh: arr[3], anchorX: arr[4], anchorY: arr[5] } : null;
    return {
        tent1: parseAt(items.tent1 ? items.tent1.at : [0,0,167,139,86,93]),
        tent2: parseAt(items.tent2 ? items.tent2.at : [168,0,175,139,91,95]),
        tent3: parseAt(items.tent3 ? items.tent3.at : [455,0,109,107,54,85]),
        tent4: parseAt(items.tent4 ? items.tent4.at : [344,0,110,109,54,85]),
        pavilion: parseAt(items.pavilion ? items.pavilion.at : [630,140,93,89,44,65]),
        fence: parseAt(items.fence ? items.fence.at : [632,234,105,38,56,23]),
        post: parseAt(items.post ? items.post.at : [724,140,27,68,20,39]),
        stakes: parseAt(items.stakes ? items.stakes.at : [525,234,106,41,56,32]),
        banner: items.banner || null,
        flag: items.flag || null,
        barrels: items.barrels || null,
        hay: items.hay || null,
        ballista: items.ballista || null
    };
}

function getFixedNatureProps() {
    const patchAt = (assets.natureJson && assets.natureJson.items && assets.natureJson.items.patch)
        ? assets.natureJson.items.patch.at : [0, 0, 315, 185, 177, 88];
    const patchFrame = { sx: patchAt[0], sy: patchAt[1], sw: patchAt[2], sh: patchAt[3], anchorX: patchAt[4], anchorY: patchAt[5] };
    const arenaGrass = [
        { frame: patchFrame, x: arena.x + arena.w * 0.28, y: arena.y + arena.h * 0.65, scale: 0.75 },
        { frame: patchFrame, x: arena.x + arena.w * 0.72, y: arena.y + arena.h * 0.40, scale: 0.75 },
        { frame: patchFrame, x: arena.x - 1.25, y: arena.y - 0.45, scale: 0.8 },
        { frame: patchFrame, x: arena.x + arena.w + 1.25, y: arena.y + arena.h + 0.45, scale: 0.8 }
    ];
    const rockFrame1 = { sx: 316, sy: 0, sw: 112, sh: 113, anchorX: 62, anchorY: 84 };
    const rockFrame2 = { sx: 429, sy: 0, sw: 114, sh: 100, anchorX: 68, anchorY: 77 };
    const outsideRocks = [
        { frame: rockFrame1, x: arena.x - 3.0, y: arena.y - 0.8, scale: 0.95 },
        { frame: rockFrame2, x: arena.x - 2.8, y: arena.y + arena.h + 1.0, scale: 0.95 },
        { frame: rockFrame1, x: arena.x + arena.w + 3.8, y: arena.y - 0.8, scale: 0.95 },
        { frame: rockFrame2, x: arena.x + arena.w + 3.6, y: arena.y + arena.h + 1.0, scale: 0.95 }
    ];
    return { arenaGrass, outsideRocks };
}

function spawnShockwave(x, y, radius, color = "rgba(255, 255, 255, 0.7)") {
    effects.push({
        type: "shockwave",
        x, y,
        radius: radius,
        color: color,
        timer: 0,
        duration: 280
    });
}

function calculateCombatDamage(atkInfo, defender, overrideBaseDmg, splashFactor = 1.0) {
    if (!defender || !defender.cfg) return 1;
    if (atkInfo && atkInfo.isExactDmg) {
        return Math.max(1, Math.round(overrideBaseDmg));
    }
    if (atkInfo && atkInfo.isFlatChip) {
        const defArmor = (defender.cfg.armours[4] !== undefined) ? defender.cfg.armours[4] : 0;
        return Math.max(1, overrideBaseDmg - Math.max(0, Math.floor(defArmor * 0.25)));
    }

    const defArmours = defender.cfg.armours || {};
    const baseClass = (atkInfo && atkInfo.baseAttackClass !== undefined) ? atkInfo.baseAttackClass : 4;
    const ignoresArmor = (baseClass === 31) || (atkInfo && atkInfo.ignoreArmor);

    let basePart = overrideBaseDmg;
    if (!ignoresArmor) {
        const defBaseArmor = (defArmours[baseClass] !== undefined) ? defArmours[baseClass] : 0;
        basePart = Math.max(0, overrideBaseDmg - defBaseArmor);
    }

    let bonusPart = 0;
    const bonuses = (atkInfo && atkInfo.bonusAttacks) ? atkInfo.bonusAttacks : [];
    for (let i = 0; i < bonuses.length; i++) {
        const att = bonuses[i];
        if (defArmours[att.Class] !== undefined) {
            bonusPart += Math.max(0, att.Amount - defArmours[att.Class]);
        }
    }

    const bonusMult = (defender.cfg.bonusDmgMult !== undefined) ? defender.cfg.bonusDmgMult : 1.0;
    bonusPart *= bonusMult;

    return Math.max(1, Math.round((basePart + bonusPart) * splashFactor));
}

class Unit {
    constructor(x, y, team, id, ageConfig, civKey) {
        this.uid = ++uidCounter;
        this.x = x; this.y = y; this.team = team; this.id = id;
        this.ageConfig = ageConfig;
        this.civKey = civKey;

        const base = UNIT_BASE_CONFIG[id];
        this.cfg = Object.assign({}, base, {
            armours: Object.assign({}, base.armours || {}),
            bonusAttacks: (base.bonusAttacks || []).map(b => Object.assign({}, b)),
            splashScale: 1.0,
            projectileSpeedMult: 1.0,
            bonusDmgMult: 1.0,
            hasBallistics: false,
            hasChemistry: false,
            blacksmithMeleeAtk: 0,
            blacksmithMeleeArmor: 0,
            blacksmithPierceArmor: 0,
            bleed: null,
            poison: null,
            trample: null
        });

        this.charge = null;
        this.activeBurst = null;
        this.dots = [];
        this.hasDismounted = false;
        this.pendingAttackMode = "normal";
        this.lockedTargetX = x;
        this.lockedTargetY = y;
        this.vx = 0;
        this.vy = 0;

        // 日本武士衝鋒狀態與阿茲特克豹勇士擊殺 Buff
        this.isChargingSpeed = false;
        this.killBuff = null;
        const ability = UNIT_ABILITIES[id];
        if (ability && ability.killBuff) {
            this.killBuff = { maxBonus: ability.killBuff.maxBonus || 4, currentBonus: 0 };
        }

        this.applyAbilitiesAndTechs(ageConfig, civKey);

        const asset = LOADED_UNIT_ASSETS[id];
        this.data = asset ? asset.data : null;
        this.img = asset ? (team === 'blue' ? asset.imgA : asset.imgB) : null;
        this.poses = this.data ? this.data.poses : {};

        this.maxHp = this.cfg.hp;
        this.hp = this.maxHp;
        this.target = null;
        this.dir = team === 'blue' ? 0 : 4;
        this.state = 'walk';
        this.animTimer = Math.random() * 1000;
        this.deadTime = 0;

        this.isAttacking = false;
        this.attackAnimTimer = 0;
        this.hasDealtDamage = false;
        this.attackCooldownMs = Math.random() * 600;

        this.detourPoint = null;
        this.detourTimer = 0;
        this.prevX = x; this.prevY = y;
        this.stalledFrames = 0;
    }

    addBonusAttack(classId, amount) {
        const existing = this.cfg.bonusAttacks.find(b => b.Class === classId);
        if (existing) existing.Amount += amount;
        else this.cfg.bonusAttacks.push({ Class: classId, Amount: amount });
    }

    getAttackSnapshot(overrideClass = null, isFlatChip = false, isExactDmg = false) {
        return {
            baseAttackClass: (overrideClass !== null) ? overrideClass : this.cfg.baseAttackClass,
            bonusAttacks: (isFlatChip || isExactDmg) ? [] : this.cfg.bonusAttacks.map(b => ({ Class: b.Class, Amount: b.Amount })),
            ignoreArmor: !!this.cfg.ignoreArmor,
            isFlatChip: isFlatChip,
            isExactDmg: isExactDmg,
            bleed: this.cfg.bleed ? Object.assign({}, this.cfg.bleed) : null,
            poison: this.cfg.poison ? Object.assign({}, this.cfg.poison) : null
        };
    }

    applyArmorStrip(defender) {
        if (!this.cfg.armorStrip || !defender || defender.hp <= 0) return;
        const amt = this.cfg.armorStrip;
        if (defender.cfg.armours[4] > 0) defender.cfg.armours[4] = Math.max(0, defender.cfg.armours[4] - amt);
        if (defender.cfg.armours[3] > 0) defender.cfg.armours[3] = Math.max(0, defender.cfg.armours[3] - amt);
    }

    applyDoT(kind, totalDmg, durationMs) {
        if (this.hp <= 0 || this.cfg.isSiege || !totalDmg || !durationMs) return;
        if (this.dots.length >= 24) this.dots.shift();
        this.dots.push({
            kind: kind,
            dps: totalDmg / (durationMs / 1000),
            remainingMs: durationMs
        });
    }

    applyOnHitStatuses(defender, atkInfo) {
        if (!defender || !atkInfo || defender.hp <= 0) return;
        if (atkInfo.bleed) defender.applyDoT("bleed", atkInfo.bleed.dmg, atkInfo.bleed.ms);
        if (atkInfo.poison) defender.applyDoT("poison", atkInfo.poison.dmg, atkInfo.poison.ms);
    }

    initCharge(spec) {
        if (!spec) return;
        const maxVal = (this.cfg.maxCharge !== null) ? this.cfg.maxCharge : (spec.maxShield || spec.bonusDmg || 5);
        const ptsPerSec = (this.cfg.rechargeRate !== null && this.cfg.rechargeRate > 0) 
            ? this.cfg.rechargeRate 
            : (spec.rechargeRate || (maxVal / 20.0));

        if (spec.type === "projectile_shield") {
            this.charge = {
                type: "projectile_shield",
                maxShield: maxVal,
                curShield: maxVal,
                ptsPerSec: ptsPerSec
            };
        } else if (spec.type === "speed_charge") {
            this.charge = {
                type: "speed_charge",
                maxMs: spec.maxMs || 30000,
                curMs: (spec.startReady ? (spec.maxMs || 30000) : 0),
                triggerMinRange: spec.triggerMinRange || 2.0,
                triggerMaxRange: spec.triggerMaxRange || 6.0,
                speedMult: spec.speedMult || 1.25,
                bonusDmg: spec.bonusDmg || 1,
                ready: !!spec.startReady
            };
        } else if (spec.type === "melee_shield") {
            this.charge = {
                type: "melee_shield",
                maxMs: (maxVal / ptsPerSec) * 1000,
                curMs: (maxVal / ptsPerSec) * 1000,
                ready: true
            };
        } else {
            const totalDurationMs = (this.cfg.rechargeDuration ? this.cfg.rechargeDuration * 1000 : (maxVal / ptsPerSec) * 1000);
            this.charge = Object.assign({}, spec, {
                maxMs: totalDurationMs,
                curMs: totalDurationMs,
                bonusDmg: maxVal,
                ready: true
            });
        }
    }

    applyAbilitiesAndTechs(age, civKey) {
        const ability = UNIT_ABILITIES[this.id];
        if (ability) {
            if (ability.charge) {
                const cSpec = Object.assign({}, ability.charge);
                if (cSpec.type === "melee_aoe_charge" && this.cfg.blastWidth) {
                    cSpec.splashRadius = this.cfg.blastWidth;
                }
                this.initCharge(cSpec);
            }
            if (ability.trample) {
                this.cfg.trample = Object.assign({}, ability.trample);
                if (this.cfg.blastWidth) {
                    this.cfg.trample.radius = this.cfg.blastWidth;
                }
            }
            if (ability.bleed) this.cfg.bleed = Object.assign({}, ability.bleed);
            if (ability.dismountId) this.cfg.dismountId = ability.dismountId;
            if (ability.regenPerSec) this.cfg.regenPerSec = (this.cfg.regenPerSec || 0) + ability.regenPerSec;
            if (ability.ignoreArmor) this.cfg.ignoreArmor = true;
            if (ability.armorStrip) this.cfg.armorStrip = ability.armorStrip;
        } else if (this.cfg.chargeType) {
            if (this.cfg.chargeType === 4) {
                this.initCharge({ type: "projectile_shield" });
            } else if (this.cfg.chargeType === 5) {
                this.initCharge({ type: "melee_shield" });
            } else if (this.cfg.chargeType === 1) {
                this.initCharge({ type: "melee_charge" });
            }
        }

        if (!age) return;
        const tier = (age.techTier !== undefined)
            ? age.techTier
            : (age.stage === "dark" ? 0
                : age.stage === "feudal" ? (age.isLate ? 1 : 0)
                : age.stage === "castle" ? (age.isLate ? 2 : 1)
                : age.stage === "imperial" ? (age.isLate ? 3 : 2)
                : 0);

        this.cfg.techTier = tier;
        this.cfg.hasChemistry = (tier >= 3) || (civKey === "Bohemians" && age.stage === "castle" && age.isLate);

        if (tier > 0) {
            if (this.cfg.isCavalry) this.cfg.hp += 20;

            if ((!this.cfg.isSiege || this.cfg.isCavalry) && (this.cfg.isInfantry || this.cfg.isCavalry || this.cfg.isArcher)) {
                const meleeBonus = (tier === 1) ? 1 : (tier === 2 ? 2 : 3);
                const pierceBonus = (tier === 1) ? 1 : (tier === 2 ? 2 : 4);
                this.cfg.blacksmithMeleeArmor = meleeBonus;
                this.cfg.blacksmithPierceArmor = pierceBonus;
                this.cfg.armours[4] = (this.cfg.armours[4] || 0) + meleeBonus;
                this.cfg.armours[3] = (this.cfg.armours[3] || 0) + pierceBonus;
            }

            if (tier >= 2 && UNIT_GROUPS.THUMB_RING_ELIGIBLE.has(this.id)) {
                this.cfg.reloadTime *= 0.85;
                this.cfg.accuracy = 100;
            }

            if (tier >= 2 && this.cfg.isRanged && !this.cfg.isGunpowder &&
                !UNIT_GROUPS.MANGONEL.has(this.id) && !UNIT_GROUPS.TREBUCHET.has(this.id)) {
                this.cfg.hasBallistics = true;
            }

            if (this.cfg.projectile === "rocket_barrage") {
                if (tier === 3) {
                    this.cfg.atk += 1;
                    this.cfg.reach += 1.0;
                }
            } else if (this.cfg.isSiege) {
                if (tier === 3) {
                    this.cfg.atk += 6;
                    if (this.cfg.isRanged && ![1001, 1003, 1704, 1706].includes(this.id)) {
                        this.cfg.reach += 1.0;
                    }
                }
            } else if (this.cfg.isGunpowder) {
                if (tier === 3) this.cfg.atk += 1;
            } else if (this.cfg.baseAttackClass === 3) {
                if (tier === 1) {
                    this.cfg.atk += 1;
                    this.cfg.reach += 1.0;
                } else if (tier === 2) {
                    this.cfg.atk += 2 + (this.cfg.hasChemistry ? 1 : 0);
                    this.cfg.reach += 1.0;
                } else if (tier === 3) {
                    this.cfg.atk += 4;
                    this.cfg.reach += 2.0;
                }
            } else {
                const atkBonus = (tier === 1) ? 1 : (tier === 2 ? 2 : 4);
                this.cfg.blacksmithMeleeAtk = atkBonus;
                this.cfg.atk += atkBonus;
            }
        }

        const stageIdx = (age.stage === "dark") ? 0 : (age.stage === "feudal" ? 1 : (age.stage === "castle" ? 2 : 3));
        const civBonusFn = CIV_BONUSES[civKey];
        if (civBonusFn) civBonusFn(this, this.cfg, stageIdx);

        const crowns = CIV_CROWN_TECHS.get(civKey);
        const crownEffects = CIV_CROWN_TECH_EFFECTS[civKey];
        if (crowns && crownEffects) {
            if (tier >= 2 && crowns.silver && crownEffects.silver) {
                crownEffects.silver.apply(this, this.cfg);
            }
            if (tier >= 3 && crowns.gold && crownEffects.gold) {
                crownEffects.gold.apply(this, this.cfg);
            }
        }
    }

    getAimPosition(projSpeed, canLead = true) {
        const hasLiveTarget = (this.target && this.target.hp > 0);
        let aimX = hasLiveTarget ? this.target.x : this.lockedTargetX;
        let aimY = hasLiveTarget ? this.target.y : this.lockedTargetY;

        if (canLead && this.cfg.hasBallistics && hasLiveTarget) {
            const dist = Math.hypot(aimX - this.x, (aimY - this.y) / ISO_Y_SQUASH);
            const flightSteps = dist / (projSpeed || 1);
            aimX += (this.target.vx || 0) * flightSteps * 0.85;
            aimY += (this.target.vy || 0) * flightSteps * 0.85;
        }

        const acc = (this.cfg.accuracy !== undefined) ? this.cfg.accuracy : 100;
        if (acc < 100) {
            const dist = Math.hypot(aimX - this.x, (aimY - this.y) / ISO_Y_SQUASH);
            const maxScatter = Math.min(0.85, dist * ((100 - acc) / 100) * 0.35);
            const angle = Math.random() * Math.PI * 2;
            const mag = Math.random() * maxScatter;
            aimX += Math.cos(angle) * mag;
            aimY += Math.sin(angle) * mag * ISO_Y_SQUASH;
        }

        const bounds = getArenaBounds(0.05);
        aimX = Math.max(bounds.minX, Math.min(bounds.maxX, aimX));
        aimY = Math.max(bounds.minY, Math.min(bounds.maxY, aimY));
        return { x: aimX, y: aimY };
    }

    updateChargeAndDots(scaledDeltaMs) {
        for (let i = this.dots.length - 1; i >= 0; i--) {
            const d = this.dots[i];
            const stepMs = Math.min(d.remainingMs, scaledDeltaMs);
            this.hp -= d.dps * (stepMs / 1000);
            d.remainingMs -= scaledDeltaMs;
            if (d.remainingMs <= 0) this.dots.splice(i, 1);
        }

        if (this.cfg.regenPerSec && this.hp > 0 && this.hp < this.maxHp) {
            this.hp = Math.min(this.maxHp, this.hp + this.cfg.regenPerSec * (scaledDeltaMs / 1000));
        }

        if (!this.charge) return;
        const deltaSec = scaledDeltaMs / 1000;

        if (this.charge.type === "projectile_shield") {
            if (this.charge.curShield < this.charge.maxShield) {
                this.charge.curShield = Math.min(this.charge.maxShield, this.charge.curShield + this.charge.ptsPerSec * deltaSec);
            }
        } else if (!this.charge.ready && !this.isChargingSpeed) {
            this.charge.curMs += scaledDeltaMs;
            if (this.charge.curMs >= this.charge.maxMs) {
                this.charge.curMs = this.charge.maxMs;
                this.charge.ready = true;
            }
        }
    }

    tryBlockProjectile(p) {
        if (this.hp <= 0 || !this.charge || this.charge.type !== "projectile_shield") return false;
        if (this.charge.curShield >= 1.0) {
            this.charge.curShield -= 1.0;
            spawnShockwave(this.x, this.y - 0.28, 0.32, "rgba(255, 255, 255, 0.9)");
            return true;
        }
        return false;
    }

    tryBlockMelee() {
        if (this.hp <= 0 || !this.charge || this.charge.type !== "melee_shield") return false;
        if (this.charge.ready) {
            this.charge.ready = false;
            this.charge.curMs = 0;
            spawnShockwave(this.x, this.y - 0.25, 0.32, "rgba(226, 232, 240, 0.9)");
            return true;
        }
        return false;
    }

    fireSingleRocket(baseTx, baseTy, dmg, splashMult, withSmoke = false) {
        if (withSmoke) this.spawnGunSmoke(-0.21, 0.95);
        const sprAngle = Math.random() * Math.PI * 2;
        const sprDist = 0.12 + Math.random() * 0.65;
        const tx = baseTx + Math.cos(sprAngle) * sprDist;
        const ty = baseTy + (Math.sin(sprAngle) * sprDist) * ISO_Y_SQUASH;
        const dist = Math.hypot(tx - this.x, (ty - (this.y - 0.32)) / ISO_Y_SQUASH);
        const baseSplash = this.cfg.blastWidth ? Math.max(0.45, this.cfg.blastWidth) : 0.55;
        this.spawnArcShot(
            "rocket", tx, ty,
            SPEED_ARROW * (0.88 + Math.random() * 0.14) * GAME_SPEED,
            Math.min(1.5, Math.max(0.45, dist * 0.25)),
            dmg,
            {
                scale: 1.2,
                splash: baseSplash * splashMult,
                spawnExplosion: Math.random() < 0.55,
                friendlyFire: false,
                isMain: false,
                atkInfo: this.getAttackSnapshot(31)
            }
        );
    }

    update(deltaMs) {
        const frameStartX = this.x;
        const frameStartY = this.y;
        const scaledDeltaMs = deltaMs * GAME_SPEED;
        const scaledDeltaSec = (scaledDeltaMs / 1000);

        if (this.hp > 0) {
            this.updateChargeAndDots(scaledDeltaMs);
        }

        if (this.hp <= 0) {
            this.vx = 0; this.vy = 0;
            this.activeBurst = null;
            this.dots = [];
            this.isChargingSpeed = false;
            this.state = 'death';
            this.deadTime += scaledDeltaMs;

            if (this.cfg.dismountId && !this.hasDismounted) {
                const deathPose = this.poses ? this.poses.death : null;
                const deathMs = deathPose ? deathPose.ms : 900;
                if (this.deadTime >= Math.min(deathMs, 850)) {
                    this.hasDismounted = true;
                    const dId = this.cfg.dismountId;
                    if (LOADED_UNIT_ASSETS[dId] && UNIT_BASE_CONFIG[dId]) {
                        const dismounted = new Unit(this.x, this.y, this.team, dId, this.ageConfig, this.civKey);
                        dismounted.dir = this.dir;
                        units.push(dismounted);
                        spawnShockwave(this.x, this.y - 0.14, 0.28, "rgba(255, 255, 255, 0.5)");
                    }
                }
            }
            return;
        }

        this.animTimer += scaledDeltaMs;
        if (this.attackCooldownMs > 0) this.attackCooldownMs -= scaledDeltaMs;

        if (this.isAttacking) {
            this.vx = 0; this.vy = 0;
            if (this.target && this.target.hp > 0) {
                this.lockedTargetX = this.target.x;
                this.lockedTargetY = this.target.y;
            }

            this.attackAnimTimer += scaledDeltaMs;
            const swingDuration = (this.poses.attack && this.poses.attack.ms) ? this.poses.attack.ms : 550;
            const progress = this.attackAnimTimer / swingDuration;

            if (progress >= 0.4 && !this.hasDealtDamage) {
                this.hasDealtDamage = true;
                this.executeStrike();
            }

            if (this.activeBurst && this.activeBurst.remaining > 0) {
                this.activeBurst.timerMs += scaledDeltaMs;
                while (this.activeBurst.timerMs >= this.activeBurst.intervalMs && this.activeBurst.remaining > 0) {
                    this.activeBurst.timerMs -= this.activeBurst.intervalMs;
                    this.activeBurst.remaining--;

                    let bTarget = this.activeBurst.lockedTarget;
                    if (!bTarget || bTarget.hp <= 0) {
                        this.findBestTarget();
                        bTarget = this.target;
                        this.activeBurst.lockedTarget = bTarget;
                    }
                    if (bTarget && bTarget.hp > 0) {
                        this.activeBurst.lastTx = bTarget.x;
                        this.activeBurst.lastTy = bTarget.y;
                        this.dir = (Math.round(Math.atan2((bTarget.y - this.y) / ISO_Y_SQUASH, bTarget.x - this.x) / (Math.PI / 4)) + 8) % 8;
                    }

                    if (this.activeBurst.kind === "rocket") {
                        this.fireSingleRocket(
                            this.activeBurst.lastTx,
                            this.activeBurst.lastTy,
                            this.activeBurst.dmg,
                            this.activeBurst.splashMult,
                            this.activeBurst.remaining % 2 === 0
                        );
                    } else if (this.activeBurst.kind === "multi_arrow_sub") {
                        const spd = SPEED_ARROW * GAME_SPEED;
                        const aim = this.getAimPosition(spd, true);
                        const d = Math.hypot(aim.x - this.x, (aim.y - (this.y - 0.32)) / ISO_Y_SQUASH);
                        this.spawnArcShot(
                            "arrow", aim.x, aim.y,
                            spd,
                            Math.min(1.0, Math.max(0.3, d * 0.22)),
                            1,
                            {
                                hasFire: this.activeBurst.hasFire,
                                stickArrow: false,
                                shieldBlockable: true,
                                atkInfo: this.getAttackSnapshot(3, false, true)
                            }
                        );
                    }
                }
                if (this.activeBurst.remaining <= 0) {
                    this.activeBurst = null;
                } else {
                    if (this.attackAnimTimer >= swingDuration) {
                        this.attackAnimTimer = swingDuration * 0.45;
                    }
                    return;
                }
            }

            if (progress >= 1.0 && !this.activeBurst) {
                this.isAttacking = false;
                this.attackAnimTimer = 0;
                this.pendingAttackMode = "normal";
                this.state = 'idle';
                const remainingCooldown = (this.cfg.reloadTime * 1000) - swingDuration;
                this.attackCooldownMs = Math.max(100, remainingCooldown);
            }
            return;
        }

        this.verifyOrFindTarget();
        this.checkForAttackMoveIntercept();

        if (this.target && this.target.hp > 0) {
            const rawDx = this.target.x - this.x;
            const rawDy = this.target.y - this.y;
            const dist = this.cfg.isRanged 
                ? Math.hypot(rawDx, rawDy / ISO_Y_SQUASH) 
                : Math.hypot(rawDx, rawDy * ISO_COMBAT_SQUASH);

            const touchDist = this.cfg.radius + this.target.cfg.radius;

            const hasRangedChargeReady = this.charge &&
                (this.charge.type === "ranged_volley" || this.charge.type === "axe_throw") &&
                this.charge.ready &&
                this.attackCooldownMs <= 0 &&
                Math.hypot(rawDx, rawDy / ISO_Y_SQUASH) <= this.charge.range;

            if (hasRangedChargeReady) {
                this.dir = (Math.round(Math.atan2(rawDy / ISO_Y_SQUASH, rawDx) / (Math.PI / 4)) + 8) % 8;
                this.detourPoint = null;
                this.detourTimer = 0;
                this.stalledFrames = 0;

                this.isAttacking = true;
                this.attackAnimTimer = 0;
                this.hasDealtDamage = false;
                this.pendingAttackMode = "charge_ranged";
                this.lockedTargetX = this.target.x;
                this.lockedTargetY = this.target.y;
                this.state = 'attack';
                this.vx = 0; this.vy = 0;
                return;
            }

            const attackRange = this.cfg.isRanged ? this.cfg.reach : (touchDist + this.cfg.reach);
            const inMinRange = this.cfg.minRange ? (dist < this.cfg.minRange) : false;

            const bounds = getArenaBounds(this.cfg.radius);
            let isPinnedAtEdge = false;
            if (inMinRange) {
                const awayX = this.x - this.target.x;
                const awayY = this.y - this.target.y;
                const awayLen = Math.hypot(awayX, awayY / ISO_Y_SQUASH) || 1;
                const testX = this.x + (awayX / awayLen) * 0.32;
                isPinnedAtEdge = (testX < bounds.minX || testX > bounds.maxX);

                if (!isPinnedAtEdge) {
                    this.state = 'walk';
                    const moveStep = this.cfg.speed * scaledDeltaSec;
                    const moved = applyObstacleSliding(
                        this.x, this.y, 
                        (awayX / awayLen) * moveStep, 
                        (awayY / awayLen) * moveStep * ISO_Y_SQUASH, 
                        this.cfg.radius
                    );
                    this.x = moved.x;
                    this.y = moved.y;
                    this.dir = (Math.round(Math.atan2(awayY / ISO_Y_SQUASH, awayX) / (Math.PI / 4)) + 8) % 8;
                    this.vx = (this.x - frameStartX) / scaledDeltaSec;
                    this.vy = (this.y - frameStartY) / scaledDeltaSec;
                    return;
                }
            }

            const canAttack = (!inMinRange || isPinnedAtEdge) && (dist <= attackRange);

            if (canAttack) {
                this.dir = (Math.round(Math.atan2(rawDy / ISO_Y_SQUASH, rawDx) / (Math.PI / 4)) + 8) % 8;
                this.detourPoint = null;
                this.detourTimer = 0;
                this.stalledFrames = 0;

                let isSafeToShoot = true;
                if (this.cfg.projectile === "rock") {
                    const hazard = this.evaluateAreaHazard(this.target.x, this.target.y);
                    if (hazard.friendlies > 0 && hazard.friendlies >= hazard.enemies) {
                        isSafeToShoot = false;
                        this.findBestTarget(true);
                    }
                }

                if (this.attackCooldownMs <= 0 && isSafeToShoot) {
                    this.isAttacking = true;
                    this.attackAnimTimer = 0;
                    this.hasDealtDamage = false;
                    this.pendingAttackMode = "normal";
                    this.lockedTargetX = this.target.x;
                    this.lockedTargetY = this.target.y;
                    this.state = 'attack';
                } else {
                    this.state = 'idle';
                }
            } else {
                this.state = 'walk';
                const movedStep = Math.hypot(this.x - this.prevX, (this.y - this.prevY) / ISO_Y_SQUASH);
                this.prevX = this.x; this.prevY = this.y;

                if (movedStep < 0.004 * GAME_SPEED) this.stalledFrames++;
                else this.stalledFrames = Math.max(0, this.stalledFrames - 1);

                if (this.stalledFrames >= 3) {
                    this.stalledFrames = 0;
                    this.findBestTarget(true);
                    this.triggerLateralEvasion();
                }

                let goalX = this.target.x;
                let goalY = this.target.y;

                if (!this.cfg.isRanged) {
                    const slotAngle = ((this.uid * 5) % 8) * (Math.PI / 4);
                    goalX = this.target.x + Math.cos(slotAngle) * (touchDist + 0.08);
                    goalY = this.target.y + (Math.sin(slotAngle) * (touchDist + 0.08)) * ISO_Y_SQUASH;
                }

                goalX = Math.max(bounds.minX, Math.min(bounds.maxX, goalX));
                goalY = Math.max(bounds.minY, Math.min(bounds.maxY, goalY));

                if (this.detourPoint && this.detourTimer > 0) {
                    goalX = this.detourPoint.x; 
                    goalY = this.detourPoint.y;
                    this.detourTimer--;
                    if (Math.hypot(goalX - this.x, (goalY - this.y) / ISO_Y_SQUASH) < 0.18) this.detourPoint = null;
                } else {
                    const toGx = goalX - this.x;
                    const toGy = (goalY - this.y) / ISO_Y_SQUASH;
                    const toGdist = Math.hypot(toGx, toGy) || 1;
                    const forwardX = toGx / toGdist;
                    const forwardY = toGy / toGdist;

                    for (let other of units) {
                        if (other === this || other.hp <= 0) continue;
                        const ox = other.x - this.x;
                        const oy = (other.y - this.y) * ISO_COMBAT_SQUASH;
                        const od = Math.hypot(ox, oy);
                        const combinedR = this.cfg.radius + other.cfg.radius;

                        if (od < combinedR + 0.22 && od > 0.001) {
                            const dot = (ox / od) * forwardX + (oy / (od * ISO_COMBAT_SQUASH)) * forwardY;
                            if (dot > 0.45) {
                                let side = (this.uid % 2 === 0) ? 1 : -1;
                                const candY = other.y + forwardX * side * (combinedR + 0.28) * ISO_Y_SQUASH;
                                if (candY < bounds.minY) side = 1;
                                else if (candY > bounds.maxY) side = -1;

                                const candX = other.x - forwardY * side * (combinedR + 0.28);
                                this.detourPoint = {
                                    x: Math.max(bounds.minX, Math.min(bounds.maxX, candX)),
                                    y: Math.max(bounds.minY, Math.min(bounds.maxY, other.y + forwardX * side * (combinedR + 0.28) * ISO_Y_SQUASH))
                                };
                                this.detourTimer = 22;
                                goalX = this.detourPoint.x; 
                                goalY = this.detourPoint.y;
                                break;
                            }
                        }
                    }
                }

                // =========================================================================
                // 【日本武士衝鋒判定】目標處於 2~6 格且蓄力完畢，移動速度 +25%
                // =========================================================================
                if (this.charge && this.charge.type === "speed_charge" && this.charge.ready) {
                    if (dist >= this.charge.triggerMinRange && dist <= this.charge.triggerMaxRange) {
                        this.isChargingSpeed = true;
                    }
                }

                const moveDx = goalX - this.x;
                const moveDyNorm = (goalY - this.y) / ISO_Y_SQUASH;
                const moveDist = Math.hypot(moveDx, moveDyNorm) || 1;

                const baseMoveSpeed = this.isChargingSpeed ? (this.cfg.speed * (this.charge.speedMult || 1.25)) : this.cfg.speed;
                const curStep = baseMoveSpeed * scaledDeltaSec;

                const stepX = (moveDx / moveDist) * curStep;
                const stepY = (moveDyNorm / moveDist) * curStep * ISO_Y_SQUASH;
                const moved = applyObstacleSliding(this.x, this.y, stepX, stepY, this.cfg.radius);
                this.x = moved.x;
                this.y = moved.y;

                if (Math.hypot(stepX, stepY / ISO_Y_SQUASH) > 0.0001) {
                    this.dir = (Math.round(Math.atan2(moveDyNorm, moveDx) / (Math.PI / 4)) + 8) % 8;
                }
            }
        } else {
            this.state = 'idle';
        }

        this.vx = (this.x - frameStartX) / Math.max(0.0001, scaledDeltaSec);
        this.vy = (this.y - frameStartY) / Math.max(0.0001, scaledDeltaSec);
    }

    evaluateAreaHazard(tx, ty) {
        const checkRadius = 1.15;
        let friendlies = 0, enemies = 0;
        units.forEach(u => {
            if (u.hp > 0) {
                const d = Math.hypot(u.x - tx, (u.y - ty) / ISO_Y_SQUASH);
                if (d <= checkRadius) {
                    if (u.team === this.team) friendlies++;
                    else enemies++;
                }
            }
        });
        return { friendlies, enemies };
    }

    checkForAttackMoveIntercept() {
        if (this.isAttacking) return;
        let nearestEnemy = null, minD = Infinity;
        units.forEach(u => {
            if (u.team !== this.team && u.hp > 0) {
                const d = this.cfg.isRanged 
                    ? Math.hypot(u.x - this.x, (u.y - this.y) / ISO_Y_SQUASH)
                    : Math.hypot(u.x - this.x, (u.y - this.y) * ISO_COMBAT_SQUASH);
                if (this.cfg.minRange && d < this.cfg.minRange) return;
                if (d < minD) { minD = d; nearestEnemy = u; }
            }
        });
        if (!nearestEnemy) return;

        const interceptDist = this.cfg.isRanged ? this.cfg.reach : (this.cfg.radius + nearestEnemy.cfg.radius + 0.32);
        if (minD <= interceptDist && this.target !== nearestEnemy) {
            const curDist = this.target ? Math.hypot(this.target.x - this.x, (this.target.y - this.y) / ISO_Y_SQUASH) : Infinity;
            if (minD < curDist - 0.35) {
                this.target = nearestEnemy;
                this.detourPoint = null; this.detourTimer = 0;
            }
        }
    }

    spawnGunSmoke(yOffset = -0.21, scale = 1.0) {
        const smokePose = assets.poudreJson && assets.poudreJson.kinds ? assets.poudreJson.kinds.conquistador : null;
        if (smokePose && assets.poudreConq) {
            effects.push({
                type: 'gunsmoke',
                x: this.x, y: this.y + yOffset,
                dir: this.dir,
                pose: smokePose,
                img: assets.poudreConq,
                timer: 0,
                duration: smokePose.ms || 700,
                scale: scale
            });
        }
    }

    spawnArcShot(kind, tx, ty, speed, arcHeight, dmg, opts = {}) {
        const startX = this.x;
        const startY = this.y - (opts.startYOffset !== undefined ? opts.startYOffset : 0.32);
        const dist = Math.hypot(tx - startX, (ty - startY) / ISO_Y_SQUASH);
        projectiles.push({
            mode: "arc",
            kind: kind,
            hasFire: !!opts.hasFire,
            startX: startX, startY: startY,
            targetX: tx, targetY: ty,
            x: startX, y: startY,
            totalDist: dist,
            arcHeight: arcHeight,
            progress: 0,
            speed: speed,
            dmg: dmg,
            atkInfo: opts.atkInfo || this.getAttackSnapshot(),
            team: this.team,
            scale: opts.scale || 1.0,
            splash: opts.splash || 0,
            isMain: opts.isMain !== undefined ? opts.isMain : true,
            friendlyFire: !!opts.friendlyFire,
            spawnExplosion: !!opts.spawnExplosion,
            stickArrow: !!opts.stickArrow,
            shieldBlockable: opts.shieldBlockable !== undefined ? opts.shieldBlockable : false,
            rollOffset: Math.floor(Math.random() * 10)
        });
    }

    executeStrike() {
        if (!this.target || this.target.hp <= 0) {
            this.findBestTarget();
        }

        const proj = this.cfg.projectile;
        const isRangedCharge = (this.pendingAttackMode === "charge_ranged");
        const isAoEGroundShot = this.cfg.isRanged && ["rock", "treb_rock", "fire_pot", "cannon_ball", "cannon_shell", "rocket_barrage", "grenade"].includes(proj);

        if (!this.target || this.target.hp <= 0) {
            if ((!isAoEGroundShot && !isRangedCharge) || this.lockedTargetX === undefined) return;
        } else {
            const distNow = Math.hypot(this.target.x - this.x, (this.target.y - this.y) / ISO_Y_SQUASH);
            if (isRangedCharge) {
                if (distNow > (this.charge.range + 1.0)) return;
            } else if (!this.cfg.isRanged) {
                if (distNow > (this.cfg.radius + this.target.cfg.radius + this.cfg.reach + 0.45)) return;
            } else if (!isAoEGroundShot && distNow > (this.cfg.reach + 0.8)) {
                return;
            }
            this.lockedTargetX = this.target.x;
            this.lockedTargetY = this.target.y;
        }

        let baseDmg = this.cfg.atk;
        if (this.cfg.hamaskScale) {
            const missingRatio = Math.max(0, 1 - this.hp / this.maxHp);
            baseDmg += Math.floor(missingRatio * 6);
        }

        const hasChemistry = !!this.cfg.hasChemistry;
        const speedMult = this.cfg.projectileSpeedMult || 1.0;
        const splashMult = this.cfg.splashScale || 1.0;

        if (isRangedCharge && this.charge && this.charge.ready) {
            const aim = this.getAimPosition(SPEED_BULLET * 1.1 * speedMult * GAME_SPEED, true);
            if (this.charge.type === "ranged_volley") {
                this.spawnGunSmoke(-0.21, 0.95);
                const baseAngle = Math.atan2((aim.y - 0.27) - (this.y - 0.32), aim.x - this.x);
                const baseDist = Math.hypot(aim.x - this.x, ((aim.y - 0.27) - (this.y - 0.32)) / ISO_Y_SQUASH);
                const cnt = this.charge.count || 3;
                const atkSnap = this.getAttackSnapshot(3);
                for (let i = 0; i < cnt; i++) {
                    const off = cnt > 1 ? ((i / (cnt - 1) - 0.5) * 0.22) : 0;
                    projectiles.push({
                        mode: "bullet",
                        kind: "bullet",
                        x: this.x, y: this.y - 0.32,
                        angle: baseAngle + off,
                        speed: SPEED_BULLET * 1.1 * speedMult * GAME_SPEED,
                        totalDist: baseDist + 0.45, traveledDist: 0,
                        dmg: this.charge.perDmg || 3,
                        atkInfo: atkSnap,
                        team: this.team,
                        shieldBlockable: true
                    });
                }
            } else if (this.charge.type === "axe_throw") {
                const cnt = this.charge.count || 2;
                const atkSnap = this.getAttackSnapshot(4);
                for (let i = 0; i < cnt; i++) {
                    const ox = aim.x + (i === 0 ? -0.14 : 0.14);
                    const oy = aim.y + (i === 0 ? -0.07 : 0.07);
                    const dist = Math.hypot(ox - this.x, (oy - (this.y - 0.32)) / ISO_Y_SQUASH);
                    this.spawnArcShot(
                        "axe", ox, oy,
                        SPEED_ARROW * GAME_SPEED,
                        Math.min(0.85, Math.max(0.28, dist * 0.2)),
                        this.charge.perDmg || 7,
                        { shieldBlockable: true, atkInfo: atkSnap }
                    );
                }
            }
            this.charge.ready = false;
            this.charge.curMs = 0;
            return;
        }

        if (!this.cfg.isRanged) {
            if (!this.target || this.target.hp <= 0) return;
            const atkSnap = this.getAttackSnapshot();
            let triggeredAoeCharge = false;

            if (this.charge && this.charge.ready) {
                if (this.charge.type === "melee_charge") {
                    baseDmg += this.charge.bonusDmg;
                    this.charge.ready = false;
                    this.charge.curMs = 0;
                    spawnShockwave(this.target.x, this.target.y - 0.21, 0.35, "rgba(255, 255, 255, 0.85)");
                } else if (this.charge.type === "melee_aoe_charge") {
                    baseDmg += this.charge.bonusDmg;
                    triggeredAoeCharge = true;
                    const splashR = this.charge.splashRadius || 0.85;
                    spawnShockwave(this.x, this.y - 0.18, splashR, "rgba(255, 255, 255, 0.9)");
                    units.forEach(u => {
                        if (u !== this.target && u.team !== this.team && u.hp > 0) {
                            const d = Math.hypot(u.x - this.x, (u.y - this.y) * 1.3);
                            if (d <= splashR + u.cfg.radius * 0.5) {
                                if (!u.tryBlockMelee()) {
                                    u.hp -= calculateCombatDamage(atkSnap, u, baseDmg, this.charge.splashRatio || 0.55);
                                    this.applyOnHitStatuses(u, atkSnap);
                                }
                            }
                        }
                    });
                    this.charge.ready = false;
                    this.charge.curMs = 0;
                }
            }

            if (!this.target.tryBlockMelee()) {
                // 日本武士衝鋒第一刀傷害加成
                if (this.isChargingSpeed && this.charge && this.charge.type === "speed_charge") {
                    baseDmg += (this.charge.bonusDmg || 1);
                    this.isChargingSpeed = false;
                    this.charge.ready = false;
                    this.charge.curMs = 0;
                    spawnShockwave(this.target.x, this.target.y - 0.21, 0.35, "rgba(255, 255, 255, 0.85)");
                }

                // 阿茲特克豹勇士擊殺疊加攻擊力加成
                if (this.killBuff) {
                    baseDmg += this.killBuff.currentBonus;
                }

                const targetPrevHp = this.target.hp;
                const finalDmg = calculateCombatDamage(atkSnap, this.target, baseDmg, 1.0);
                this.target.hp -= finalDmg;

                // 阿茲特克豹勇士擊殺疊加（上限 +4）
                if (this.killBuff && targetPrevHp > 0 && this.target.hp <= 0) {
                    if (this.killBuff.currentBonus < this.killBuff.maxBonus) {
                        this.killBuff.currentBonus++;
                        spawnShockwave(this.x, this.y - 0.2, 0.45, "rgba(234, 88, 12, 0.9)");
                    }
                }

                this.applyArmorStrip(this.target);
                this.applyOnHitStatuses(this.target, atkSnap);

                if (this.cfg.lifesteal && this.hp > 0) {
                    this.hp = Math.min(this.maxHp, this.hp + this.cfg.lifesteal);
                }
                if (this.target.cfg.reflectMelee && this.hp > 0) {
                    this.hp -= Math.max(1, Math.round(finalDmg * this.target.cfg.reflectMelee));
                }
            }

            if (this.cfg.trample && !triggeredAoeCharge) {
                const tr = this.cfg.trample;
                spawnShockwave(this.target.x, this.target.y - 0.1, tr.radius, "rgba(251, 191, 36, 0.55)");
                units.forEach(u => {
                    if (u !== this.target && u.team !== this.team && u.hp > 0) {
                        const d = Math.hypot(u.x - this.target.x, (u.y - this.target.y) * 1.3);
                        if (d <= tr.radius + u.cfg.radius * 0.4) {
                            if (!u.tryBlockMelee()) {
                                const trDmg = (tr.flat > 0)
                                    ? tr.flat
                                    : calculateCombatDamage(atkSnap, u, baseDmg, tr.ratio);
                                u.hp -= trDmg;
                                this.applyOnHitStatuses(u, atkSnap);
                            }
                        }
                    }
                });
            }
            return;
        }

        const atkSnap = this.getAttackSnapshot();

        if (proj === "multi_arrow") {
            const spd = SPEED_ARROW * GAME_SPEED;
            const aim = this.getAimPosition(spd, true);
            const dist = Math.hypot(aim.x - this.x, (aim.y - (this.y - 0.32)) / ISO_Y_SQUASH);
            this.spawnArcShot(
                "arrow", aim.x, aim.y,
                spd,
                Math.min(1.0, Math.max(0.28, dist * 0.22)),
                baseDmg,
                {
                    hasFire: hasChemistry,
                    stickArrow: true,
                    shieldBlockable: true,
                    atkInfo: atkSnap
                }
            );

            const totalMap = { 73: 3, 559: 5, 1231: 3, 1233: 4 };
            const totalArrows = this.cfg.projectileCount ? Math.round(this.cfg.projectileCount) : (totalMap[this.id] || 3);
            const burstInterval = [1231, 1233].includes(this.id) ? 55 : 65;
            this.activeBurst = {
                kind: "multi_arrow_sub",
                remaining: Math.max(1, totalArrows - 1),
                intervalMs: burstInterval,
                timerMs: 0,
                lockedTarget: this.target,
                lastTx: aim.x,
                lastTy: aim.y,
                hasFire: hasChemistry
            };
        }
        else if (proj === "arrow_burst") {
            const spd = SPEED_ARROW * GAME_SPEED;
            const aim = this.getAimPosition(spd, true);
            const count = (this.cfg.projectileCount ? Math.round(this.cfg.projectileCount) : 5) + (this.cfg.extraProjectile ? 1 : 0);
            const subDmg = Math.max(2, Math.round(baseDmg * 0.45));
            for (let k = 0; k < count; k++) {
                const isCenter = (k === Math.floor(count / 2));
                const spreadX = isCenter ? 0 : (Math.random() * 0.8 - 0.4);
                const spreadY = isCenter ? 0 : (Math.random() * 0.5 - 0.25);
                const tx = aim.x + spreadX;
                const ty = aim.y + spreadY;
                const dist = Math.hypot(tx - this.x, (ty - (this.y - 0.32)) / ISO_Y_SQUASH);
                this.spawnArcShot(
                    "arrow", tx, ty,
                    spd * (0.95 + Math.random() * 0.08),
                    Math.min(1.0, Math.max(0.28, dist * 0.22)),
                    isCenter ? baseDmg : subDmg,
                    {
                        hasFire: hasChemistry,
                        stickArrow: isCenter,
                        shieldBlockable: true,
                        atkInfo: isCenter ? atkSnap : { baseAttackClass: atkSnap.baseAttackClass, bonusAttacks: [] }
                    }
                );
            }
        }
        else if (["arrow", "arrow_fire", "javelin", "dart", "pebble", "axe", "knife", "scimitar", "bolas"].includes(proj)) {
            const baseKind = (proj === "arrow_fire") ? "arrow" : proj;
            const useFire = (proj === "arrow_fire") || (hasChemistry && ["arrow", "javelin", "dart", "pebble"].includes(proj));
            const actualKind = (proj === "pebble" && hasChemistry) ? "pebble_fire" : baseKind;

            const spd = SPEED_ARROW * GAME_SPEED;
            const aim = this.getAimPosition(spd, true);
            const dist = Math.hypot(aim.x - this.x, (aim.y - (this.y - 0.32)) / ISO_Y_SQUASH);
            this.spawnArcShot(
                actualKind, aim.x, aim.y,
                spd,
                Math.min(1.0, Math.max(0.28, dist * 0.22)),
                baseDmg,
                {
                    hasFire: useFire && ["arrow", "javelin", "dart"].includes(baseKind),
                    stickArrow: (baseKind === "arrow"),
                    shieldBlockable: true,
                    atkInfo: atkSnap
                }
            );

            if (this.cfg.extraProjectile) {
                this.spawnArcShot(
                    actualKind, aim.x + (Math.random() * 0.25 - 0.125), aim.y + (Math.random() * 0.18 - 0.09),
                    spd * 0.96,
                    Math.min(1.0, Math.max(0.28, dist * 0.22)),
                    Math.max(1, Math.round(baseDmg * 0.35)),
                    {
                        hasFire: useFire && ["arrow", "javelin", "dart"].includes(baseKind),
                        stickArrow: false,
                        shieldBlockable: true,
                        atkInfo: { baseAttackClass: atkSnap.baseAttackClass, bonusAttacks: [], ignoreArmor: atkSnap.ignoreArmor, poison: atkSnap.poison }
                    }
                );
            }
        } 
        else if (proj === "bolt" || proj === "chakram" || proj === "single_bolt") {
            const isChakram = (proj === "chakram");
            const isSingleBolt = (proj === "single_bolt");
            const spd = SPEED_BOLT * GAME_SPEED;
            const aim = this.getAimPosition(spd, true);
            const targetDist = Math.hypot(aim.x - this.x, ((aim.y - 0.27) - (this.y - 0.28)) / ISO_Y_SQUASH);
            const shootAngle = Math.atan2((aim.y - 0.27) - (this.y - 0.28), aim.x - this.x);
            const count = (!isChakram && !isSingleBolt && this.cfg.extraProjectile) ? 2 : 1;
            const overRange = [279, 542].includes(this.id) ? 3.0 : 2.0;
            const fixedFlightDist = isSingleBolt
                ? Math.min((this.cfg.reach || 5.0) + 1.0, targetDist + 0.45)
                : ((this.cfg.reach || 5.0) + overRange);

            for (let b = 0; b < count; b++) {
                const angOffset = count === 2 ? (b === 0 ? -0.035 : 0.035) : 0;
                projectiles.push({
                    mode: "bolt",
                    kind: isChakram ? "chakram" : "bolt",
                    hasFire: isChakram ? false : hasChemistry,
                    x: this.x, y: this.y - 0.28,
                    angle: shootAngle + angOffset,
                    speed: spd,
                    dmg: (b === 0) ? baseDmg : Math.max(2, Math.round(baseDmg * 0.6)),
                    atkInfo: atkSnap,
                    team: this.team,
                    traveledDist: 0,
                    maxDist: fixedFlightDist,
                    hitSet: new Set(),
                    primaryTargetUid: (this.target && this.target.hp > 0) ? this.target.uid : null,
                    hitPrimary: false,
                    passThroughRatio: isChakram ? 1.0 : (isSingleBolt ? 0 : 0.5),
                    stopOnHit: isSingleBolt,
                    shieldBlockable: true,
                    rollOffset: Math.floor(Math.random() * 10)
                });
            }
        } 
        else if (proj === "bullet") {
            this.spawnGunSmoke(-0.21, 1.0);
            const spd = SPEED_BULLET * speedMult * GAME_SPEED;
            const aim = this.getAimPosition(spd, true);
            const dist = Math.hypot(aim.x - this.x, ((aim.y - 0.27) - (this.y - 0.32)) / ISO_Y_SQUASH);
            const angle = Math.atan2((aim.y - 0.27) - (this.y - 0.32), aim.x - this.x);
            const passThrough = this.cfg.passThroughRatio || 0;
            projectiles.push({
                mode: "bullet",
                kind: "bullet",
                x: this.x, y: this.y - 0.32,
                angle: angle,
                speed: spd,
                totalDist: dist,
                maxDist: passThrough > 0 ? Math.min((this.cfg.reach || 7.0) + 1.5, dist + 1.8) : (dist + 0.32),
                traveledDist: 0,
                dmg: baseDmg,
                atkInfo: atkSnap,
                team: this.team,
                hitSet: new Set(),
                primaryTargetUid: (this.target && this.target.hp > 0) ? this.target.uid : null,
                hitPrimary: false,
                passThroughRatio: passThrough,
                shieldBlockable: true
            });
        } 
        else if (proj === "bullet_burst") {
            this.spawnGunSmoke(-0.21, 1.15);
            const spd = SPEED_BULLET * speedMult * GAME_SPEED;
            const aim = this.getAimPosition(spd, true);
            const baseDist = Math.hypot(aim.x - this.x, ((aim.y - 0.27) - (this.y - 0.32)) / ISO_Y_SQUASH);
            const baseAngle = Math.atan2((aim.y - 0.27) - (this.y - 0.32), aim.x - this.x);
            const spreads = [0, -0.09, 0.05, -0.04];
            spreads.forEach((angOffset, idx) => {
                const subDmg = (idx === 0) ? baseDmg : Math.max(2, Math.round(baseDmg * 0.35));
                const subAtk = (idx === 0) ? atkSnap : { baseAttackClass: atkSnap.baseAttackClass, bonusAttacks: [] };
                projectiles.push({
                    mode: "bullet",
                    kind: "bullet",
                    x: this.x, y: this.y - 0.32,
                    angle: baseAngle + angOffset,
                    speed: spd * (0.96 + idx * 0.03),
                    totalDist: baseDist + (idx === 0 ? 0 : 0.5), traveledDist: 0,
                    dmg: subDmg,
                    atkInfo: subAtk,
                    team: this.team,
                    shieldBlockable: true
                });
            });
        }
        else if (proj === "organ_volley") {
            this.spawnGunSmoke(-0.21, 1.25);
            const count = this.cfg.projectileCount ? Math.round(this.cfg.projectileCount) : ((this.id === 1003) ? 6 : 5);
            const spd = SPEED_BULLET * speedMult * GAME_SPEED;
            const aim = this.getAimPosition(spd, true);
            const baseDist = Math.hypot(aim.x - this.x, ((aim.y - 0.27) - (this.y - 0.32)) / ISO_Y_SQUASH);
            const baseAngle = Math.atan2((aim.y - 0.27) - (this.y - 0.32), aim.x - this.x);
            const perDmg = Math.max(2, Math.round(baseDmg * 0.45));
            for (let k = 0; k < count; k++) {
                const t = count > 1 ? (k / (count - 1) - 0.5) : 0;
                projectiles.push({
                    mode: "bullet",
                    kind: "bullet",
                    x: this.x, y: this.y - 0.32,
                    angle: baseAngle + t * 0.34,
                    speed: spd * (0.95 + Math.random() * 0.1),
                    totalDist: baseDist + 0.8, traveledDist: 0,
                    dmg: perDmg,
                    atkInfo: atkSnap,
                    team: this.team,
                    shieldBlockable: true
                });
            }
        }
        else if (proj === "cannon_ball" || proj === "cannon_shell") {
            this.spawnGunSmoke(-0.25, 1.35);
            const isHoufnice = (proj === "cannon_shell");
            const spd = SPEED_CANNON * speedMult * GAME_SPEED;
            const aim = this.getAimPosition(spd, true);
            const tx = aim.x + (Math.random() * 0.2 - 0.1);
            const ty = aim.y + (Math.random() * 0.2 - 0.1);
            const dist = Math.hypot(tx - this.x, (ty - (this.y - 0.32)) / ISO_Y_SQUASH);
            const baseSplash = this.cfg.blastWidth ? Math.max(0.5, this.cfg.blastWidth) : (isHoufnice ? 1.15 : 0.85);
            this.spawnArcShot(
                "ball",
                tx, ty,
                spd,
                Math.min(2.3, Math.max(0.65, dist * (isHoufnice ? 0.35 : 0.32))),
                baseDmg,
                {
                    scale: 1.0,
                    splash: baseSplash * splashMult,
                    spawnExplosion: true,
                    friendlyFire: false,
                    startYOffset: 0.32,
                    atkInfo: atkSnap
                }
            );
        }
        else if (proj === "grenade") {
            const aim = this.getAimPosition(SPEED_ARROW * 0.85 * GAME_SPEED, false);
            const dist = Math.hypot(aim.x - this.x, (aim.y - (this.y - 0.32)) / ISO_Y_SQUASH);
            const baseSplash = this.cfg.blastWidth ? Math.max(0.5, this.cfg.blastWidth) : 0.7;
            this.spawnArcShot(
                "grenade", aim.x, aim.y,
                SPEED_ARROW * 0.85 * GAME_SPEED,
                Math.min(1.15, Math.max(0.4, dist * 0.28)),
                baseDmg,
                {
                    scale: 1.25,
                    splash: baseSplash * splashMult,
                    spawnExplosion: true,
                    friendlyFire: false,
                    atkInfo: atkSnap
                }
            );
        }
        else if (proj === "rocket_barrage") {
            const baseCount = this.cfg.projectileCount ? Math.round(this.cfg.projectileCount) : ((this.id === 1907) ? 10 : 8);
            const totalRockets = baseCount + (this.cfg.extraRockets || 0);
            const baseTx = (this.target && this.target.hp > 0) ? this.target.x : this.lockedTargetX;
            const baseTy = (this.target && this.target.hp > 0) ? this.target.y : this.lockedTargetY;
            this.fireSingleRocket(baseTx, baseTy, baseDmg, splashMult, true);
            if (totalRockets > 1) {
                this.activeBurst = {
                    kind: "rocket",
                    remaining: totalRockets - 1,
                    intervalMs: 85,
                    timerMs: 0,
                    lockedTarget: this.target,
                    lastTx: baseTx,
                    lastTy: baseTy,
                    dmg: baseDmg,
                    splashMult: splashMult
                };
            }
        }
        else if (proj === "treb_rock" || proj === "fire_pot") {
            const count = 1 + (this.cfg.extraTrebRocks || 0);
            const kind = (proj === "fire_pot" || hasChemistry) ? "stone_fire" : "stone";
            const baseTx = (this.target && this.target.hp > 0) ? this.target.x : this.lockedTargetX;
            const baseTy = (this.target && this.target.hp > 0) ? this.target.y : this.lockedTargetY;
            const baseSplash = this.cfg.blastWidth ? Math.max(0.6, this.cfg.blastWidth) : 0.9;
            for (let tIdx = 0; tIdx < count; tIdx++) {
                const sprX = tIdx === 0 ? (Math.random() * 0.18 - 0.09) : (Math.random() * 1.0 - 0.5);
                const sprY = tIdx === 0 ? (Math.random() * 0.18 - 0.09) : (Math.random() * 0.65 - 0.325);
                const tx = baseTx + sprX;
                const ty = baseTy + sprY;
                const dist = Math.hypot(tx - this.x, (ty - (this.y - 0.42)) / ISO_Y_SQUASH);
                this.spawnArcShot(
                    kind, tx, ty,
                    SPEED_ROCK * 1.05 * GAME_SPEED,
                    Math.min(2.7, Math.max(0.8, dist * 0.42)),
                    tIdx === 0 ? baseDmg : Math.max(4, Math.round(baseDmg * 0.4)),
                    {
                        scale: (tIdx === 0) ? 1.5 : 1.05,
                        splash: baseSplash * splashMult,
                        spawnExplosion: true,
                        friendlyFire: false,
                        isMain: (tIdx === 0),
                        startYOffset: 0.42,
                        atkInfo: atkSnap
                    }
                );
            }
        }
        else if (proj === "rock") {
            const baseTx = (this.target && this.target.hp > 0) ? this.target.x : this.lockedTargetX;
            const baseTy = (this.target && this.target.hp > 0) ? this.target.y : this.lockedTargetY;
            const trebKind = hasChemistry ? "stone_fire" : "stone";
            const trebScale = 1.5;
            const chipSnap = this.getAttackSnapshot(4, true);
            const mainBaseSplash = this.cfg.blastWidth ? Math.max(0.75, this.cfg.blastWidth) : 1.0;

            for (let sIdx = 0; sIdx < 6; sIdx++) {
                const isMain = (sIdx === 0);
                let curTx, curTy, stoneDmg, stoneSplash, speedVariation;

                if (isMain) {
                    curTx = baseTx + (Math.random() * 0.14 - 0.07);
                    curTy = baseTy + (Math.random() * 0.14 - 0.07);
                    stoneDmg = baseDmg;
                    stoneSplash = mainBaseSplash * splashMult;
                    speedVariation = 1.0;
                } else {
                    const sprAngle = Math.random() * Math.PI * 2;
                    const sprDist = 0.22 + Math.random() * 0.65;
                    curTx = baseTx + Math.cos(sprAngle) * sprDist;
                    curTy = baseTy + (Math.sin(sprAngle) * sprDist) * ISO_Y_SQUASH;
                    stoneDmg = hasChemistry ? 4 : 3;
                    stoneSplash = 0.45 * splashMult;
                    speedVariation = 0.94 + Math.random() * 0.12;
                }

                const dist = Math.hypot(curTx - this.x, (curTy - (this.y - 0.35)) / ISO_Y_SQUASH);
                this.spawnArcShot(
                    trebKind,
                    curTx, curTy,
                    SPEED_ROCK * speedVariation * GAME_SPEED,
                    Math.min(2.6, dist * 0.42) * (isMain ? 1.0 : 0.94),
                    stoneDmg,
                    {
                        scale: trebScale,
                        splash: stoneSplash,
                        isMain: isMain,
                        friendlyFire: true,
                        spawnExplosion: true,
                        startYOffset: 0.35,
                        atkInfo: isMain ? atkSnap : chipSnap
                    }
                );
            }
        }
    }

    triggerLateralEvasion() {
        const bounds = getArenaBounds(this.cfg.radius);
        let evadeAngle = (this.dir * (Math.PI / 4)) + ((this.uid % 2 === 0) ? Math.PI / 2 : -Math.PI / 2);
        let candX = this.x + Math.cos(evadeAngle) * 0.55;
        let candY = this.y + Math.sin(evadeAngle) * 0.40 * ISO_Y_SQUASH;

        if (candX < bounds.minX || candX > bounds.maxX || candY < bounds.minY || candY > bounds.maxY) {
            evadeAngle += Math.PI;
            candX = this.x + Math.cos(evadeAngle) * 0.55;
            candY = this.y + Math.sin(evadeAngle) * 0.40 * ISO_Y_SQUASH;
        }

        this.detourPoint = {
            x: Math.max(bounds.minX, Math.min(bounds.maxX, candX)),
            y: Math.max(bounds.minY, Math.min(bounds.maxY, candY))
        };
        this.detourTimer = 20;
    }

    verifyOrFindTarget() {
        if (!this.target || this.target.hp <= 0) { this.findBestTarget(); return; }
        if (this.cfg.minRange) {
            const d = Math.hypot(this.target.x - this.x, (this.target.y - this.y) / ISO_Y_SQUASH);
            if (d < this.cfg.minRange) this.findBestTarget(true);
        }
    }

    findBestTarget(ignoreCurrent = false) {
        let bestScore = Infinity, newTarget = null;
        let fallbackScore = Infinity, fallbackTarget = null;

        units.forEach(u => {
            if (u.team !== this.team && u.hp > 0) {
                if (ignoreCurrent && u === this.target) return;
                const d = this.cfg.isRanged 
                    ? Math.hypot(u.x - this.x, (u.y - this.y) / ISO_Y_SQUASH)
                    : Math.hypot(u.x - this.x, (u.y - this.y) * ISO_COMBAT_SQUASH);

                if (d < fallbackScore) { fallbackScore = d; fallbackTarget = u; }
                if (this.cfg.minRange && d < this.cfg.minRange) return;

                let score = d;
                if (this.cfg.projectile === "rock") {
                    const hazard = this.evaluateAreaHazard(u.x, u.y);
                    if (hazard.friendlies > 0) score += hazard.friendlies * 6.0;
                    if (hazard.friendlies === 0 && hazard.enemies >= 2) score -= (hazard.enemies * 1.2);
                } else {
                    let engagedAllies = 0;
                    units.forEach(ally => {
                        if (ally !== this && ally.team === this.team && ally.hp > 0) {
                            const allyDist = Math.hypot(ally.x - u.x, (ally.y - u.y) * ISO_COMBAT_SQUASH);
                            if (allyDist < (ally.cfg.radius + u.cfg.radius + 0.28)) engagedAllies++;
                        }
                    });
                    score += (engagedAllies >= 2) ? (engagedAllies * 1.0) : 0;
                }

                if (score < bestScore) { bestScore = score; newTarget = u; }
            }
        });

        if (newTarget) this.target = newTarget;
        else if (fallbackTarget) this.target = fallbackTarget;
    }

    draw() {
        if (!this.img || !this.poses) return;
        if (this.hp <= 0) {
            const deathPose = this.poses.death, decayPose = this.poses.decay;
            const deathMs = deathPose ? deathPose.ms : 1000;
            if (this.deadTime < deathMs) {
                const p = Math.min(0.999, this.deadTime / deathMs);
                drawSpriteProgressTU(this.img, deathPose, this.dir, p, this.x, this.y);
            } else if (decayPose) {
                const decayElapsed = this.deadTime - deathMs;
                const p = Math.min(0.999, decayElapsed / decayPose.ms);
                drawSpriteProgressTU(this.img, decayPose, this.dir, p, this.x, this.y);
            }
            return;
        }

        ctx.save();
        ctx.fillStyle = "rgba(0, 0, 0, 0.4)";
        ctx.beginPath();
        ctx.ellipse(this.x, this.y, this.cfg.shadowR, this.cfg.shadowR * 0.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        if (this.isAttacking && this.poses.attack) {
            const swingDuration = this.poses.attack.ms || 550;
            const p = Math.min(0.999, this.attackAnimTimer / swingDuration);
            drawSpriteProgressTU(this.img, this.poses.attack, this.dir, p, this.x, this.y);
        } else if (this.state === 'walk' && this.poses.walk) {
            const cycle = this.poses.walk.ms || 600;
            const progress = (this.animTimer % cycle) / cycle;
            drawSpriteProgressTU(this.img, this.poses.walk, this.dir, progress, this.x, this.y);
        } else {
            const pose = this.poses.idle || this.poses.walk;
            const cycle = (pose && pose.ms) ? pose.ms : 1000;
            const progress = (this.animTimer % cycle) / cycle;
            drawSpriteProgressTU(this.img, pose, this.dir, progress, this.x, this.y);
        }

        const hpPct = Math.max(0, this.hp / this.maxHp);
        const barY = this.y - this.cfg.barOffset;
        const barW = 0.50;
        const barH = 0.07;
        ctx.fillStyle = "#000";
        ctx.fillRect(this.x - barW / 2, barY, barW, barH);
        ctx.fillStyle = hpPct > 0.35 ? "#16a34a" : "#dc2626";
        ctx.fillRect(this.x - barW / 2 + 0.015, barY + 0.015, (barW - 0.03) * hpPct, barH - 0.03);

        if (this.dots.length > 0) {
            const hasBleed = this.dots.some(d => d.kind === "bleed");
            const hasPoison = this.dots.some(d => d.kind === "poison");
            let dotX = this.x + barW / 2 + 0.06;
            if (hasBleed) {
                ctx.fillStyle = "#ef4444";
                ctx.beginPath();
                ctx.arc(dotX, barY + barH / 2, 0.04, 0, Math.PI * 2);
                ctx.fill();
                dotX += 0.09;
            }
            if (hasPoison) {
                ctx.fillStyle = "#a855f7";
                ctx.beginPath();
                ctx.arc(dotX, barY + barH / 2, 0.04, 0, Math.PI * 2);
                ctx.fill();
            }
        }

        // 官方平滑充能條顯示
        if (this.charge) {
            const chargeY = barY + barH + 0.02;
            const chargeH = 0.05;
            let pct = 0;
            let isFull = false;

            if (this.charge.type === "projectile_shield") {
                pct = this.charge.curShield / Math.max(1, this.charge.maxShield);
                isFull = (this.charge.curShield >= this.charge.maxShield);
            } else {
                pct = this.charge.ready ? 1 : (this.charge.curMs / Math.max(1, this.charge.maxMs));
                isFull = !!this.charge.ready;
            }

            ctx.fillStyle = "rgba(0, 0, 0, 0.8)";
            ctx.fillRect(this.x - barW / 2, chargeY, barW, chargeH);
            ctx.fillStyle = isFull ? "#ffffff" : "#94a3b8";
            ctx.fillRect(this.x - barW / 2 + 0.015, chargeY + 0.015, (barW - 0.03) * Math.max(0, Math.min(1, pct)), chargeH - 0.03);
        }
    }
}

function resolveCollisions() {
    for (let i = 0; i < units.length; i++) {
        const u1 = units[i];
        if (u1.hp <= 0) continue;

        for (let j = i + 1; j < units.length; j++) {
            const u2 = units[j];
            if (u2.hp <= 0) continue;

            const dx = u2.x - u1.x;
            const dy = (u2.y - u1.y) * ISO_COMBAT_SQUASH;
            const dist = Math.hypot(dx, dy);
            const minDist = u1.cfg.radius + u2.cfg.radius;

            if (dist < minDist && dist > 0.0001) {
                const overlap = minDist - dist;
                const nx = dx / dist, ny = (dy / dist) / ISO_COMBAT_SQUASH;
                let w1 = 0.5, w2 = 0.5;
                const u1Attacking = (u1.state === 'attack' || u1.isAttacking);
                const u2Attacking = (u2.state === 'attack' || u2.isAttacking);

                if (u1Attacking && u2Attacking) { w1 = 0; w2 = 0; }
                else if (u1Attacking) { w1 = 0; w2 = 1.0; }
                else if (u2Attacking) { w1 = 1.0; w2 = 0; }

                u1.x -= nx * overlap * w1; u1.y -= ny * overlap * w1;
                u2.x += nx * overlap * w2; u2.y += ny * overlap * w2;
            }
        }

        const b1 = getArenaBounds(u1.cfg.radius);
        u1.x = Math.max(b1.minX, Math.min(b1.maxX, u1.x));
        u1.y = Math.max(b1.minY, Math.min(b1.maxY, u1.y));
    }
}

// =========================================================================
// 【時代與資源預算計算系統】
// =========================================================================
function rollRandomAge() {
    const minId = Math.min(WE_CONFIG.ageMinId, WE_CONFIG.ageMaxId);
    const maxId = Math.max(WE_CONFIG.ageMinId, WE_CONFIG.ageMaxId);
    const eligibleAges = AGES.filter(a => a.id >= minId && a.id <= maxId);
    if (!eligibleAges.length) return AGES[3];

    const totalWeight = eligibleAges.reduce((sum, a) => sum + a.weight, 0);
    let rnd = Math.random() * totalWeight;
    for (let age of eligibleAges) {
        if (rnd < age.weight) return age;
        rnd -= age.weight;
    }
    return eligibleAges[0];
}

function getUnitResourceCostForCiv(id, civKey, ageConfig) {
    const cfg = UNIT_BASE_CONFIG[id];
    if (!cfg || !cfg.rawCost) return 100;

    let food = cfg.rawCost.Food || 0;
    let wood = cfg.rawCost.Wood || 0;
    let gold = cfg.rawCost.Gold || 0;
    let stone = cfg.rawCost.Stone || 0;
    let mult = 1.0;

    const stage = ageConfig ? ageConfig.stage : "castle";
    const tier = ageConfig ? ageConfig.techTier : 0;

    if (UNIT_GROUPS.PAIR_TRAINED.has(id)) {
        mult *= 0.5;
    }

    if (civKey === "Byzantines" && (UNIT_GROUPS.SKIRMISHER.has(id) || UNIT_GROUPS.SPEAR.has(id) || UNIT_GROUPS.CAMEL.has(id))) {
        mult *= 0.75;
    } else if (civKey === "Goths" && cfg.isInfantry) {
        if (stage === "feudal") mult *= 0.80;
        else if (stage === "castle") mult *= 0.75;
        else if (stage === "imperial") mult *= 0.70;
    } else if (civKey === "Mayans" && UNIT_GROUPS.FOOT_ARCHER.has(id)) {
        if (stage === "feudal") mult *= 0.90;
        else if (stage === "castle") mult *= 0.80;
        else if (stage === "imperial") mult *= 0.70;
    } else if (civKey === "Berbers" && UNIT_GROUPS.STABLE_UNITS.has(id)) {
        if (stage === "castle") mult *= 0.85;
        else if (stage === "imperial") mult *= 0.80;
    } else if (civKey === "Portuguese") {
        gold *= 0.80;
    } else if (civKey === "Poles" && tier >= 2 && UNIT_GROUPS.KNIGHT.has(id)) {
        gold *= 0.40;
    } else if (civKey === "Slavs" && cfg.isSiege) {
        mult *= 0.85;
    } else if (civKey === "Koreans" && (cfg.isArcher || UNIT_GROUPS.SKIRMISHER.has(id) || UNIT_GROUPS.SPEAR.has(id)) && !cfg.isSiege) {
        wood *= 0.50;
    } else if (civKey === "Magyars" && UNIT_GROUPS.SCOUT.has(id)) {
        mult *= 0.85;
    } else if (civKey === "Incas") {
        if (stage === "feudal") food *= 0.85;
        else if (stage === "castle") food *= 0.80;
        else if (stage === "imperial") food *= 0.75;
    } else if (civKey === "Gurjaras" && tier >= 2) {
        food *= 0.75;
    } else if (civKey === "Italians" && cfg.isGunpowder) {
        mult *= 0.80;
    } else if (civKey === "Huns" && UNIT_GROUPS.CAV_ARCHER.has(id)) {
        if (stage === "castle") mult *= 0.90;
        else if (stage === "imperial") mult *= 0.80;
    } else if (civKey === "Malay" && UNIT_GROUPS.BATTLE_ELEPHANT.has(id)) {
        if (stage === "castle") mult *= 0.70;
        else if (stage === "imperial") mult *= 0.60;
    } else if (civKey === "Tupi") {
        mult *= 0.87;
    }

    const totalRes = (food + wood + gold + stone) * mult;
    return Math.max(25, Math.round(totalRes));
}

function getCivAvailableUnitsForAge(civKey, ageConfig, civTree) {
    const unitAges = new Map();
    const allTreeUnitAges = new Map();
    (civTree.units_techs || []).forEach(node => {
        if (node.use_type !== "Unit" || !AVAILABLE_SET.has(node.node_id)) return;
        const allExistingAge = allTreeUnitAges.get(node.node_id);
        if (allExistingAge === undefined || node.age_id < allExistingAge) {
            allTreeUnitAges.set(node.node_id, node.age_id);
        }
        if (node.node_status !== "NotAvailable") {
            const existingAge = unitAges.get(node.node_id);
            if (existingAge === undefined || node.age_id < existingAge) {
                unitAges.set(node.node_id, node.age_id);
            }
        }
    });

    const maxAgeId = AGE_STAGE_INDEX[ageConfig.stage] + 1;
    const canUseUnit = id => {
        if (!unitAges.has(id)) return false;
        if (civKey === "Bohemians" && ageConfig.stage === "castle" && ageConfig.isLate && id === 5) {
            return true;
        }
        return unitAges.get(id) <= maxAgeId;
    };
    const validCandidates = [];

    const pickFirstAvailable = (tierKeys) => {
        for (const id of tierKeys) {
            if (id && !SKIP_RANDOM_DRAFT_IDS.has(id) && canUseUnit(id)) return id;
        }
        return null;
    };

    UPGRADE_LINES.forEach(entry => {
        let targetUnitId = null;

        if (ageConfig.stage === "dark") {
            targetUnitId = pickFirstAvailable([entry.dark]);
        } else if (ageConfig.stage === "feudal") {
            targetUnitId = pickFirstAvailable([entry.feudal, entry.dark]);
        } else if (ageConfig.stage === "castle") {
            if (civKey === "Burgundians" && entry.line === "knight" && ageConfig.isLate) {
                targetUnitId = pickFirstAvailable([entry.imperial_early, entry.castle]);
            } else {
                targetUnitId = pickFirstAvailable([entry.castle, entry.feudal]);
            }
        } else if (ageConfig.stage === "imperial") {
            targetUnitId = ageConfig.isLate
                ? pickFirstAvailable([entry.imperial_late, entry.imperial_early, entry.castle])
                : pickFirstAvailable([entry.imperial_early, entry.castle]);
        }

        if (targetUnitId) validCandidates.push(targetUnitId);
    });

    AVAILABLE_UNIT_IDS.forEach(id => {
        if (SKIP_RANDOM_DRAFT_IDS.has(id)) return;
        if (!canUseUnit(id)) return;
        const line = UNIT_TO_LINE_MAP[id];
        if (line) return;
        validCandidates.push(id);
    });

    if (validCandidates.length) return validCandidates;

    return AVAILABLE_UNIT_IDS.filter(id => {
        if (SKIP_RANDOM_DRAFT_IDS.has(id) || !allTreeUnitAges.has(id)) return false;
        const unitAge = allTreeUnitAges.get(id);
        if (ageConfig.stage === "dark") return unitAge === 1;
        if (ageConfig.stage === "feudal") return unitAge <= 2;
        if (ageConfig.stage === "castle") return unitAge === 2 || unitAge === 3;
        return unitAge <= 4;
    });
}

function allocateCountsWithinBudget(unitTypes, targetBudget) {
    const budget = Math.max(0, Math.floor(targetBudget));
    const selectedTypes = [...unitTypes];

    while (selectedTypes.length > 1) {
        const minimumCost = selectedTypes.reduce((sum, type) => sum + type.cost, 0);
        if (minimumCost <= budget) break;

        const mostExpensiveIndex = selectedTypes.reduce((maxIndex, type, index, list) =>
            type.cost > list[maxIndex].cost ? index : maxIndex, 0);
        selectedTypes.splice(mostExpensiveIndex, 1);
    }

    const baseCost = selectedTypes.reduce((sum, type) => sum + type.cost, 0);
    const extraBudget = Math.max(0, budget - baseCost);
    const bundles = [];

    selectedTypes.forEach((type, typeIndex) => {
        let remainingCount = type.maxCount - 1;
        let bundleSize = 1;
        while (remainingCount > 0) {
            const count = Math.min(bundleSize, remainingCount);
            bundles.push({ typeIndex, count, cost: count * type.cost });
            remainingCount -= count;
            bundleSize *= 2;
        }
    });

    const reachable = [new Uint8Array(extraBudget + 1)];
    const selectedBundles = [];
    reachable[0][0] = 1;

    bundles.forEach(bundle => {
        const previous = reachable[reachable.length - 1];
        const next = previous.slice();
        const selected = new Uint8Array(extraBudget + 1);
        for (let cost = bundle.cost; cost <= extraBudget; cost++) {
            if (!next[cost] && previous[cost - bundle.cost]) {
                next[cost] = 1;
                selected[cost] = 1;
            }
        }
        reachable.push(next);
        selectedBundles.push(selected);
    });

    const finalReachable = reachable[reachable.length - 1];
    let extraCost = extraBudget;
    while (extraCost > 0 && !finalReachable[extraCost]) extraCost--;
    const allocatedExtraCost = extraCost;

    const counts = selectedTypes.map(() => 1);
    for (let index = bundles.length - 1; index >= 0; index--) {
        if (!selectedBundles[index][extraCost]) continue;
        const bundle = bundles[index];
        counts[bundle.typeIndex] += bundle.count;
        extraCost -= bundle.cost;
    }

    return {
        army: selectedTypes.map((type, index) => ({ id: type.id, count: counts[index] })),
        actualCost: baseCost + allocatedExtraCost
    };
}

function getCastleUniqueUnitIds(civTree) {
    const castle = (civTree.buildings || []).find(building => building.name === "Castle");
    if (!castle) return new Set();

    return new Set((civTree.units_techs || [])
        .filter(node =>
            node.use_type === "Unit" &&
            node.node_type === "UniqueUnit" &&
            node.building_id === castle.building_id
        )
        .map(node => node.node_id)
    );
}

function generateArmyForCiv(civKey, ageConfig, targetResourceBudget, civTree) {
    const candidates = getCivAvailableUnitsForAge(civKey, ageConfig, civTree);
    if (!candidates.length) return { army: [], actualCost: 0 };

    const castleUniqueUnitIds = getCastleUniqueUnitIds(civTree);
    const minTypes = Math.min(WE_CONFIG.unitTypesMin, WE_CONFIG.unitTypesMax);
    const maxTypes = Math.max(WE_CONFIG.unitTypesMin, WE_CONFIG.unitTypesMax);
    const desiredTypes = minTypes + Math.floor(Math.random() * (maxTypes - minTypes + 1));
    const numTypes = Math.min(candidates.length, Math.max(1, desiredTypes));

    const uuWeight = Math.max(1.0, WE_CONFIG.uuWeightMult);
    const weightedPool = candidates.map(id => {
        return { id, weight: castleUniqueUnitIds.has(id) ? uuWeight : 1.0 };
    });

    const chosenIds = [];
    const chosenLines = new Set();
    const workingPool = [...weightedPool];
    const guaranteeUU = WE_CONFIG.uuWeightMult >= 5.0;
    const uuCandidates = workingPool.filter(item => castleUniqueUnitIds.has(item.id));
    const guaranteedUUId = guaranteeUU && uuCandidates.length
        ? uuCandidates[Math.floor(Math.random() * uuCandidates.length)].id
        : null;
    if (guaranteedUUId !== null) {
        chosenIds.push(guaranteedUUId);
        chosenLines.add(UNIT_TO_LINE_MAP[guaranteedUUId]);
        workingPool.splice(workingPool.findIndex(item => item.id === guaranteedUUId), 1);
    }

    while (chosenIds.length < numTypes && workingPool.length > 0) {
        const totalW = workingPool.reduce((sum, item) => sum + item.weight, 0);
        let r = Math.random() * totalW;
        let selectedIdx = 0;
        for (let i = 0; i < workingPool.length; i++) {
            if (r < workingPool[i].weight) { selectedIdx = i; break; }
            r -= workingPool[i].weight;
        }

        const pickedId = workingPool[selectedIdx].id;
        const line = UNIT_TO_LINE_MAP[pickedId];

        workingPool.splice(selectedIdx, 1);

        if (line && chosenLines.has(line)) continue;
        chosenIds.push(pickedId);
        if (line) chosenLines.add(line);
    }

    const makeUnitType = id => {
        const cfg = UNIT_BASE_CONFIG[id];
        const cost = getUnitResourceCostForCiv(id, civKey, ageConfig);
        let maxCount = Math.max(1, Math.floor(targetResourceBudget / cost));

        if (cfg && ["rock", "rocket_barrage", "treb_rock", "fire_pot", "cannon_ball", "cannon_shell"].includes(cfg.projectile)) {
            maxCount = Math.min(maxCount, 3);
        }
        if (cfg && ["bolt", "arrow_burst", "organ_volley", "bullet_burst"].includes(cfg.projectile)) {
            maxCount = Math.min(maxCount, 5);
        }

        return { id, cost, maxCount };
    };
    const unitTypes = chosenIds.map(makeUnitType);
    let allocation = allocateCountsWithinBudget(unitTypes, targetResourceBudget);

    if (allocation.actualCost > targetResourceBudget) {
        const affordableTypes = candidates
            .map(makeUnitType)
            .filter(type => type.cost <= targetResourceBudget);
        if (affordableTypes.length) {
            const uuTypes = guaranteeUU
                ? candidates
                    .filter(id => castleUniqueUnitIds.has(id))
                    .map(makeUnitType)
                : [];
            const affordableUUs = uuTypes.filter(type => type.cost <= targetResourceBudget);
            const fallbackTypes = affordableUUs.length
                ? affordableUUs
                : uuTypes.length ? uuTypes : affordableTypes;
            const bestSpend = Math.max(...fallbackTypes.map(type =>
                Math.min(type.maxCount, Math.floor(targetResourceBudget / type.cost)) * type.cost
            ));
            const bestOptions = fallbackTypes.filter(type =>
                Math.min(type.maxCount, Math.floor(targetResourceBudget / type.cost)) * type.cost === bestSpend
            );
            allocation = allocateCountsWithinBudget(
                [bestOptions[Math.floor(Math.random() * bestOptions.length)]],
                targetResourceBudget
            );
        }
    }

    if (guaranteedUUId !== null &&
        !allocation.army.some(unit => castleUniqueUnitIds.has(unit.id))) {
        allocation = allocateCountsWithinBudget([makeUnitType(guaranteedUUId)], targetResourceBudget);
    }

    return allocation;
}

function lineupToString(lineup) {
    return lineup.map(item => {
        const name = UNIT_BASE_CONFIG[item.id] ? UNIT_BASE_CONFIG[item.id].name : item.id;
        return `${item.count} ${singleLineDisplayText(name)}`;
    }).join(' + ');
}

function singleLineDisplayText(value) {
    return String(value)
        .replace(/<br\s*\/?>/gi, " ")
        .replace(/[\r\n]+/g, " ")
        .replace(/\s+/g, " ")
        .trim();
}

function spawnTeam(team, lineup, baseX, ageConfig, civKey) {
    let list = [];
    lineup.forEach(item => {
        for (let i = 0; i < item.count; i++) list.push(item.id);
    });
    list.sort(() => Math.random() - 0.5);

    const total = list.length;
    const startY = arena.y + 0.70;
    const usableH = Math.max(0.5, arena.h - 1.3);

    list.forEach((id, i) => {
        const cfg = UNIT_BASE_CONFIG[id];
        const spreadX = Math.random() * 0.46 - 0.23;
        const isBackline = cfg ? cfg.isRanged : false;
        const backOffset = (team === 'blue') ? (isBackline ? -0.62 : 0.26) : (isBackline ? 0.62 : -0.26);
        const px = baseX + spreadX + backOffset;
        const py = startY + (usableH / Math.max(1, total - 1)) * i + (Math.random() * 0.14 - 0.07);
        units.push(new Unit(px, py, team, id, ageConfig, civKey));
    });
}

// =========================================================================
// 【雙緩衝預抽卡 & 預加載系統】
// =========================================================================
let nextMatchReadyData = null;
let currentMatchData = null;
let isTransitioning = false;

async function prepareNextMatchData() {
    const rolledAge = rollRandomAge();
    const ageNameId = RAW_DATA_JSON.age_names.base[AGE_STAGE_INDEX[rolledAge.stage]];
    const ageName = getLocalizedString(ageNameId, rolledAge.stage);
    const currentAge = {
        ...rolledAge,
        name: `${ageName}${rolledAge.isLate ? "+" : ""}`
    };

    const minBudget = Math.min(WE_CONFIG.resMin, WE_CONFIG.resMax);
    const maxBudget = Math.max(WE_CONFIG.resMin, WE_CONFIG.resMax);
    const resourceBudget = Math.round(minBudget + Math.random() * (maxBudget - minBudget));

    const allCivKeys = Object.keys(RAW_DATA_JSON && RAW_DATA_JSON.civs ? RAW_DATA_JSON.civs : { "Britons": {}, "Franks": {} });
    const blueCivKey = allCivKeys[Math.floor(Math.random() * allCivKeys.length)];
    let redCivKey = allCivKeys[Math.floor(Math.random() * allCivKeys.length)];
    if (redCivKey === blueCivKey && allCivKeys.length > 1) {
        redCivKey = allCivKeys[(allCivKeys.indexOf(redCivKey) + 1) % allCivKeys.length];
    }

    const [blueTree, redTree] = await Promise.all([
        ensureTechTreeLoaded(blueCivKey),
        ensureTechTreeLoaded(redCivKey)
    ]);
    CIV_CROWN_TECHS.set(blueCivKey, getCivCrownTechData(blueCivKey, blueTree));
    CIV_CROWN_TECHS.set(redCivKey, getCivCrownTechData(redCivKey, redTree));
    const blueCivName = getLocalizedCivName(blueCivKey);
    const redCivName = getLocalizedCivName(redCivKey);

    const blueResult = generateArmyForCiv(blueCivKey, currentAge, resourceBudget, blueTree);
    const redResult = generateArmyForCiv(redCivKey, currentAge, resourceBudget, redTree);

    const allNeededIds = new Set([...blueResult.army.map(a => a.id), ...redResult.army.map(a => a.id)]);
    for (const id of [...allNeededIds]) {
        const ab = UNIT_ABILITIES[id];
        if (ab && ab.dismountId) allNeededIds.add(ab.dismountId);
    }

    await Promise.all([...allNeededIds].map(id => ensureUnitLoaded(id)));

    return {
        currentAge,
        resourceBudget,
        blueCivKey, redCivKey,
        blueCivName, redCivName,
        blueArmy: blueResult.army,
        redArmy: redResult.army,
        blueActualCost: blueResult.actualCost,
        redActualCost: redResult.actualCost
    };
}

function triggerPrepareNext() {
    const preparationId = ++nextMatchPreparationId;
    nextMatchReadyData = null;
    prepareNextMatchData().then(matchData => {
        if (preparationId === nextMatchPreparationId) {
            nextMatchReadyData = matchData;
        }
    }).catch(err => {
        console.error("預先載入下一局失敗:", err);
    });
}

function renderMatchStatus(matchData) {
    const statusEl = document.getElementById('status');
    if (!statusEl) return;

    statusEl.innerHTML = `
        <div class="match-age">
            <img src="img/Ages/${matchData.currentAge.stage}_age_de.png" alt="">
            <b>【${singleLineDisplayText(matchData.currentAge.name)}】</b>
        </div>
        <div class="team-line">
            <span style="color:#60a5fa;">[${singleLineDisplayText(matchData.blueCivName)}]</span>
            ${lineupToString(matchData.blueArmy)}
            <span class="resource-cost">(${matchData.blueActualCost})</span>
        </div>
        <div class="team-line">
            <span style="color:#f87171;">[${singleLineDisplayText(matchData.redCivName)}]</span>
            ${lineupToString(matchData.redArmy)}
            <span class="resource-cost">(${matchData.redActualCost})</span>
        </div>
    `;

    const ageImage = statusEl.querySelector(".match-age img");
    ageImage.onerror = () => {
        ageImage.onerror = null;
        ageImage.src = remoteAssetUrl(`img/Ages/${matchData.currentAge.stage}_age_de.png`);
    };
}

function refreshCurrentMatchLocale() {
    if (!currentMatchData) return;

    const ageNameId = RAW_DATA_JSON.age_names.base[AGE_STAGE_INDEX[currentMatchData.currentAge.stage]];
    const ageName = getLocalizedString(ageNameId, currentMatchData.currentAge.stage);
    currentMatchData.currentAge.name = `${ageName}${currentMatchData.currentAge.isLate ? "+" : ""}`;
    currentMatchData.blueCivName = getLocalizedCivName(currentMatchData.blueCivKey);
    currentMatchData.redCivName = getLocalizedCivName(currentMatchData.redCivKey);

    units.forEach(unit => {
        const baseConfig = UNIT_BASE_CONFIG[unit.id];
        if (baseConfig) unit.cfg.name = baseConfig.name;
    });
    renderMatchStatus(currentMatchData);
}

async function initRandomMatch() {
    isTransitioning = true;

    let matchData = nextMatchReadyData;
    if (!matchData) {
        const statusEl = document.getElementById('status');
        if (statusEl && units.length === 0) statusEl.innerText = "正在加載對局兵種紋理...";
        matchData = await prepareNextMatchData();
    }

    units = [];
    projectiles = [];
    effects = [];
    stuckArrows = [];

    currentMatchData = matchData;
    renderMatchStatus(matchData);

    spawnTeam('blue', matchData.blueArmy, arena.x + arena.w * 0.16, matchData.currentAge, matchData.blueCivKey);
    spawnTeam('red', matchData.redArmy, arena.x + arena.w * 0.84, matchData.currentAge, matchData.redCivKey);

    isTransitioning = false;
    triggerPrepareNext();
}

function spawnStuckArrow(x, y, team) {
    const stuckData = assets.tirs5Json && assets.tirs5Json.kinds ? assets.tirs5Json.kinds.arrow_stuck : null;
    if (!stuckData) return;
    const total = stuckData.n || 352;
    const frameIdx = Math.floor(Math.random() * total);

    stuckArrows.push({
        x: x + (Math.random() * 0.1 - 0.05),
        y: y + (Math.random() * 0.1 - 0.05),
        team: team, frameIdx: frameIdx,
        life: 9000, maxLife: 9000
    });
    if (stuckArrows.length > 70) stuckArrows.shift();
}

function updateAndDrawStuckArrows(deltaSec) {
    const stuckData = assets.tirs5Json && assets.tirs5Json.kinds ? assets.tirs5Json.kinds.arrow_stuck : null;
    if (!stuckData || !stuckData.at) return;
    const at = stuckData.at;

    for (let i = stuckArrows.length - 1; i >= 0; i--) {
        const s = stuckArrows[i];
        s.life -= deltaSec * 1000;
        if (s.life <= 0) { stuckArrows.splice(i, 1); continue; }

        const alpha = s.life < 2500 ? (s.life / 2500) : 1.0;
        const arrowImg = (s.team === 'blue') ? assets.tirs5A : assets.tirs5B;
        if (!arrowImg) continue;

        const idx = s.frameIdx * 6;
        const sx = at[idx], sy = at[idx + 1], sw = at[idx + 2], sh = at[idx + 3];
        const ax = at[idx + 4], ay = at[idx + 5];

        ctx.save();
        ctx.globalAlpha = alpha;
        const scaleFactor = 1.0 / SPRITE_REF_TILE;
        ctx.drawImage(arrowImg, sx, sy, sw, sh, s.x - ax * scaleFactor, s.y - ay * scaleFactor, sw * scaleFactor, sh * scaleFactor);
        ctx.restore();
    }
}

function drawScene(now) {
    if (assets.grass) {
        const pat = ctx.createPattern(assets.grass, 'repeat');
        if (pat) {
            ctx.save();
            const pad = 12.0;
            ctx.fillStyle = pat;
            ctx.scale(1.0 / SPRITE_REF_TILE, 1.0 / SPRITE_REF_TILE);
            ctx.fillRect((arena.x - pad) * SPRITE_REF_TILE, (arena.y - pad) * SPRITE_REF_TILE, (arena.w + pad * 2) * SPRITE_REF_TILE, (arena.h + pad * 2) * SPRITE_REF_TILE);
            ctx.restore();
        }
    }

    if (cachedFeatheredDirt) {
        ctx.drawImage(cachedFeatheredDirt, arena.x, arena.y, arena.w, arena.h);
    } else if (assets.dirt) {
        ctx.drawImage(assets.dirt, arena.x, arena.y, arena.w, arena.h);
    }

    const { arenaGrass, outsideRocks } = getFixedNatureProps();
    const decor = getDecorItems();

    if (assets.nature && arenaGrass.length > 0) {
        arenaGrass.forEach(p => { drawFrameTU(assets.nature, p.frame, p.x, p.y, p.scale); });
    }
    if (assets.nature && outsideRocks.length > 0) {
        outsideRocks.forEach(ob => { drawFrameTU(assets.nature, ob.frame, ob.x, ob.y, ob.scale); });
    }

    const bannerAnimProgress = (now % 1200) / 1200;

    if (assets.decorA) {
        drawFrameTU(assets.decorA, decor.tent1, arena.x - 1.25, arena.y + arena.h * 0.15, 0.95);
        drawFrameTU(assets.decorA, decor.pavilion, arena.x - 1.88, arena.y + arena.h * 0.60, 0.95);
        drawFrameTU(assets.decorA, decor.tent4, arena.x + arena.w * 0.14, arena.y - 0.22, 0.9);

        if (decor.banner) drawSpriteProgressTU(assets.decorA, decor.banner, 0, bannerAnimProgress, arena.x - 0.62, arena.y + arena.h * 0.38, 0.9);
        if (decor.barrels && decor.barrels.at) {
            const bAt = decor.barrels.at;
            drawFrameTU(assets.decorA, { sx: bAt[0], sy: bAt[1], sw: bAt[2], sh: bAt[3], anchorX: bAt[4], anchorY: bAt[5] }, arena.x - 0.54, arena.y + arena.h * 0.75, 0.9);
        }
        if (decor.hay && decor.hay.at) {
            const hAt = decor.hay.at;
            drawFrameTU(assets.decorA, { sx: hAt[0], sy: hAt[1], sw: hAt[2], sh: hAt[3], anchorX: hAt[4], anchorY: hAt[5] }, arena.x - 1.16, arena.y + arena.h * 0.85, 0.9);
        }
    }

    if (assets.decorB) {
        drawFrameTU(assets.decorB, decor.tent2, arena.x + arena.w + 1.25, arena.y + arena.h * 0.15, 0.95);
        drawFrameTU(assets.decorB, decor.pavilion, arena.x + arena.w + 1.88, arena.y + arena.h * 0.60, 0.95);
        drawFrameTU(assets.decorB, decor.tent4, arena.x + arena.w * 0.86, arena.y - 0.22, 0.9);

        if (decor.banner) drawSpriteProgressTU(assets.decorB, decor.banner, 0, bannerAnimProgress, arena.x + arena.w + 0.62, arena.y + arena.h * 0.38, 0.9);
        if (decor.barrels && decor.barrels.at) {
            const bAt = decor.barrels.at;
            drawFrameTU(assets.decorB, { sx: bAt[0], sy: bAt[1], sw: bAt[2], sh: bAt[3], anchorX: bAt[4], anchorY: bAt[5] }, arena.x + arena.w + 0.54, arena.y + arena.h * 0.75, 0.9);
        }
        if (decor.hay && decor.hay.at) {
            const hAt = decor.hay.at;
            drawFrameTU(assets.decorB, { sx: hAt[0], sy: hAt[1], sw: hAt[2], sh: hAt[3], anchorX: hAt[4], anchorY: hAt[5] }, arena.x + arena.w + 1.16, arena.y + arena.h * 0.85, 0.9);
        }
    }

    if (assets.decorA && decor.fence) {
        const segW = (decor.fence.sw * 0.84) / SPRITE_REF_TILE;
        const numX = Math.ceil(arena.w / segW);
        for (let i = 0; i < numX; i++) {
            const fx = arena.x + i * segW + (decor.fence.sw * 0.5) / SPRITE_REF_TILE;
            if (fx <= arena.x + arena.w + 0.15) drawFrameTU(assets.decorA, decor.fence, fx, arena.y + 0.28, 0.95);
        }
    }

    if (assets.decorA && decor.post) {
        const stepH = (decor.post.sh * 0.45) / SPRITE_REF_TILE;
        const countY = Math.ceil((arena.h - 0.6) / stepH);
        for (let j = 0; j < countY; j++) {
            const fy = arena.y + 0.5 + j * stepH;
            drawFrameTU(assets.decorA, decor.post, arena.x + 0.14, fy, 0.9);
            drawFrameTU(assets.decorB, decor.post, arena.x + arena.w - 0.14, fy, 0.9);
        }
    }
}

function drawForegroundFences() {
    const decor = getDecorItems();
    if (!assets.decorA || !decor.fence) return;
    const segW = (decor.fence.sw * 0.84) / SPRITE_REF_TILE;
    const numX = Math.ceil(arena.w / segW);
    for (let i = 0; i < numX; i++) {
        const fx = arena.x + i * segW + (decor.fence.sw * 0.5) / SPRITE_REF_TILE;
        if (fx <= arena.x + arena.w + 0.15) drawFrameTU(assets.decorA, decor.fence, fx, arena.y + arena.h + 0.05, 0.95);
    }
}

function drawProjectileWithFire(img, tirsKinds, kind, hasFire, progress, rollOffset, scale) {
    const kData = tirsKinds ? tirsKinds[kind] : null;
    const drawn = drawTirsSpriteTU(img, kData, progress, rollOffset, scale);
    if (hasFire && tirsKinds) {
        const fireSpec = FIRE_OVERLAY_MAP[kind];
        if (fireSpec && tirsKinds[fireSpec.fireKind]) {
            drawTirsSpriteTU(
                img,
                tirsKinds[fireSpec.fireKind],
                progress,
                rollOffset,
                scale * fireSpec.scale,
                fireSpec.offsetX * scale,
                0
            );
        }
    }
    return drawn;
}

let lastTime = performance.now();
let endRoundTimer = 0;

function loop(now) {
    const deltaMs = Math.min(50, now - lastTime);
    lastTime = now;
    const deltaSec = (deltaMs / 1000) * GAME_SPEED;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();

    ctx.scale(dpr, dpr);
    ctx.translate(camera.x, camera.y);
    ctx.scale(camera.zoom * tileScale, camera.zoom * tileScale);

    drawScene(now);
    updateAndDrawStuckArrows(deltaSec);

    let blueAlive = 0, redAlive = 0;
    units.forEach(u => {
        u.update(deltaMs);
        if (u.hp > 0) {
            if (u.team === 'blue') blueAlive++;
            else redAlive++;
        }
    });

    resolveCollisions();

    const tirsKinds = assets.tirs5Json && assets.tirs5Json.kinds ? assets.tirs5Json.kinds : null;

    for (let i = projectiles.length - 1; i >= 0; i--) {
        const p = projectiles[i];
        const projImg = (p.team === 'blue') ? assets.tirs5A : assets.tirs5B;
        const drawImg = projImg || assets.tirs5A || assets.tirs5B;

        if (p.mode === "arc") {
            p.progress += (p.speed * deltaSec) / (p.totalDist || 1);
            const t = Math.min(1.0, p.progress);

            const gx = p.startX + (p.targetX - p.startX) * t;
            const gy = p.startY + (p.targetY - p.startY) * t;
            const arcH = Math.sin(t * Math.PI) * p.arcHeight;
            p.x = gx; p.y = gy - arcH;

            const vx = p.targetX - p.startX;
            const vy = (p.targetY - p.startY) - Math.cos(t * Math.PI) * Math.PI * p.arcHeight;
            const angle = Math.atan2(vy, vx);

            ctx.save();
            ctx.translate(p.x, p.y);
            if (ROTATED_TIRS_KINDS.has(p.kind)) {
                ctx.rotate(angle);
            }

            const drawn = drawProjectileWithFire(drawImg, tirsKinds, p.kind, p.hasFire, t, p.rollOffset || 0, p.scale);
            if (!drawn) {
                ctx.strokeStyle = "#382414"; ctx.lineWidth = 0.035;
                ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-0.2, 0); ctx.stroke();
            }
            ctx.restore();

            if (t >= 1.0) {
                if (p.spawnExplosion) {
                    const hitPose = assets.poudreJson && assets.poudreJson.kinds ? assets.poudreJson.kinds.hit : null;
                    effects.push({
                        type: 'poudre_hit', x: p.targetX, y: p.targetY,
                        pose: hitPose, img: assets.poudreHit,
                        timer: 0, duration: hitPose ? (hitPose.ms || 1000) : 1000,
                        scale: p.isMain ? (1.15 * Math.min(1.35, p.scale)) : (0.72 * Math.min(1.2, p.scale))
                    });
                }

                if (p.splash > 0) {
                    units.forEach(u => {
                        if (u.hp > 0 && (p.friendlyFire || u.team !== p.team)) {
                            const d = Math.hypot(u.x - p.targetX, (u.y - p.targetY) / ISO_Y_SQUASH);
                            if (d <= p.splash + u.cfg.radius * 0.5) {
                                if (p.shieldBlockable && u.tryBlockProjectile(p)) return;
                                const factor = p.isMain ? Math.max(0.45, 1 - (d / (p.splash + 0.01)) * 0.45) : 1.0;
                                u.hp -= calculateCombatDamage(p.atkInfo, u, p.dmg, factor);
                                if (p.atkInfo) {
                                    if (p.atkInfo.bleed) u.applyDoT("bleed", p.atkInfo.bleed.dmg, p.atkInfo.bleed.ms);
                                    if (p.atkInfo.poison) u.applyDoT("poison", p.atkInfo.poison.dmg, p.atkInfo.poison.ms);
                                }
                            }
                        }
                    });
                } else {
                    for (let u of units) {
                        if (u.team !== p.team && u.hp > 0) {
                            const d = Math.hypot(u.x - p.targetX, (u.y - p.targetY) / ISO_Y_SQUASH);
                            if (d <= (u.cfg.radius + 0.18)) {
                                if (!(p.shieldBlockable && u.tryBlockProjectile(p))) {
                                    u.hp -= calculateCombatDamage(p.atkInfo, u, p.dmg, 1.0);
                                    if (p.atkInfo) {
                                        if (p.atkInfo.bleed) u.applyDoT("bleed", p.atkInfo.bleed.dmg, p.atkInfo.bleed.ms);
                                        if (p.atkInfo.poison) u.applyDoT("poison", p.atkInfo.poison.dmg, p.atkInfo.poison.ms);
                                    }
                                }
                                break;
                            }
                        }
                    }
                }

                if (p.stickArrow && Math.random() < 0.70) {
                    spawnStuckArrow(p.targetX, p.targetY, p.team);
                }
                projectiles.splice(i, 1);
            }
        } else if (p.mode === "bolt") {
            const step = p.speed * deltaSec;
            p.x += Math.cos(p.angle) * step; p.y += Math.sin(p.angle) * step;
            p.traveledDist += step;

            const primaryObj = p.primaryTargetUid ? units.find(x => x.uid === p.primaryTargetUid) : null;
            const primaryAlive = !!(primaryObj && primaryObj.hp > 0);
            let stoppedByHit = false;

            for (let u of units) {
                if (u.team !== p.team && u.hp > 0 && !p.hitSet.has(u.uid)) {
                    const d = Math.hypot(u.x - p.x, ((u.y - 0.28) - p.y) / ISO_Y_SQUASH);
                    if (d < (u.cfg.radius + 0.25)) {
                        p.hitSet.add(u.uid);
                        if (!(p.shieldBlockable && u.tryBlockProjectile(p))) {
                            let factor = 1.0;
                            if (!p.stopOnHit && p.passThroughRatio !== undefined && p.passThroughRatio < 1.0) {
                                const isPrimary = (p.primaryTargetUid && u.uid === p.primaryTargetUid) || (!primaryAlive && !p.hitPrimary);
                                if (isPrimary) {
                                    p.hitPrimary = true;
                                    factor = 1.0;
                                } else {
                                    factor = p.passThroughRatio;
                                }
                            }
                            u.hp -= calculateCombatDamage(p.atkInfo, u, p.dmg, factor);
                            if (p.kind === "bolt" && !p.stopOnHit && Math.random() < 0.4) spawnStuckArrow(u.x, u.y + 0.18, p.team);
                        }
                        if (p.stopOnHit) {
                            stoppedByHit = true;
                            break;
                        }
                    }
                }
            }

            if (stoppedByHit) {
                projectiles.splice(i, 1);
                continue;
            }

            ctx.save();
            ctx.translate(p.x, p.y);
            if (ROTATED_TIRS_KINDS.has(p.kind)) ctx.rotate(p.angle);
            const prog = (p.traveledDist / (p.maxDist || 1)) * 2.0;
            const drawn = drawProjectileWithFire(drawImg, tirsKinds, p.kind, p.hasFire, prog, p.rollOffset || 0, 1.0);
            if (!drawn) {
                if (p.kind === "chakram") {
                    ctx.strokeStyle = "#cbd5e1"; ctx.lineWidth = 0.035;
                    ctx.beginPath(); ctx.arc(0, 0, 0.09, 0, Math.PI * 2); ctx.stroke();
                } else {
                    ctx.strokeStyle = "#5a3a22"; ctx.lineWidth = 0.05;
                    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-0.28, 0); ctx.stroke();
                }
            }
            ctx.restore();

            if (p.traveledDist >= p.maxDist) projectiles.splice(i, 1);
        } else if (p.mode === "bullet") {
            if (!p.trail) p.trail = [{ x: p.x, y: p.y }];
            const step = p.speed * deltaSec;
            p.x += Math.cos(p.angle) * step; p.y += Math.sin(p.angle) * step;
            p.traveledDist += step;
            p.trail.push({ x: p.x, y: p.y });

            if (p.trail.length > 1) {
                ctx.save();
                ctx.lineCap = "round";
                ctx.lineJoin = "round";
                for (let k = 1; k < p.trail.length; k++) {
                    const ratio = k / p.trail.length;
                    ctx.strokeStyle = `rgba(232, 236, 240, ${(0.08 + ratio * 0.34).toFixed(3)})`;
                    ctx.lineWidth = 0.025 + (1 - ratio) * 0.025;
                    ctx.beginPath();
                    ctx.moveTo(p.trail[k - 1].x, p.trail[k - 1].y);
                    ctx.lineTo(p.trail[k].x, p.trail[k].y);
                    ctx.stroke();
                }
                ctx.restore();
            }

            ctx.save();
            ctx.translate(p.x, p.y); ctx.rotate(p.angle);
            const bulletData = tirsKinds ? tirsKinds.bullet : null;
            const drawn = drawTirsSpriteTU(drawImg, bulletData, 0, 0, 1.0);
            if (!drawn) {
                ctx.fillStyle = "#e2e8f0";
                ctx.beginPath(); ctx.arc(0, 0, 0.045, 0, Math.PI * 2); ctx.fill();
            }
            ctx.restore();

            if (p.passThroughRatio && p.passThroughRatio > 0) {
                const primaryObj = p.primaryTargetUid ? units.find(x => x.uid === p.primaryTargetUid) : null;
                const primaryAlive = !!(primaryObj && primaryObj.hp > 0);

                for (let u of units) {
                    if (u.team !== p.team && u.hp > 0 && !p.hitSet.has(u.uid)) {
                        const d = Math.hypot(u.x - p.x, ((u.y - 0.27) - p.y) / ISO_Y_SQUASH);
                        if (d <= (u.cfg.radius + 0.18)) {
                            p.hitSet.add(u.uid);
                            if (!(p.shieldBlockable && u.tryBlockProjectile(p))) {
                                const isPrimary = (p.primaryTargetUid && u.uid === p.primaryTargetUid) || (!primaryAlive && !p.hitPrimary);
                                if (isPrimary) p.hitPrimary = true;
                                const factor = isPrimary ? 1.0 : p.passThroughRatio;
                                u.hp -= calculateCombatDamage(p.atkInfo, u, p.dmg, factor);
                            }
                        }
                    }
                }

                if (p.traveledDist >= (p.maxDist || p.totalDist + 0.32)) {
                    if (p.trail.length > 1) {
                        effects.push({
                            type: 'bullet_trail',
                            points: p.trail.map(pt => ({ x: pt.x, y: pt.y })),
                            timer: 0,
                            duration: 450
                        });
                    }
                    projectiles.splice(i, 1);
                }
            } else {
                let hitUnit = null;
                for (let u of units) {
                    if (u.team !== p.team && u.hp > 0) {
                        const d = Math.hypot(u.x - p.x, ((u.y - 0.27) - p.y) / ISO_Y_SQUASH);
                        if (d <= (u.cfg.radius + 0.18)) { hitUnit = u; break; }
                    }
                }

                if (hitUnit || p.traveledDist >= p.totalDist + 0.32) {
                    if (p.trail.length > 1) {
                        effects.push({
                            type: 'bullet_trail',
                            points: p.trail.map(pt => ({ x: pt.x, y: pt.y })),
                            timer: 0,
                            duration: 450
                        });
                    }
                    if (hitUnit && !(p.shieldBlockable && hitUnit.tryBlockProjectile(p))) {
                        hitUnit.hp -= calculateCombatDamage(p.atkInfo, hitUnit, p.dmg, 1.0);
                    }
                    projectiles.splice(i, 1);
                }
            }
        }
    }

    for (let i = effects.length - 1; i >= 0; i--) {
        const ef = effects[i];
        if (ef.type === 'poudre_hit') {
            ef.timer += deltaSec * 1000;
            const p = ef.timer / ef.duration;
            if (ef.img && ef.pose) drawSpriteProgressTU(ef.img, ef.pose, 0, Math.min(0.999, p), ef.x, ef.y, ef.scale);
            if (p >= 1.0) effects.splice(i, 1);
        } else if (ef.type === 'gunsmoke') {
            ef.timer += deltaSec * 1000;
            const p = ef.timer / ef.duration;
            if (ef.img && ef.pose) drawSpriteProgressTU(ef.img, ef.pose, ef.dir || 0, Math.min(0.999, p), ef.x, ef.y, ef.scale);
            if (p >= 1.0) effects.splice(i, 1);
        } else if (ef.type === 'bullet_trail') {
            ef.timer += deltaSec * 1000;
            const p = Math.min(1.0, ef.timer / ef.duration);
            const pts = ef.points;
            if (pts.length > 1) {
                ctx.save();
                ctx.lineCap = "round";
                ctx.lineJoin = "round";
                const fade = 1.0 - p;
                const driftY = -p * 0.09;
                ctx.strokeStyle = `rgba(226, 232, 240, ${(0.32 * fade).toFixed(3)})`;
                ctx.lineWidth = 0.032 + p * 0.046;
                ctx.beginPath();
                ctx.moveTo(pts[0].x, pts[0].y + driftY);
                for (let k = 1; k < pts.length; k++) {
                    ctx.lineTo(pts[k].x, pts[k].y + driftY);
                }
                ctx.stroke();
                ctx.restore();
            }
            if (p >= 1.0) effects.splice(i, 1);
        } else if (ef.type === 'shockwave') {
            ef.timer += deltaSec * 1000;
            const p = Math.min(1.0, ef.timer / ef.duration);
            ctx.save();
            ctx.globalAlpha = 1.0 - p;
            ctx.strokeStyle = ef.color || "rgba(255,255,255,0.8)";
            ctx.lineWidth = 0.045 * (1 - p * 0.5);
            ctx.beginPath();
            ctx.ellipse(ef.x, ef.y, ef.radius * (0.4 + p * 0.6), (ef.radius * 0.65 * (0.4 + p * 0.6)) * ISO_Y_SQUASH, 0, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
            if (p >= 1.0) effects.splice(i, 1);
        }
    }

    units.sort((a, b) => {
        if (a.hp <= 0 && b.hp > 0) return -1;
        if (a.hp > 0 && b.hp <= 0) return 1;
        const dy = a.y - b.y;
        if (Math.abs(dy) > 0.015) return dy;
        return a.uid - b.uid;
    });
    units.forEach(u => u.draw());

    drawForegroundFences();
    skyBirds.forEach(b => { b.update(deltaSec); b.draw(); });
    ctx.restore();

    const hasPendingDismount = units.some(u => u.hp <= 0 && u.cfg.dismountId && !u.hasDismounted && LOADED_UNIT_ASSETS[u.cfg.dismountId]);
    if (!isTransitioning && units.length > 0 && (blueAlive === 0 || redAlive === 0) && !hasPendingDismount) {
        if (nextMatchReadyData) {
            endRoundTimer += GAME_SPEED;
        }
        if (endRoundTimer > 200) {
            endRoundTimer = 0;
            initRandomMatch();
        }
    }

    requestAnimationFrame(loop);
}

function buildUnitConfigsFromDataJson(techTreeData) {
    RAW_DATA_JSON = techTreeData;
    const rawUnits = techTreeData && techTreeData.data && techTreeData.data.Unit ? techTreeData.data.Unit : {};

    AVAILABLE_UNIT_IDS.forEach(id => {
        const raw = rawUnits[id];
        if (!raw) return;

        const armours = raw.Armours || [];
        const attacks = raw.Attacks || [];
        const internal = (raw.internal_name || "").toUpperCase();

        const isInfantry = armours.some(a => a.Class === 1);
        const isCavalry = armours.some(a => a.Class === 8 || a.Class === 30);
        const isArcher = armours.some(a => a.Class === 15);
        const isSpearman = armours.some(a => a.Class === 27);
        const isSiege = armours.some(a => a.Class === 20);
        const isRanged = (raw.Range > 0);
        const isGunpowder = UNIT_GROUPS.GUNPOWDER.has(id);

        const armourMap = {};
        armours.forEach(a => {
            armourMap[a.Class] = a.Amount;
        });
        if (armourMap[4] === undefined) armourMap[4] = (raw.MeleeArmor !== undefined) ? raw.MeleeArmor : 0;
        if (armourMap[3] === undefined) armourMap[3] = (raw.PierceArmor !== undefined) ? raw.PierceArmor : 0;

        let baseAttackClass = isRanged ? 3 : 4;
        const hasClass31 = attacks.some(a => a.Class === 31 && a.Amount > 0);
        const hasClass4  = attacks.some(a => a.Class === 4  && a.Amount > 0);
        const hasClass3  = attacks.some(a => a.Class === 3  && a.Amount > 0);

        if (hasClass31 && !hasClass4 && !hasClass3) {
            baseAttackClass = 31;
        } else if (hasClass4) {
            baseAttackClass = 4;
        } else if (hasClass3) {
            baseAttackClass = 3;
        }

        const baseAtkEntry = attacks.find(a => a.Class === baseAttackClass);
        const baseAtkValue = (raw.Attack !== undefined) ? raw.Attack : (baseAtkEntry ? baseAtkEntry.Amount : 8);
        const bonusAttacks = attacks
            .filter(att => !IGNORED_ATK_CLASSES.has(att.Class) && att.Amount > 0)
            .map(att => ({ Class: att.Class, Amount: att.Amount }));

        const blastWidth = (typeof raw.BlastWidth === "number" && raw.BlastWidth > 0)
            ? raw.BlastWidth
            : ((typeof raw.BlastRadius === "number" && raw.BlastRadius > 0) ? raw.BlastRadius : null);

        const chargeType = (typeof raw.ChargeType === "number") ? raw.ChargeType : null;
        const chargeEvent = (typeof raw.ChargeEvent === "number") ? raw.ChargeEvent : null;
        const maxCharge = (typeof raw.MaxCharge === "number" && raw.MaxCharge > 0) ? raw.MaxCharge : null;
        const rechargeRate = (typeof raw.RechargeRate === "number" && raw.RechargeRate > 0) ? raw.RechargeRate : null;
        const rechargeDuration = (typeof raw.RechargeDuration === "number" && raw.RechargeDuration > 0) ? raw.RechargeDuration : null;

        const projectileCount = (typeof raw.MaxTotalProjectiles === "number" && raw.MaxTotalProjectiles > 0)
            ? raw.MaxTotalProjectiles
            : ((typeof raw.TotalProjectiles === "number" && raw.TotalProjectiles > 0)
                ? raw.TotalProjectiles
                : ((typeof raw.ProjectileCount === "number" && raw.ProjectileCount > 0) ? raw.ProjectileCount : null));

        let projectile = "arrow";
        if ([73, 559, 1231, 1233].includes(id) || internal.includes("CHUKO") || internal.includes("KIPCHAK")) {
            projectile = "multi_arrow";
        } else if (id === 1962 || internal.includes("WAR_CHARIOT")) {
            projectile = "arrow_burst";
        } else if ([280, 550, 588].includes(id) || internal.includes("MANGO") || internal.includes("ONAGER") || internal.includes("ONAGR")) {
            projectile = "rock";
        } else if ([1904, 1907].includes(id) || internal.includes("ROCKET")) {
            projectile = "rocket_barrage";
        } else if (id === 1942 || internal.includes("TRACTION")) {
            projectile = "treb_rock";
        } else if (id === 1923 || internal.includes("MOUNTED_TREB")) {
            projectile = "fire_pot";
        } else if (id === 36 || internal.includes("BOMBARD_CANNON")) {
            projectile = "cannon_ball";
        } else if (id === 1709 || internal.includes("HOUFNICE")) {
            projectile = "cannon_shell";
        } else if ([1001, 1003].includes(id) || internal.includes("ORGAN")) {
            projectile = "organ_volley";
        } else if ([1704, 1706].includes(id) || internal.includes("HUSSITE")) {
            projectile = "bullet_burst";
        } else if ([827, 829].includes(id) || internal.includes("WAR_WAGON")) {
            projectile = "single_bolt";
        } else if (id === 1911 || internal.includes("GRENADIER")) {
            projectile = "grenade";
        } else if ([279, 542, 1120, 1122].includes(id) || internal.includes("SCORP") || internal.includes("BAL")) {
            projectile = "bolt";
        } else if ([281, 531].includes(id) || internal.includes("TAXE")) {
            projectile = "axe";
        } else if ([1013, 1015].includes(id) || internal.includes("GBETO")) {
            projectile = "knife";
        } else if ([282, 556].includes(id) || internal.includes("MAMEL")) {
            projectile = "scimitar";
        } else if ([1741, 1743].includes(id) || internal.includes("CHAKRAM")) {
            projectile = "chakram";
        } else if ([2562, 2564].includes(id) || internal.includes("BOLAS")) {
            projectile = "bolas";
        } else if ([1126, 1128].includes(id) || internal.includes("ARAMBAI")) {
            projectile = "dart";
        } else if (id === 185 || internal.includes("SLING")) {
            projectile = "pebble";
        } else if ([1968, 1970].includes(id) || internal.includes("FIRE_ARCHER")) {
            projectile = "arrow_fire";
        } else if ([5, 46, 557, 771, 773].includes(id) || internal.includes("CAN") || internal.includes("CONQ") || internal.includes("JANI")) {
            projectile = "bullet";
        } else if ([6, 7, 1010, 1012, 1155, 2569, 2571].includes(id) || internal.includes("SKIRM") || internal.includes("GENITOUR") || internal.includes("GUECHA") || (internal.includes("XBOW") && internal.includes("HXBOW"))) {
            projectile = "javelin";
        }

        const costObj = raw.Cost || {};
        const rawCost = {
            Food: costObj.Food || 0,
            Wood: costObj.Wood || 0,
            Gold: costObj.Gold || 0,
            Stone: costObj.Stone || 0
        };

        UNIT_BASE_CONFIG[id] = {
            id: id,
            name: getLocalizedUnitName(raw, id),
            hp: raw.HP || 40,
            speed: (raw.Speed || 1.0),
            reloadTime: raw.ReloadTime || 2.0,
            accuracy: (raw.AccuracyPercent !== undefined) ? raw.AccuracyPercent : 100,
            blastWidth: blastWidth,
            chargeType: chargeType,
            chargeEvent: chargeEvent,
            maxCharge: maxCharge,
            rechargeRate: rechargeRate,
            rechargeDuration: rechargeDuration,
            projectileCount: projectileCount,
            radius: isSiege ? 0.40 : (isCavalry ? 0.30 : 0.22),
            reach: isRanged ? (raw.Range || 5.0) : 0.23,
            minRange: Math.min((raw.MinRange || 0), 1.8),
            atk: baseAtkValue,
            baseAttackClass: baseAttackClass,
            armours: armourMap,
            bonusAttacks: bonusAttacks,
            shadowR: isSiege ? 0.32 : (isCavalry ? 0.26 : 0.20),
            barOffset: isSiege ? 0.95 : (isCavalry ? 0.88 : 0.74),
            isRanged: isRanged,
            isInfantry: isInfantry,
            isCavalry: isCavalry,
            isArcher: isArcher,
            isSpearman: isSpearman,
            isSiege: isSiege,
            isGunpowder: isGunpowder,
            projectile: projectile,
            rawCost: rawCost
        };
    });
}

async function start() {
    resizeCanvas();
    const statusEl = document.getElementById('status');

    try {
        if (statusEl) statusEl.innerText = "正在讀取 data.json 官方科技樹數據庫...";
        while (!(await loadPreferredLocaleStrings())) {}
        const dataJson = await fetchJsonFile("data.json");
        if (!dataJson) throw new Error("找不到 data/data.json！請確認檔案位於 data 資料夾中！");
        CIV_TECH_ACCESS_COUNTS = countCivilizationTechAccess(dataJson.civs);

        buildUnitConfigsFromDataJson(dataJson);

        if (statusEl) statusEl.innerText = "正在讀取地圖裝飾與戰鬥特效 JSON...";
        const [decorJson, natureJson, poudreJson, tirs5Json] = await Promise.all([
            fetchJsonFile("decor2.json"),
            fetchJsonFile("nature.json"),
            fetchJsonFile("poudre2.json"),
            fetchJsonFile("tirs5.json")
        ]);

        if (statusEl) statusEl.innerText = "正在加載環境素材與武器庫...";
        const [grass, dirt, decorA, decorB, nature, tirs5A, tirs5B, poudreHit, poudreConq] = await Promise.all([
            loadImg("sol-herbe.webp"),
            loadImg("sol-terre.webp"),
            loadImg("decor2-a.webp"),
            loadImg("decor2-b.webp"),
            loadImg("nature.webp"),
            loadImg("tirs5-a.webp"),
            loadImg("tirs5-b.webp"),
            loadImg("poudre-hit.webp"),
            loadImg("poudre-conquistador.webp")
        ]);

        assets = {
            grass, dirt, decorA, decorB, nature,
            tirs5A, tirs5B, poudreHit, poudreConq,
            decorJson, natureJson, poudreJson, tirs5Json
        };

        rebuildDirtFeather();

        await initRandomMatch();
        requestAnimationFrame(loop);
    } catch (err) {
        console.error(err);
        if (statusEl) {
            statusEl.innerHTML = `
                <div style="background: rgba(0,0,0,0.85); padding: 0.8rem 1.2rem; border-left: 0.25rem solid #ef4444; border-radius: 0.25rem;">
                    <span style="color:#ef4444; font-weight:bold; font-size:1.1rem;">⚠️ 載入受阻：${err.message}</span><br>
                    <span style="color:#e2e8f0; font-size:0.95rem; line-height: 1.8;">
                        請確認 <b>data/data.json</b> 檔案是否存在。<br>
                        可按 <b>F12</b> 打開 Console 查看詳細提示。
                    </span>
                </div>
            `;
        }
    }
}

start();