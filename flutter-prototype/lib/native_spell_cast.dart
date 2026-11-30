import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_cast_target_visibility.dart';
import 'native_sorcery_spell_options.dart';
import 'native_damage_defense.dart';
import 'native_spell_settlement.dart';
import 'native_spell_glyph.dart';
import 'native_target_mark.dart';
import 'native_ui.dart';
import 'theme.dart';

String _symbolEffectLabel(Json effect, DesktopLanguage language) {
  final labels = jsonList(effect['label']);
  final label = language.isEnglish && labels.length > 1
      ? labels[1]
      : labels.firstOrNull;
  final ability = abilityName('${effect['ability']}', language);
  return language.text('$label · ${ability}豁免', '$label · $ability save');
}

Map<String, String>? _castingActions(
  Json entry,
  Json base,
  Json casting, [
  DesktopLanguage language = DesktopLanguage.chinese,
]) {
  final l = language.text;
  final actions = jsonMap(casting['actionSources']);
  final timing =
      entry['casting_time'] ?? jsonMap(entry['spell'])['casting_time'];
  if (actions.isEmpty ||
      base['attackReplacement'] != null ||
      actions['bonusCasting'] == true ||
      base['metamagic'] == 'quickened' ||
      '$timing'.trim().toLowerCase() != '1 action') {
    return null;
  }
  return {
    if (actions['normal'] == true) 'normal': l('普通动作', 'Regular action'),
    if (actions['fighter'] == true) 'surge': l('动作如潮', 'Action Surge'),
    for (final row in records(actions['wild']))
      '${row['sourceId']}': l(
        '狂野浪涌的立即额外动作',
        'Immediate Wild Magic Surge action',
      ),
  };
}

bool needsCastOptions(Json entry, Json base, Json casting) {
  final id = entry['spellId'];
  final action = _castingActions(entry, base, casting);
  final tempestuous = jsonMap(entry['tempestuous']);
  return base['metamagic'] != null ||
      base['psionicSorcery'] == true ||
      base['shadowDarkness'] == true ||
      tempestuous.isNotEmpty && tempestuous['issue'] == null ||
      integer(entry['heartStormBase']) > 0 &&
          jsonList(entry['transmutableDamageTypes']).any(isThunderDamage) ||
      (action != null &&
          (action.length != 1 || !action.containsKey('normal'))) ||
      base['castingClass'] == 'artificer' ||
      const [
        'hex',
        'hunters-mark',
        'dimension-door',
        'misty-step',
        'symbol',
        'glyph-of-warding',
        'faithful-hound',
      ].contains(id) ||
      const ['form', 'enhancement', 'turn'].contains(entry['tempHpKind']) ||
      casting['charmed'] == true;
}

Future<Json?> castSpellOptions(
  BuildContext context,
  Json entry,
  Json casting,
  Json base,
  Json? slot,
  String caster,
) {
  final language = context.language;
  final draft = SpellCastOptionsDraft();
  late Json? Function() select;
  return settlementDialog(
    context,
    title: ruleName(entry, language: language),
    submit: language.text('确认施放', 'Confirm cast'),
    fields: (refresh) {
      final form = draft._form(
        entry,
        casting,
        base,
        slot,
        caster,
        language,
        editTargets: true,
        showSlotSummary: true,
      );
      select = form.selection;
      return form.fields(refresh);
    },
    selection: () => select(),
  );
}

class NativeSpellCastOptions extends StatefulWidget {
  const NativeSpellCastOptions({
    super.key,
    required this.draft,
    required this.entry,
    required this.casting,
    required this.base,
    required this.slot,
    required this.caster,
    required this.enabled,
    required this.editTargets,
    required this.busy,
    required this.submit,
    this.slotPicker,
    this.followup,
    this.actions = const [],
  });

  final SpellCastOptionsDraft draft;
  final Json entry, casting, base;
  final Json? slot;
  final String caster;
  final bool enabled, editTargets, busy;
  final Future<void> Function(Json) submit;
  final Widget? slotPicker, followup;
  final List<Widget> actions;

  @override
  State<NativeSpellCastOptions> createState() => _NativeSpellCastOptionsState();
}

class _NativeSpellCastOptionsState extends State<NativeSpellCastOptions> {
  bool submitting = false;

  Future<void> _submit(Json fields) async {
    if (submitting || !widget.enabled) return;
    setState(() => submitting = true);
    try {
      await widget.submit(fields);
    } finally {
      if (mounted) setState(() => submitting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final form = widget.draft._form(
      widget.entry,
      widget.casting,
      widget.base,
      widget.slot,
      widget.caster,
      context.language,
      editTargets: widget.editTargets,
      showSlotSummary: false,
    );
    final fields = form.fields(() => setState(() {}));
    final selection = form.selection();
    final locked = widget.busy || submitting;
    final cast = actionButton(
      context.l('施放', 'Cast'),
      selection == null || !widget.enabled || locked
          ? null
          : () => _submit(selection),
      primary: true,
    );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 9,
      children: [
        if (fields.isNotEmpty)
          ExcludeFocus(
            excluding: locked,
            child: AbsorbPointer(
              absorbing: locked,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                spacing: 9,
                children: fields,
              ),
            ),
          ),
        if (widget.followup case final followup?) followup,
        if (widget.slotPicker case final slot?)
          Row(
            spacing: 8,
            children: [
              Expanded(child: slot),
              cast,
            ],
          )
        else
          Align(alignment: Alignment.centerLeft, child: cast),
        if (widget.actions.isNotEmpty)
          Wrap(spacing: 8, runSpacing: 7, children: widget.actions),
      ],
    );
  }
}

class SpellCastOptionsDraft {
  var houndLocation = '', houndPassword = '', houndPlacementConfirmed = false;
  GlyphInscriptionDraft? _glyph;
  String? symbolEffect;
  var symbolMedium = 'surface', symbolLocation = '', symbolTrigger = '';
  final _targets = <SpellCastTargetDraft>[];
  final _twins = [SpellCastTargetDraft(), SpellCastTargetDraft()];
  final carefullyProtected = <int>{};
  final _mark = MarkTargetDraft();
  var teleport = true,
      to = '',
      feet = '',
      plane = '',
      method = 'seen',
      occupied = false,
      visible = false,
      weight = '0';
  var companion = false,
      companionName = '',
      companionSize = 'Medium',
      companionFeet = '',
      gear = '0',
      capacity = '',
      willing = false;
  var targetsEligible = false,
      twinsEligible = false,
      respectsCharm = false,
      carefulNow = false,
      lasting = false,
      marked = 0;
  var tempTarget = 'other', form = 'tree', enhancement = 'bear';
  String? convertFrom, convertTo, focus, _action;
  var focusReady = false;
  final materials = <String, int>{};
  var materialConfirmed = false;
  PsionicComponentsDraft? _psionic;
  final flight = StormFlightDraft();
  var useFlight = false;
  HeartStormDraft? _heart;
  final doorDefense = SpellDamageDefenseDraft(const {});

  ({SettlementFields fields, Json? Function() selection}) _form(
    Json entry,
    Json casting,
    Json base,
    Json? slot,
    String caster,
    DesktopLanguage language, {
    required bool editTargets,
    required bool showSlotSummary,
  }) {
    final l = language.text;
    final spell = '${entry['spellId']}', metamagic = base['metamagic'];
    final inscribesSymbol = spell == 'symbol';
    final conjuresHound = spell == 'faithful-hound';
    final glyph = spell == 'glyph-of-warding'
        ? (_glyph ??= GlyphInscriptionDraft(entry, slot, language))
        : null;
    glyph?.updateCasting(entry, slot, language);
    final hasMark = spell == 'hex' || spell == 'hunters-mark';
    final twinned = metamagic == 'twinned',
        careful = metamagic == 'careful',
        heightened = metamagic == 'heightened';
    final targets = jsonMap(base['targets']);
    final save = jsonMap(entry['save']);
    final visionRule = jsonMap(entry['targetVisibility']);
    final scene = jsonMap(casting['targetVisibility']);
    final visibleTarget = visionRule['visibleTarget'] == true;
    final fogRequired = visionRule['fogRequired'] == true;
    final surgeSave = visionRule['surgeSave'] == true;
    final saveApplies =
        (editTargets || heightened || careful || fogRequired || surgeSave) &&
        glyph == null &&
        !inscribesSymbol &&
        !twinned &&
        !hasMark &&
        (save.isNotEmpty || targets.isNotEmpty || visibleTarget);
    final selfOnly = save['selfOnly'] == true;
    final hasCharm = casting['charmed'] == true;
    if (saveApplies && _targets.isEmpty) {
      if (selfOnly) {
        _targets.add(SpellCastTargetDraft(caster));
      } else {
        _targets.addAll(
          records(
            targets['targets'],
          ).map((row) => SpellCastTargetDraft('${row['name']}')),
        );
        if (_targets.isEmpty) _targets.add(SpellCastTargetDraft());
      }
    }
    final carefulLimit = integer(casting['carefulLimit'], 1);
    final points = integer(casting['sorceryPoints']);
    final basePoints = integer(casting['baseSorceryPoints'], points);
    final psionic = base['psionicSorcery'] == true;
    final shadow = base['shadowDarkness'] == true;
    final spellPoints = shadow
        ? 2
        : psionic
        ? integer(base['slotLevel'])
        : 0;
    final cost = switch (metamagic) {
      'twinned' => integer(slot?['level'], 1).clamp(1, 9),
      'heightened' => 3,
      'quickened' => 2,
      null => 0,
      _ => 1,
    };
    final tempKind = entry['tempHpKind'];
    final options = records(casting['focus']);
    final art = base['castingClass'] == 'artificer';
    if (art && !options.any((option) => option['itemKey'] == focus)) {
      focus = options.firstOrNull?['itemKey'] as String?;
      focusReady = false;
    }
    final requiresMaterial =
        art && jsonMap(entry['materialRequirement']).isNotEmpty;
    final inventory = records(casting['inventory']);
    final String? psionicRequirement = entry['psionicMaterial'] == null
        ? null
        : switch (spell) {
            'legend-lore' => l(
              '至少价值 250 金币的熏香，施法时消耗。',
              'Incense worth at least 250 gp, consumed when cast.',
            ),
            'divination' => l(
              '符合信仰的熏香与祭品，合计至少价值 25 金币，施法时消耗。',
              'Incense and a sacrificial offering appropriate to your faith, worth at least 25 gp in total and consumed when cast.',
            ),
            _ => '${entry['psionicMaterial']}',
          };
    final psionicDraft = psionic
        ? (_psionic ??= PsionicComponentsDraft(psionicRequirement, const []))
        : null;
    psionicDraft?.inventory = inventory
        .where((item) => item['retained'] != false)
        .toList();
    final tempestuous = jsonMap(entry['tempestuous']);
    final flightReady =
        tempestuous.isNotEmpty &&
        tempestuous['issue'] == null &&
        metamagic != 'quickened';
    final flightSelected = flightReady && useFlight;
    final heart = _heart ??= HeartStormDraft(
      integer(entry['heartStormBase']),
      jsonList(entry['transmutableDamageTypes']).whereType<String>().toList(),
    );
    heart.baseDamage = integer(entry['heartStormBase']);
    final twinIssue = slot?['twinIssue'] ?? entry['twinIssue'];
    final transmuteFrom = {
      for (final id in jsonList(entry['transmutableDamageTypes']))
        '$id': damageName(id, language),
    };
    final transmuteTo = {
      for (final id in jsonList(casting['transmutableTypes']))
        '$id': damageName(id, language),
    };
    final isTeleport = spell == 'misty-step' || spell == 'dimension-door';
    doorDefense.options = jsonMap(casting['doorDefense']);
    final castActions = _castingActions(entry, base, casting, language);
    final action = castActions?.containsKey(_action) == true
        ? _action
        : castActions?.keys.firstOrNull;

    return (
      fields: (refresh) => [
        if (glyph != null) ...glyph.fields(refresh),
        if (conjuresHound) ...[
          PanelTitle(
            Icons.shield_outlined,
            l('召唤摩登肯忠犬', 'Conjure Mordenkainen’s Faithful Hound'),
            color: arcane,
          ),
          settlementInput(l('忠犬出现位置', 'Where the hound appears'), (value) {
            houndLocation = value.trim();
            houndPlacementConfirmed = false;
            refresh();
          }, limit: 120),
          settlementInput(l('警戒口令', 'Watchword'), (value) {
            houndPassword = value.trim();
            refresh();
          }, limit: 100),
          settlementCheck(
            l(
              '位置在射程内、可见且未被占据',
              'The space is within range, visible and unoccupied',
            ),
            houndPlacementConfirmed,
            (value) {
              houndPlacementConfirmed = value;
              refresh();
            },
          ),
        ],
        if (inscribesSymbol) ...[
          PanelTitle(
            Icons.auto_fix_high_outlined,
            l('刻画徽记', 'Inscribe Symbol'),
            color: arcane,
          ),
          selector(
            l('徽记效果', 'Symbol effect'),
            symbolEffect,
            {
              for (final option in jsonMap(entry['symbolEffects']).entries)
                option.key: _symbolEffectLabel(jsonMap(option.value), language),
            },
            (value) {
              symbolEffect = value;
              refresh();
            },
          ),
          selector(
            l('刻画介质', 'Inscription surface'),
            symbolMedium,
            {
              'surface': l('表面', 'Surface'),
              'object': l('可闭合物件', 'Closable object'),
            },
            (value) {
              if (value != null) symbolMedium = value;
              refresh();
            },
          ),
          settlementInput(l('刻画位置', 'Inscription location'), (value) {
            symbolLocation = value.trim();
            refresh();
          }, limit: 120),
          settlementInput(l('触发条件与例外', 'Trigger conditions and exceptions'), (
            value,
          ) {
            symbolTrigger = value.trim();
            refresh();
          }, limit: 240),
          note(
            symbolMedium == 'object'
                ? l(
                    '可闭合物件移动超过 10 尺会破坏未触发的徽记。',
                    'Moving a closable object more than 10 feet breaks an untriggered symbol.',
                  )
                : l(
                    '刻画范围不超过 10 尺直径。',
                    'The inscription area is at most 10 feet in diameter.',
                  ),
          ),
          note(
            l(
              '触发后再为 60 尺光球中的目标结算豁免。',
              'Resolve saves for creatures in the 60-foot sphere when it triggers.',
            ),
          ),
        ],
        if (showSlotSummary && slot != null)
          note(spellSlotLabel(slot, language), color: brass),
        if (cost > 0)
          note(
            l(
              '超魔消耗 $cost 术法点，当前剩余 $points。',
              'Metamagic costs $cost sorcery points. $points remaining.',
            ),
            color: cost + spellPoints > points ? danger : brass,
          ),
        if (spellPoints > 0)
          note(
            l(
              '本次施法消耗 $spellPoints 术法点${cost > 0 ? '，含超魔共 ${spellPoints + cost} 点' : ''}。',
              'This spell costs $spellPoints sorcery points${cost > 0 ? ' (${spellPoints + cost} including Metamagic)' : ''}.',
            ),
            color: spellPoints > basePoints || spellPoints + cost > points
                ? danger
                : brass,
          ),
        if (psionicDraft != null) ...psionicDraft.fields(refresh),
        if (shadow)
          note(
            l(
              '幽暗之瞳 · 2 环黑暗术。专注期间可看穿本次施法的黑暗。',
              'Eyes of the Dark · Level 2 Darkness. You can see through this casting’s darkness while concentrating.',
            ),
            color: arcane,
          ),
        if ((heightened || careful) && save.isEmpty)
          note(
            l(
              '这项超魔需要目标进行豁免。',
              'This Metamagic requires its targets to make a saving throw.',
            ),
            color: danger,
          ),
        if (castActions?.isEmpty == true)
          note(
            l(
              '当前没有可用于这道法术的动作。',
              'No action is currently available for this spell.',
            ),
            color: danger,
          )
        else if (castActions != null &&
            (castActions.length != 1 || !castActions.containsKey('normal')))
          selector(l('本次施法动作来源', 'Action used to cast'), action, castActions, (
            value,
          ) {
            _action = value;
            refresh();
          }),
        if (tempestuous.isNotEmpty) ...[
          PanelTitle(Icons.air_outlined, l('暴风魔法', 'Tempestuous Magic')),
          if (flightReady)
            settlementCheck(
              l('本次施法使用暴风魔法飞行', 'Fly with Tempestuous Magic on this cast'),
              useFlight,
              (value) {
                useFlight = value;
                flight.movementConfirmed = false;
                refresh();
              },
            )
          else
            note(
              l(
                '暴风魔法需要自己的回合、可用的附赠动作和畅通的移动路径。附赠动作法术无法同时使用。',
                'Tempestuous Magic requires your own turn, an available bonus action and a clear path. You cannot use it with a bonus-action spell.',
              ),
            ),
          if (flightSelected) ...flight.fields(refresh),
        ],
        if (twinned) ...[
          PanelTitle(Icons.group_outlined, l('孪生法术', 'Twinned Spell')),
          if (twinIssue != null)
            note(
              l(
                '当前环位的法术目标条件不允许使用孪生法术。',
                'The targeting rules at this spell level prevent Twinned Spell.',
              ),
              color: danger,
            ),
          for (final (index, target) in _twins.indexed)
            Column(
              key: ObjectKey(target),
              crossAxisAlignment: CrossAxisAlignment.stretch,
              spacing: 7,
              children: [
                settlementInput(
                  index == 0
                      ? l('第一个生物', 'First creature')
                      : l('第二个生物', 'Second creature'),
                  (value) {
                    target.rename(value);
                    twinsEligible = false;
                    respectsCharm = false;
                    refresh();
                  },
                  initial: target.name,
                ),
                ...target.sightFields(
                  scene,
                  language,
                  refresh,
                  usesSight: visibleTarget,
                ),
              ],
            ),
          settlementCheck(
            l(
              '两个不同的生物均在范围内并符合目标条件',
              'Both are different creatures within range and meet the targeting requirements',
            ),
            twinsEligible,
            (value) {
              twinsEligible = value;
              refresh();
            },
          ),
        ],
        if (saveApplies) ...[
          PanelTitle(
            Icons.shield_outlined,
            save.isEmpty
                ? l('本次施法目标', 'Targets for this cast')
                : l('选择豁免目标', 'Choose saving throw targets'),
          ),
          if (surgeSave && !careful && !heightened)
            note(
              l(
                '狂野浪涌将使本次法术的目标豁免具有劣势。',
                'Wild Surge will impose disadvantage on saves against this spell.',
              ),
            ),
          if (selfOnly)
            note(l('$caster 进行此次豁免。', '$caster makes this saving throw.'))
          else ...[
            for (final (index, target) in _targets.indexed)
              Column(
                key: ObjectKey(target),
                crossAxisAlignment: CrossAxisAlignment.stretch,
                spacing: 7,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: settlementInput(
                          l('目标 ${index + 1}', 'Target ${index + 1}'),
                          (value) {
                            target.rename(value);
                            carefullyProtected.remove(index);
                            targetsEligible = false;
                            respectsCharm = false;
                            refresh();
                          },
                          initial: target.name,
                        ),
                      ),
                      if (_targets.length > 1)
                        IconButton(
                          tooltip: l('移除目标', 'Remove target'),
                          onPressed: () {
                            _targets.removeAt(index);
                            marked = 0;
                            carefullyProtected.clear();
                            targetsEligible = false;
                            refresh();
                          },
                          icon: const Icon(Icons.close),
                        ),
                    ],
                  ),
                  ...target.sightFields(
                    scene,
                    language,
                    refresh,
                    usesSight: visibleTarget,
                  ),
                ],
              ),
            if (_targets.length < 40 && spell != 'reality-break')
              Align(
                alignment: Alignment.centerLeft,
                child: actionButton(l('添加目标', 'Add target'), () {
                  _targets.add(SpellCastTargetDraft());
                  targetsEligible = false;
                  refresh();
                }),
              ),
            settlementCheck(
              l(
                '这些目标均在范围内且满足法术条件',
                'All targets are within range and meet the spell’s requirements',
              ),
              targetsEligible,
              (value) {
                targetsEligible = value;
                refresh();
              },
            ),
          ],
          if (heightened && !selfOnly)
            selector(
              l('升阶法术影响的目标', 'Target affected by Heightened Spell'),
              marked,
              {
                for (final (i, target) in _targets.indexed)
                  i: target.name.isEmpty
                      ? l('目标 ${i + 1}', 'Target ${i + 1}')
                      : target.name,
              },
              (value) {
                marked = value ?? 0;
                refresh();
              },
            ),
          if (careful) ...[
            note(
              l(
                '选择 ${carefullyProtected.length} / $carefulLimit 个目标在首次豁免中自动成功。',
                'Choose up to $carefulLimit targets to automatically succeed on their first save (${carefullyProtected.length} selected).',
              ),
            ),
            for (final (index, target) in _targets.indexed)
              if (target.name.isNotEmpty &&
                  target.name.toLowerCase() != caster.toLowerCase())
                settlementCheck(
                  target.name,
                  carefullyProtected.contains(index),
                  (value) {
                    if (value && carefullyProtected.length < carefulLimit) {
                      carefullyProtected.add(index);
                    }
                    if (!value) {
                      carefullyProtected.remove(index);
                    }
                    refresh();
                  },
                ),
            settlementCheck(
              l(
                '所选生物在本次施法时即进行豁免',
                'The selected creatures make their saves when this spell is cast',
              ),
              carefulNow,
              (value) {
                carefulNow = value;
                refresh();
              },
            ),
          ],
        ],
        if (hasMark)
          ..._mark.fields(
            language,
            refresh,
            hex: spell == 'hex',
            charmed: hasCharm,
          ),
        if (hasCharm && !hasMark)
          settlementCheck(
            l(
              '本次法术目标包含的生物均不是魅惑来源',
              'The spell does not target the source of your Charmed condition',
            ),
            respectsCharm,
            (value) {
              respectsCharm = value;
              refresh();
            },
          ),
        if (metamagic == 'transmuted') ...[
          PanelTitle(Icons.swap_horiz, l('转化法术', 'Transmuted Spell')),
          if (transmuteFrom.isEmpty)
            note(
              l(
                '该法术没有可转化的元素伤害。',
                'This spell deals no eligible elemental damage.',
              ),
              color: danger,
            ),
          selector(
            l('原始元素类型', 'Original damage type'),
            convertFrom,
            transmuteFrom,
            (value) {
              convertFrom = value;
              if (convertTo == value) convertTo = null;
              heart.visible = false;
              refresh();
            },
          ),
          selector(
            l('转换为', 'Convert to'),
            convertTo,
            {...transmuteTo}..remove(convertFrom),
            (value) {
              convertTo = value;
              heart.visible = false;
              refresh();
            },
          ),
        ],
        ...heart.fields(heart.types(convertFrom, convertTo), refresh),
        if (metamagic == 'extended')
          settlementCheck(
            l('启用延效并跟踪持续时间', 'Use Extended Spell and track duration'),
            lasting,
            (value) {
              lasting = value;
              refresh();
            },
          ),
        if (const {'form', 'enhancement', 'turn'}.contains(tempKind)) ...[
          PanelTitle(
            Icons.favorite_border,
            l('法术形态与受益者', 'Spell form and recipients'),
          ),
          if (tempKind == 'form')
            selector(
              l('守护自然形态', 'Guardian of Nature form'),
              form,
              {
                'tree': l('巨树 · 10 临时生命', 'Great Tree · 10 temporary HP'),
                'beast': l('原始野兽', 'Primal Beast'),
              },
              (value) {
                form = value ?? 'tree';
                refresh();
              },
            ),
          if (tempKind == 'enhancement')
            selector(
              l('强化效果', 'Enhancement'),
              enhancement,
              {
                'bear': l(
                  '熊之坚韧 · 2d6 临时生命',
                  'Bear’s Endurance · 2d6 temporary HP',
                ),
                'bull': l('牛之力量', 'Bull’s Strength'),
                'cat': l('猫之轻灵', 'Cat’s Grace'),
                'eagle': l('鹰之威仪', 'Eagle’s Splendor'),
                'fox': l('狐之狡黠', 'Fox’s Cunning'),
                'owl': l('枭之睿智', 'Owl’s Wisdom'),
              },
              (value) {
                enhancement = value ?? 'bear';
                refresh();
              },
            ),
          if ((tempKind == 'turn' ||
                  tempKind == 'enhancement' && enhancement == 'bear') &&
              !twinned)
            selector(
              l('临时生命目标', 'Temporary HP recipient'),
              tempTarget,
              {'self': l('自身', 'Self'), 'other': l('其他生物', 'Another creature')},
              (value) {
                tempTarget = value ?? 'other';
                refresh();
              },
            ),
        ],
        if (isTeleport) ...[
          PanelTitle(Icons.explore_outlined, l('传送落点', 'Teleport destination')),
          if (casting['hasPlanarPosition'] != true)
            settlementCheck(
              l('登记本次传送的落点', 'Record the teleport destination'),
              teleport,
              (value) {
                teleport = value;
                refresh();
              },
            ),
          if (teleport) ...[
            settlementInput(l('传送目的地', 'Destination'), (value) {
              to = value.trim();
              visible = false;
              refresh();
            }, limit: 160),
            settlementInput(
              l('距离（尺）', 'Distance (ft.)'),
              (value) {
                feet = value;
                visible = false;
                refresh();
              },
              numeric: true,
              limit: 4,
            ),
            settlementInput(
              l('位面（留空使用当前位面）', 'Plane (leave blank to use the current plane)'),
              (value) {
                plane = value.trim();
                refresh();
              },
              limit: 160,
            ),
            if (spell == 'misty-step')
              settlementCheck(
                l('落点是可见的未占据空间', 'The destination is visible and unoccupied'),
                visible,
                (value) {
                  visible = value;
                  refresh();
                },
              ),
            if (spell == 'dimension-door') ...[
              selector(
                l('确定落点的方式', 'How you identify the destination'),
                method,
                {
                  'seen': l('看得见', 'Visible'),
                  'visualized': l('在脑海中想象', 'Visualized'),
                  'distance-direction': l('距离与方向', 'Distance and direction'),
                },
                (value) {
                  method = value ?? 'seen';
                  refresh();
                },
              ),
              settlementInput(
                l('随身携带重量（磅）', 'Carried weight (lb.)'),
                (value) {
                  weight = value;
                  refresh();
                },
                numeric: true,
                initial: weight,
              ),
              settlementCheck(
                l(
                  '落点已被占据，本次传送将失败并掷力场伤害',
                  'The destination is occupied. Teleportation fails and you roll force damage',
                ),
                occupied,
                (value) {
                  occupied = value;
                  refresh();
                },
              ),
              if (occupied) ...doorDefense.fields(refresh, language: language),
              settlementCheck(
                l('带一名自愿的同伴', 'Bring one willing companion'),
                companion,
                (value) {
                  companion = value;
                  refresh();
                },
              ),
              if (companion) ...[
                settlementInput(l('同伴名称', 'Companion name'), (value) {
                  companionName = value.trim();
                  willing = false;
                  refresh();
                }, limit: 160),
                selector(
                  l('同伴体型', 'Companion size'),
                  companionSize,
                  {
                    'Tiny': l('微型', 'Tiny'),
                    'Small': l('小型', 'Small'),
                    'Medium': l('中型', 'Medium'),
                    'Large': l('大型', 'Large'),
                    'Huge': l('巨型', 'Huge'),
                    'Gargantuan': l('超巨型', 'Gargantuan'),
                  },
                  (value) {
                    companionSize = value ?? 'Medium';
                    refresh();
                  },
                ),
                settlementInput(
                  l('同伴距离（尺）', 'Companion’s distance (ft.)'),
                  (value) {
                    companionFeet = value;
                    refresh();
                  },
                  numeric: true,
                  limit: 1,
                ),
                settlementInput(
                  l('同伴随身重量（磅）', 'Companion’s carried weight (lb.)'),
                  (value) {
                    gear = value;
                    refresh();
                  },
                  numeric: true,
                  initial: gear,
                ),
                settlementInput(
                  l('同伴负重上限（磅）', 'Companion’s carrying capacity (lb.)'),
                  (value) {
                    capacity = value;
                    refresh();
                  },
                  numeric: true,
                ),
                settlementCheck(
                  l('同伴自愿同行', 'The companion is willing'),
                  willing,
                  (value) {
                    willing = value;
                    refresh();
                  },
                ),
              ],
            ],
          ],
        ],
        if (art) ...[
          PanelTitle(
            Icons.construction,
            l('奇械师施法法器', 'Artificer spellcasting focus'),
          ),
          if (options.isEmpty)
            note(
              l(
                '当前没有可用的工具、注法物品或奥术护甲。',
                'No eligible tools, infused items or Arcane Armor are available.',
              ),
              color: danger,
            ),
          selector(
            l('选择施法法器', 'Spellcasting focus'),
            focus,
            {
              for (final option in options)
                '${option['itemKey']}': ruleName(option, language: language),
            },
            (value) {
              focus = value;
              focusReady = false;
              refresh();
            },
          ),
          settlementCheck(
            l(
              '已持握所选法器，或穿戴所选奥术护甲',
              'You are holding the focus or wearing the selected Arcane Armor',
            ),
            focusReady,
            (value) {
              focusReady = value;
              refresh();
            },
          ),
          if (requiresMaterial) ...[
            note('${jsonMap(entry['materialRequirement'])['requirementZh']}'),
            for (final item in inventory)
              settlementInput(
                l(
                  '${ruleName(item)}（库存 ${item['quantity']}）',
                  '${ruleName(item, language: language)} (in inventory: ${item['quantity']})',
                ),
                (value) {
                  final count = int.tryParse(value) ?? 0;
                  if (count > 0) {
                    materials['${item['itemKey']}'] = count;
                  } else {
                    materials.remove(item['itemKey']);
                  }
                  refresh();
                },
                numeric: true,
                limit: 6,
              ),
            settlementCheck(
              l(
                '选中的材料符合价格与消耗要求',
                'The selected components meet the cost and consumption requirements',
              ),
              materialConfirmed,
              (value) {
                materialConfirmed = value;
                refresh();
              },
            ),
          ],
        ],
      ],
      selection: () {
        bool invalidTargets(List<SpellCastTargetDraft> draft) {
          final names = draft
              .map((target) => target.name.toLowerCase())
              .toSet();
          return names.contains('') ||
              names.length != draft.length ||
              draft.any(
                (target) =>
                    !target.validSight(scene, requiresSight: fogRequired),
              );
        }

        final glyphChoice = glyph?.choice;
        if (glyph != null && glyphChoice == null) return null;
        if (conjuresHound &&
            (!houndPlacementConfirmed ||
                houndLocation.isEmpty ||
                houndPassword.isEmpty))
          return null;
        if (inscribesSymbol &&
            (symbolEffect == null ||
                symbolLocation.isEmpty ||
                symbolTrigger.isEmpty))
          return null;
        if (castActions != null && action == null) return null;
        final flightChoice = flightSelected ? flight.choice : null;
        final hasHeart = heart.baseDamage > 0 && heart.enabled;
        final heartChoice = hasHeart
            ? heart.choice(heart.types(convertFrom, convertTo))
            : null;
        final consumed = psionicDraft?.choice;
        final markChoice = hasMark
            ? _mark.choice(hex: spell == 'hex', charmed: hasCharm)
            : null;
        if (cost + spellPoints > points ||
            spellPoints > basePoints ||
            psionic && psionicRequirement != null && consumed == null ||
            flightSelected && flightChoice == null ||
            hasHeart && heartChoice == null ||
            (heightened || careful) && save.isEmpty ||
            hasCharm && !hasMark && !respectsCharm ||
            hasMark && markChoice == null ||
            twinned &&
                (twinIssue != null ||
                    !twinsEligible ||
                    invalidTargets(_twins)) ||
            saveApplies &&
                (!selfOnly && (!targetsEligible || invalidTargets(_targets)) ||
                    careful &&
                        (!carefulNow ||
                            selfOnly ||
                            carefullyProtected.isEmpty ||
                            carefullyProtected.length > carefulLimit)) ||
            metamagic == 'transmuted' &&
                (convertFrom == null || convertTo == null))
          return null;
        final distance = double.tryParse(feet),
            pounds = double.tryParse(weight);
        final withFeet = double.tryParse(companionFeet),
            withGear = double.tryParse(gear),
            withCapacity = double.tryParse(capacity);
        if (isTeleport &&
            teleport &&
            (to.isEmpty ||
                distance == null ||
                distance < 0 ||
                distance >
                    (spell == 'misty-step'
                        ? 30
                        : metamagic == 'distant'
                        ? 1000
                        : 500) ||
                (spell == 'misty-step' && !visible) ||
                (spell == 'dimension-door' &&
                    (pounds == null ||
                        (occupied && !doorDefense.valid) ||
                        companion &&
                            (companionName.isEmpty ||
                                !willing ||
                                withFeet == null ||
                                withFeet > 5 ||
                                withGear == null ||
                                withCapacity == null ||
                                withGear > withCapacity)))))
          return null;
        final equipped = options
            .where((option) => option['itemKey'] == focus)
            .firstOrNull;
        if (art &&
            (equipped == null ||
                !focusReady ||
                requiresMaterial &&
                    (!materialConfirmed ||
                        materials.isEmpty ||
                        materials.length > 8 ||
                        inventory.any(
                          (item) =>
                              (materials[item['itemKey']] ?? 0) >
                              integer(item['quantity']),
                        ))))
          return null;
        final result = {...base};
        if (saveApplies ||
            twinned ||
            hasMark ||
            glyph != null ||
            inscribesSymbol) {
          result.remove('targets');
        } else if (hasCharm && targets.isNotEmpty) {
          result['targets'] = {...targets, 'targetNotCharmer': respectsCharm};
        }
        return {
          ...result,
          if (glyphChoice != null) 'glyph': glyphChoice,
          if (conjuresHound)
            'faithfulHound': {
              'location': houndLocation,
              'password': houndPassword,
              'eligible': true,
            },
          if (inscribesSymbol)
            'symbol': {
              'effect': symbolEffect,
              'medium': symbolMedium,
              'location': symbolLocation,
              'trigger': symbolTrigger,
            },
          if (flightChoice != null) 'tempestuous': flightChoice,
          if (heartChoice != null) 'heartStorm': heartChoice,
          if (consumed != null) 'psionicMaterials': consumed,
          if (action == 'surge')
            'actionSource': 'surge'
          else if (action != null && action != 'normal')
            'wildActionId': action,
          if (twinned)
            'twin': {
              'targets': _twins.map((target) => target.name).toList(),
              'eligibleCreatures': true,
              'respectsCharmed': respectsCharm,
              if (_twins.any((target) => target.surgeSight(scene) != null))
                'surgeSight': _twins
                    .map((target) => target.surgeSight(scene))
                    .toList(),
              if (_twins.any((target) => target.visual(scene) != null))
                'visual': _twins.map((target) => target.visual(scene)).toList(),
            },
          if (saveApplies)
            'targets': {
              'targets': [
                for (final (index, target) in _targets.indexed)
                  {
                    'name': target.name,
                    if (target.surgeSight(scene) case final sight?)
                      'surgeSight': sight,
                    if (target.visual(scene) case final visual?)
                      'visual': visual,
                    'metamagic':
                        (heightened && marked == index) ||
                        (careful && carefullyProtected.contains(index)),
                  },
              ],
              'eligibleTargets': true,
              'carefulSavesNow': carefulNow,
              'targetNotCharmer': respectsCharm,
            },
          if (markChoice != null) 'targetMark': markChoice,
          if (metamagic == 'transmuted')
            'damageConversion': {'from': convertFrom, 'to': convertTo},
          if (metamagic == 'extended' && lasting) 'extendedMode': 'lasting',
          if (tempKind == 'form') 'temporaryHp': {'form': form},
          if (tempKind == 'enhancement')
            'temporaryHp': {
              'enhancement': enhancement,
              if (!twinned && enhancement == 'bear') 'target': tempTarget,
            },
          if (tempKind == 'turn' && !twinned)
            'temporaryHp': {'target': tempTarget},
          if (spell == 'misty-step' && teleport)
            'teleport': {
              'to': to,
              'feet': distance,
              'visibleUnoccupied': true,
              if (plane.isNotEmpty) 'destinationPlane': plane,
            },
          if (spell == 'dimension-door' && teleport)
            'dimensionDoor': {
              'to': to,
              'feet': distance,
              'destinationMethod': method,
              'destinationOccupied': occupied,
              'carriedWeight': pounds,
              if (occupied && doorDefense.defense != null)
                'defense': doorDefense.defense,
              if (plane.isNotEmpty) 'destinationPlane': plane,
              if (companion)
                'companion': {
                  'name': companionName,
                  'size': companionSize,
                  'feet': withFeet,
                  'willing': true,
                  'gearWeight': withGear,
                  'carryingCapacity': withCapacity,
                },
            },
          if (art)
            'artificerFocus': {
              'itemKey': focus,
              'held': equipped!['held'],
              if (equipped['worn'] == true) 'worn': true,
              if (requiresMaterial)
                'materials': {
                  'requirementsConfirmed': true,
                  'items': [
                    for (final row in materials.entries)
                      {'itemKey': row.key, 'quantity': row.value},
                  ],
                },
            },
        };
      },
    );
  }
}
