import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_ranger_choices.dart';
import 'native_ui.dart';
import 'theme.dart';

typedef SettleSpell = Future<bool> Function(String, Json);
typedef SettlementFields = List<Widget> Function(VoidCallback refresh);

Future<Json?> settlementDialog(
  BuildContext context, {
  required String title,
  required String submit,
  String Function()? submitLabel,
  required SettlementFields fields,
  required Json? Function() selection,
}) => showDialog<Json>(
  context: context,
  builder: (context) => StatefulBuilder(
    builder: (context, setState) {
      final children = fields(() => setState(() {}));
      final data = selection();
      return AlertDialog(
        title: Text(title),
        content: SizedBox(
          width: 460,
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                for (final field in children)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 9),
                    child: field,
                  ),
              ],
            ),
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: Text(context.l('取消', 'Cancel')),
          ),
          actionButton(
            submitLabel?.call() ?? submit,
            data == null ? null : () => Navigator.pop(context, data),
            primary: true,
          ),
        ],
      );
    },
  ),
);

Widget settlementInput(
  String label,
  ValueChanged<String> onChanged, {
  Key? key,
  String initial = '',
  bool numeric = false,
  int limit = 100,
  bool signed = false,
  bool decimal = false,
  int lines = 1,
}) => TextFormField(
  key: key,
  initialValue: initial,
  keyboardType: numeric
      ? TextInputType.numberWithOptions(signed: signed, decimal: decimal)
      : (lines == 1 ? TextInputType.text : TextInputType.multiline),
  maxLines: lines,
  maxLength: limit,
  inputFormatters: numeric && !signed && !decimal
      ? [FilteringTextInputFormatter.digitsOnly]
      : null,
  decoration: InputDecoration(labelText: label, counterText: ''),
  onChanged: onChanged,
);

Widget settlementCheck(String label, bool value, ValueChanged<bool> change) =>
    CheckboxListTile(
      contentPadding: EdgeInsets.zero,
      controlAffinity: ListTileControlAffinity.leading,
      title: Text(label),
      value: value,
      onChanged: (value) => change(value == true),
    );

const settlementModes = {
  'normal': '正常',
  'advantage': '优势',
  'disadvantage': '劣势',
};

Map<String, String> settlementModeLabels(DesktopLanguage language) =>
    language.isEnglish
    ? const {
        'normal': 'Normal',
        'advantage': 'Advantage',
        'disadvantage': 'Disadvantage',
      }
    : settlementModes;

Future<Json?> settleElapsedTime(
  BuildContext context,
  String title, {
  int initial = 6,
  int maximum = 2592000,
}) {
  final l = context.l;
  int? seconds = initial;
  var confirmed = false;
  return settlementDialog(
    context,
    title: title,
    submit: l('推进游戏时间', 'Advance in-game time'),
    fields: (refresh) => [
      settlementInput(
        l('经过的游戏秒数', 'In-game seconds elapsed'),
        (value) {
          seconds = int.tryParse(value);
          confirmed = false;
          refresh();
        },
        numeric: true,
        initial: '$initial',
        limit: 7,
      ),
      settlementCheck(
        l('游戏中已经过这段时间', 'This amount of time has passed in the game'),
        confirmed,
        (value) {
          confirmed = value;
          refresh();
        },
      ),
    ],
    selection: () {
      final elapsed = seconds;
      return confirmed && elapsed != null && elapsed > 0 && elapsed <= maximum
          ? {'seconds': elapsed, 'elapsedInGame': true}
          : null;
    },
  );
}

Future<Json?> addSpellSaveTarget(
  BuildContext context,
  Iterable<String> existing,
) {
  final l = context.l;
  var name = '';
  bool eligible = false;
  final taken = existing.map((name) => name.toLowerCase()).toSet();
  return settlementDialog(
    context,
    title: l('添加豁免目标', 'Add saving throw target'),
    submit: l('添加目标', 'Add target'),
    fields: (refresh) => [
      settlementInput(l('目标名称', 'Target name'), (value) {
        name = value.trim();
        refresh();
      }),
      if (taken.contains(name.toLowerCase()))
        note(
          l('这个目标已在本次法术中。', 'This creature is already a target of this spell.'),
          color: danger,
        ),
      settlementCheck(
        l(
          '目标在法术范围内且符合目标条件',
          'The target is within range and meets the spell’s targeting requirements',
        ),
        eligible,
        (value) {
          eligible = value;
          refresh();
        },
      ),
    ],
    selection: () =>
        name.isNotEmpty && eligible && !taken.contains(name.toLowerCase())
        ? {'name': name, 'eligibleTarget': true}
        : null,
  );
}

Future<Json?> spellSaveChoice(BuildContext context, Json target, Json profile) {
  final language = context.language;
  final l = language.text;
  var ability = '${profile['ability']}',
      mode = 'normal',
      result = 'roll',
      bonus = '0';
  var confirmed = false;
  var triggered = false;
  String? triggerId, symbolEvent;
  final triggers = records(target['triggers']);
  final hasTriggers = triggers.isNotEmpty;
  final symbolEvents = jsonList(target['symbolEvents']);
  if (symbolEvents.isNotEmpty) triggerId = triggers.single['id'] as String;
  Json selectedTrigger() => triggers.firstWhere(
    (phase) => phase['id'] == triggerId,
    orElse: () => const {},
  );
  final options = {
    for (final id in jsonList(profile['abilities']))
      '$id': abilityName('$id', language),
  };
  final name = '${target['name']}';
  final next = integer(target['nextNumber'], 1);
  final saveModes = jsonMap(target['saveModes']);
  final hound = jsonList(target['houndIds']).isNotEmpty;
  final majesty = target['majestyDisadvantage'] == true;
  final careful = jsonMap(saveModes['normal'])['metamagic'] == 'careful';
  String requiredMode() {
    final projected = jsonMap(saveModes[mode])['mode'];
    if (projected is String) return projected;
    if (hound || majesty)
      return mode == 'advantage' ? 'normal' : 'disadvantage';
    return mode;
  }

  return settlementDialog(
    context,
    title: l('$name · 第 $next 次豁免', '$name · Save $next'),
    submit: l('结算豁免', 'Resolve save'),
    fields: (refresh) => [
      if (symbolEvents.isNotEmpty)
        selector(
          l('触发目标豁免的事件', 'Event triggering the target’s save'),
          symbolEvent,
          {
            for (final event in symbolEvents)
              '${jsonList(event).first}':
                  pairedRuleText(jsonList(event)[1], language) ??
                  '${jsonList(event).first}',
          },
          (value) {
            symbolEvent = value;
            triggered = false;
            refresh();
          },
        )
      else if (hasTriggers)
        selector(
          l('豁免触发条件', 'Saving throw trigger'),
          triggerId,
          {
            for (final phase in triggers)
              '${phase['id']}':
                  '${pairedRuleText(phase['label'], language)} · ${abilityName('${phase['ability']}', language)}',
          },
          (value) {
            triggerId = value;
            ability = '${selectedTrigger()['ability'] ?? profile['ability']}';
            triggered = false;
            confirmed = false;
            refresh();
          },
        )
      else
        selector(l('豁免属性', 'Saving throw ability'), ability, options, (value) {
          if (value != null && value != ability) triggered = false;
          if (value != null) ability = value;
          confirmed = false;
          refresh();
        }),
      if (hasTriggers &&
          triggerId != null &&
          (symbolEvents.isEmpty || symbolEvent != null))
        settlementCheck(l('确认该触发已发生', 'The trigger has occurred'), triggered, (
          value,
        ) {
          triggered = value;
          refresh();
        }),
      if (!hasTriggers && next > 1) ...[
        if ((language.isEnglish
                ? profile['rulesEn'] ?? profile['rules']
                : profile['rules'])
            case final String rules when rules.isNotEmpty)
          ExpansionTile(
            tilePadding: EdgeInsets.zero,
            title: Text(
              l('查看本法术的豁免触发规则', 'View this spell’s saving throw triggers'),
            ),
            children: [note(rules)],
          ),
        settlementCheck(
          l(
            '目标已满足本法术再次豁免的触发条件',
            'The target meets the conditions for another save',
          ),
          triggered,
          (value) {
            triggered = value;
            refresh();
          },
        ),
      ],
      if (!hasTriggers || triggerId != null)
        note(
          '${abilityName(ability, language)} DC ${profile['dc']}',
          color: arcane,
        ),
      selector(
        l('结算方式', 'Resolution method'),
        result,
        {
          'roll': l('应用内投掷', 'Roll in app'),
          'passed': l('桌上已判定成功', 'Passed at the table'),
          if (!careful) 'failed': l('桌上已判定失败', 'Failed at the table'),
          'immune': l('目标免疫', 'Target is immune'),
        },
        (value) {
          if (value != null) result = value;
          confirmed = false;
          refresh();
        },
      ),
      if (careful && result != 'immune')
        note(
          l(
            '谨慎法术 · 本次豁免自动成功。',
            'Careful Spell · The target automatically succeeds on this save.',
          ),
          color: arcane,
        ),
      if (!careful && result != 'immune') ...[
        if (hound)
          note(
            l(
              '凶兆猎犬在目标 5 尺内，目标对你的法术豁免具有劣势。',
              'The Hound of Ill Omen is within 5 feet. The target has disadvantage on saves against your spells.',
            ),
            color: arcane,
          ),
        if (majesty && !hound)
          note(
            mode == 'advantage'
                ? l(
                    '优势和绝对统御的劣势抵消，掷 1d20。',
                    'Advantage cancels the disadvantage from Unbreakable Majesty. Roll 1d20.',
                  )
                : l(
                    '绝对统御的劣势生效，掷 2d20 取低值。',
                    'Unbreakable Majesty imposes disadvantage. Roll 2d20 and keep the lower result.',
                  ),
            color: arcane,
          ),
        if ((!majesty || hound) && (hound || saveModes.isNotEmpty))
          note(switch (requiredMode()) {
            'advantage' => l(
              '本次掷 2d20，取高值。',
              'Roll 2d20 and keep the higher result.',
            ),
            'disadvantage' => l(
              '本次掷 2d20，取低值。',
              'Roll 2d20 and keep the lower result.',
            ),
            _ => l('本次掷 1d20。', 'Roll 1d20.'),
          }, color: arcane),
        selector(
          l('目标投掷方式', 'Target’s roll mode'),
          mode,
          settlementModeLabels(language),
          (value) {
            if (value != null) mode = value;
            confirmed = false;
            refresh();
          },
        ),
      ],
      if (result == 'roll' && !careful)
        settlementInput(
          l('目标豁免调整', 'Target’s saving throw modifier'),
          (value) {
            bonus = value;
            refresh();
          },
          initial: bonus,
          numeric: true,
          signed: true,
          limit: 4,
        ),
      if (!careful && (result == 'passed' || result == 'failed'))
        settlementCheck(
          l(
            '桌上已按本次豁免要求处理优势或劣势',
            'The tabletop save accounted for any required advantage or disadvantage',
          ),
          confirmed,
          (value) {
            confirmed = value;
            refresh();
          },
        ),
    ],
    selection: () {
      if (symbolEvents.isNotEmpty && symbolEvent == null) return null;
      if (hasTriggers
          ? triggerId == null || !triggered
          : next > 1 && !triggered)
        return null;
      final modifier = bonus.trim().isEmpty ? 0 : int.tryParse(bonus.trim());
      if (!careful &&
          result == 'roll' &&
          (modifier == null || modifier.abs() > 100))
        return null;
      if (!careful &&
          (result == 'passed' || result == 'failed') &&
          requiredMode() != 'normal' &&
          !confirmed)
        return null;
      return {
        'number': next,
        'saveAbility': ability,
        if (hasTriggers) 'trigger': triggerId,
        if (hasTriggers) 'triggerConfirmed': true,
        if (symbolEvent != null) 'symbolEvent': symbolEvent,
        'result': result,
        if (result == 'roll' && !careful) ...{
          'bonus': modifier,
          'advantage': mode == 'advantage',
          'disadvantage': mode == 'disadvantage',
        },
        if (result == 'passed' || result == 'failed') ...{
          'resolvedWithRequiredMode': confirmed,
          if (mode == 'advantage') 'advantage': true,
          if (mode == 'disadvantage') 'disadvantage': true,
        },
      };
    },
  );
}

Future<Json?> spellAttackChoice(
  BuildContext context,
  Json row,
  Json profile, {
  bool fixedTarget = false,
  bool? confirmedCreature,
  String? title,
  Json? castOptions,
}) {
  final language = context.language;
  final l = language.text;
  var target = '${row['target'] ?? ''}', mode = 'normal';
  var creature = confirmedCreature ?? true,
      eligibleObject = confirmedCreature == false,
      packTactics = false,
      bloodFrenzy = false,
      fear = false,
      ignoreInvisibility = false,
      notCharmer = false,
      restoreBalance = false;
  final charmed = castOptions?['charmed'] == true;
  final minimum = integer(castOptions?['minimum'], 1);
  final balance = integer(castOptions?['balanceAvailable']);
  final modes = jsonMap(castOptions?['balanceModes']);
  final slayer = FoeSlayerDraft(
    jsonMap(castOptions?['foeSlayer']),
    language: language,
  );
  bool glimmer() =>
      creature && jsonList(castOptions?['glimmerTargets']).contains(target);
  String actualMode() {
    final otherAdvantage = packTactics || bloodFrenzy || glimmer();
    return '${modes['$mode/$fear/$ignoreInvisibility/$otherAdvantage'] ?? mode}';
  }

  bool needsName() =>
      castOptions == null ||
      fixedTarget ||
      !creature ||
      packTactics ||
      bloodFrenzy;
  return settlementDialog(
    context,
    title: title ?? l('法术攻击', 'Spell attack'),
    submit: l('掷攻击骰', 'Roll attack'),
    fields: (refresh) => [
      if (fixedTarget)
        note(l('攻击目标 · $target', 'Attack target · $target'))
      else
        settlementInput(l('攻击目标', 'Attack target'), (value) {
          target = value.trim();
          slayer.clear();
          eligibleObject = false;
          packTactics = false;
          bloodFrenzy = false;
          notCharmer = false;
          refresh();
        }, initial: target),
      selector(
        l('攻击投掷方式', 'Attack roll mode'),
        mode,
        settlementModeLabels(language),
        (value) {
          if (value != null) mode = value;
          refresh();
        },
      ),
      if (profile['attackBonus'] != null)
        note(
          l(
            '法术攻击加值 ${profile['attackBonus']}',
            'Spell attack bonus ${profile['attackBonus']}',
          ),
          color: arcane,
        ),
      if (castOptions != null) ...[
        if (!fixedTarget)
          settlementCheck(
            l('攻击目标是生物', 'The attack target is a creature'),
            creature,
            (value) {
              creature = value;
              slayer.clear();
              eligibleObject = false;
              packTactics = false;
              bloodFrenzy = false;
              refresh();
            },
          ),
        if (!creature && confirmedCreature == null)
          settlementCheck(
            l(
              '此物件符合本法术的攻击目标条件',
              'This object meets the spell’s targeting requirements',
            ),
            eligibleObject,
            (value) {
              eligibleObject = value;
              refresh();
            },
          ),
        if (castOptions['siege'] == true && !creature)
          note(
            l(
              '攻城特性 · 对物件造成双倍伤害。',
              'Siege Monster · Deals double damage to objects.',
            ),
          ),
        if (creature && castOptions['packTactics'] == true)
          settlementCheck(
            l(
              '集群战术 · 可行动的盟友在目标 5 尺内',
              'Pack Tactics · An eligible ally is within 5 feet of the target',
            ),
            packTactics,
            (value) {
              packTactics = value;
              refresh();
            },
          ),
        if (creature && castOptions['bloodFrenzy'] == true)
          settlementCheck(
            l(
              '嗜血狂热 · 近战目标已损失生命',
              'Blood Frenzy · The melee target has lost HP',
            ),
            bloodFrenzy,
            (value) {
              bloodFrenzy = value;
              refresh();
            },
          ),
        if (glimmer())
          note(
            l(
              '目标具有完美装甲微光。本次攻击会使用微光的攻击机会。',
              'This attack uses the opportunity from the target’s Perfected Armor glimmer.',
            ),
          ),
        if (castOptions['frightened'] == true)
          settlementCheck(
            l('恐惧来源在视线内', 'The source of fear is in sight'),
            fear,
            (value) {
              fear = value;
              refresh();
            },
          ),
        if (castOptions['invisible'] == true)
          settlementCheck(
            l(
              '本次攻击无法获得隐形优势',
              'Invisibility grants no advantage on this attack',
            ),
            ignoreInvisibility,
            (value) {
              ignoreInvisibility = value;
              refresh();
            },
          ),
        if (charmed)
          settlementCheck(
            l('目标不是魅惑我的生物', 'The target is not the creature that charmed you'),
            notCharmer,
            (value) {
              notCharmer = value;
              refresh();
            },
          ),
        if (minimum > 1)
          note(
            l(
              '秩序恍惚 · 保留原骰，低于 $minimum 按 $minimum 计算。',
              'Trance of Order · Keep the original dice. Treat results below $minimum as $minimum.',
            ),
          ),
        if (creature && slayer.options.isNotEmpty)
          if (target.isEmpty)
            note(l('填写目标后，可选择屠灭众敌。', 'Enter the target to use Foe Slayer.'))
          else
            ...slayer.fields(target, refresh),
        if (balance > 0) ...[
          if (actualMode() != 'normal' || restoreBalance)
            settlementCheck(
              l(
                '恢复平衡 · 能看见自己，消耗反应与 1 次使用（剩余 $balance）',
                'Restore Balance · You can see yourself · Spend your reaction and 1 use ($balance remaining)',
              ),
              restoreBalance,
              (value) {
                restoreBalance = value;
                refresh();
              },
            ),
          if (restoreBalance && actualMode() == 'normal')
            note(
              l(
                '当前攻击没有实际优势或劣势，请取消恢复平衡或调整攻击条件。',
                'This attack has neither advantage nor disadvantage. Clear Restore Balance or update the attack conditions.',
              ),
              color: danger,
            )
          else
            note(switch (restoreBalance ? 'normal' : actualMode()) {
              'advantage' => l(
                '本次掷 2d20，取高值。',
                'Roll 2d20 and keep the higher result.',
              ),
              'disadvantage' => l(
                '本次掷 2d20，取低值。',
                'Roll 2d20 and keep the lower result.',
              ),
              _ => l('本次掷 1d20。', 'Roll 1d20.'),
            }, color: arcane),
        ],
      ],
    ],
    selection: () {
      if (needsName() && target.isEmpty ||
          !creature && !eligibleObject ||
          charmed && !notCharmer ||
          restoreBalance && actualMode() == 'normal' ||
          !slayer.ready(target, false))
        return null;
      final foeSlayer = slayer.choice(target, false);
      return {
        'target': target,
        'mode': mode,
        if (!creature || packTactics || bloodFrenzy)
          'formTarget': {
            'creature': creature,
            'packTactics': packTactics,
            'bloodFrenzy': bloodFrenzy,
          },
        if (eligibleObject) 'eligibleObject': true,
        if (fear) 'fearSourceVisible': true,
        if (ignoreInvisibility) 'ignoreInvisibility': true,
        if (notCharmer) 'targetNotCharmer': true,
        if (restoreBalance) 'restoreBalance': {'visible': true},
        if (foeSlayer != null) 'foeSlayer': foeSlayer,
      };
    },
  );
}

bool isThunderDamage(Object? type) => type == 'thunder' || type == 'lightning';

Widget destructiveWrathToggle(
  int remaining,
  bool selected,
  ValueChanged<bool> change, {
  DesktopLanguage language = DesktopLanguage.chinese,
}) {
  final l = language.text;
  return settlementCheck(
    l(
      '毁灭狂怒 · 雷鸣／闪电骰取最大值 · 消耗 1 次引导神力（剩余 $remaining）',
      'Destructive Wrath · Maximize lightning and thunder dice · Spend 1 Channel Divinity ($remaining remaining)',
    ),
    selected,
    change,
  );
}

class _SpellPresetDraft {
  _SpellPresetDraft(this.configured, this.language)
    : enabled = {
        for (final part in configured)
          if (part['optional'] == true && part['enabled'] == true)
            '${part['id']}',
      };

  final List<Json> configured;
  final DesktopLanguage language;
  final Set<String> enabled;
  bool confirmed = false;

  Iterable<Json> get selected => configured.where(
    (part) => part['optional'] != true || enabled.contains(part['id']),
  );
  bool get needsConfirmation => selected.any(
    (part) => const [
      'condition',
      'conditionEn',
    ].any((key) => '${part[key] ?? ''}'.trim().isNotEmpty),
  );
  bool get ready => !needsConfirmation || confirmed;
  Json get selection => {
    if (enabled.isNotEmpty) 'presetParts': enabled.toList(),
    if (needsConfirmation && confirmed) 'presetConditionsConfirmed': true,
  };

  List<Widget> fields(
    VoidCallback refresh, {
    bool critical = false,
    VoidCallback? onToggle,
  }) {
    final l = language.text;
    return [
      if (configured.isNotEmpty)
        note(l('施法时保存的预设骰组', 'Preset dice from this cast'), color: brass),
      for (final part in configured)
        if (part['optional'] == true)
          settlementCheck(
            _label(part, critical),
            enabled.contains(part['id']),
            (value) {
              final id = '${part['id']}';
              if (value) {
                enabled.add(id);
              } else {
                enabled.remove(id);
              }
              confirmed = false;
              onToggle?.call();
              refresh();
            },
          )
        else
          note('${_label(part, critical)} · ${l('固定', 'Always included')}'),
      if (needsConfirmation)
        settlementCheck(
          l(
            '所选预设的触发条件和独立消耗均已核对',
            'The selected preset triggers and separate costs have been checked',
          ),
          confirmed,
          (value) {
            confirmed = value;
            refresh();
          },
        ),
    ];
  }

  String _label(Json part, bool critical) {
    final count =
        integer(part['count']) *
        (critical && part['critical'] == true && part['damageType'] != 'healing'
            ? 2
            : 1);
    final bonus = integer(part['resolvedBonus']);
    final base = count > 0
        ? '${count}d${part['die']}${bonus == 0 ? '' : ' ${signed(bonus)}'}'
        : '$bonus';
    final condition =
        '${(language.isEnglish ? part['conditionEn'] : null) ?? part['condition'] ?? ''}'
            .trim();
    return '${ruleName(part, language: language)} · $base ${damageName(part['damageType'], language)}${condition.isEmpty ? '' : ' · $condition'}';
  }
}

class _SpellAffinityDraft {
  _SpellAffinityDraft(this.source, this.language);
  final Json source;
  final DesktopLanguage language;
  String? part;
  bool resist = false;
  bool get available => source.isNotEmpty;

  List<String> presetParts(_SpellPresetDraft preset) => [
    for (final row in preset.selected)
      if (available && row['damageType'] == source['type'])
        'preset:${row['id']}',
  ];

  void clear() {
    part = null;
    resist = false;
  }

  List<Widget> fields(List<String> choices, VoidCallback refresh) {
    if (!available || choices.isEmpty) return [];
    final l = language.text;
    return [
      settlementCheck(
        l(
          '元素亲和 · ${damageNames[source['type']]} ${signed(integer(source['bonus']))}',
          'Elemental Affinity · ${damageName(source['type'], language)} ${signed(integer(source['bonus']))}',
        ),
        part != null,
        (value) {
          if (value) {
            part = choices.first;
          } else {
            clear();
          }
          refresh();
        },
      ),
      if (part != null) ...[
        if (choices.length > 1)
          selector(
            l('加值应用到', 'Apply bonus to'),
            part,
            {
              for (final (position, id) in choices.indexed)
                id: l(
                  '第 ${position + 1} 组对应伤害 · ${id.startsWith('preset:') ? '预设' : '法术'}',
                  'Matching damage group ${position + 1} · ${id.startsWith('preset:') ? 'Preset' : 'Spell'}',
                ),
            },
            (value) {
              part = value;
              refresh();
            },
          ),
        note(
          l(
            '同一次施放最多应用一次，跨命中和后续阶段共用。',
            'You can apply this once per cast across all hits and phases.',
          ),
        ),
        if (source['canResist'] == true)
          settlementCheck(
            l(
              '同时消耗 1 术法点，获得该类型抗性 1 小时',
              'Also spend 1 sorcery point to gain resistance to that damage type for 1 hour',
            ),
            resist,
            (value) {
              resist = value;
              refresh();
            },
          ),
      ],
    ];
  }

  Json selection(List<String> choices) => {
    if (part != null && choices.contains(part))
      'elementalAffinity': {
        'partId': part,
        'spellDamageNow': true,
        'resistance': resist,
      },
  };
}

Future<Json?> automaticSpellDamage(
  BuildContext context,
  Json profile, {
  int wrathUses = 0,
  List<Json> preset = const [],
  bool critical = false,
  Json affinity = const {},
  String? lockedType,
  Json ranger = const {},
  String target = '',
}) async {
  final language = context.language;
  final l = language.text;
  final favored = FavoredFoeDraft(
    jsonMap(ranger['favored']),
    language: language,
  );
  final slayer = FoeSlayerDraft(jsonMap(ranger['slayer']), language: language);
  final types = jsonList(profile['damageChoices']).map((id) => '$id').toList();
  String? type = types.isNotEmpty
      ? lockedType ?? (types.length == 1 ? types.single : null)
      : null;
  final trigger = profile['trigger'];
  final parts = records(profile['parts']);
  final canMaximize =
      wrathUses > 0 &&
      (types.any(isThunderDamage) ||
          parts.any(
            (part) =>
                isThunderDamage(part['type']) && integer(part['count']) > 0,
          ) ||
          preset.any(
            (part) =>
                isThunderDamage(part['damageType']) &&
                integer(part['count']) > 0,
          ));
  final presetDraft = _SpellPresetDraft(preset, language);
  final affinityDraft = _SpellAffinityDraft(affinity, language);
  List<String> affinityParts() => [
    for (final part in parts)
      if (affinityDraft.available && (type ?? part['type']) == affinity['type'])
        '${part['id']}',
    ...affinityDraft.presetParts(presetDraft),
  ];
  bool eligible() =>
      canMaximize &&
      (parts.any(
            (part) =>
                isThunderDamage(type ?? part['type']) &&
                integer(part['count']) > 0,
          ) ||
          presetDraft.selected.any(
            (part) =>
                isThunderDamage(part['damageType']) &&
                integer(part['count']) > 0,
          ));
  if (types.length <= 1 &&
      trigger == null &&
      !canMaximize &&
      preset.isEmpty &&
      affinityParts().isEmpty &&
      ranger['favored'] == null &&
      ranger['slayer'] == null)
    return {if (type != null) 'damageType': type};
  var confirmed = false, maximize = false;
  return settlementDialog(
    context,
    title: l('法术伤害', 'Spell damage'),
    submit: l('掷伤害', 'Roll damage'),
    fields: (refresh) => [
      if (types.isNotEmpty)
        if (lockedType != null)
          note(
            l(
              '沿用首次选择 · ${damageNames[lockedType] ?? lockedType}',
              'Keeps the first selection · ${damageName(lockedType, language)}',
            ),
            color: brass,
          )
        else
          selector(
            l('伤害类型', 'Damage type'),
            type,
            {for (final id in types) id: damageName(id, language)},
            (value) {
              type = value;
              affinityDraft.clear();
              if (!eligible()) maximize = false;
              refresh();
            },
          ),
      if (trigger != null) ...[
        note(ruleName(jsonMap(trigger))),
        settlementCheck(
          l(
            '本次伤害已按规则触发',
            'This damage was triggered according to the spell’s rules',
          ),
          confirmed,
          (value) {
            confirmed = value;
            refresh();
          },
        ),
      ],
      ...presetDraft.fields(
        refresh,
        critical: critical,
        onToggle: () {
          affinityDraft.clear();
          if (!eligible()) maximize = false;
        },
      ),
      ...affinityDraft.fields(affinityParts(), refresh),
      ...favored.fields(() {
        if (slayer.source == 'mark' &&
            !slayer.canMark(target, favored.marking)) {
          slayer.clear();
        }
        refresh();
      }),
      ...slayer.fields(
        target,
        refresh,
        marking: favored.marking,
        bonusKind: l('伤害', 'damage'),
      ),
      if (eligible())
        destructiveWrathToggle(wrathUses, maximize, (value) {
          maximize = value;
          refresh();
        }, language: language),
    ],
    selection: () {
      if ((types.isNotEmpty && type == null) ||
          (trigger != null && !confirmed) ||
          !presetDraft.ready ||
          !favored.ready ||
          !slayer.ready(target, favored.marking)) {
        return null;
      }
      final foeSlayer = slayer.choice(target, favored.marking);
      final favoredFoe = favored.choice;
      return {
        if (type != null) 'damageType': type,
        if (trigger != null) 'triggerConfirmed': true,
        if (maximize && eligible()) 'destructiveWrath': true,
        if (favoredFoe != null) 'favoredFoe': favoredFoe,
        if (foeSlayer != null) 'foeSlayer': foeSlayer,
        ...presetDraft.selection,
        ...affinityDraft.selection(affinityParts()),
      };
    },
  );
}

String stageFormula(
  Json part,
  int units,
  int factor,
  String? selectedType, {
  DesktopLanguage language = DesktopLanguage.chinese,
}) {
  final dice =
      (integer(part['count']) + integer(part['countPerUnit']) * units) * factor;
  final sides = integer(part['sides']);
  final modifier =
      integer(part['bonus']) + integer(part['bonusPerUnit']) * units;
  final repeat = integer(part['repeat'], 1),
      divisor = integer(part['divisor'], 1);
  final base = dice == 0
      ? '$modifier'
      : '${dice}d$sides${modifier == 0
            ? ''
            : modifier > 0
            ? ' + $modifier'
            : ' − ${-modifier}'}';
  final type = part['type'] is String ? '${part['type']}' : selectedType;
  return '${repeat > 1
      ? '$repeat × ($base)'
      : divisor > 1
      ? '($base) ÷ $divisor'
      : base}${type == null ? '' : ' ${damageName(type, language)}'}';
}

Future<Json?> spellDamageStage(
  BuildContext context,
  Json cast,
  Json stage,
  Iterable<String> available, {
  required bool hasRecordedTargets,
}) {
  final language = context.language;
  final l = language.text;
  final targets = available.toSet();
  final locked = stage['lockedType'] as String?;
  final parts = records(stage['parts']);
  final types = {
    for (final part in parts)
      if (part['type'] case final List choices) ...choices.whereType<String>(),
  };
  final requiresTarget =
      stage['chaos'] == true || jsonMap(stage['limit'])['perTarget'] == true;
  final named = targets.where((name) => name.isNotEmpty);
  final glyphTarget = cast['glyphAttackTarget'] as String?;
  final fixedTarget =
      glyphTarget != null ||
      stage['self'] == true ||
      cast['twinTargets'] is List;
  final selectable = fixedTarget || hasRecordedTargets;
  String? target =
      glyphTarget ??
      named.firstOrNull ??
      (targets.contains('') && !requiresTarget ? '' : null);
  String? type = locked ?? (types.length == 1 ? types.first : null);
  final units = jsonMap(stage['units']);
  final min = integer(units['min']), max = integer(units['max']);
  var count = '$min', critical = false, self = false, confirmed = false;
  final label =
      pairedRuleText(stage['label'], language) ?? l('伤害阶段', 'Damage phase');
  final action = stage['result'] == 'temporary-hp'
      ? l('掷临时生命值', 'Roll temporary HP')
      : l('结算本阶段', 'Resolve phase');
  final presetDraft = _SpellPresetDraft(
    cast['spellId'] != 'wish' || stage['onlyPreset'] == true
        ? records(jsonMap(cast['preset'])['parts'])
        : const [],
    language,
  );
  final affinityTypes = jsonMap(stage['affinityParts']);
  final affinityDraft = _SpellAffinityDraft(
    affinityTypes.isEmpty ? const {} : jsonMap(cast['affinity']),
    language,
  );
  List<String> affinityParts() => [
    ...jsonList(affinityTypes[type ?? '']).whereType<String>(),
    ...affinityDraft.presetParts(presetDraft),
  ];
  var maximize = false;
  final wrathUses = integer(cast['destructiveWrathUses']);
  bool eligible() =>
      wrathUses > 0 &&
      stage['result'] == null &&
      ((stage['onlyPreset'] != true &&
              parts.any(
                (part) =>
                    isThunderDamage(
                      part['type'] is List ? type : part['type'],
                    ) &&
                    integer(part['count']) +
                            integer(part['countPerUnit']) *
                                (int.tryParse(count) ?? 0) >
                        0,
              )) ||
          presetDraft.selected.any(
            (part) =>
                isThunderDamage(part['damageType']) &&
                integer(part['count']) > 0,
          ));
  return settlementDialog(
    context,
    title: label,
    submit: action,
    fields: (refresh) => [
      if (!fixedTarget)
        if (selectable)
          selector(
            l('阶段目标', 'Phase target'),
            target,
            {
              for (final name in targets)
                if (name.isNotEmpty || !requiresTarget)
                  name: name.isEmpty
                      ? l('多个目标共用伤害骰', 'Targets share one damage roll')
                      : name,
            },
            (value) {
              target = value;
              confirmed = false;
              refresh();
            },
          )
        else
          settlementInput(
            requiresTarget
                ? l('阶段目标', 'Phase target')
                : l('阶段目标（可留空）', 'Phase target (optional)'),
            (value) {
              target = value.trim();
              confirmed = false;
              refresh();
            },
            initial: target ?? '',
          ),
      if (fixedTarget && target?.isNotEmpty == true)
        note(l('目标 · $target', 'Target · $target')),
      if (types.isNotEmpty)
        if (locked != null)
          note(
            l(
              '沿用首次选择 · ${damageNames[locked] ?? locked}',
              'Keeps the first selection · ${damageName(locked, language)}',
            ),
            color: brass,
          )
        else
          selector(
            l('原始伤害类型', 'Original damage type'),
            type,
            {for (final id in types) id: damageName(id, language)},
            (value) {
              type = value;
              affinityDraft.clear();
              if (!eligible()) maximize = false;
              confirmed = false;
              refresh();
            },
          ),
      if (units.isNotEmpty)
        settlementInput(
          l(
            '${jsonList(units['label']).firstOrNull ?? '触发数量'}（$min–$max）',
            '${pairedRuleText(units['label'], language) ?? 'Trigger quantity'} ($min–$max)',
          ),
          (value) {
            count = value;
            if (!eligible()) maximize = false;
            confirmed = false;
            refresh();
          },
          initial: count,
          numeric: true,
          limit: 5,
        ),
      if (stage['critical'] != null)
        settlementCheck(
          l('本阶段的法术攻击重击', 'The spell attack for this phase was a critical hit'),
          critical,
          (value) {
            critical = value;
            refresh();
          },
        ),
      if (stage['onlyPreset'] != true)
        note(
          parts
              .map(
                (part) => stageFormula(
                  part,
                  int.tryParse(count) ?? min,
                  critical ? integer(stage['critical'], 1) : 1,
                  type,
                  language: language,
                ),
              )
              .join(' + '),
          color: arcane,
        ),
      if (pairedRuleText(stage['note'], language) case final String hint)
        note(hint),
      if (stage['result'] == 'temporary-hp')
        settlementCheck(
          l('本次亡灵目标是本人', 'You are the undead target for this phase'),
          self,
          (value) {
            self = value;
            refresh();
          },
        ),
      ...presetDraft.fields(
        refresh,
        critical: critical,
        onToggle: () {
          affinityDraft.clear();
          if (!eligible()) maximize = false;
        },
      ),
      ...affinityDraft.fields(affinityParts(), refresh),
      if (eligible())
        destructiveWrathToggle(wrathUses, maximize, (value) {
          maximize = value;
          refresh();
        }, language: language),
      settlementCheck(l('本阶段已实际触发', 'This phase has triggered'), confirmed, (
        value,
      ) {
        confirmed = value;
        refresh();
      }),
    ],
    selection: () {
      final quantity = int.tryParse(count);
      if (!confirmed ||
          (requiresTarget && !fixedTarget && target?.isNotEmpty != true) ||
          (selectable && target == null && !fixedTarget) ||
          (types.isNotEmpty && type == null) ||
          quantity == null ||
          quantity < min ||
          quantity > max ||
          (stage['onlyPreset'] == true && presetDraft.selected.isEmpty) ||
          !presetDraft.ready)
        return null;
      return {
        'stageId': stage['id'],
        'target': target ?? '',
        'damageTriggered': true,
        'critical': critical,
        if (maximize && eligible()) 'destruction': true,
        if (type != null) 'damageType': type,
        if (units.isNotEmpty) 'units': quantity,
        if (self) 'temporaryHpSelf': true,
        ...presetDraft.selection,
        ...affinityDraft.selection(affinityParts()),
      };
    },
  );
}

Future<Json?> spellDamageAmounts(
  BuildContext context, {
  required bool afterSave,
  bool maximized = false,
  List<Json> preset = const [],
  String? convertedFrom,
  Json affinity = const {},
}) {
  final language = context.language;
  final l = language.text;
  var phase = '', confirmed = false;
  final groups = <({String? type, String amount})>[(type: null, amount: '')];
  final types =
      {for (final id in damageNames.keys) id: damageName(id, language)}
        ..remove('healing')
        ..remove(convertedFrom);
  final presetDraft = _SpellPresetDraft(preset, language);
  final affinityDraft = _SpellAffinityDraft(affinity, language);
  List<String> affinityParts() => [
    for (final (index, row) in groups.indexed)
      if (affinityDraft.available && row.type == affinity['type'])
        'manual:$index',
    ...affinityDraft.presetParts(presetDraft),
  ];
  return settlementDialog(
    context,
    title: afterSave
        ? l('登记目标受到的伤害', 'Record damage to target')
        : l('登记桌上伤害', 'Record tabletop damage'),
    submit: l('保存伤害', 'Save damage'),
    fields: (refresh) => [
      if (!afterSave)
        settlementInput(l('实际触发的效果', 'Effect that triggered'), (value) {
          phase = value.trim();
          refresh();
        }, limit: 200),
      if (afterSave)
        note(
          l(
            '按伤害类型录入豁免及减免后的实际伤害。',
            'Enter the actual damage by type after the saving throw and any reductions.',
          ),
        ),
      for (final (index, row) in groups.indexed)
        Row(
          children: [
            Expanded(
              child: selector(
                l('伤害类型 ${index + 1}', 'Damage type ${index + 1}'),
                row.type,
                types,
                (value) {
                  groups[index] = (type: value, amount: row.amount);
                  affinityDraft.clear();
                  refresh();
                },
              ),
            ),
            const SizedBox(width: 9),
            Expanded(
              child: settlementInput(
                l('实际伤害', 'Actual damage'),
                (value) {
                  groups[index] = (type: row.type, amount: value);
                  refresh();
                },
                initial: row.amount,
                numeric: true,
                limit: 6,
              ),
            ),
            if (groups.length > 1)
              IconButton(
                tooltip: l('移除这项伤害', 'Remove this damage type'),
                onPressed: () {
                  groups.removeAt(index);
                  affinityDraft.clear();
                  refresh();
                },
                icon: const Icon(Icons.close),
              ),
          ],
        ),
      if (groups.length < 12)
        Align(
          alignment: Alignment.centerLeft,
          child: actionButton(l('添加伤害类型', 'Add damage type'), () {
            groups.add((type: null, amount: ''));
            refresh();
          }),
        ),
      ...presetDraft.fields(refresh, onToggle: affinityDraft.clear),
      if (!afterSave) ...affinityDraft.fields(affinityParts(), refresh),
      settlementCheck(
        afterSave
            ? l('这些伤害已经按本次豁免结算', 'This damage reflects the saving throw result')
            : maximized
            ? l(
                '已触发，并按狂野魔法取最大伤害',
                'The effect triggered and deals maximum damage from Wild Magic',
              )
            : l('这次伤害已经实际触发', 'This damage was triggered'),
        confirmed,
        (value) {
          confirmed = value;
          refresh();
        },
      ),
    ],
    selection: () {
      final amounts = groups.map((row) => int.tryParse(row.amount)).toList();
      if (!confirmed ||
          (!afterSave && phase.isEmpty) ||
          !presetDraft.ready ||
          groups.any((row) => row.type == null) ||
          groups.map((row) => row.type).toSet().length != groups.length ||
          amounts.any((amount) => amount == null || amount > 100000))
        return null;
      return {
        if (afterSave) ...{
          'mode': 'final',
          'damageUsesThisSave': true,
        } else ...{
          'effect': phase,
          'damageTriggered': true,
          ...presetDraft.selection,
          ...affinityDraft.selection(affinityParts()),
          if (maximized) 'surgeMaximumConfirmed': true,
        },
        'groups': [
          for (final (index, row) in groups.indexed)
            {'type': row.type, 'amount': amounts[index]},
        ],
      };
    },
  );
}

class MissileSettlement extends StatefulWidget {
  const MissileSettlement({
    super.key,
    required this.cast,
    required this.count,
    required this.command,
    required this.busy,
  });
  final Json cast;
  final int count;
  final SettleSpell command;
  final bool busy;

  @override
  State<MissileSettlement> createState() => _MissileSettlementState();
}

class _MissileSettlementState extends State<MissileSettlement> {
  late final targets = [(id: 0, name: '', darts: widget.count)];
  var nextId = 1, eligible = false;
  String l(String zh, String en) => context.l(zh, en);

  @override
  Widget build(BuildContext context) {
    final receipt = jsonMap(jsonMap(widget.cast['rolls'])['surgeMissiles']);
    final assigned = targets.fold(0, (total, target) => total + target.darts);
    final names = targets.map((target) => target.name.toLowerCase()).toSet();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        PanelTitle(
          Icons.auto_awesome,
          l('魔法飞弹', 'Magic Missile'),
          color: arcane,
        ),
        if (receipt.isEmpty) ...[
          note(
            l(
              '分配全部 ${widget.count} 枚飞弹。所有飞弹共用同一组 1d4 + 1。',
              'Allocate all ${widget.count} darts. All darts share one 1d4 + 1 roll.',
            ),
          ),
          for (final (index, target) in targets.indexed)
            Padding(
              key: ValueKey(target.id),
              padding: const EdgeInsets.only(top: 7),
              child: Row(
                children: [
                  Expanded(
                    child: settlementInput(
                      l('目标 ${index + 1}', 'Target ${index + 1}'),
                      (value) => setState(() {
                        targets[index] = (
                          id: target.id,
                          name: value.trim(),
                          darts: target.darts,
                        );
                      }),
                      initial: target.name,
                    ),
                  ),
                  IconButton(
                    tooltip: l('少分一枚', 'Remove one dart'),
                    onPressed: widget.busy || target.darts <= 1
                        ? null
                        : () => setState(() {
                            targets[index] = (
                              id: target.id,
                              name: target.name,
                              darts: target.darts - 1,
                            );
                          }),
                    icon: const Icon(Icons.remove),
                  ),
                  SizedBox(
                    width: 41,
                    child: Text(
                      l('${target.darts} 枚', '${target.darts} darts'),
                      textAlign: TextAlign.center,
                    ),
                  ),
                  IconButton(
                    tooltip: l('多分一枚', 'Add one dart'),
                    onPressed: widget.busy || assigned >= widget.count
                        ? null
                        : () => setState(() {
                            targets[index] = (
                              id: target.id,
                              name: target.name,
                              darts: target.darts + 1,
                            );
                          }),
                    icon: const Icon(Icons.add),
                  ),
                  IconButton(
                    tooltip: l('移除目标', 'Remove target'),
                    onPressed: widget.busy || targets.length == 1
                        ? null
                        : () => setState(() => targets.removeAt(index)),
                    icon: const Icon(Icons.close),
                  ),
                ],
              ),
            ),
          Wrap(
            spacing: 8,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              Tag(
                l(
                  '已分配 $assigned / ${widget.count}',
                  'Allocated $assigned / ${widget.count}',
                ),
                color: assigned == widget.count ? success : brass,
              ),
              actionButton(
                l('添加飞弹目标', 'Add missile target'),
                widget.busy || assigned >= widget.count
                    ? null
                    : () => setState(
                        () => targets.add((id: nextId++, name: '', darts: 1)),
                      ),
              ),
            ],
          ),
          settlementCheck(
            l('所有目标均可见且在范围内', 'All targets are visible and within range'),
            eligible,
            (value) => setState(() => eligible = value),
          ),
          actionButton(
            l('掷飞弹伤害', 'Roll missile damage'),
            widget.busy ||
                    !eligible ||
                    assigned != widget.count ||
                    names.contains('') ||
                    names.length != targets.length
                ? null
                : () => widget.command('surge-missile-roll', {
                    'castId': widget.cast['id'],
                    'targetsVisibleInRange': true,
                    'targets': [
                      for (final target in targets)
                        {'name': target.name, 'darts': target.darts},
                    ],
                  }),
            primary: true,
          ),
        ] else ...[
          note(
            l(
              '${receipt['maximized'] == true ? '最大值' : 'd4 ${receipt['roll']}'} · 每枚 ${receipt['perDart']} 力场伤害',
              '${receipt['maximized'] == true ? 'Maximum' : 'd4 ${receipt['roll']}'} · ${receipt['perDart']} force damage per dart',
            ),
            color: arcane,
          ),
          if (widget.cast['canBombardMissile'] == true)
            actionButton(
              l('法术轰击 · 追加 1d4', 'Spell Bombardment · Add 1d4'),
              widget.busy
                  ? null
                  : () => widget.command('surge-missile-bombardment', {
                      'castId': widget.cast['id'],
                      'damageId': receipt['id'],
                      'expectedDamageRevision': receipt['revision'],
                    }),
            ),
          for (final (index, target) in records(receipt['targets']).indexed)
            ListTile(
              contentPadding: EdgeInsets.zero,
              title: Text(
                l(
                  '${target['name']} · ${target['darts']} 枚飞弹',
                  '${target['name']} · ${target['darts']} darts',
                ),
              ),
              subtitle: Text(
                target['applied'] == true
                    ? l(
                        '已登记 ${target['finalDamage']} 力场伤害',
                        'Recorded ${target['finalDamage']} force damage',
                      )
                    : l(
                        '减免前 ${target['base']} 力场伤害',
                        '${target['base']} force damage before reductions',
                      ),
              ),
              trailing: target['applied'] == true
                  ? const V4Icon(Icons.check, color: success)
                  : actionButton(
                      l('结算目标伤害', 'Resolve target damage'),
                      widget.busy ? null : () => _apply(receipt, target, index),
                    ),
            ),
        ],
      ],
    );
  }

  Future<void> _apply(Json result, Json target, int index) async {
    var amount = '${target['base']}', confirmed = false;
    final choice = await settlementDialog(
      context,
      title: l(
        '${target['name']} · 飞弹伤害',
        '${target['name']} · Missile damage',
      ),
      submit: l('应用伤害', 'Apply damage'),
      fields: (refresh) => [
        note(
          l(
            '减免前 ${target['base']} 力场伤害。护盾术使目标免受魔法飞弹伤害。',
            '${target['base']} force damage before reductions. Shield prevents Magic Missile damage.',
          ),
        ),
        settlementInput(
          l('减免后实际伤害', 'Actual damage after reductions'),
          (value) {
            amount = value;
            refresh();
          },
          initial: amount,
          numeric: true,
          limit: 6,
        ),
        settlementCheck(
          l(
            '已按目标的护盾、免疫及减免处理',
            'The result accounts for Shield, immunity and damage reductions',
          ),
          confirmed,
          (value) {
            confirmed = value;
            refresh();
          },
        ),
      ],
      selection: () {
        final damage = int.tryParse(amount);
        return confirmed && damage != null && damage <= 100000
            ? {'finalDamage': damage, 'targetRulesConfirmed': true}
            : null;
      },
    );
    if (!mounted || choice == null) return;
    await widget.command('surge-missile-applied', {
      ...choice,
      'castId': widget.cast['id'],
      'damageId': result['id'],
      'expectedDamageRevision': result['revision'],
      'index': index,
    });
  }
}

Future<Json?> healingTargets(BuildContext context, Json healing) {
  final l = context.l;
  final count = integer(healing['maxTargets'], 1);
  final names = records(
    healing['targets'],
  ).map((row) => '${row['name']}').toList();
  if (names.isEmpty) names.add('');
  var share = healing['sharedDice'] == true, eligible = false;
  return settlementDialog(
    context,
    title: l('治疗目标', 'Healing targets'),
    submit: l('确认目标', 'Confirm targets'),
    fields: (refresh) => [
      note(l('最多选择 $count 个治疗目标。', 'Choose up to $count healing targets.')),
      for (final (index, name) in names.indexed)
        settlementInput(l('治疗目标 ${index + 1}', 'Healing target ${index + 1}'), (
          value,
        ) {
          names[index] = value.trim();
          refresh();
        }, initial: name),
      if (names.length < count)
        Align(
          alignment: Alignment.centerLeft,
          child: actionButton(l('添加治疗目标', 'Add healing target'), () {
            names.add('');
            refresh();
          }),
        ),
      settlementCheck(
        l('多个目标共用同一组治疗骰', 'Targets share the same healing roll'),
        share,
        (value) {
          share = value;
          refresh();
        },
      ),
      settlementCheck(
        l(
          '所有目标均符合法术的治疗条件',
          'All targets meet the spell’s healing requirements',
        ),
        eligible,
        (value) {
          eligible = value;
          refresh();
        },
      ),
    ],
    selection: () =>
        eligible &&
            !names.contains('') &&
            names.map((name) => name.toLowerCase()).toSet().length ==
                names.length
        ? {
            'targets': List<String>.of(names),
            'sharedDice': share,
            'eligibleTargets': true,
          }
        : null,
  );
}

Future<Json?> healingRollTarget(BuildContext context, Json row) {
  final l = context.l;
  var name = '${row['name'] ?? ''}', eligible = false;
  return settlementDialog(
    context,
    title: l('投掷治疗', 'Roll healing'),
    submit: l('掷治疗骰', 'Roll healing dice'),
    fields: (refresh) => [
      settlementInput(l('治疗目标', 'Healing target'), (value) {
        name = value.trim();
        refresh();
      }, initial: name),
      settlementCheck(
        l('该目标符合法术的治疗条件', 'This target meets the spell’s healing requirements'),
        eligible,
        (value) {
          eligible = value;
          refresh();
        },
      ),
    ],
    selection: () => eligible && name.isNotEmpty
        ? {'target': name, 'eligibleTarget': true}
        : null,
  );
}

Future<Json?> spellSaveDamageAmounts(
  BuildContext context,
  Json save,
  Json roll,
) {
  final language = context.language;
  final l = language.text;
  final totals = <String, int>{};
  for (final part in records(roll['parts'])) {
    final key = '${part['type']}';
    totals[key] = (totals[key] ?? 0) + integer(part['total']);
  }
  final traits = <String, Set<String>>{};
  final rule = jsonMap(save['damageRule'])['success'];
  final passed = save['result'] == 'passed';
  int preview(String type, int base) {
    final set = traits[type] ?? {};
    if (set.contains('immune') || (passed && rule == 'none')) return 0;
    var amount = passed && rule == 'half' ? base ~/ 2 : base;
    if (set.contains('resistant')) amount ~/= 2;
    if (set.contains('vulnerable')) amount *= 2;
    return amount;
  }

  return settlementDialog(
    context,
    title: l('目标受伤结算', 'Resolve target damage'),
    submit: l('登记结算结果', 'Record result'),
    fields: (refresh) => [
      note(
        passed
            ? (rule == 'half'
                  ? l('豁免成功，伤害减半。', 'The save succeeded. Take half damage.')
                  : l('豁免成功，免受伤害。', 'The save succeeded. Take no damage.'))
            : l(
                '豁免失败，承受完整伤害，再处理目标减免。',
                'The save failed. Take full damage before applying the target’s reductions.',
              ),
      ),
      for (final row in totals.entries) ...[
        note(
          '${damageName(row.key, language)} · ${row.value} → ${preview(row.key, row.value)}',
          color: danger,
        ),
        Wrap(
          spacing: 8,
          children: [
            for (final trait in {
              'resistant': l('抗性', 'Resistant'),
              'vulnerable': l('易伤', 'Vulnerable'),
              'immune': l('免疫', 'Immune'),
            }.entries)
              FilterChip(
                label: Text(trait.value),
                selected: traits[row.key]?.contains(trait.key) == true,
                onSelected: (selected) {
                  final set = traits.putIfAbsent(row.key, () => <String>{});
                  if (selected) {
                    set.add(trait.key);
                  } else {
                    set.remove(trait.key);
                  }
                  refresh();
                },
              ),
          ],
        ),
      ],
    ],
    selection: () => {
      'mode': 'base',
      'damageUsesThisSave': true,
      'sourceRoll': {'id': roll['id'], 'revision': roll['revision']},
      'groups': [
        for (final row in totals.entries)
          {
            'type': row.key,
            'amount': row.value,
            for (final trait in traits[row.key] ?? <String>{}) trait: true,
          },
      ],
    },
  );
}

Future<Json?> twinEffect(BuildContext context, Json target) {
  final l = context.l;
  var outcome = '';
  return settlementDialog(
    context,
    title: l('${target['name']} · 孪生法术', '${target['name']} · Twinned Spell'),
    submit: l('登记效果', 'Record effect'),
    fields: (refresh) => [
      settlementInput(l('目标实际受到的法术效果', 'Spell effect on target'), (value) {
        outcome = value.trim();
        refresh();
      }, limit: 500),
    ],
    selection: () =>
        outcome.isNotEmpty ? {'note': outcome, 'appliedOnTarget': true} : null,
  );
}
