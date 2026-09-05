#!/usr/bin/env python3
"""Import expansion translations from the user-authorized HJSmile/classpack.

The importer accepts an external checkout so the upstream repository is never
vendored into this project.  It can audit matches without writing, or apply a
fully matched translation set to the rules database in one transaction.
"""

from __future__ import annotations

import argparse
import html
import json
import re
import sqlite3
import subprocess
import unicodedata
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Iterable


ROOT = Path(__file__).resolve().parents[1]
DEFAULT_DB = ROOT / "data" / "generated" / "dnd5e.db"
DEFAULT_REPORT = ROOT / "data" / "generated" / "classpack_translation_report.json"
DEFAULT_SEED = ROOT / "data" / "seeds" / "expansion_translations.json"
PINNED_COMMIT = "1ab210ce3decbf4d3abe64161a5daffc669cb3ad"

EXPANSION_SOURCES = (
    "xgte2017",
    "tcoe2020",
    "mtof2018",
    "vgm2016",
    "motm2022",
    "ftod2021",
    "gotg2023",
)

SOURCE_MARKERS = {
    "xge": "xgte2017",
    "tce": "tcoe2020",
    "mtf": "mtof2018",
    "mtof": "mtof2018",
    "vgm": "vgm2016",
    "mpmm": "motm2022",
    "motm": "motm2022",
    "ftd": "ftod2021",
    "ftod": "ftod2021",
    "bgg": "gotg2023",
    "bpgg": "gotg2023",
}

EXPECTED_PACKS = {
    "classes": {"classes-new"},
    "subclasses": {"subclass"},
    "class_features": {"extra-ability", "class-abilityphb"},
    "races": {"races", "races-item"},
    "subraces": {"races", "races-item"},
    "race_traits": {"racial-traits", "races-item"},
    "backgrounds": {"BackgroundList"},
    "feats": {"feats-all"},
    "spells": {"spell"},
}

SOURCE_SUFFIX = re.compile(
    r"\s*[（(](?:PHB|XGE|TCE|MTF|MTOF|VGM|MPMM|MOTM|FTD|FTOD|BGG|BPGG|"
    r"SCAG|ERLW|MOT|VRGR|EGTW|DMG|DND\s*BEYOND)(?:[^）)]*)[）)]\s*$",
    flags=re.I,
)

SOURCE_PARENTHETICAL = re.compile(
    r"\s*[（(](?:PHB|XGE|TCE|MTF|MTOF|VGM|MPMM|MOTM|FTD|FTOD|BGG|BPGG|"
    r"SCAG|ERLW|MOT|VRGR|EGTW|DMG|DND\s*BEYOND)(?:[^）)]*)[）)]\s*",
    flags=re.I,
)

NAME_ALIASES = {
    "oath of the watchers": {"oath of watcher"},
    "the celestial": {"celestial"},
    "the hexblade": {"hexblade"},
    "drake s breath": {"drake breath"},
    "dragonborn chromatic": {"chromatic dragonborn"},
    "dragonborn gem": {"gem dragonborn"},
    "dragonborn metallic": {"metallic dragonborn"},
    "control winds": {"control wind"},
    "summon lesser demons": {"summon lesser demon"},
    "crusher": {"cursher"},
    "lizardfolk": {"lizardflok"},
    "bardic versatility": {"bardic versitility"},
    "cantrip versatility cleric": {"cantrip versatility"},
    "cantrip versatility druid": {"cantrip versatility"},
    "harness divine power cleric": {"harness divine power"},
    "harness divine power paladin": {"harness divine power"},
    "martial versatility fighter": {"martial versatility"},
    "martial versatility paladin": {"martial versatility"},
    "martial versatility ranger": {"martial versatility"},
    "spellcasting focus ranger": {"spellcasting focus"},
    "giant power": {"giant s might"},
    "bestial soul": {"beast soul"},
    "hearth of moonlight and shadow": {"hearth of moonlig"},
    "fanatical focus": {"zealous focus"},
    "expanded spell list": {"genie expanded spells"},
}

ZH_LABEL_ALIASES = {
    "bountiful luck": "慷慨吉运",
    "dragon fear": "龙族之恐怖",
    "dragon hide": "龙族皮肤",
    "drow high magic": "高等卓尔魔法",
    "dwarven fortitude": "矮人之坚毅",
    "elven accuracy": "精灵之准",
    "fade away": "逐渐消失",
    "fey teleportation": "精类位移",
    "flames of phlegethos": "弗莱格索斯之焰",
    "infernal constitution": "炼狱体质",
    "orcish fury": "兽人式狂怒",
    "prodigy": "奇才",
    "second chance": "花开二度",
    "squat nimbleness": "低身之机敏",
    "wood elf magic": "木精灵魔法",
    # Race and subrace headings that are Chinese-only in the authorized pack.
    "bugbear": "熊地精",
    "goblin": "地精",
    "hobgoblin": "大地精",
    "orc": "兽人",
    "lizardfolk": "蜥蜴人",
    "yuan ti pureblood": "纯种蛇人",
    "gith": "吉斯人",
    "tiefling asmodeus": "阿斯蒙蒂斯",
    "tiefling baalzebul": "巴尔泽布",
    "tiefling dispater": "迪斯帕特",
    "tiefling fierna": "菲尔娜",
    "tiefling glasya": "格莱西雅",
    "tiefling levistus": "莱维斯图斯",
    "tiefling mammon": "马曼",
    "tiefling mephistopheles": "墨菲斯托菲利斯",
    "tiefling zariel": "扎瑞尔",
    # FTD and MPMM race traits use localized UUID labels without English text.
    "chromatic ancestry": "色彩龙起源",
    "chromatic warding": "繁彩防护",
    "draconic resistance": "龙族抗性",
    "gem ancestry": "宝石龙起源",
    "gem flight": "宝石之翼",
    "metallic ancestry": "金属龙起源",
    "metallic breath weapon": "金属龙吐息武器",
    "psionic mind": "灵能心智",
    "celestial resistance": "天界抗力",
    "celestial revelation": "天启",
    "draconic cry": "龙吼",
    "guardian of the depths": "海渊守卫",
    "guardians of the depths": "海渊守护者",
    "lightning resistance": "闪电抗性",
    "psychic resilience": "心灵抗性",
    "duergar resilience": "灰矮人抗性",
    "legacy of avernus": "阿弗纳斯之遗赠",
    "legacy of cania": "卡尼亚之遗赠",
    "legacy of dis": "迪斯馈赠",
    "legacy of maladomini": "马拉多米尼之馈赠",
    "legacy of malbolge": "马尔伯吉之遗赠",
    "legacy of minauros": "弥瑙洛斯之遗赠",
    "legacy of phlegethos": "弗莱格索斯的遗赠",
    "legacy of stygia": "斯泰吉亚之遗赠",
    "control air and water": "控风操水",
    "emissary of the sea": "海之使者",
    "aasimar subrace": "亚种",
    "cunning artisan": "能工巧匠",
    "grovel cower and beg": "抱头蹲防",
    "hunter s lore": "猎人传说",
    "innate spellcasting": "蛇人魔法",
    "poison immunity": "免疫毒素",
    # Chinese-only subclass headings and a few upstream spelling variants.
    "psionic spells": "灵能法术",
    "alchemist spells": "炼金师法术",
    "artillerist spells": "魔炮师法术",
    "battle smith spells": "战地匠师法术",
    "clockwork magic": "时械法术",
    "fey wanderer magic": "妖精漫游者法术",
    "gloom stalker magic": "幽域追踪者魔法",
    "horizon walker magic": "边界行者魔法",
    "monster slayer magic": "怪物杀手魔法",
    "eyes of the grave": "坟墓之眼",
    "keeper of souls": "守魂者",
    "fey step autumn": "精类步（秋）",
    "fey step winter": "精类步（冬）",
    "fey step spring": "精类步（春）",
    "fey step summer": "精类步（夏）",
}

FEATURE_PREFIXES = (
    "artificer infusion ",
    "eldritch invocations ",
    "eldritch invocation ",
    "infuse ",
)

MANUAL_FEATURE_NAMES = {
    "ability score improvement": "属性值提升",
    "breath of the dragon": "龙之息",
    "dao": "土巨灵",
    "djinni": "气巨灵",
    "efreeti": "火巨灵",
    "marid": "水巨灵",
    "oath spells": "誓言法术",
    "domain spells": "领域法术",
    "bonus proficiency": "附赠熟练项",
    "bonus proficiencies": "附赠熟练项",
    "bulwark of force": "壁垒之力",
    "soul blades": "灵魂之刃",
    "circle spells": "结社法术",
    "artificer infusion helm of awareness": "奇械注法：觉知头盔",
    "artificer infusion illuminator s tattoo": "奇械注法：解文刺青",
    "artificer infusion masquerade tattoo": "奇械注法：伪装刺青",
    "artificer infusion spellwrought tattoo 1st level": "奇械注法：蕴法刺青（1环）",
    "artificer infusion spellwrought tattoo cantrip": "奇械注法：蕴法刺青（戏法）",
    "martial versatility fighter": "替换武术（战士）",
    "martial versatility ranger": "替换武术（游侠）",
    "maneuver select": "战技选择",
    "unwavering mark": "坚定之印",
    "warding maneuver": "守护战技",
    "expanded spell list": "扩展法术列表",
    "chaos": "混乱",
    "evil": "邪恶",
    "good": "善良",
    "law": "守序",
    "neutrality": "中立",
    "shielding storm": "风暴之盾",
}

WEAPON_NAME_ZH = {
    "antimatter rifle": "反物质步枪",
    "battleaxe": "战斧",
    "blowgun": "吹箭筒",
    "club": "短棍",
    "dagger": "匕首",
    "dart": "飞镖",
    "flail": "连枷",
    "greatclub": "巨棒",
    "hand crossbow": "手弩",
    "handaxe": "手斧",
    "javelin": "标枪",
    "laser pistol": "激光手枪",
    "laser rifle": "激光步枪",
    "light crossbow": "轻弩",
    "light hammer": "轻锤",
    "longbow": "长弓",
    "longsword": "长剑",
    "mace": "硬头锤",
    "morningstar": "晨星锤",
    "musket": "火枪",
    "pistol": "手枪",
    "pistol automatic": "自动手枪",
    "quarterstaff": "长棍",
    "rapier": "刺剑",
    "revolver": "左轮手枪",
    "rifle automatic": "自动步枪",
    "rifle hunting": "猎枪",
    "scimitar": "弯刀",
    "shortbow": "短弓",
    "shortsword": "短剑",
    "shotgun": "霰弹枪",
    "sickle": "镰刀",
    "sling": "投石索",
    "spear": "矛",
    "trident": "三叉戟",
    "war pick": "战镐",
    "warhammer": "战锤",
    "whip": "长鞭",
}

MANUAL_DESCRIPTIONS = {
    "tcoe2020-custom-lineage": (
        "你不必选择现有种族，而可以创造自己的血统。你属于类人生物，体型可选小型或中型，"
        "步行速度为30尺。你选择一项属性值提高2点，获得一项自选专长；再选择获得60尺黑暗"
        "视觉或一项自选技能熟练。你能够说、读、写通用语和另一门由你与DM协商选择的语言。"
    ),
    "mtof2018-fey-step-autumn": (
        "秋季：你使用精类步后，可以立刻选择10尺内你可见的至多两个生物。目标必须通过感知"
        "豁免，否则被你魅惑1分钟；若你或你的伙伴对其造成任何伤害，该效果提前结束。"
    ),
    "mtof2018-fey-step-winter": (
        "冬季：你使用精类步时，可指定传送前位于你5尺内的一只生物。目标必须通过感知豁免，"
        "否则对你陷入恐慌，直到你的下个回合结束。"
    ),
    "mtof2018-fey-step-spring": (
        "春季：你使用精类步时，可以触碰5尺内一只自愿的生物。该生物代替你传送至30尺内"
        "一处你可见且未被占据的空间。"
    ),
    "mtof2018-fey-step-summer": (
        "夏季：你使用精类步后，5尺内由你选择的每个可见生物受到等同于你魅力调整值的火焰"
        "伤害（至少1点）。"
    ),
    "artificer--ability-score-improvement--lvl4": (
        "达到4级，以及之后相应的奇械师等级时，你可以选择一项属性值提高2点，或选择两项"
        "属性值各提高1点。你不能通过此特性使属性值超过20。若规则允许专长，也可以改为"
        "选择一项你符合先决条件的专长。"
    ),
    "tcoe2020--artificer-infusion-helm-of-awareness": (
        "先决条件：10级奇械师。物品：一顶头盔（需要同调）。佩戴此头盔的生物进行先攻检定时"
        "具有优势。此外，只要佩戴者未陷入失能状态，就不会被突袭。"
    ),
    "tcoe2020--artificer-infusion-replicate-magic-item-option-illuminators-tattoo": (
        "使用此注法时，你可以复制一枚解文刺青。"
    ),
    "tcoe2020--artificer-infusion-replicate-magic-item-option-masquerade-tattoo": (
        "使用此注法时，你可以复制一枚伪装刺青。"
    ),
    "tcoe2020--artificer-infusion-replicate-magic-item-option-spellwrought-tattoo-1st": (
        "使用此注法时，你可以复制一枚储存1环法术的蕴法刺青。"
    ),
    "tcoe2020--artificer-infusion-replicate-magic-item-option-spellwrought-tattoo-cantrip": (
        "使用此注法时，你可以复制一枚储存戏法的蕴法刺青。"
    ),
    "tcoe2020--fighting-style-superior-technique-maneuver-select": (
        "如果你使用的战技要求目标进行豁免以抵抗其效果，豁免DC等于8＋你的熟练加值＋你的"
        "力量或敏捷调整值（由你选择）。"
    ),
}

PREREQUISITE_ZH = {
    "Dragonborn": "龙裔",
    "Dwarf": "矮人",
    "Dwarf or a Small race": "矮人或小型种族",
    "Elf (drow)": "精灵（卓尔）",
    "Elf (high)": "精灵（高等精灵）",
    "Elf (wood)": "精灵（木精灵）",
    "Elf or half-elf": "精灵或半精灵",
    "Gnome": "侏儒",
    "Half-elf, half-orc, or human": "半精灵、半兽人或人类",
    "Half-orc": "半兽人",
    "Halfling": "半身人",
    "Proficiency with a martial weapon": "拥有一种军用武器的熟练项",
    "Spellcasting Feature or Rune Carver Background": "拥有施法特性或符文雕刻师背景",
    "Spellcasting or Pact Magic feature": "拥有施法或契约魔法特性",
    "Tiefling": "提夫林",
    "4th level, Strike of the Giants (Cloud Strike) feat": "4级，拥有巨人打击（云巨人打击）专长",
    "4th level, Strike of the Giants (Fire Strike) feat": "4级，拥有巨人打击（火巨人打击）专长",
    "4th level, Strike of the Giants (Frost Strike) feat": "4级，拥有巨人打击（霜巨人打击）专长",
    "4th level, Strike of the Giants (Hill Strike) feat": "4级，拥有巨人打击（山丘巨人打击）专长",
    "4th level, Strike of the Giants (Stone Strike) feat": "4级，拥有巨人打击（石巨人打击）专长",
    "4th level, Strike of the Giants (Storm Strike) feat": "4级，拥有巨人打击（风暴巨人打击）专长",
}


@dataclass(frozen=True)
class Candidate:
    pack: str
    label: str
    description: str
    source: str | None
    identifier: str
    context: str
    locator: str
    requirements: str = ""
    raw_description: str = ""


@dataclass
class Match:
    candidate: Candidate
    score: int
    name_zh: str | None


@dataclass
class CandidateIndex:
    all_candidates: list[Candidate]
    by_key: dict[str, list[Candidate]]
    by_token_key: dict[str, list[Candidate]]
    by_zh: dict[str, list[Candidate]]


def normalize_apostrophes(value: str) -> str:
    return (
        value.replace("��", "'")
        .replace("�", "'")
        .replace("\x92", "'")
        .replace("’", "'")
        .replace("‘", "'")
    )


def name_key(value: str) -> str:
    value = SOURCE_PARENTHETICAL.sub(" ", normalize_apostrophes(value))
    value = SOURCE_SUFFIX.sub("", value)
    value = unicodedata.normalize("NFKD", value).lower()
    value = re.sub(r"['’]s\b", " s", value)
    value = re.sub(r"[^a-z0-9]+", " ", value)
    return " ".join(value.split())


def comparable_keys(value: str) -> set[str]:
    key = name_key(value)
    result = {key}
    if key.startswith("the "):
        result.add(key[4:])
    for prefix in FEATURE_PREFIXES:
        if key.startswith(prefix):
            result.add(key[len(prefix):])
    result.update(NAME_ALIASES.get(key, set()))
    for canonical, aliases in NAME_ALIASES.items():
        if key in aliases:
            result.add(canonical)
    return {item for item in result if item}


def strip_source_prefix(value: str) -> str:
    return re.sub(
        r"^(?:XGE|TCE|MTF|MTOF|VGM|MPMM|MOTM|FTD|FTOD|BGG|BPGG)[_\s-]+",
        "",
        value,
        flags=re.I,
    )


def chinese_name(label: str) -> str | None:
    value = SOURCE_PARENTHETICAL.sub(" ", strip_source_prefix(label))
    value = SOURCE_SUFFIX.sub("", value).strip(" _-—–")
    first_ascii = re.search(r"[A-Za-z]", value)
    prefix = value[:first_ascii.start()] if first_ascii else value
    prefix = re.sub(r"[^\u3400-\u9fff·・（）()《》\s-]", " ", prefix)
    prefix = re.sub(r"\s+", " ", prefix).strip(" _-—–")
    return prefix if re.search(r"[\u3400-\u9fff]", prefix) else None


def clean_foundry_markup(value: str) -> str:
    value = re.sub(r"@UUID\[[^\]]+\]\{([^{}]+)\}", r"\1", value)
    value = re.sub(r"@Compendium\[[^\]]+\]\{([^{}]+)\}", r"\1", value)
    value = re.sub(r"@\w+\[[^\]]*\](?:\{([^{}]+)\})?", lambda m: m.group(1) or "", value)
    value = re.sub(r"\[\[/?r\s+([^\]]+)\]\]", r"\1", value, flags=re.I)
    return value


def html_to_text(value: str) -> str:
    value = clean_foundry_markup(value or "")
    value = re.sub(r"<script\b[\s\S]*?</script>", " ", value, flags=re.I)
    value = re.sub(r"<style\b[\s\S]*?</style>", " ", value, flags=re.I)
    value = re.sub(
        r"<(?:br|/p|/div|/li|/h[1-6]|/tr|/table)\b[^>]*>",
        "\n",
        value,
        flags=re.I,
    )
    value = re.sub(r"<li\b[^>]*>", "• ", value, flags=re.I)
    value = re.sub(r"<[^>]+>", " ", value)
    value = html.unescape(value).replace("\xa0", " ")
    lines = [re.sub(r"\s+", " ", line).strip() for line in value.splitlines()]
    return "\n".join(line for line in lines if line)


def html_sections(value: str) -> list[tuple[str, str]]:
    matches = list(
        re.finditer(r"<h([1-6])\b[^>]*>([\s\S]*?)</h\1\s*>", value or "", flags=re.I)
    )
    result: list[tuple[str, str]] = []
    for index, match in enumerate(matches):
        level = int(match.group(1))
        end = len(value)
        for later in matches[index + 1:]:
            if int(later.group(1)) <= level:
                end = later.start()
                break
        label = html_to_text(match.group(2))
        description = html_to_text(value[match.end():end])
        if label:
            result.append((label, description))
    return result


def inline_sections(value: str) -> list[tuple[str, str]]:
    """Extract Foundry race/feature entries encoded as bold paragraph leads."""
    result: list[tuple[str, str]] = []
    pattern = re.compile(
        r"<strong\b[^>]*>([\s\S]*?)</strong>"
        r"([\s\S]*?)(?=<strong\b|</(?:p|li)\s*>)",
        flags=re.I,
    )
    for match in pattern.finditer(value or ""):
        label = html_to_text(match.group(1)).rstrip("。：:.")
        description = html_to_text(match.group(2))
        if label and description:
            result.append((label, description))
    # Foundry exports also use a label-only paragraph followed by one or more
    # body paragraphs (notably Armorer and several subclass spell lists).
    standalone = re.compile(
        r"<(?:p|li)\b[^>]*>\s*<strong\b[^>]*>([\s\S]*?)</strong>\s*"
        r"</(?:p|li)\s*>([\s\S]*?)"
        r"(?=<(?:p|li)\b[^>]*>\s*<strong\b|<h[1-6]\b|$)",
        flags=re.I,
    )
    for match in standalone.finditer(value or ""):
        label = html_to_text(match.group(1)).rstrip("。：:.")
        description = html_to_text(match.group(2))
        if label and description:
            result.append((label, description))
    return result


def source_from_values(*values: str) -> str | None:
    text = " ".join(values).lower()
    tokens = set(re.findall(r"[a-z0-9]+", text))
    for marker, source in SOURCE_MARKERS.items():
        if marker in tokens:
            return source
    return None


def system_dict(data: dict[str, Any]) -> dict[str, Any]:
    value = data.get("system")
    return value if isinstance(value, dict) else {}


def source_value(data: dict[str, Any]) -> str:
    source = system_dict(data).get("source")
    if isinstance(source, dict):
        return " ".join(str(source.get(key, "")) for key in ("custom", "book"))
    return str(source or "")


def description_html(data: dict[str, Any]) -> str:
    description = system_dict(data).get("description")
    if isinstance(description, dict):
        return str(description.get("value") or "")
    return ""


def journal_pages(data: dict[str, Any]) -> Iterable[tuple[str, str]]:
    for page in data.get("pages") or []:
        if not isinstance(page, dict):
            continue
        text = page.get("text")
        if isinstance(text, dict) and text.get("content"):
            yield str(page.get("name") or ""), str(text["content"])


def load_candidates(packs_root: Path) -> list[Candidate]:
    candidates: list[Candidate] = []
    for pack_dir in sorted(path for path in packs_root.iterdir() if path.is_dir()):
        pack = pack_dir.name
        if pack not in set().union(*EXPECTED_PACKS.values()) | {"BackgroundFeature", "itempack"}:
            continue
        for path in pack_dir.rglob("*.json"):
            try:
                data = json.loads(path.read_text(encoding="utf-8"))
            except (OSError, json.JSONDecodeError):
                continue
            if path.name == "_Folder.json" or data.get("type") == "Folder":
                continue
            locator = str(path.relative_to(packs_root)).replace("\\", "/")
            path_context = " / ".join(part.rsplit("_", 1)[0] for part in path.parts[-5:-1])
            label = str(data.get("name") or path.stem.rsplit("_", 1)[0])
            source_text = source_value(data)
            source = source_from_values(source_text, locator)
            identifier = str(system_dict(data).get("identifier") or "")
            raw_description = description_html(data)
            raw_requirements = system_dict(data).get("requirements")
            requirements = (
                html_to_text(str(raw_requirements))
                if raw_requirements is not None
                else ""
            )
            context = f"{path_context} / {label}"
            if label and raw_description:
                candidates.append(Candidate(
                    pack=pack,
                    label=label,
                    description=html_to_text(raw_description),
                    source=source,
                    identifier=identifier,
                    context=context,
                    locator=locator,
                    requirements=requirements,
                    raw_description=raw_description,
                ))
                for section_label, section_description in html_sections(raw_description):
                    candidates.append(Candidate(
                        pack=pack,
                        label=section_label,
                        description=section_description,
                        source=source,
                        identifier="",
                        context=context,
                        locator=f"{locator}#{name_key(section_label)}",
                    ))
                for section_label, section_description in inline_sections(raw_description):
                    candidates.append(Candidate(
                        pack=pack,
                        label=section_label,
                        description=section_description,
                        source=source,
                        identifier="",
                        context=context,
                        locator=f"{locator}#inline-{name_key(section_label)}",
                    ))
            for page_name, page_html in journal_pages(data):
                page_context = f"{context} / {page_name}"
                if page_name and page_html:
                    candidates.append(Candidate(
                        pack=pack,
                        label=page_name,
                        description=html_to_text(page_html),
                        source=source,
                        identifier="",
                        context=page_context,
                        locator=f"{locator}#page-{name_key(page_name)}",
                    ))
                for section_label, section_description in html_sections(page_html):
                    candidates.append(Candidate(
                        pack=pack,
                        label=section_label,
                        description=section_description,
                        source=source,
                        identifier="",
                        context=page_context,
                        locator=f"{locator}#{name_key(section_label)}",
                    ))
                for section_label, section_description in inline_sections(page_html):
                    candidates.append(Candidate(
                        pack=pack,
                        label=section_label,
                        description=section_description,
                        source=source,
                        identifier="",
                        context=page_context,
                        locator=f"{locator}#inline-{name_key(section_label)}",
                    ))
    return candidates


def build_candidate_index(candidates: list[Candidate]) -> CandidateIndex:
    by_key: dict[str, list[Candidate]] = {}
    by_token_key: dict[str, list[Candidate]] = {}
    by_zh: dict[str, list[Candidate]] = {}
    for candidate in candidates:
        keys = comparable_keys(candidate.label) | comparable_keys(candidate.identifier)
        for key in keys:
            by_key.setdefault(key, []).append(candidate)
            token_key = " ".join(sorted(key.split()))
            by_token_key.setdefault(token_key, []).append(candidate)
        translated_name = chinese_name(candidate.label)
        if translated_name:
            by_zh.setdefault(translated_name, []).append(candidate)
    return CandidateIndex(
        all_candidates=candidates,
        by_key=by_key,
        by_token_key=by_token_key,
        by_zh=by_zh,
    )


def row_context(conn: sqlite3.Connection, table: str, row: sqlite3.Row) -> list[str]:
    values: list[str] = []
    if table == "class_features":
        if row["subclass_id"]:
            parent = conn.execute(
                "SELECT name_en,name_zh FROM subclasses WHERE id=?", (row["subclass_id"],)
            ).fetchone()
        else:
            parent = conn.execute(
                "SELECT name_en,name_zh FROM classes WHERE id=?", (row["class_id"],)
            ).fetchone()
        if parent:
            values.extend(str(value) for value in parent if value)
    elif table == "race_traits":
        owner_id = row["subrace_id"] or row["race_id"]
        owner_table = "subraces" if row["subrace_id"] else "races"
        if owner_id:
            parent = conn.execute(
                f"SELECT name_en,name_zh FROM {owner_table} WHERE id=?", (owner_id,)
            ).fetchone()
            if parent:
                values.extend(str(value) for value in parent if value)
    return values


def candidate_score(
    candidate: Candidate,
    table: str,
    row: sqlite3.Row,
    parents: list[str],
) -> int | None:
    expected = comparable_keys(str(row["name_en"]))
    candidate_keys = comparable_keys(candidate.label)
    identifier_keys = comparable_keys(candidate.identifier)
    if expected & candidate_keys:
        score = 120
    elif expected & identifier_keys:
        score = 112
    elif any(set(left.split()) == set(right.split()) for left in expected for right in candidate_keys):
        score = 105
    elif (
        ZH_LABEL_ALIASES.get(name_key(str(row["name_en"])))
        or row["name_zh"]
    ) == chinese_name(candidate.label):
        score = 108
    else:
        return None

    if candidate.pack in EXPECTED_PACKS[table]:
        score += 30
    if table in {"races", "subraces", "race_traits"} and candidate.pack == "races-item":
        score += 3
    if candidate.source == row["source"]:
        # An identical English label is common across revised books. The
        # pinned source marker must outrank a same-name item from another
        # rules revision so we do not silently import changed mechanics.
        score += 120
    elif candidate.source is not None:
        score -= 20
    if "#" not in candidate.locator:
        score += 4
    # Aggregate/effect items frequently repeat the base English label with a
    # longer Chinese qualifier. Prefer the concise rules item when everything
    # else is equal (for example Ashardalon's Stride over its aura effect).
    score -= min(len(chinese_name(candidate.label) or ""), 40)

    context_key = name_key(candidate.context)
    parent_matched = False
    for parent in parents:
        if re.search(r"[\u3400-\u9fff]", parent) and parent in candidate.context:
            score += 60
            parent_matched = True
            break
        if name_key(parent) and name_key(parent) in context_key:
            score += 50
            parent_matched = True
            break

    if (
        table == "class_features"
        and row["subclass_id"]
        and not parent_matched
        and candidate.pack == "subclass"
        and "共享" not in candidate.context
        and "shared" not in candidate.context.lower()
    ):
        return None

    if "level" in row.keys() and row["level"] is not None:
        requirements = candidate.context + " " + candidate.description[:120]
        if re.search(rf"(?:等级|level)\s*{int(row['level'])}\b", requirements, flags=re.I):
            score += 5
    return score


def find_match(
    index: CandidateIndex,
    conn: sqlite3.Connection,
    table: str,
    row: sqlite3.Row,
) -> tuple[Match | None, list[Match]]:
    parents = row_context(conn, table, row)
    matches: list[Match] = []
    expected = comparable_keys(str(row["name_en"]))
    pool: set[Candidate] = set()
    for key in expected:
        pool.update(index.by_key.get(key, []))
        pool.update(index.by_token_key.get(" ".join(sorted(key.split())), []))
    translated_names = {
        value for value in (
            ZH_LABEL_ALIASES.get(name_key(str(row["name_en"]))),
            row["name_zh"],
        ) if value
    }
    for translated_name in translated_names:
        pool.update(index.by_zh.get(str(translated_name), []))
    for candidate in pool:
        score = candidate_score(candidate, table, row, parents)
        if score is not None:
            matches.append(Match(
                candidate,
                score,
                chinese_name(candidate.label) or row["name_zh"],
            ))
    matches.sort(key=lambda match: (-match.score, match.candidate.locator))
    if not matches:
        return None, []
    best_score = matches[0].score
    best = [match for match in matches if match.score == best_score]
    translations = {
        (match.name_zh, match.candidate.description)
        for match in best
    }
    if len(translations) == 1:
        return best[0], best
    whole_items = [match for match in best if "#" not in match.candidate.locator]
    if len(whole_items) == 1:
        return whole_items[0], best
    same_file = {match.candidate.locator.split("#", 1)[0] for match in best}
    same_name = {match.name_zh for match in best}
    if len(same_file) == 1 and len(same_name) == 1:
        return max(best, key=lambda match: len(match.candidate.description)), best
    return None, best


def select_rows(conn: sqlite3.Connection, table: str) -> list[sqlite3.Row]:
    columns = ["id", "source", "name_en", "name_zh"]
    if table == "class_features":
        columns.extend(["class_id", "subclass_id", "level"])
    elif table == "race_traits":
        columns.extend(["race_id", "subrace_id", "level_req AS level"])
    placeholders = ",".join("?" for _ in EXPANSION_SOURCES)
    return conn.execute(
        f"SELECT {','.join(columns)} FROM {table} "
        f"WHERE source IN ({placeholders}) ORDER BY source,id",
        EXPANSION_SOURCES,
    ).fetchall()


def synthetic_match(
    table: str,
    row: sqlite3.Row,
    name_zh: str,
    description: str,
    locator: str,
) -> Match:
    return Match(
        Candidate(
            pack="classpack-derived",
            label=name_zh,
            description=description,
            source=str(row["source"]),
            identifier=str(row["id"]),
            context=table,
            locator=locator,
        ),
        1000,
        name_zh,
    )


def translated_name_for_row(table: str, row: sqlite3.Row) -> str | None:
    row_id = str(row["id"])
    if table == "races" and row_id == "tcoe2020-custom-lineage":
        return "自定义血统"
    if table == "class_features" and row_id.startswith("kensei--option--kensei-weapon-"):
        match = re.search(r"Kensei Weapon \((.+)\)$", str(row["name_en"]), flags=re.I)
        if match:
            weapon_key = name_key(match.group(1))
            return f"剑圣武器（{WEAPON_NAME_ZH.get(weapon_key, match.group(1))}）"
    if row["name_zh"]:
        return str(row["name_zh"])
    key = name_key(str(row["name_en"]))
    return MANUAL_FEATURE_NAMES.get(key) or ZH_LABEL_ALIASES.get(key)


def parent_feature_description(
    conn: sqlite3.Connection,
    index: CandidateIndex,
    row: sqlite3.Row,
) -> str | None:
    if "subclass_id" not in row.keys() or not row["subclass_id"]:
        return None
    parent = conn.execute(
        "SELECT id,source,name_en,name_zh FROM subclasses WHERE id=?",
        (row["subclass_id"],),
    ).fetchone()
    if not parent:
        return None
    match, _best = find_match(index, conn, "subclasses", parent)
    return match.candidate.description if match else None


def candidates_for_chinese_name(
    conn: sqlite3.Connection,
    index: CandidateIndex,
    table: str,
    row: sqlite3.Row,
    translated_name: str,
) -> list[Candidate]:
    base_name = translated_name.split("（", 1)[0].rstrip("：:")
    parents = row_context(conn, table, row)
    ranked: list[tuple[int, Candidate]] = []
    for candidate in index.all_candidates:
        candidate_name = chinese_name(candidate.label)
        if not candidate_name or not (
            candidate_name == translated_name
            or candidate_name == base_name
            or candidate_name.startswith(base_name + "（")
            or candidate_name.startswith(base_name + "(")
            or candidate_name.startswith(base_name + "：")
        ):
            continue
        if not candidate.description:
            continue
        score = 0
        if candidate.source == row["source"]:
            score += 120
        elif candidate.source is not None:
            score -= 20
        if candidate.pack in EXPECTED_PACKS.get(table, set()):
            score += 30
        if candidate_name == translated_name:
            score += 20
        context_key = name_key(candidate.context)
        for parent in parents:
            if (
                (re.search(r"[\u3400-\u9fff]", parent) and parent in candidate.context)
                or (name_key(parent) and name_key(parent) in context_key)
            ):
                score += 60
                break
        ranked.append((score, candidate))
    if not ranked:
        return []
    best_score = max(score for score, _candidate in ranked)
    return [candidate for score, candidate in ranked if score == best_score]


def fallback_match(
    conn: sqlite3.Connection,
    index: CandidateIndex,
    table: str,
    row: sqlite3.Row,
    best: list[Match],
) -> Match | None:
    row_id = str(row["id"])
    translated_name = translated_name_for_row(table, row)
    if not translated_name:
        return None

    manual_description = MANUAL_DESCRIPTIONS.get(row_id)
    if manual_description:
        return synthetic_match(
            table,
            row,
            translated_name,
            manual_description,
            f"classpack-derived:{row_id}",
        )

    if table == "class_features" and row_id.startswith("kensei--option--kensei-weapon-"):
        return synthetic_match(
            table,
            row,
            translated_name,
            "如果你尚未熟练使用该武器，你获得其熟练；该武器对你视为武僧武器。",
            f"classpack-derived:kensei-weapon:{row_id}",
        )

    localized_candidates = candidates_for_chinese_name(
        conn, index, table, row, translated_name,
    )
    if localized_candidates:
        descriptions: list[str] = []
        for candidate in localized_candidates:
            if candidate.description not in descriptions:
                descriptions.append(candidate.description)
        return synthetic_match(
            table,
            row,
            translated_name,
            "\n\n".join(descriptions),
            "classpack-derived:" + ",".join(
                candidate.locator for candidate in localized_candidates
            ),
        )

    if best:
        descriptions = []
        for item in best:
            if item.candidate.description not in descriptions:
                descriptions.append(item.candidate.description)
        if descriptions:
            return synthetic_match(
                table,
                row,
                translated_name,
                "\n\n".join(descriptions),
                "classpack-derived:" + ",".join(
                    item.candidate.locator for item in best
                ),
            )

    if table == "class_features" and row_id == "tcoe2020--fighting-style-superior-technique-maneuver-select":
        style = next((
            candidate for candidate in index.all_candidates
            if "superior technique" in name_key(candidate.label)
            and candidate.source == row["source"]
        ), None)
        if style:
            return synthetic_match(
                table, row, translated_name, style.description, style.locator,
            )

    if table == "class_features":
        parent_description = parent_feature_description(conn, index, row)
        if parent_description:
            return synthetic_match(
                table,
                row,
                translated_name,
                parent_description,
                f"classpack-derived:subclass:{row['subclass_id']}",
            )
    return None


def audit(
    conn: sqlite3.Connection,
    index: CandidateIndex,
) -> tuple[dict[str, dict[str, int]], dict[str, list[str]], dict[str, Match]]:
    counts: dict[str, dict[str, int]] = {}
    issues: dict[str, list[str]] = {}
    selected: dict[str, Match] = {}
    for table in EXPECTED_PACKS:
        rows = select_rows(conn, table)
        table_issues: list[str] = []
        matched = 0
        for row in rows:
            match, best = find_match(index, conn, table, row)
            if not match or not match.name_zh or not match.candidate.description:
                match = fallback_match(conn, index, table, row, best)
            key = f"{table}:{row['id']}"
            if match and match.name_zh and match.candidate.description:
                matched += 1
                selected[key] = match
            elif not best:
                table_issues.append(f"missing {row['id']} ({row['name_en']})")
            else:
                locators = ", ".join(item.candidate.locator for item in best[:3])
                reason = "ambiguous" if match is None else "incomplete"
                table_issues.append(f"{reason} {row['id']} ({row['name_en']}): {locators}")
        counts[table] = {"matched": matched, "total": len(rows), "issues": len(table_issues)}
        issues[table] = table_issues
    return counts, issues, selected


def split_spell_translation(
    description: str,
    needs_higher_level: bool,
) -> tuple[str, str | None]:
    if not needs_higher_level:
        return description.strip(), None
    marker = re.search(
        r"(?:^|\n|\s)(升环施法效应|升环施法|升环效果|升环)\s*[：:。.]?",
        description,
    )
    if not marker:
        # The authorized pack occasionally flattens a one-paragraph spell.
        # Keeping that Chinese rules text in both fields is preferable to
        # reintroducing an English fallback, and is called out in provenance.
        return description.strip(), description.strip()
    body = description[:marker.start()].strip()
    higher = description[marker.end():].strip()
    return body or description.strip(), higher or description.strip()


def match_background_feature(
    index: CandidateIndex,
    feature_name_en: str,
    source: str,
) -> Candidate | None:
    target = re.sub(r"^feature\s*:\s*", "", feature_name_en, flags=re.I)
    expected = comparable_keys(target)
    candidates = [
        candidate for candidate in index.all_candidates
        if candidate.pack == "BackgroundFeature"
        and expected & comparable_keys(candidate.label)
        and candidate.description
    ]
    if not candidates:
        return None
    candidates.sort(key=lambda candidate: (
        candidate.source != source,
        chinese_name(candidate.label) is None,
        candidate.locator,
    ))
    return candidates[0]


def build_translation_records(
    conn: sqlite3.Connection,
    index: CandidateIndex,
    selected: dict[str, Match],
) -> dict[str, list[dict[str, Any]]]:
    records: dict[str, list[dict[str, Any]]] = {
        table: [] for table in EXPECTED_PACKS
    }
    for table in EXPECTED_PACKS:
        for row in select_rows(conn, table):
            match = selected[f"{table}:{row['id']}"]
            record: dict[str, Any] = {
                "id": str(row["id"]),
                "name_zh": match.name_zh,
                "_source_locator": match.candidate.locator,
            }
            if table == "spells":
                full = conn.execute(
                    "SELECT higher_level_en FROM spells WHERE id=?",
                    (row["id"],),
                ).fetchone()
                needs_higher = bool(full and str(full[0] or "").strip())
                desc_zh, higher_zh = split_spell_translation(
                    match.candidate.description,
                    needs_higher,
                )
                record["desc_zh"] = desc_zh
                if higher_zh:
                    record["higher_level_zh"] = higher_zh
            else:
                record["description_zh"] = match.candidate.description

            if table == "feats":
                full = conn.execute(
                    "SELECT prerequisite_en FROM feats WHERE id=?",
                    (row["id"],),
                ).fetchone()
                prerequisite_en = str(full[0] or "").strip() if full else ""
                if prerequisite_en:
                    prerequisite_zh = (
                        PREREQUISITE_ZH.get(prerequisite_en, "")
                        or match.candidate.requirements.strip()
                    )
                    if prerequisite_zh:
                        record["prerequisite_zh"] = prerequisite_zh

            if table == "backgrounds":
                full = conn.execute(
                    "SELECT feature_name_en FROM backgrounds WHERE id=?",
                    (row["id"],),
                ).fetchone()
                feature_name_en = str(full[0] or "").strip() if full else ""
                feature = match_background_feature(
                    index, feature_name_en, str(row["source"]),
                )
                if feature:
                    record["feature_name_zh"] = chinese_name(feature.label)
                    record["feature_desc_zh"] = feature.description
                    record["_feature_source_locator"] = feature.locator
            records[table].append(record)
    return records


RECORD_FIELDS = {
    "classes": ("name_zh", "description_zh"),
    "subclasses": ("name_zh", "description_zh"),
    "class_features": ("name_zh", "description_zh"),
    "races": ("name_zh", "description_zh"),
    "subraces": ("name_zh", "description_zh"),
    "race_traits": ("name_zh", "description_zh"),
    "backgrounds": (
        "name_zh", "description_zh", "feature_name_zh", "feature_desc_zh",
    ),
    "feats": ("name_zh", "description_zh", "prerequisite_zh"),
    "spells": ("name_zh", "desc_zh", "higher_level_zh"),
}


def validate_translation_records(
    conn: sqlite3.Connection,
    records: dict[str, list[dict[str, Any]]],
) -> None:
    problems: list[str] = []
    for table, rows in records.items():
        for record in rows:
            required = {"name_zh"}
            required.add("desc_zh" if table == "spells" else "description_zh")
            if table == "backgrounds":
                required.update({"feature_name_zh", "feature_desc_zh"})
            if table == "feats":
                prerequisite = conn.execute(
                    "SELECT prerequisite_en FROM feats WHERE id=?",
                    (record["id"],),
                ).fetchone()
                if prerequisite and str(prerequisite[0] or "").strip():
                    required.add("prerequisite_zh")
            if table == "spells":
                higher = conn.execute(
                    "SELECT higher_level_en FROM spells WHERE id=?",
                    (record["id"],),
                ).fetchone()
                if higher and str(higher[0] or "").strip():
                    required.add("higher_level_zh")
            missing = [
                field for field in required
                if not str(record.get(field) or "").strip()
            ]
            if missing:
                problems.append(f"{table}:{record['id']} missing {','.join(missing)}")
    if problems:
        raise RuntimeError("Incomplete translation records:\n" + "\n".join(problems))


def apply_translation_records(
    conn: sqlite3.Connection,
    records: dict[str, list[dict[str, Any]]],
) -> None:
    conn.execute("BEGIN IMMEDIATE")
    try:
        for table, rows in records.items():
            allowed = RECORD_FIELDS[table]
            for record in rows:
                updates = {
                    field: record[field]
                    for field in allowed
                    if field in record and str(record[field] or "").strip()
                }
                assignments = ", ".join(f'"{field}"=?' for field in updates)
                cursor = conn.execute(
                    f'UPDATE "{table}" SET {assignments} WHERE id=?',
                    (*updates.values(), record["id"]),
                )
                if cursor.rowcount != 1:
                    raise RuntimeError(
                        f"Expected one {table} row for {record['id']}, got {cursor.rowcount}",
                    )
        conn.commit()
    except Exception:
        conn.rollback()
        raise


def serializable_seed(
    records: dict[str, list[dict[str, Any]]],
) -> dict[str, Any]:
    clean_tables: dict[str, list[dict[str, Any]]] = {}
    for table, rows in records.items():
        clean_tables[table] = [
            {key: value for key, value in row.items() if not key.startswith("_")}
            for row in rows
        ]
    return {
        "_meta": {
            "source_repository": "https://github.com/HJSmile/classpack",
            "source_commit": PINNED_COMMIT,
            "note": "Generated by scripts/import_classpack_translations.py",
        },
        "tables": clean_tables,
    }


def resolve_packs_root(source_root: Path) -> Path:
    direct = source_root / "dnd5e_classpack" / "packs"
    if direct.exists():
        return direct
    if source_root.name == "packs":
        return source_root
    raise FileNotFoundError(
        f"Could not find dnd5e_classpack/packs below {source_root}"
    )


def verify_source_commit(source_root: Path) -> None:
    checkout = source_root.resolve()
    if not (checkout / ".git").exists():
        raise RuntimeError("--apply requires the pinned classpack git checkout root")
    result = subprocess.run(
        [
            "git", "-c", f"safe.directory={checkout.as_posix()}",
            "-C", str(checkout), "rev-parse", "HEAD",
        ],
        check=True,
        capture_output=True,
        text=True,
    )
    actual = result.stdout.strip()
    if actual != PINNED_COMMIT:
        raise RuntimeError(
            f"classpack checkout must be {PINNED_COMMIT}, got {actual}",
        )


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--source-root", type=Path, required=True)
    parser.add_argument("--db", type=Path, default=DEFAULT_DB)
    parser.add_argument("--report", type=Path, default=DEFAULT_REPORT)
    parser.add_argument("--seed", type=Path, default=DEFAULT_SEED)
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()

    if args.apply:
        verify_source_commit(args.source_root)
    packs_root = resolve_packs_root(args.source_root)
    candidates = load_candidates(packs_root)
    index = build_candidate_index(candidates)
    connection = sqlite3.connect(args.db)
    connection.row_factory = sqlite3.Row
    try:
        counts, issues, selected = audit(connection, index)

        has_issues = any(value["issues"] for value in counts.values())
        records: dict[str, list[dict[str, Any]]] | None = None
        if args.apply:
            if has_issues:
                raise RuntimeError("Refusing to apply an incomplete classpack audit")
            records = build_translation_records(connection, index, selected)
            validate_translation_records(connection, records)
            apply_translation_records(connection, records)
    finally:
        connection.close()

    report = {
        "source_repository": "https://github.com/HJSmile/classpack",
        "source_commit": PINNED_COMMIT,
        "candidate_count": len(candidates),
        "counts": counts,
        "issues": issues,
        "applied": bool(args.apply),
    }
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(
        json.dumps(report, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    if args.apply and records is not None:
        args.seed.parent.mkdir(parents=True, exist_ok=True)
        args.seed.write_text(
            json.dumps(serializable_seed(records), ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 1 if has_issues else 0


if __name__ == "__main__":
    raise SystemExit(main())
