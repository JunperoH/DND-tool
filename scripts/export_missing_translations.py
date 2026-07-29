#!/usr/bin/env python3
"""导出需要人工补充的翻译到 CSV，清理描述文本"""

import csv
import sqlite3
import re
import json
from pathlib import Path

BASE_DIR = Path(__file__).parent.parent
DB_PATH = BASE_DIR / "data" / "generated" / "dnd5e.db"
OUT_DIR = BASE_DIR / "data" / "seeds"

def clean_text(text, max_len=120):
    if not text:
        return ''
    # 修复逐字 \n\n 分隔（subraces 损坏问题）
    # 去掉所有 \n\n 即可恢复原文
    text = re.sub(r'\n\n', '', text)
    # 将剩余换行替换为空格
    text = re.sub(r'\s*\n+\s*', ' ', text)
    # 多个空格合并
    text = re.sub(r' +', ' ', text)
    text = text.strip()
    if max_len and len(text) > max_len:
        text = text[:max_len] + '...'
    return text

def parse_description_list(text, max_len=120):
    """处理 race_traits 的 JSON 数组描述"""
    if not text:
        return ''
    text = text.strip()
    # 尝试解析为 JSON 数组
    if text.startswith('['):
        try:
            items = json.loads(text)
            if isinstance(items, list):
                return clean_text(' '.join(items), max_len)
        except:
            pass
    return clean_text(text, max_len)

conn = sqlite3.connect(DB_PATH)
c = conn.cursor()

with open(OUT_DIR / "待翻译_装备.csv", 'w', newline='', encoding='utf-8-sig') as f:
    w = csv.writer(f)
    w.writerow(['表名', '英文ID', '英文名', '中文名（填写）', '分类', '价格(CP)', '重量'])
    c.execute("""
        SELECT id, name_en, category, cost_cp, weight
        FROM equipment WHERE name_zh IS NULL OR name_zh = ''
        ORDER BY category, name_en
    """)
    for row in c.fetchall():
        w.writerow(['装备'] + list(row))

with open(OUT_DIR / "待翻译_亚种.csv", 'w', newline='', encoding='utf-8-sig') as f:
    w = csv.writer(f)
    w.writerow(['表名', '英文ID', '英文名', '中文名（填写）', '所属种族', '英文描述（简述）'])
    c.execute("""
        SELECT s.id, s.name_en, r.name_en, s.description_en
        FROM subraces s JOIN races r ON s.race_id = r.id
        WHERE s.name_zh IS NULL OR s.name_zh = ''
    """)
    for row in c.fetchall():
        cleaned = clean_text(row[3], 100)
        w.writerow(['亚种', row[0], row[1], '', row[2], cleaned])

with open(OUT_DIR / "待翻译_种族特性.csv", 'w', newline='', encoding='utf-8-sig') as f:
    w = csv.writer(f)
    w.writerow(['表名', '英文ID', '英文名', '中文名（填写）', '关联种族', '关联亚种', '英文描述（简述）'])
    c.execute("""
        SELECT rt.id, rt.name_en,
               COALESCE(r.name_en, '') AS race,
               COALESCE(sr.name_en, '') AS subrace,
               rt.description_en
        FROM race_traits rt
        LEFT JOIN races r ON rt.race_id = r.id
        LEFT JOIN subraces sr ON rt.subrace_id = sr.id
        WHERE rt.name_zh IS NULL OR rt.name_zh = ''
    """)
    for row in c.fetchall():
        cleaned = parse_description_list(row[4], 100)
        w.writerow(['种族特性', row[0], row[1], '', row[2], row[3], cleaned])

with open(OUT_DIR / "待翻译_装备已有中文.csv", 'w', newline='', encoding='utf-8-sig') as f:
    w = csv.writer(f)
    w.writerow(['英文ID', '英文名', '中文名', '分类', '价格(CP)'])
    c.execute("""
        SELECT id, name_en, name_zh, category, cost_cp
        FROM equipment WHERE name_zh IS NOT NULL AND name_zh != ''
        ORDER BY category, name_en
    """)
    for row in c.fetchall():
        w.writerow(list(row))

conn.close()

print('导出完成：')
for f in sorted(OUT_DIR.glob('待翻译_*.csv')):
    lines = len(f.read_text(encoding='utf-8-sig').splitlines()) - 1
    print(f'  {f.name} ({lines} 行数据, {f.stat().st_size/1024:.1f} KB)')
