"""
LLM batch translation for dnd5r.db using MiniMax M2.7 (Anthropic endpoint).
Resumable - skips already translated items.
"""

import sqlite3, json, time, os, re, sys
from pathlib import Path
from urllib.request import Request, urlopen
from urllib.error import HTTPError, URLError

BASE_DIR = Path(__file__).resolve().parent.parent
DB_PATH = BASE_DIR / "data" / "generated" / "dnd5r.db"
API_KEY = os.environ.get("MINIMAX_API_KEY")
API_URL = "https://api.minimaxi.com/v1/chat/completions"
MODEL = "MiniMax-M2.7"

DND_PROMPT = """You are a D&D 5e Chinese localization expert. Translate game terms using standard Chinese D&D terminology.

Key terms:
Rage->狂暴, Second Wind->回气, Action Surge->动作如潮, Extra Attack->额外攻击
Fighting Style->战斗风格, Spellcasting->施法, Cantrip->戏法, Proficiency->熟练
Advantage->优势, Disadvantage->劣势, Saving Throw->豁免, Feat->专长
Bonus Action->附赠动作, Reaction->反应, Concentration->专注
Long Rest->长休, Short Rest->短休, Hit Points->生命值
Armor Class->护甲等级, Initiative->先攻, Subclass->子职业
Unarmored Defense->无甲防御, Danger Sense->危机感知, Reckless Attack->鲁莽攻击
Weapon Mastery->武器精通, Ability Score Improvement->属性值提升
Origin Feat->起源专长, Epic Boon->史诗恩惠
Resistance->抗性, Vulnerable->易伤, Immunity->免疫
Temporary Hit Points->临时生命值"""


def extract_json(text):
    triple = "```"
    if triple in text:
        for block in text.split(triple):
            block = block.strip()
            if block.startswith("json"):
                block = block[4:].strip()
            try:
                return json.loads(block)
            except json.JSONDecodeError:
                continue
    depth = 0
    start = -1
    for i, ch in enumerate(text):
        if ch == "{":
            if depth == 0:
                start = i
            depth += 1
        elif ch == "}":
            depth -= 1
            if depth == 0 and start >= 0:
                try:
                    return json.loads(text[start:i+1])
                except json.JSONDecodeError:
                    start = -1
    return None


def call_llm(items, field="name_en", max_retries=3, timeout=180):
    texts = [item[field][:2500] for item in items]

    prompt_lines = []
    for i, t in enumerate(texts):
        prompt_lines.append(f"[{i}] {t}")

    prompt = "Translate from English to Chinese. Return ONLY a JSON object.\n\n" + "\n".join(prompt_lines)
    prompt += '\n\n{"0": "translation0", "1": "translation1", ...}'

    payload = json.dumps({
        "model": MODEL,
        "messages": [
            {"role": "system", "content": DND_PROMPT + "\n\nOutput ONLY valid JSON, no other text."},
            {"role": "user", "content": prompt}
        ],
        "temperature": 0.0,
        "max_tokens": 3000,
    }).encode()

    req = Request(API_URL, data=payload, method="POST")
    req.add_header("Authorization", f"Bearer {API_KEY}")
    req.add_header("Content-Type", "application/json")

    for attempt in range(max_retries):
        try:
            with urlopen(req, timeout=timeout) as r:
                resp = json.loads(r.read().decode())
            content = resp["choices"][0]["message"]["content"]
            result = extract_json(content)
            if result:
                translations = []
                for i in range(len(texts)):
                    translations.append(result.get(str(i), ""))
                return translations
            else:
                if attempt < max_retries - 1:
                    time.sleep(3)
        except (HTTPError, URLError, json.JSONDecodeError, KeyError) as e:
            if attempt < max_retries - 1:
                time.sleep(3)
    return [""] * len(texts)


def translate_field(conn, table, pk_col, src_col, tgt_col, batch_size=12, label=""):
    rows = conn.execute(
        f"SELECT {pk_col}, {src_col} FROM [{table}] "
        f"WHERE ({tgt_col} IS NULL OR {tgt_col} = '') "
        f"AND ({src_col} IS NOT NULL AND {src_col} != '')"
    ).fetchall()

    if not rows:
        print(f"  {label}: All done, nothing to translate", flush=True)
        return

    total = len(rows)
    print(f"  {label}: {total} items to translate", flush=True)

    for start in range(0, total, batch_size):
        batch = rows[start:start+batch_size]
        items = [{"id": r[0], src_col: r[1]} for r in batch]

        t0 = time.time()
        results = call_llm(items, field=src_col)
        elapsed = time.time() - t0

        ok = 0
        for item, zh in zip(items, results):
            if zh and isinstance(zh, str):
                pk_val = item["id"]
                if isinstance(pk_val, dict):
                    pk_val = str(pk_val.get("id", pk_val))
                try:
                    conn.execute(f"UPDATE [{table}] SET [{tgt_col}]=? WHERE [{pk_col}]=?", (zh, pk_val))
                    ok += 1
                except sqlite3.Error as e:
                    print(f"    DB error: {e} for id={pk_val}", flush=True)

        conn.commit()

        done = min(start + batch_size, total)
        eta = (total - done) * (elapsed / max(len(batch), 1)) / 60
        print(f"    {done}/{total} | batch {elapsed:.0f}s | {ok}/{len(batch)} ok | ETA {eta:.0f}min", flush=True)

        time.sleep(1.5)

    print(f"  {label}: Complete ({total}/{total})", flush=True)


def main():
    if not API_KEY:
        print("Error: Set MINIMAX_API_KEY environment variable", flush=True)
        return

    conn = sqlite3.connect(str(DB_PATH))

    stages = [
        ("class_features", "id", "name_en", "name_zh", 15, "CF names"),
        ("class_features", "id", "description_en", "description_zh", 3, "CF descriptions"),
        ("feats", "id", "name_en", "name_zh", 20, "Feat names"),
        ("feats", "id", "description_en", "description_zh", 3, "Feat descriptions"),
    ]

    for table, pk, src, tgt, bs, label in stages:
        total = conn.execute(f"SELECT COUNT(*) FROM [{table}]").fetchone()[0]
        done = conn.execute(
            f"SELECT COUNT(*) FROM [{table}] WHERE ({tgt} IS NOT NULL AND {tgt} != '')"
        ).fetchone()[0]
        print(f"\n{'='*50}", flush=True)
        print(f"{label}: {done}/{total} already done", flush=True)

        if done < total:
            translate_field(conn, table, pk, src, tgt, batch_size=bs, label=label)
        else:
            print(f"  {label}: Already complete!", flush=True)

    conn.close()
    print(f"\n{'='*50}", flush=True)
    print("All translations complete!", flush=True)


if __name__ == "__main__":
    main()