# DND Dough Companion

[简体中文](README.md)

An offline companion for players using the **2014 D&D 5e rules**. Build and level up characters, maintain character sheets, resolve combat, roll 3D dice, and look up rules in Chinese or English. The Windows x64 portable app and the Android app are available from the same GitHub release.

## Download and quick start

[Download the latest release](https://github.com/JunperoH/DND-tool/releases/latest)

| Platform | Install and update |
| --- | --- |
| **Windows x64** | Place the downloaded `.exe` in a writable folder and run it. To update, close the app, replace the EXE in the same folder, and keep the adjacent `Data-Flutter` directory. |
| **Android 7.0+ (ARM64)** | Download and install the `.apk`. You can install an update over an existing copy when both APKs use the same signing certificate. Export your characters first if you need to uninstall the previous version. |

1. Open the app and select **Create character** to start the character wizard. If your character list is empty, you can also select **Load demo character**.
2. Open the combat workspace to track hit points, spell slots, concentration, and the combat log. After rolling a weapon attack, confirm the hit to roll damage.
3. Export a `.dnd5e.json` file to back up a character or import it on another Windows or Android device.

## Screenshots

Select a thumbnail to view the full-size image. Some screenshots are from v0.4.08.

| Windows · Home | Windows · Create a character | Android tablet · 3D dice tray |
| :---: | :---: | :---: |
| <a href="docs/screenshots/windows-home.jpg"><img src="docs/screenshots/windows-home.jpg" height="136" alt="Windows home screen with the Create character button and recently used characters"></a> | <a href="docs/screenshots/windows-wizard.jpg"><img src="docs/screenshots/windows-wizard.jpg" height="136" alt="Windows character wizard showing the step navigation and race selection"></a> | <a href="docs/screenshots/android-dice.jpg"><img src="docs/screenshots/android-dice.jpg" height="136" alt="Hexagonal 3D dice tray and d20 result on the Android tablet combat workspace"></a> |
| Create a character or resume an existing one | Follow the steps and choose a race and subrace | Roll and read the result in the combat workspace |

| Android · Character wizard | Windows · Combat workspace | Windows · Rules lookup |
| :---: | :---: | :---: |
| <a href="docs/screenshots/android-wizard.png"><img src="docs/screenshots/android-wizard.png" height="136" alt="Race and subrace selection in the Android character wizard"></a> | <a href="docs/screenshots/windows-combat.jpg"><img src="docs/screenshots/windows-combat.jpg" height="136" alt="Actions, spells, and resources in the Windows combat workspace"></a> | <a href="docs/screenshots/windows-rules.jpg"><img src="docs/screenshots/windows-rules.jpg" height="136" alt="Expanded spell entry in the Windows rules lookup"></a> |
| Choose a race and subrace and review their sources and traits | See available actions, spell slots, and concentration | Search rules and expand an entry to read its details |

## Features

### Character creation, advancement, and sheets

- **Guided creation and advancement.** Set your sources, race, class, background, ability scores, skills, feats, and spells. The wizard checks prerequisites for your selections.
- **Character sheet, spellbook, and inventory.** Manage spells, equipment, and conditions in one place. Relevant changes update stats such as Armor Class, attack bonuses, and spell save DC.
- **Offline saves.** Characters and drafts are stored locally. Back up and transfer characters between platforms with `.dnd5e.json` files.

### Combat and the 3D dice tray

- **Combat workspace.** Track hit points, temporary hit points, spell slots, concentration, death saves, and the combat log. The 3D dice tray rolls checks, saves, attacks, and damage on both platforms.
- **Damage and spell resolution.** Apply incoming damage with resistance, immunity, and temporary hit points accounted for. Spell workflows cover targeting, attack rolls or saves, and damage or healing. Under the app’s house rule, a natural 20 automatically succeeds on an ordinary saving throw and a natural 1 automatically fails.
- **Presets and dedicated spell workflows.** Save common attacks and damage combinations. Track effects such as *Hunter’s Mark* and *Hex*. *Mirror Image*, *Confusion*, and *Dimension Door* have dedicated workflows. *Polymorph* and Wild Shape can switch the sheet to the chosen form’s stats.
- **Rest and equipment.** Review a summary of restored resources after short and long rests. Carrying capacity follows size changes. Heavy armor shows Strength requirements and Stealth disadvantage, and relevant magic item bonuses apply to your spellcasting stats.

### Class and subclass features

| Class | Examples of supported features |
| --- | --- |
| **Artificer** | Learning and assigning infusions, Mind Sharpener, Arcane Armor modes, Animate Objects, spell preparation, and ritual casting |
| **Sorcerer** | Sorcery Points, Magical Guidance, Wild Magic Surge, Tides of Chaos, Bend Luck, and subclass features such as Bastion of Law |
| **Druid** | Wild Shape form reference, transformation and equipment merging, Natural Recovery, and a guided *Reincarnate* workflow |
| **Wizard** | Spellbook, spell preparation, Signature Spells, ritual casting, and Arcane Recovery |
| **Cleric** | Domain features, Divine Strike, and domain-specific damage effects |
| **Bard** | Combat options, Bard College features, and support for social checks |
| **Ranger and Barbarian** | Favored Enemy tracking and related spell interactions, plus Barbarian combat controls |

### Chinese and English rules lookup

Switch between Chinese and English and search the available spells, features, feats, equipment, and monsters in either language. The app bundles its fonts and rules data for offline use.

## Rules sources

The catalog includes two core sources and player options from 11 supplements. Select the supplements your table uses in the **Rule sources** step of the character wizard.

<details>
<summary>Core rules · PHB 2014 and SRD 5.1</summary>

| Source | Coverage highlights |
| --- | --- |
| **Player’s Handbook 2014 (PHB)** | Core classes and subclasses, races and variants, backgrounds and starting equipment, spells, and feats |
| **SRD 5.1** | Core rules, monster stat blocks, magic items, Wild Shape forms, and common equipment |

</details>

<details>
<summary>Supplements · 11 books</summary>

| Source | Coverage highlights |
| --- | --- |
| **Xanathar’s Guide to Everything (XGtE)** | Subclasses, feats, and spells |
| **Tasha’s Cauldron of Everything (TCoE)** | Artificer, subclasses, Custom Lineage, feats, spells, and optional rules |
| **Mordenkainen’s Tome of Foes (MToF)** | Races, subraces, lineages, and feats |
| **Volo’s Guide to Monsters (VGM)** | Monstrous races and subraces |
| **Mordenkainen Presents: Monsters of the Multiverse (MotM)** | Playable races and subraces from across the multiverse |
| **Fizban’s Treasury of Dragons (FToD)** | Dragonborn variants, subclasses, feats, and spells |
| **Bigby Presents: Glory of the Giants (GotG)** | Giant-themed backgrounds, feats, and subclasses |
| **Sword Coast Adventurer’s Guide (SCAG)** | Subclasses, subraces, and backgrounds |
| **Explorer’s Guide to Wildemount (EGW)** | Subclasses, races, and dunamancy spells |
| **Strixhaven: A Curriculum of Chaos (SCC)** | College backgrounds, Initiate and Mascot feats, college spells, and player options such as the Owlin |
| **Dungeon Master’s Guide 2014 (DMG)** | Death Domain and Oathbreaker |

</details>

Added non-SRD entries use concise bilingual rules summaries. Some complex mechanics still require manual resolution at the table. For coverage and verification records, see the [2014 rules catalog](docs/2014规则库补充与验收.md), [PHB import notes](docs/phb2014-import-completion.md), and [supplement validation](docs/expansion-source-validation.md).

## Development and contributing

<details>
<summary>Repository layout, rules API, and local builds</summary>

| Directory | Purpose |
| --- | --- |
| [`flutter-prototype/`](flutter-prototype/README.md) | Flutter/Dart client for Windows and Android, with native screens, local resources, and 3D dice integration via WebView2 or Android WebView |
| [`app/`](app/README.md) | Shared TypeScript rules engine, with an Express and sql.js rules service, derived character stats, combat resolution, and save migration |
| [`schema/`](schema/) · [`data/`](data/) · [`scripts/`](scripts/) | SQLite schema, rules data, import scripts, and coverage checks |
| [`docs/`](docs/) · [`app/tests/`](app/tests/) | Design and validation notes, rules tests, and API regression tests |

The [rules API](app/server/api-router.ts) exposes catalogs under `/api/races`, `/api/classes`, `/api/backgrounds`, `/api/feats`, `/api/skills`, `/api/spells`, and `/api/equipment`. Character-building rules are available under `/api/rule-choices` and `/api/rules`. Character operations use `/api/characters`, and the health check is at `/api/health`.

Local development uses Node.js `>=22.13 <25`, pnpm `11.19.0`, Flutter `3.41.9`, and Python 3. Run `pnpm install --frozen-lockfile` from `app/` and `flutter pub get` from `flutter-prototype/`. See the [Flutter build guide](flutter-prototype/README.md) and the [rules engine guide](app/README.md) for platform tools, build commands, and tests.

</details>

Use [GitHub Issues](https://github.com/JunperoH/DND-tool/issues) for bug reports and suggestions. Include your platform, app version, and reproduction steps when reporting a bug. For pull requests, summarize the change, cite the relevant 2014 rules, and run the applicable tests.

## Rules data attribution

This is an unofficial player tool unaffiliated with Wizards of the Coast. See the [rules data attribution](data/external/5e-database-2014/ATTRIBUTION.md) for SRD 5.1 and third-party data sources and licensing.
