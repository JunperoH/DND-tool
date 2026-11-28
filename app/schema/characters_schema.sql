-- characters.db 角色数据库 Schema
-- 独立于 dnd5e.db（规则数据），专门存储角色运行时数据

PRAGMA foreign_keys = ON;

-- 角色主表
CREATE TABLE IF NOT EXISTS characters (
    revision INTEGER NOT NULL DEFAULT 1,
    build_revision INTEGER NOT NULL DEFAULT 1,
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    name            TEXT NOT NULL,
    portrait_data_url TEXT,
    player_name     TEXT,
    rule_version    TEXT DEFAULT 'phb2014',
    race_id         TEXT,
    subrace_id      TEXT,
    background_id   TEXT,
    class_id        TEXT,
    subclass_id     TEXT,
    level           INTEGER NOT NULL DEFAULT 1 CHECK(level >= 1 AND level <= 20),
    ability_scores_json TEXT NOT NULL DEFAULT '{"str":10,"dex":10,"con":10,"int":10,"wis":10,"cha":10}',
    custom_ability_scores_json TEXT,
    max_hp          INTEGER,
    current_hp      INTEGER,
    life_status     TEXT NOT NULL DEFAULT 'alive',
    temp_hp         INTEGER DEFAULT 0,
    death_save_successes INTEGER NOT NULL DEFAULT 0,
    death_save_failures INTEGER NOT NULL DEFAULT 0,
    hit_dice_used   INTEGER DEFAULT 0,
    hit_dice_pools_json TEXT,
    proficiency_bonus INTEGER,
    custom_proficiency_bonus INTEGER,
    skill_prof_json TEXT,
    saving_throw_prof_json TEXT,
    armor_prof_json TEXT,
    weapon_prof_json TEXT,
    tool_prof_json  TEXT,
    language_json   TEXT,
    spellcasting_ability_id TEXT,
    spell_slots_total_json TEXT,
    spell_slots_used_json TEXT,
    pact_slots_used INTEGER NOT NULL DEFAULT 0,
    feature_resources_json TEXT,
    custom_traits_json TEXT,
    gold            INTEGER DEFAULT 0,
    silver          INTEGER DEFAULT 0,
    copper          INTEGER DEFAULT 0,
    notes           TEXT,
    data_version    INTEGER NOT NULL DEFAULT 2,
    input_json      TEXT,
    computed_snapshot_json TEXT,
    custom_overrides_json TEXT,
    combat_state_json TEXT,
    created_at      DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at      DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 多职业关联表
CREATE TABLE IF NOT EXISTS character_classes (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    character_id    INTEGER NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
    class_id        TEXT NOT NULL,
    subclass_id     TEXT,
    level           INTEGER NOT NULL DEFAULT 1,
    hit_die_rolls   TEXT,
    spellcasting_ability TEXT,
    created_at      DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 等级选择记录（ASI / 专长）
CREATE TABLE IF NOT EXISTS character_level_choices (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    character_id    INTEGER NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
    class_id        TEXT NOT NULL,
    level           INTEGER NOT NULL,
    choice_type     TEXT NOT NULL,
    ability_scores_json TEXT,
    feat_id         TEXT,
    notes           TEXT
);

-- 角色特性
CREATE TABLE IF NOT EXISTS character_features (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    character_id    INTEGER NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
    feature_id      TEXT,
    name            TEXT NOT NULL,
    description     TEXT,
    source_type     TEXT,
    is_custom       INTEGER DEFAULT 0,
    level_gained    INTEGER
);

-- 结构化规则选择（feature_choices -> feature_choice_options）
CREATE TABLE IF NOT EXISTS character_rule_choices (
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

-- 角色法术
CREATE TABLE IF NOT EXISTS character_spells (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    character_id    INTEGER NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
    spell_id        TEXT NOT NULL,
    is_prepared     INTEGER DEFAULT 1,
    is_always_prepared INTEGER DEFAULT 0,
    casting_origin  TEXT,
    spellcasting_source TEXT,
    grant_owner_type TEXT,
    grant_owner_id  TEXT
);

-- 角色装备
CREATE TABLE IF NOT EXISTS character_inventory (
    item_details_json TEXT,
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    character_id    INTEGER NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
    equipment_id    TEXT,
    instance_id     TEXT,
    custom_name     TEXT,
    custom_weight   REAL,
    quantity        INTEGER DEFAULT 1,
    is_equipped     INTEGER DEFAULT 0,
    notes           TEXT
);

-- 索引
CREATE INDEX IF NOT EXISTS idx_character_classes_char ON character_classes(character_id);
CREATE INDEX IF NOT EXISTS idx_character_level_choices_char ON character_level_choices(character_id);
CREATE INDEX IF NOT EXISTS idx_character_features_char ON character_features(character_id);
CREATE INDEX IF NOT EXISTS idx_character_rule_choices_char ON character_rule_choices(character_id);
CREATE INDEX IF NOT EXISTS idx_character_spells_char ON character_spells(character_id);
CREATE INDEX IF NOT EXISTS idx_character_inventory_char ON character_inventory(character_id);

-- Preserve migration ownership even if a character or its recent cast history is removed.
CREATE TABLE IF NOT EXISTS dimension_door_legacy_origins (
    cast_id TEXT PRIMARY KEY,
    caster_id INTEGER NOT NULL,
    request_id TEXT NOT NULL,
    created_at TEXT NOT NULL
);
