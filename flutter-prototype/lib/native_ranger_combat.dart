import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_ranger_widgets.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

class NativeRangerCombat extends StatelessWidget {
  const NativeRangerCombat({
    super.key,
    required this.ability,
    required this.view,
    required this.command,
    required this.busy,
  });
  static const supported = {'favored-enemy', 'favored-foe', 'foe-slayer'};
  final String ability;
  final Json view;
  final SettleSpell command;
  final bool busy;

  @override
  Widget build(BuildContext context) {
    final language = context.language, l = language.text;
    final combat = jsonMap(view['classActions']);
    final ranger = jsonMap(combat['ranger']);
    final marked = jsonMap(ranger['marked']);
    final enemies = records(ranger['enemies']);
    final types = {
      for (final row in jsonMap(ranger['types']).entries)
        row.key: pairedRuleText(row.value, language) ?? row.key,
    };
    final uses = jsonMap(ranger['uses']);
    final used = jsonList(combat['usedThisTurn']).contains('foe-slayer');
    return switch (ability) {
      'favored-enemy' => Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          note(
            l(
              '追踪宿敌的感知（求生）检定，以及回想宿敌信息的智力检定具有优势。',
              'Wisdom (Survival) checks to track favored enemies and Intelligence checks to recall information about them have advantage.',
            ),
          ),
          for (final level in jsonList(ranger['enemyLevels']))
            _enemy(
              context,
              enemies.where((row) => row['level'] == level).firstOrNull,
              types,
              integer(level),
              enemies.where((row) => row['level'] != level),
            ),
        ],
      ),
      'favored-foe' => Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          note(
            l(
              '武器、法术或形态攻击命中生物后，可以在伤害结算中标记宿怨。',
              'After a weapon, spell or natural attack hits a creature, choose Favored Foe when resolving damage.',
            ),
          ),
          Tag(
            l(
              '剩余 ${uses['remaining'] ?? 0}/${uses['total'] ?? 0} · 1d${ranger['die']} · 长休恢复',
              '${uses['remaining'] ?? 0}/${uses['total'] ?? 0} uses · 1d${ranger['die']} · Long rest recovery',
            ),
            color: brass,
          ),
          if (marked.isNotEmpty)
            Tag(
              '${marked['target']} · ${marked['state'] == 'active' ? l('专注剩余 ${marked['remainingSeconds']} 秒', '${marked['remainingSeconds']} seconds of concentration remaining') : l('已结束', 'Ended')}',
              color: marked['state'] == 'active' ? arcane : muted,
            ),
          if (marked['state'] == 'active')
            actionButton(
              l('结束宿怨与专注', 'End Favored Foe concentration'),
              busy
                  ? null
                  : () => command('end-favored-foe', {'markId': marked['id']}),
            ),
        ],
      ),
      _ => Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          note(
            l(
              '在自己的回合可以把感知调整值加入武器或法术的攻击或伤害。在掷骰前选择，或在应用结果前追加。命中与伤害共用一次。',
              'On your turn, add your Wisdom modifier to a weapon or spell attack or its damage. Choose before rolling or before applying the result. Attack and damage share one use.',
            ),
          ),
          Tag(
            '${l('感知调整值', 'Wisdom modifier')} ${signed(integer(ranger['wisdom']))} · '
            '${used ? l('本回合已使用', 'Used this turn') : l('本回合未使用', 'Not used this turn')}',
          ),
          for (final window in records(ranger['slayer']))
            NativeFoeSlayerWindow(
              key: ValueKey(window['rollId']),
              window: window,
              command: command,
              busy: busy,
            ),
        ],
      ),
    };
  }

  Widget _enemy(
    BuildContext context,
    Json? saved,
    Map<String, String> types,
    int level,
    Iterable<Json> others,
  ) {
    final l = context.l;
    final choice = jsonMap(saved?['choice']);
    final label = choice['kind'] == 'humanoids'
        ? jsonList(choice['races']).join(l('、', ', '))
        : types[choice['type']];
    return ListTile(
      contentPadding: EdgeInsets.zero,
      title: Text(l('$level 级宿敌', 'Level $level favored enemy')),
      subtitle: label == null
          ? Text(l('待选择', 'Choose an enemy'))
          : Text(
              '$label${saved?['language'] == '' ? '' : ' · ${saved?['language']}'}',
            ),
      trailing: actionButton(
        saved == null ? l('选择宿敌', 'Choose enemy') : l('编辑宿敌', 'Edit enemy'),
        busy ? null : () => _chooseEnemy(context, saved, types, level, others),
      ),
    );
  }

  Future<void> _chooseEnemy(
    BuildContext context,
    Json? saved,
    Map<String, String> types,
    int level,
    Iterable<Json> others,
  ) async {
    final l = context.l;
    final otherChoices = others.map((row) => jsonMap(row['choice']));
    final available = {
      for (final row in types.entries)
        if (row.key != 'humanoid' &&
            !otherChoices.any((choice) => choice['type'] == row.key))
          row.key: row.value,
      'humanoid': l('两个人形种族', 'Two humanoid races'),
    };
    String normalize(String value) =>
        value.trim().replaceAll(RegExp(r'\s+'), ' ').toLowerCase();
    final otherRaces = {
      for (final other in otherChoices)
        for (final race in jsonList(other['races']).whereType<String>())
          normalize(race),
    };
    final choice = jsonMap(saved?['choice']);
    final races = jsonList(choice['races']);
    var type = choice['kind'] == 'humanoids'
        ? 'humanoid'
        : '${choice['type'] ?? available.keys.first}';
    var first = '${races.firstOrNull ?? ''}',
        second = '${races.elementAtOrNull(1) ?? ''}',
        language = '${saved?['language'] ?? ''}';
    var speaks = saved?['speaks'] == true, confirmed = false;
    bool duplicateRace() =>
        normalize(first).isNotEmpty && normalize(first) == normalize(second) ||
        otherRaces.contains(normalize(first)) ||
        otherRaces.contains(normalize(second));
    final payload = await settlementDialog(
      context,
      title: l('$level 级宿敌', 'Level $level favored enemy'),
      submit: l('保存宿敌', 'Save favored enemy'),
      fields: (refresh) => [
        selector(l('宿敌类型', 'Favored enemy type'), type, available, (value) {
          type = value ?? available.keys.first;
          confirmed = false;
          refresh();
        }),
        if (type == 'humanoid') ...[
          settlementInput(
            l('第一种人形种族', 'Humanoid race 1'),
            (value) {
              first = value.trim();
              confirmed = false;
              refresh();
            },
            initial: first,
            limit: 60,
          ),
          settlementInput(
            l('第二种人形种族', 'Humanoid race 2'),
            (value) {
              second = value.trim();
              confirmed = false;
              refresh();
            },
            initial: second,
            limit: 60,
          ),
        ],
        settlementCheck(
          l('这些宿敌会使用语言', 'These enemies speak a language'),
          speaks,
          (value) {
            speaks = value;
            confirmed = false;
            refresh();
          },
        ),
        if (speaks) ...[
          settlementInput(
            l('习得的宿敌语言', 'Learned enemy language'),
            (value) {
              language = value.trim();
              confirmed = false;
              refresh();
            },
            initial: language,
            limit: 80,
          ),
          settlementCheck(
            l('这门语言由所选的宿敌使用', 'The chosen enemies speak this language'),
            confirmed,
            (value) {
              confirmed = value;
              refresh();
            },
          ),
        ],
        if (type == 'humanoid' && duplicateRace())
          note(
            l(
              '请选择尚未选过的两种不同人形种族。',
              'Choose two distinct humanoid races you have not already selected.',
            ),
            color: danger,
          ),
      ],
      selection: () =>
          available.containsKey(type) &&
              (type != 'humanoid' ||
                  first.isNotEmpty && second.isNotEmpty && !duplicateRace()) &&
              (!speaks || (language.isNotEmpty && confirmed))
          ? {
              'level': level,
              'choice': type == 'humanoid'
                  ? {
                      'kind': 'humanoids',
                      'races': [first, second],
                    }
                  : {'kind': 'type', 'type': type},
              'speaks': speaks,
              'language': speaks ? language : '',
              'languageSpokenByEnemy': confirmed,
            }
          : null,
    );
    if (payload != null && context.mounted)
      await command('configure-favored-enemy', payload);
  }
}
