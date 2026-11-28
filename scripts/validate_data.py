#!/usr/bin/env python3
"""
validate_data.py
验证 dnd5e.db 的数据完整性、外键关系、必填字段
"""

import sqlite3
import json
import sys
from pathlib import Path

DB_PATH = Path(__file__).parent.parent / "data" / "generated" / "dnd5e.db"

class Validator:
    def __init__(self, db_path):
        self.db_path = Path(db_path)
        self.conn = sqlite3.connect(self.db_path)
        self.conn.execute("PRAGMA foreign_keys = ON")
        self.errors = []
        self.warnings = []
    
    def log_error(self, msg):
        self.errors.append(msg)
        print(f"  [ERROR] {msg}")
    
    def log_warning(self, msg):
        self.warnings.append(msg)
        print(f"  [WARN]  {msg}")
    
    def log_ok(self, msg):
        print(f"  [OK]    {msg}")
    
    def check_table_counts(self):
        print("\n=== 1. 基础表行数检查 ===")
        expected = {
            'ability_scores': 6,
            'skills': 18,
            'languages': (0, 50),
            'conditions': (10, 30),
            'damage_types': (10, 30),
            'magic_schools': 8,
            'weapon_properties': (5, 20),
            'races': (5, 70),
            'subraces': (0, 50),
            'race_traits': (10, 300),
            'classes': (10, 20),
            'subclasses': (5, 120),
            'class_features': (100, 1500),
            'spell_slots': 60,
            'spells': (200, 650),
            'spell_classes': (500, 2000),
            'spell_subclasses': (100, 1000),
            'equipment': (100, 750),
            'backgrounds': (0, 70),
            'feats': (0, 100),
        }
        
        cursor = self.conn.cursor()
        for table, expected_range in expected.items():
            cursor.execute(f'SELECT COUNT(*) FROM "{table}"')
            count = cursor.fetchone()[0]
            
            if isinstance(expected_range, tuple):
                low, high = expected_range
                if low <= count <= high:
                    self.log_ok(f"{table}: {count} rows (expected {low}~{high})")
                else:
                    self.log_warning(f"{table}: {count} rows (expected {low}~{high})")
            else:
                if count == expected_range:
                    self.log_ok(f"{table}: {count} rows")
                else:
                    self.log_warning(f"{table}: {count} rows (expected {expected_range})")
    
    def check_foreign_keys(self):
        print("\n=== 2. 外键关系检查 ===")
        cursor = self.conn.cursor()
        
        checks = [
            ("skills -> ability_scores", 
             "SELECT COUNT(*) FROM skills WHERE ability_id NOT IN (SELECT id FROM ability_scores)"),
            ("subraces -> races", 
             "SELECT COUNT(*) FROM subraces WHERE race_id NOT IN (SELECT id FROM races)"),
            ("race_traits -> races", 
             "SELECT COUNT(*) FROM race_traits WHERE race_id IS NOT NULL AND race_id NOT IN (SELECT id FROM races)"),
            ("race_traits -> subraces", 
             "SELECT COUNT(*) FROM race_traits WHERE subrace_id IS NOT NULL AND subrace_id NOT IN (SELECT id FROM subraces)"),
            ("classes -> ability_scores (spellcasting)", 
             "SELECT COUNT(*) FROM classes WHERE spellcasting_ability_id IS NOT NULL AND spellcasting_ability_id NOT IN (SELECT id FROM ability_scores)"),
            ("subclasses -> classes", 
             "SELECT COUNT(*) FROM subclasses WHERE class_id NOT IN (SELECT id FROM classes)"),
            ("class_features -> classes", 
             "SELECT COUNT(*) FROM class_features WHERE class_id NOT IN (SELECT id FROM classes)"),
            ("class_features -> subclasses", 
             "SELECT COUNT(*) FROM class_features WHERE subclass_id IS NOT NULL AND subclass_id NOT IN (SELECT id FROM subclasses)"),
            ("spells -> magic_schools", 
             "SELECT COUNT(*) FROM spells WHERE school_id IS NOT NULL AND school_id NOT IN (SELECT id FROM magic_schools)"),
            ("spell_classes -> spells", 
             "SELECT COUNT(*) FROM spell_classes WHERE spell_id NOT IN (SELECT id FROM spells)"),
            ("spell_classes -> classes", 
             "SELECT COUNT(*) FROM spell_classes WHERE class_id NOT IN (SELECT id FROM classes)"),
            ("spell_subclasses -> spells", 
             "SELECT COUNT(*) FROM spell_subclasses WHERE spell_id NOT IN (SELECT id FROM spells)"),
            ("spell_subclasses -> subclasses", 
             "SELECT COUNT(*) FROM spell_subclasses WHERE subclass_id NOT IN (SELECT id FROM subclasses)"),
            ("equipment -> damage_types", 
             "SELECT COUNT(*) FROM equipment WHERE damage_type_id IS NOT NULL AND damage_type_id NOT IN (SELECT id FROM damage_types)"),
        ]
        
        for name, sql in checks:
            cursor.execute(sql)
            count = cursor.fetchone()[0]
            if count == 0:
                self.log_ok(f"{name}: no orphans")
            else:
                self.log_error(f"{name}: {count} orphan rows")
    
    def check_required_fields(self):
        print("\n=== 3. 必填字段检查 ===")
        cursor = self.conn.cursor()
        
        checks = [
            ("races: name_en is NULL", "SELECT COUNT(*) FROM races WHERE name_en IS NULL OR name_en = ''"),
            ("classes: name_en is NULL", "SELECT COUNT(*) FROM classes WHERE name_en IS NULL OR name_en = ''"),
            ("spells: name_en is NULL", "SELECT COUNT(*) FROM spells WHERE name_en IS NULL OR name_en = ''"),
            ("spells: level is NULL", "SELECT COUNT(*) FROM spells WHERE level IS NULL"),
            ("equipment: name_en is NULL", "SELECT COUNT(*) FROM equipment WHERE name_en IS NULL OR name_en = ''"),
            ("class_features: name_en is NULL", "SELECT COUNT(*) FROM class_features WHERE name_en IS NULL OR name_en = ''"),
        ]
        
        for name, sql in checks:
            cursor.execute(sql)
            count = cursor.fetchone()[0]
            if count == 0:
                self.log_ok(f"{name}: 0 violations")
            else:
                self.log_error(f"{name}: {count} violations")
    
    def check_json_fields(self):
        print("\n=== 4. JSON 字段可解析性检查 ===")
        cursor = self.conn.cursor()
        
        json_checks = [
            ("races.ability_bonuses_json", "SELECT ability_bonuses_json FROM races WHERE ability_bonuses_json IS NOT NULL"),
            ("classes.saving_throws_json", "SELECT saving_throws_json FROM classes WHERE saving_throws_json IS NOT NULL"),
            ("spells.damage_json", "SELECT damage_json FROM spells WHERE damage_json IS NOT NULL"),
            ("spells.components", "SELECT components FROM spells WHERE components IS NOT NULL AND components != ''"),
            ("equipment.properties_json", "SELECT properties_json FROM equipment WHERE properties_json IS NOT NULL"),
        ]
        
        for name, sql in json_checks:
            cursor.execute(sql)
            rows = cursor.fetchall()
            bad = 0
            for row in rows:
                try:
                    if row[0]:
                        json.loads(row[0])
                except json.JSONDecodeError:
                    bad += 1
            if bad == 0:
                self.log_ok(f"{name}: all {len(rows)} rows valid JSON")
            else:
                self.log_error(f"{name}: {bad}/{len(rows)} rows invalid JSON")
    
    def check_spell_slots(self):
        print("\n=== 5. 法术位表完整性检查 ===")
        cursor = self.conn.cursor()
        cursor.execute("SELECT DISTINCT caster_type FROM spell_slots")
        types = [r[0] for r in cursor.fetchall()]
        self.log_ok(f"Caster types: {types}")
        
        for ct in types:
            cursor.execute("SELECT COUNT(*) FROM spell_slots WHERE caster_type = ?", (ct,))
            count = cursor.fetchone()[0]
            if count == 20:
                self.log_ok(f"{ct}: {count} levels (1-20)")
            else:
                self.log_warning(f"{ct}: {count} levels (expected 20)")

    def check_rule_semantics(self):
        print("\n=== 6. 规则语义与中文落库检查 ===")
        cursor = self.conn.cursor()

        cursor.execute("""
            SELECT COUNT(*) FROM class_features
            WHERE source = 'phb2014'
              AND (description_zh IS NULL OR TRIM(description_zh) = '')
        """)
        missing_feature_desc = cursor.fetchone()[0]
        if missing_feature_desc == 0:
            self.log_ok("class_features.description_zh: complete")
        else:
            self.log_error(
                "PHB class_features.description_zh: "
                f"{missing_feature_desc} missing"
            )

        cursor.execute("""
            SELECT COUNT(*) FROM class_features
            WHERE source != 'phb2014'
              AND (description_zh IS NULL OR TRIM(description_zh) = '')
        """)
        untranslated_expansion_features = cursor.fetchone()[0]
        if untranslated_expansion_features:
            self.log_warning(
                "expansion class features use English fallback: "
                f"{untranslated_expansion_features}"
            )

        cursor.execute("""
            SELECT s.id, s.unlock_level, MIN(f.level)
            FROM subclasses s
            JOIN class_features f ON f.subclass_id = s.id
            GROUP BY s.id, s.unlock_level
            HAVING s.unlock_level != MIN(f.level)
        """)
        wrong_unlocks = cursor.fetchall()
        if not wrong_unlocks:
            self.log_ok("subclass unlock levels match earliest subclass features")
        else:
            self.log_error(f"subclass unlock levels: {wrong_unlocks}")

        cursor.execute("""
            SELECT id, traits_json FROM subraces
            WHERE id IN (
                SELECT DISTINCT subrace_id FROM race_traits
                WHERE subrace_id IS NOT NULL
            )
        """)
        missing_subrace_traits = []
        for subrace_id, traits_json in cursor.fetchall():
            try:
                traits = json.loads(traits_json or "[]")
            except json.JSONDecodeError:
                traits = []
            if not traits:
                missing_subrace_traits.append(subrace_id)
        if not missing_subrace_traits:
            self.log_ok("subrace traits_json contains referenced subrace traits")
        else:
            self.log_error(
                f"subrace traits_json empty: {missing_subrace_traits}"
            )

        cursor.execute("""
            SELECT id, dex_bonus_max FROM equipment
            WHERE LOWER(subcategory) = 'medium'
              AND COALESCE(dex_bonus_max, -1) != 2
        """)
        wrong_medium_armor = cursor.fetchall()
        if not wrong_medium_armor:
            self.log_ok("medium armor DEX caps are +2")
        else:
            self.log_error(f"medium armor DEX caps invalid: {wrong_medium_armor}")

        def contains_category(value):
            if isinstance(value, dict):
                if value.get("category"):
                    return True
                return any(contains_category(v) for v in value.values())
            if isinstance(value, list):
                return any(contains_category(v) for v in value)
            return False

        cursor.execute("""
            SELECT id, starting_equipment_json FROM classes
            WHERE starting_equipment_json IS NOT NULL
        """)
        lossy_options = []
        for class_id, payload in cursor.fetchall():
            data = json.loads(payload)
            for option in data.get("options", []):
                if "any " in option.get("desc", "").lower() and not contains_category(option):
                    lossy_options.append((class_id, option.get("desc", "")))
        if not lossy_options:
            self.log_ok("starting equipment preserves category alternatives")
        else:
            self.log_error(
                f"starting equipment category alternatives lost: {lossy_options}"
            )

        cursor.execute("""
            SELECT
                COUNT(DISTINCT c.id),
                COUNT(o.option_id)
            FROM feature_choices c
            LEFT JOIN feature_choice_options o ON o.choice_id = c.id
            WHERE c.id LIKE 'choice--core--%'
        """)
        core_choice_count, core_option_count = cursor.fetchone()
        if core_choice_count == 14 and core_option_count >= 219:
            self.log_ok(
                "core class choices: "
                f"{core_choice_count} groups / {core_option_count} options"
            )
        else:
            self.log_error(
                "core class choices incomplete: "
                f"{core_choice_count} groups / {core_option_count} options"
            )

        cursor.execute("""
            SELECT c.id, o.option_id
            FROM feature_choices c
            JOIN feature_choice_options o ON o.choice_id = c.id
            LEFT JOIN class_features f ON f.id = o.option_id
            WHERE c.id LIKE 'choice--core--%'
              AND (o.option_type != 'class_feature' OR f.id IS NULL)
        """)
        invalid_core_options = cursor.fetchall()
        if not invalid_core_options:
            self.log_ok("core class choice options reference valid features")
        else:
            self.log_error(
                f"core class choice options invalid: {invalid_core_options}"
            )

        cursor.execute("""
            SELECT
                COUNT(DISTINCT c.id),
                COUNT(o.option_id)
            FROM feature_choices c
            LEFT JOIN feature_choice_options o ON o.choice_id = c.id
            WHERE c.id LIKE 'choice--creation--%'
        """)
        creation_choice_count, creation_option_count = cursor.fetchone()
        if (creation_choice_count, creation_option_count) == (27, 132):
            self.log_ok(
                "character creation choices: "
                "27 groups / 132 static options"
            )
        else:
            self.log_error(
                "character creation choices incomplete: "
                f"{creation_choice_count} groups / "
                f"{creation_option_count} static options"
            )

        cursor.execute("""
            SELECT COUNT(*) FROM race_traits
            WHERE description_zh IS NULL OR TRIM(description_zh) = ''
        """)
        missing_race_trait_desc = cursor.fetchone()[0]
        if missing_race_trait_desc:
            self.log_warning(
                f"race_traits.description_zh: {missing_race_trait_desc} missing"
            )
        else:
            self.log_ok("race_traits.description_zh: complete")

        cursor.execute("""
            SELECT COUNT(*) FROM (
                SELECT trait_id, race_id, subrace_id
                FROM race_trait_links
                GROUP BY trait_id, race_id, subrace_id
                HAVING COUNT(*) > 1
            )
        """)
        duplicate_race_trait_links = cursor.fetchone()[0]
        if duplicate_race_trait_links:
            self.log_error(
                "race trait links contain semantic duplicates: "
                f"{duplicate_race_trait_links}"
            )
        else:
            self.log_ok("race trait links contain no semantic duplicates")
    
    def check_sample_data(self):
        print("\n=== 7. 抽样数据检查 ===")
        cursor = self.conn.cursor()
        
        # 检查几个关键法术
        cursor.execute("SELECT name_en, level, casting_time, range FROM spells WHERE index_key IN ('fireball', 'magic-missile', 'cure-wounds')")
        for row in cursor.fetchall():
            print(f"  Spell: {row[0]} (Lv{row[1]}), {row[2]}, {row[3]}")
        
        # 检查职业
        cursor.execute("SELECT name_en, hit_die, spellcasting_type FROM classes ORDER BY name_en")
        for row in cursor.fetchall():
            print(f"  Class: {row[0]} (d{row[1]}, spellcasting={row[2]})")
        
        # 检查种族
        cursor.execute("SELECT name_en, speed, size FROM races ORDER BY name_en")
        for row in cursor.fetchall():
            print(f"  Race: {row[0]} (speed={row[1]}, size={row[2]})")
    
    def summary(self):
        print("\n" + "="*50)
        print(f"验证完成: {len(self.errors)} 错误, {len(self.warnings)} 警告")
        if self.errors:
            print("请修复错误后重新运行验证。")
            return 1
        elif self.warnings:
            print("警告项可能需要关注，但不影响基本使用。")
            return 0
        else:
            print("所有检查通过！")
            return 0
    
    def run(self):
        print(f"数据库路径: {self.db_path}")
        if not self.db_path.exists():
            print("ERROR: 数据库文件不存在")
            return 1
        
        self.check_table_counts()
        self.check_foreign_keys()
        self.check_required_fields()
        self.check_json_fields()
        self.check_spell_slots()
        self.check_rule_semantics()
        self.check_sample_data()
        
        return self.summary()

def main():
    db_path = Path(sys.argv[1]) if len(sys.argv) > 1 else DB_PATH
    v = Validator(db_path)
    sys.exit(v.run())

if __name__ == "__main__":
    main()
