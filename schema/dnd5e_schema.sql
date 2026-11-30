-- D&D 5e/5r 跑团数据库 Schema
-- 基于 5e-database (SRD 5.1) 结构，预留中文翻译与5r扩展字段
-- SQLite 方言，适配 Android + Web 双端本地离线

PRAGMA foreign_keys = ON;

-- ============================================================
-- 核心规则表
-- ============================================================

-- 属性值定义（力量/敏捷/体质/智力/感知/魅力）
CREATE TABLE ability_scores (
    id          TEXT PRIMARY KEY,   -- str, dex, con, int, wis, cha
    name_en     TEXT NOT NULL,      -- Strength
    name_zh     TEXT,               -- 力量
    description_en TEXT,
    description_zh TEXT
);

-- 技能
CREATE TABLE skills (
    id          TEXT PRIMARY KEY,   -- skill-acrobatics
    index_key   TEXT NOT NULL UNIQUE, -- acrobatics
    name_en     TEXT NOT NULL,      -- Acrobatics
    name_zh     TEXT,               -- 杂技
    ability_id  TEXT NOT NULL REFERENCES ability_scores(id), -- dex
    description_en TEXT,
    description_zh TEXT
);

-- 语言
CREATE TABLE languages (
    id          TEXT PRIMARY KEY,
    index_key   TEXT NOT NULL UNIQUE,
    name_en     TEXT NOT NULL,
    name_zh     TEXT,
    type        TEXT,               -- standard, exotic, secret
    script      TEXT,
    description_en TEXT,
    description_zh TEXT
);

-- 状态条件
CREATE TABLE conditions (
    id          TEXT PRIMARY KEY,
    index_key   TEXT NOT NULL UNIQUE,
    name_en     TEXT NOT NULL,
    name_zh     TEXT,
    description_en TEXT,            -- JSON数组或纯文本
    description_zh TEXT,
    icon        TEXT                -- 预留图标资源名
);

-- 伤害类型
CREATE TABLE damage_types (
    id          TEXT PRIMARY KEY,
    index_key   TEXT NOT NULL UNIQUE,
    name_en     TEXT NOT NULL,
    name_zh     TEXT,
    description_en TEXT,
    description_zh TEXT
);

-- 魔法学派
CREATE TABLE magic_schools (
    id          TEXT PRIMARY KEY,
    index_key   TEXT NOT NULL UNIQUE,
    name_en     TEXT NOT NULL,
    name_zh     TEXT,
    description_en TEXT,
    description_zh TEXT
);

-- 武器属性（灵巧、轻型、重型、弹药等）
CREATE TABLE weapon_properties (
    id          TEXT PRIMARY KEY,
    index_key   TEXT NOT NULL UNIQUE,
    name_en     TEXT NOT NULL,
    name_zh     TEXT,
    description_en TEXT,
    description_zh TEXT
);

-- ============================================================
-- 种族体系
-- ============================================================

CREATE TABLE races (
    id          TEXT PRIMARY KEY,   -- index 如 dwarf, elf
    index_key   TEXT NOT NULL UNIQUE,
    source      TEXT NOT NULL DEFAULT 'phb2014', -- phb2014, phb2024, xge, custom
    name_en     TEXT NOT NULL,      -- Dwarf
    name_zh     TEXT,               -- 矮人
    speed       INTEGER NOT NULL,   -- 基础速度（尺）
    size        TEXT NOT NULL,      -- Medium, Small
    size_desc_en TEXT,
    size_desc_zh TEXT,
    age_desc_en TEXT,
    age_desc_zh TEXT,
    alignment_desc_en TEXT,
    alignment_desc_zh TEXT,
    language_desc_en TEXT,
    language_desc_zh TEXT,
    description_en TEXT,
    description_zh TEXT,
    -- JSON字段（保持灵活性）
    ability_bonuses_json TEXT,      -- [{"ability": "con", "bonus": 2}]
    languages_json      TEXT,       -- ["common", "dwarvish"]
    traits_json         TEXT,       -- ["darkvision", "dwarven-resilience"]
    subraces_json       TEXT,       -- ["hill-dwarf", "mountain-dwarf"]
    is_customizable     INTEGER DEFAULT 0, -- 5r 可选属性加值
    url                 TEXT
);

-- 亚种（5e中部分种族有，如精灵→高等精灵/木精灵/卓尔）
CREATE TABLE subraces (
    id          TEXT PRIMARY KEY,
    index_key   TEXT NOT NULL UNIQUE,
    race_id     TEXT NOT NULL REFERENCES races(id) ON DELETE CASCADE,
    source      TEXT NOT NULL DEFAULT 'phb2014',
    name_en     TEXT NOT NULL,
    name_zh     TEXT,
    description_en TEXT,
    description_zh TEXT,
    ability_bonuses_json TEXT,      -- 亚种额外属性加值
    ancestry_overrides_json TEXT,   -- 替换父种族属性加值或特性
    traits_json         TEXT,       -- 亚种额外特性
    url                 TEXT
);

-- 种族/亚种特性详细定义
CREATE TABLE race_traits (
    id          TEXT PRIMARY KEY,
    index_key   TEXT NOT NULL UNIQUE,
    source      TEXT NOT NULL DEFAULT 'phb2014',
    name_en     TEXT NOT NULL,
    name_zh     TEXT,
    description_en TEXT,            -- 可能为JSON数组（多段）
    description_zh TEXT,
    -- 关联
    race_id     TEXT REFERENCES races(id) ON DELETE CASCADE,
    subrace_id  TEXT REFERENCES subraces(id) ON DELETE CASCADE,
    -- 特性参数（供程序解析）
    level_req   INTEGER DEFAULT 0,
    is_optional INTEGER DEFAULT 0,
    choice_json TEXT,               -- 如果特性包含选择（如精灵武器训练选武器）
    url         TEXT,
    CHECK (race_id IS NOT NULL OR subrace_id IS NOT NULL)
);

-- ============================================================
-- 职业体系
-- ============================================================

CREATE TABLE classes (
    id          TEXT PRIMARY KEY,   -- barbarian, bard, cleric...
    index_key   TEXT NOT NULL UNIQUE,
    source      TEXT NOT NULL DEFAULT 'phb2014',
    name_en     TEXT NOT NULL,
    name_zh     TEXT,
    hit_die     INTEGER NOT NULL,   -- 12, 8, 6...
    spellcasting_ability_id TEXT REFERENCES ability_scores(id), -- int/wis/cha
    spellcasting_type       TEXT,   -- full, half, tertiary, pact, none
    description_en TEXT,
    description_zh TEXT,
    -- 熟练项（JSON存储灵活结构）
    saving_throws_json      TEXT,   -- ["str", "con"]
    armor_prof_json         TEXT,   -- ["light", "medium", "shield"]
    weapon_prof_json        TEXT,   -- ["simple", "martial"]
    tool_prof_desc_en       TEXT,   -- "Three musical instruments"
    tool_prof_desc_zh       TEXT,
    -- 技能
    skill_count             INTEGER DEFAULT 0,
    skill_options_json      TEXT,   -- ["athletics", "intimidation", ...]
    -- 多职业先决条件
    multiclass_prereq_json  TEXT,   -- {"str": 13}
    -- 起始装备
    starting_equipment_json TEXT,   -- {"fixed":[...], "options":[...]}
    url                     TEXT
);

-- 子职业
CREATE TABLE subclasses (
    id          TEXT PRIMARY KEY,
    index_key   TEXT NOT NULL UNIQUE,
    class_id    TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
    source      TEXT NOT NULL DEFAULT 'phb2014',
    name_en     TEXT NOT NULL,
    name_zh     TEXT,
    description_en TEXT,
    description_zh TEXT,
    unlock_level INTEGER NOT NULL DEFAULT 3, -- 通常3级解锁
    url         TEXT
);

-- 职业特性（按等级）
CREATE TABLE class_features (
    id          TEXT PRIMARY KEY,
    index_key   TEXT NOT NULL,
    class_id    TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
    subclass_id TEXT REFERENCES subclasses(id) ON DELETE CASCADE,
    source      TEXT NOT NULL DEFAULT 'phb2014',
    name_en     TEXT NOT NULL,
    name_zh     TEXT,
    level       INTEGER NOT NULL,
    description_en TEXT,
    description_zh TEXT,
    -- 如果特性包含选择（如战斗风格、领域法术）
    choices_json TEXT,
    is_optional  INTEGER DEFAULT 0,
    feature_type TEXT,              -- class, subclass, epic
    url          TEXT,
    UNIQUE(index_key, class_id, subclass_id, level)
);

-- 法术位表（用于自动计算）
CREATE TABLE spell_slots (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    caster_type TEXT NOT NULL,      -- full, half, tertiary
    level       INTEGER NOT NULL,
    slots_json  TEXT NOT NULL,      -- [4,3,3,3,3,2,2,1,1] 对应1~9环
    UNIQUE(caster_type, level)
);

-- ============================================================
-- 法术
-- ============================================================

CREATE TABLE spells (
    id          TEXT PRIMARY KEY,   -- acid-arrow
    index_key   TEXT NOT NULL UNIQUE,
    source      TEXT NOT NULL DEFAULT 'phb2014',
    name_en     TEXT NOT NULL,
    name_zh     TEXT,
    level       INTEGER NOT NULL,   -- 0=cantrip
    school_id   TEXT REFERENCES magic_schools(id),
    casting_time TEXT NOT NULL,     -- "1 action", "1 bonus action"
    range       TEXT NOT NULL,      -- "90 feet", "Touch", "Self"
    components  TEXT,               -- JSON: ["V","S","M"]
    material    TEXT,               -- 材料成分描述
    duration    TEXT NOT NULL,      -- "Instantaneous", "1 hour"
    concentration INTEGER DEFAULT 0,
    ritual      INTEGER DEFAULT 0,
    attack_type TEXT,               -- ranged, melee, null
    damage_json TEXT,               -- 伤害结构JSON
    heal_at_slot_level_json TEXT,   -- 治疗法术用
    desc_en     TEXT,               -- JSON数组拼接或Markdown
    desc_zh     TEXT,
    higher_level_en TEXT,
    higher_level_zh TEXT,
    area_of_effect_json TEXT,       -- {"type":"sphere","size":20}
    dc_json     TEXT,               -- 难度类 {"type":"con","success":"half"}
    url         TEXT
);

-- 法术与职业关联（哪些职业能学）
CREATE TABLE spell_classes (
    spell_id    TEXT NOT NULL REFERENCES spells(id) ON DELETE CASCADE,
    class_id    TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
    PRIMARY KEY (spell_id, class_id)
);

-- 法术与子职业关联（如奥术骑士、诡术师等有限法术）
CREATE TABLE spell_subclasses (
    spell_id    TEXT NOT NULL REFERENCES spells(id) ON DELETE CASCADE,
    subclass_id TEXT NOT NULL REFERENCES subclasses(id) ON DELETE CASCADE,
    PRIMARY KEY (spell_id, subclass_id)
);

-- ============================================================
-- 装备
-- ============================================================

CREATE TABLE equipment (
    id          TEXT PRIMARY KEY,
    index_key   TEXT NOT NULL UNIQUE,
    source      TEXT NOT NULL DEFAULT 'phb2014',
    name_en     TEXT NOT NULL,
    name_zh     TEXT,
    category    TEXT NOT NULL,      -- weapon, armor, gear, tool, mount, vehicle
    subcategory TEXT,               -- simple_melee, martial_ranged, light, medium...
    cost_cp     INTEGER,            -- 统一转为铜币，便于计算
    weight      REAL,               -- 磅
    description_en TEXT,
    description_zh TEXT,
    -- 武器专用
    damage_dice TEXT,               -- "1d8", "2d6"
    damage_type_id TEXT REFERENCES damage_types(id),
    properties_json TEXT,           -- ["finesse", "versatile"]
    weapon_range_json TEXT,         -- {"normal":80,"long":320}
    -- 护甲专用
    armor_class INTEGER,            -- 基础AC
    dex_bonus_max INTEGER,          -- 敏捷加值上限（中甲=2，重甲=0）
    stealth_disadvantage INTEGER DEFAULT 0,
    str_minimum INTEGER DEFAULT 0,  -- 力量需求
    -- 容器/工具专用
    capacity_json TEXT,             -- 容量信息
    tool_category TEXT,             -- artisan, gaming, musical
    speed_json  TEXT,               -- 坐骑/载具速度
    vehicle_category TEXT,          -- land, water, air
    url         TEXT
);

-- 装备分类（用于查询筛选）
CREATE TABLE equipment_categories (
    id          TEXT PRIMARY KEY,
    index_key   TEXT NOT NULL UNIQUE,
    name_en     TEXT NOT NULL,
    name_zh     TEXT,
    equipment_json TEXT             -- 包含的装备ID列表
);

-- ============================================================
-- 背景与专长
-- ============================================================

CREATE TABLE backgrounds (
    id          TEXT PRIMARY KEY,
    index_key   TEXT NOT NULL UNIQUE,
    source      TEXT NOT NULL DEFAULT 'phb2014',
    name_en     TEXT NOT NULL,
    name_zh     TEXT,
    description_en TEXT,
    description_zh TEXT,
    skill_prof_json TEXT,           -- ["athletics", "intimidation"]
    tool_prof_desc_en TEXT,
    tool_prof_desc_zh TEXT,
    language_count INTEGER DEFAULT 0,
    equipment_json  TEXT,
    equipment_options_json TEXT,
    feature_name_en TEXT,
    feature_name_zh TEXT,
    feature_desc_en TEXT,
    feature_desc_zh TEXT,
    personality_traits_json TEXT,   -- 预设人格特征（可选）
    ideals_json TEXT,
    bonds_json TEXT,
    flaws_json TEXT,
    url         TEXT
);

CREATE TABLE feats (
    id          TEXT PRIMARY KEY,
    index_key   TEXT NOT NULL UNIQUE,
    source      TEXT NOT NULL DEFAULT 'phb2014',
    name_en     TEXT NOT NULL,
    name_zh     TEXT,
    prerequisite_en TEXT,
    prerequisite_zh TEXT,
    description_en TEXT,
    description_zh TEXT,
    ability_increase_json TEXT,     -- {"str":1, "dex":1} 或 {"choose":{...}}
    url         TEXT
);

-- ============================================================
-- 角色运行时表（App 使用）
-- ============================================================

CREATE TABLE characters (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    name            TEXT NOT NULL,
    player_name     TEXT,
    rule_version    TEXT DEFAULT 'phb2014', -- phb2014, phb2024
    race_id         TEXT REFERENCES races(id),
    subrace_id      TEXT REFERENCES subraces(id),
    background_id   TEXT,                -- 关联 backgrounds(id)
    class_id        TEXT REFERENCES classes(id),
    subclass_id     TEXT REFERENCES subclasses(id),
    level           INTEGER NOT NULL DEFAULT 1 CHECK(level >= 1 AND level <= 20),
    -- 属性值（基础+种族+自定义）
    ability_scores_json TEXT NOT NULL DEFAULT '{"str":10,"dex":10,"con":10,"int":10,"wis":10,"cha":10}',
    custom_ability_scores_json TEXT, -- 用户覆盖值
    -- 生命
    max_hp          INTEGER,
    current_hp      INTEGER,
    temp_hp         INTEGER DEFAULT 0,
    hit_dice_used   INTEGER DEFAULT 0,
    -- 熟练加值（可覆盖）
    proficiency_bonus INTEGER,
    custom_proficiency_bonus INTEGER,
    -- 熟练项（计算后展开）
    skill_prof_json TEXT,           -- ["perception", "athletics"]
    saving_throw_prof_json TEXT,    -- ["dex", "int"]
    armor_prof_json TEXT,
    weapon_prof_json TEXT,
    tool_prof_json TEXT,
    language_json   TEXT,
    -- 施法
    spellcasting_ability_id TEXT,
    spell_slots_total_json TEXT,    -- 总法术位
    spell_slots_used_json TEXT,     -- 已用法术位
    -- 自定义特性/备注
    custom_traits_json TEXT,
    -- 货币
    gold            INTEGER DEFAULT 0,
    silver          INTEGER DEFAULT 0,
    copper          INTEGER DEFAULT 0,
    notes           TEXT,
    created_at      DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at      DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE character_features (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    character_id    INTEGER NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
    feature_id      TEXT,            -- 关联 class_features.id（可选）
    name            TEXT NOT NULL,
    description     TEXT,
    source_type     TEXT,            -- race, class, subclass, feat, custom
    is_custom       INTEGER DEFAULT 0,
    level_gained    INTEGER
);

CREATE TABLE character_rule_choices (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    character_id    INTEGER NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
    choice_id       TEXT NOT NULL,
    option_type     TEXT NOT NULL,
    option_id       TEXT NOT NULL,
    owner_type      TEXT,
    owner_id        TEXT,
    class_id        TEXT,
    level           INTEGER NOT NULL DEFAULT 0,
    name            TEXT,
    metadata_json   TEXT,
    UNIQUE(character_id, choice_id, option_type, option_id)
);

CREATE TABLE character_spells (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    character_id    INTEGER NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
    spell_id        TEXT NOT NULL REFERENCES spells(id),
    is_prepared     INTEGER DEFAULT 1, -- 1=已准备/已知, 0=法术书中未准备
    is_always_prepared INTEGER DEFAULT 0 -- 领域/誓言等自动准备
);

CREATE TABLE character_inventory (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    character_id    INTEGER NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
    equipment_id    TEXT REFERENCES equipment(id),
    custom_name     TEXT,            -- 自定义物品名（如"+1长剑"）
    quantity        INTEGER DEFAULT 1,
    is_equipped     INTEGER DEFAULT 0,
    notes           TEXT
);

-- ============================================================
-- 多职业支持（characters.db 使用）
-- ============================================================

-- 角色-职业关联表（支持多职业）
CREATE TABLE IF NOT EXISTS character_classes (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    character_id    INTEGER NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
    class_id        TEXT NOT NULL,           -- 关联 classes.id
    subclass_id     TEXT,                    -- 关联 subclasses.id
    level           INTEGER NOT NULL DEFAULT 1,
    hit_die_rolls   TEXT,                    -- JSON: [12, 7, 5, ...] 每级实际掷骰结果
    spellcasting_ability TEXT,               -- 该职业的施法属性
    created_at      DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 等级选择记录（ASI / 专长）
CREATE TABLE IF NOT EXISTS character_level_choices (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    character_id    INTEGER NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
    class_id        TEXT NOT NULL,
    level           INTEGER NOT NULL,
    choice_type     TEXT NOT NULL,           -- 'asi' | 'feat'
    ability_scores_json TEXT,                -- {"str": 2} 或 {"str": 1, "dex": 1}
    feat_id         TEXT,                    -- 关联 feats.id
    notes           TEXT
);

-- ============================================================
-- 索引优化
-- ============================================================

CREATE INDEX idx_races_source ON races(source);
CREATE INDEX idx_classes_source ON classes(source);
CREATE INDEX idx_spells_level ON spells(level);
CREATE INDEX idx_spells_school ON spells(school_id);
CREATE INDEX idx_class_features_class ON class_features(class_id);
CREATE INDEX idx_class_features_level ON class_features(level);
CREATE INDEX idx_class_features_subclass ON class_features(subclass_id);
CREATE INDEX idx_equipment_category ON equipment(category);
CREATE INDEX idx_equipment_subcategory ON equipment(subcategory);
CREATE INDEX idx_characters_name ON characters(name);
CREATE INDEX idx_character_spells_char ON character_spells(character_id);
CREATE INDEX idx_character_inventory_char ON character_inventory(character_id);
CREATE INDEX idx_character_classes_char ON character_classes(character_id);
CREATE INDEX idx_character_level_choices_char ON character_level_choices(character_id);
CREATE INDEX idx_character_rule_choices_char ON character_rule_choices(character_id);
