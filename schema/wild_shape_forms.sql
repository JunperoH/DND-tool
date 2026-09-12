-- A separate, pinned 2014 SRD catalog; character state never lives in this table.
CREATE TABLE IF NOT EXISTS wild_shape_forms (
    id TEXT PRIMARY KEY,
    source TEXT NOT NULL CHECK (source = 'srd2014'),
    source_commit TEXT NOT NULL,
    form_json TEXT NOT NULL
);
