#!/usr/bin/env python3
"""
convert_encoding.py
将中文 PHB HTML 从 GB2312 批量转码为 UTF-8
保留原始文件结构，输出到 data/raw/
"""

import os
import shutil
from pathlib import Path
from concurrent.futures import ProcessPoolExecutor

SOURCE_DIR = Path(r"E:\Claudework\DND-Sheets\DNDrulebase251108\玩家手册")
OUTPUT_DIR = Path(__file__).parent.parent / "data" / "raw"

def convert_file(src_path):
    rel = src_path.relative_to(SOURCE_DIR)
    dst_path = OUTPUT_DIR / rel
    dst_path.parent.mkdir(parents=True, exist_ok=True)
    
    # 只处理 HTML/HTM 文件
    if src_path.suffix.lower() in ['.html', '.htm']:
        try:
            with open(src_path, 'r', encoding='gbk', errors='ignore') as f:
                content = f.read()
            with open(dst_path, 'w', encoding='utf-8') as f:
                f.write(content)
            return ("ok", str(rel))
        except Exception as e:
            return ("fail", str(rel), str(e))
    else:
        # 非HTML文件直接复制
        try:
            shutil.copy2(src_path, dst_path)
            return ("copy", str(rel))
        except Exception as e:
            return ("fail", str(rel), str(e))

def main():
    files = list(SOURCE_DIR.rglob("*"))
    files = [f for f in files if f.is_file()]
    
    print(f"Found {len(files)} files to process")
    
    ok = fail = copy = 0
    for f in files:
        result = convert_file(f)
        if result[0] == "ok":
            ok += 1
        elif result[0] == "copy":
            copy += 1
        else:
            fail += 1
            print(f"FAIL: {result[1]} - {result[2]}")
    
    print(f"\nDone: {ok} converted, {copy} copied, {fail} failed")

if __name__ == "__main__":
    main()
