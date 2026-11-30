CREATE TABLE IF NOT EXISTS basic_rules (
    id TEXT PRIMARY KEY,
    source TEXT NOT NULL,
    chapter TEXT NOT NULL,
    name_en TEXT NOT NULL,
    name_zh TEXT NOT NULL,
    description_en TEXT NOT NULL,
    description_zh TEXT NOT NULL,
    keywords TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS monsters (
    id TEXT PRIMARY KEY,
    source TEXT NOT NULL,
    name_en TEXT NOT NULL,
    name_zh TEXT,
    creature_type TEXT NOT NULL,
    size TEXT NOT NULL,
    cr REAL NOT NULL CHECK (cr >= 0),
    swarm INTEGER NOT NULL CHECK (swarm IN (0, 1)),
    stat_block_json TEXT NOT NULL CHECK (json_valid(stat_block_json)),
    stat_block_zh_json TEXT CHECK (stat_block_zh_json IS NULL OR json_valid(stat_block_zh_json))
);
CREATE INDEX IF NOT EXISTS monsters_companion_idx ON monsters(creature_type, size, cr);

CREATE TABLE IF NOT EXISTS magic_item_rules (
    equipment_id TEXT PRIMARY KEY REFERENCES equipment(id),
    item_type TEXT NOT NULL,
    rarity TEXT,
    attunement TEXT,
    max_charges INTEGER CHECK (max_charges > 0),
    recharge TEXT,
    parent_id TEXT REFERENCES magic_item_rules(equipment_id)
);
