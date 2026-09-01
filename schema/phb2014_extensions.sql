-- PHB 2014 完整数据库扩展
-- 这些表补充来源追踪、规则效果和多对多关系；旧表继续保留以兼容现有 App。

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS source_documents (
    id                  TEXT PRIMARY KEY,
    title               TEXT NOT NULL,
    edition             TEXT,
    publisher           TEXT,
    release_year        INTEGER,
    license_code        TEXT,
    redistribution     TEXT NOT NULL DEFAULT 'unknown',
    repository_url      TEXT,
    source_commit       TEXT,
    notes               TEXT
);

CREATE TABLE IF NOT EXISTS entity_provenance (
    id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    entity_type         TEXT NOT NULL,
    entity_id           TEXT NOT NULL,
    field_name          TEXT NOT NULL DEFAULT '*',
    source_document_id  TEXT NOT NULL REFERENCES source_documents(id),
    source_locator      TEXT,
    source_commit       TEXT,
    confidence          TEXT NOT NULL DEFAULT 'community',
    is_primary          INTEGER NOT NULL DEFAULT 0,
    UNIQUE (
        entity_type,
        entity_id,
        field_name,
        source_document_id,
        source_locator
    )
);

-- 一个特性可属于多个种族/亚种，解决 darkvision 等共享特性的单 owner 问题。
CREATE TABLE IF NOT EXISTS race_trait_links (
    trait_id            TEXT NOT NULL REFERENCES race_traits(id) ON DELETE CASCADE,
    race_id             TEXT REFERENCES races(id) ON DELETE CASCADE,
    subrace_id          TEXT REFERENCES subraces(id) ON DELETE CASCADE,
    inherited           INTEGER NOT NULL DEFAULT 0,
    display_order       INTEGER NOT NULL DEFAULT 0,
    source_document_id  TEXT REFERENCES source_documents(id),
    PRIMARY KEY (trait_id, race_id, subrace_id),
    CHECK (
        (race_id IS NOT NULL AND subrace_id IS NULL)
        OR (race_id IS NULL AND subrace_id IS NOT NULL)
    )
);

-- owner/granted 使用多态ID；核心表仍由导入校验器检查引用是否有效。
CREATE TABLE IF NOT EXISTS feature_grants (
    id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    owner_type          TEXT NOT NULL,
    owner_id            TEXT NOT NULL,
    granted_type        TEXT NOT NULL,
    granted_id          TEXT NOT NULL,
    level               INTEGER NOT NULL DEFAULT 0,
    optional            INTEGER NOT NULL DEFAULT 0,
    condition_json      TEXT,
    source_document_id  TEXT REFERENCES source_documents(id),
    source_locator      TEXT,
    UNIQUE (
        owner_type,
        owner_id,
        granted_type,
        granted_id,
        level,
        source_document_id
    )
);

CREATE TABLE IF NOT EXISTS feature_choices (
    id                  TEXT PRIMARY KEY,
    owner_type          TEXT NOT NULL,
    owner_id            TEXT NOT NULL,
    name_en             TEXT NOT NULL,
    name_zh             TEXT,
    choice_type         TEXT NOT NULL,
    level               INTEGER NOT NULL DEFAULT 0,
    choose_count        INTEGER NOT NULL DEFAULT 1,
    replace_count       INTEGER NOT NULL DEFAULT 0,
    option_filter_json  TEXT,
    condition_json      TEXT,
    source_document_id  TEXT REFERENCES source_documents(id),
    source_locator      TEXT
);

CREATE TABLE IF NOT EXISTS feature_choice_options (
    choice_id           TEXT NOT NULL REFERENCES feature_choices(id) ON DELETE CASCADE,
    option_type         TEXT NOT NULL,
    option_id           TEXT NOT NULL,
    name_en             TEXT,
    name_zh             TEXT,
    sort_order          INTEGER NOT NULL DEFAULT 0,
    is_default          INTEGER NOT NULL DEFAULT 0,
    metadata_json       TEXT,
    PRIMARY KEY (choice_id, option_type, option_id)
);

-- 通用效果记录。value_json 保留来源的结构，解释器可逐类实现 effect_type。
CREATE TABLE IF NOT EXISTS rule_effects (
    id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    owner_type          TEXT NOT NULL,
    owner_id            TEXT NOT NULL,
    effect_type         TEXT NOT NULL,
    target              TEXT,
    operation           TEXT NOT NULL DEFAULT 'apply',
    value_json          TEXT,
    condition_json      TEXT,
    level               INTEGER NOT NULL DEFAULT 0,
    priority            INTEGER NOT NULL DEFAULT 0,
    source_document_id  TEXT REFERENCES source_documents(id),
    source_locator      TEXT,
    UNIQUE (
        owner_type,
        owner_id,
        effect_type,
        target,
        value_json,
        level,
        source_document_id,
        source_locator
    )
);

-- 统一表达基础职业表、领域/誓言常备法术、魔契扩展表和“任意法术”能力。
CREATE TABLE IF NOT EXISTS spell_lists (
    spell_id            TEXT NOT NULL REFERENCES spells(id) ON DELETE CASCADE,
    owner_type          TEXT NOT NULL,
    owner_id            TEXT NOT NULL,
    access_type         TEXT NOT NULL,
    always_prepared     INTEGER NOT NULL DEFAULT 0,
    level_granted       INTEGER,
    source_document_id  TEXT REFERENCES source_documents(id),
    source_locator      TEXT,
    PRIMARY KEY (
        spell_id,
        owner_type,
        owner_id,
        access_type
    )
);

CREATE INDEX IF NOT EXISTS idx_provenance_entity
    ON entity_provenance(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_race_trait_links_race
    ON race_trait_links(race_id);
CREATE INDEX IF NOT EXISTS idx_race_trait_links_subrace
    ON race_trait_links(subrace_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_race_trait_links_owner
    ON race_trait_links(
        trait_id,
        COALESCE(race_id, ''),
        COALESCE(subrace_id, '')
    );
CREATE INDEX IF NOT EXISTS idx_feature_grants_owner
    ON feature_grants(owner_type, owner_id, level);
CREATE INDEX IF NOT EXISTS idx_feature_choices_owner
    ON feature_choices(owner_type, owner_id, level);
CREATE INDEX IF NOT EXISTS idx_rule_effects_owner
    ON rule_effects(owner_type, owner_id, level);
CREATE INDEX IF NOT EXISTS idx_spell_lists_owner
    ON spell_lists(owner_type, owner_id, access_type);
