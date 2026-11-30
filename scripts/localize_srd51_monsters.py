"""Localize the non-prose fields of the pinned 2014 monster stat blocks."""
from __future__ import annotations

import re
import sqlite3

ALIGNMENT = {
    "any alignment": "任意阵营", "any chaotic alignment": "任意混乱阵营", "any evil alignment": "任意邪恶阵营",
    "any non-good alignment": "任意非善良阵营", "any non-lawful alignment": "任意非守序阵营",
    "chaotic evil": "混乱邪恶", "chaotic good": "混乱善良", "chaotic neutral": "混乱中立",
    "lawful evil": "守序邪恶", "lawful good": "守序善良", "lawful neutral": "守序中立",
    "neutral": "绝对中立", "neutral evil": "中立邪恶", "neutral good": "中立善良",
    "neutral good (50%) or neutral evil (50%)": "中立善良（50%）或中立邪恶（50%）",
    "typically neutral": "通常为绝对中立", "unaligned": "无阵营",
}
MONSTER_LANGUAGES = {
    "Aquan": "水族语", "Auran": "气族语", "Ignan": "火族语", "Terran": "土族语",
    "Blink Dog": "闪现犬语", "Giant Eagle": "巨鹰语", "Giant Elk": "巨麋鹿语", "Giant Owl": "巨猫头鹰语",
    "Druidic": "德鲁伊语", "Gnoll": "豺狼人语", "Otyugh": "食腐兽语", "Sahuagin": "沙华鱼人语", "Sphinx": "狮身人面像语",
    "Winter Wolf": "冬狼语", "Worg": "座狼语", "Thieves' cant": "盗贼黑话",
}
LANGUAGE_PHRASES = {
    "": "", "all": "所有语言", "any four languages": "任意四门语言", "any six languages": "任意六门语言",
    "any one language": "任意一门语言", "any two languages": "任意两门语言",
    "any one language (usually Common)": "任意一门语言（通常为通用语）",
    "one language known by its creator": "创造者所知的一门语言",
    "any languages it knew in life": "生前所知的所有语言",
    "the languages it knew in life": "生前所知的语言",
    "all languages it knew in life": "生前所知的所有语言",
    "all languages it spoke in life": "生前所说的所有语言",
    "commands given in any language": "任何语言给出的命令",
    "the languages of its creator": "创造者的语言",
    "all languages known by its creator": "创造者掌握的所有语言",
    "Common (can't speak in boar form)": "通用语（野猪形态不能说话）",
    "Common plus up to five other languages": "通用语及至多五门其他语言",
    "Druidic plus any two languages": "德鲁伊语及任意两门其他语言",
    "Thieves' cant plus any two languages": "盗贼黑话及任意两门其他语言",
}
DAMAGE_PHRASES = {
    "damage from spells": "法术造成的伤害",
    "piercing from magic weapons wielded by good creatures": "善良生物持魔法武器造成的穿刺伤害",
    "bludgeoning, piercing, and slashing from nonmagical weapons": "非魔法武器造成的钝击、穿刺及挥砍伤害",
    "bludgeoning, piercing, and slashing from nonmagical attacks (from stoneskin)": "非魔法攻击造成的钝击、穿刺及挥砍伤害（来自石肤术）",
    "bludgeoning, piercing, and slashing from nonmagical weapons that aren't adamantine": "非魔法、非精金武器造成的钝击、穿刺及挥砍伤害",
    "bludgeoning, piercing, and slashing from nonmagical weapons that aren't silvered": "非魔法、未镀银武器造成的钝击、穿刺及挥砍伤害",
    "piercing and slashing from nonmagical weapons that aren't adamantine": "非魔法、非精金武器造成的穿刺及挥砍伤害",
}


def translated_languages(text: str, names: dict[str, str]) -> str:
    names = {key.casefold(): value for key, value in names.items()}

    def translate_list(value: str) -> str:
        if value in LANGUAGE_PHRASES:
            return LANGUAGE_PHRASES[value]
        words = [word for word in re.split(r"\s*,\s*(?:and\s+)?|\s+and\s+", value) if word]
        output = []
        for word in words:
            telepathy = re.fullmatch(r"telepathy (\d+) ft\.(.*)", word)
            if telepathy:
                extra = "（限理解深渊语的生物）" if telepathy[2] else ""
                output.append(f"{telepathy[1]} 尺心灵感应{extra}")
            else:
                output.append(LANGUAGE_PHRASES.get(word) or names[word.casefold()])
        return "、".join(output)

    understood = re.fullmatch(r"(?:(.*?),\s*)?understands (.*?) but (?:can't|doesn't) speak(?: it)?(?:,\s*(.*))?", text)
    if not understood:
        return translate_list(text)
    prefix, target, suffix = understood.groups()
    parts = [translate_list(prefix)] if prefix else []
    parts.append(f"理解{translate_list(target)}，但不会说")
    if suffix:
        parts.append(translate_list(suffix))
    return "；".join(parts)


def metadata_labels(conn: sqlite3.Connection) -> dict[str, dict[str, str]]:
    result = {
        table: dict(conn.execute(f"SELECT id,name_zh FROM {table}"))
        for table in ("damage_types", "conditions", "ability_scores", "skills")
    }
    result["languages"] = {**dict(conn.execute("SELECT name_en,name_zh FROM languages")), **MONSTER_LANGUAGES}
    return result


def translated_metadata(monster: dict, labels: dict[str, dict[str, str]]) -> dict:
    result = {
        **monster,
        "alignment": ALIGNMENT[monster["alignment"]],
        "languages": translated_languages(monster["languages"], labels["languages"]),
        "proficiencies": [],
        "condition_immunities": [dict(row, name=labels["conditions"][row["index"]])
                                 for row in monster["condition_immunities"]],
    }
    for row in monster["proficiencies"]:
        proficiency = row["proficiency"]
        kind, _, identifier = proficiency["index"].partition("-")
        if kind == "saving":
            key = identifier.removeprefix("throw-")
            name = f"{labels['ability_scores'][key]}豁免"
        else:
            name = labels["skills"][identifier]
        result["proficiencies"].append(dict(row, proficiency=dict(proficiency, name=name)))

    damage_labels = {**labels["damage_types"], **DAMAGE_PHRASES}
    for key in ("damage_vulnerabilities", "damage_resistances", "damage_immunities"):
        result[key] = [damage_labels[value] for value in monster[key]]
    return result
