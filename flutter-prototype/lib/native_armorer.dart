import 'package:flutter/material.dart';

import 'character.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

class NativeArmorer extends StatelessWidget {
  const NativeArmorer({
    super.key,
    required this.ability,
    required this.character,
    required this.view,
    required this.command,
    required this.busy,
  });
  static const supported = {'arcane-armor', 'armor-model', 'defensive-field'};
  final String ability;
  final Json character, view;
  final SettleSpell command;
  final bool busy;

  @override
  Widget build(BuildContext context) {
    final actions = jsonMap(view['classActions']);
    final data = jsonMap(actions['armorer']);
    final armor = jsonMap(data['armor']);
    final state = jsonMap(data['state']);
    final usable =
        !busy && actions['ownTurn'] == true && actions['cannotAct'] != true;
    final bonus = usable && actions['bonusUsed'] != true;
    final worn = data['worn'] == true;
    final id = armor['id'];
    final model = armor['model'];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (armor.isNotEmpty)
          Tag(
            '${ruleName(armor)} · ${worn ? '已穿着' : '已脱下'}${model == null
                ? ''
                : model == 'guardian'
                ? ' · 守护者'
                : ' · 渗透者'}',
            color: arcane,
          ),
        if (ability == 'arcane-armor') ...[
          note('以动作将正穿着的单件护甲转化为奥术护甲。'),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              actionButton(
                '转化奥术护甲',
                usable ? () => _configure(context, data, state, armor) : null,
                primary: true,
              ),
              if (armor.isNotEmpty) ...[
                actionButton(
                  worn ? '脱下奥术护甲' : '穿上奥术护甲',
                  usable
                      ? () => _confirm(
                          context,
                          '穿脱奥术护甲',
                          '确认自愿穿脱，且当前可以执行所需动作。',
                          'wear-arcane-armor',
                          {'armorId': id, 'wear': !worn, 'voluntarily': true},
                        )
                      : null,
                ),
                actionButton(
                  armor['helmet'] == true ? '收回头盔' : '展开头盔',
                  bonus && worn
                      ? () => command('arcane-armor-helmet', {
                          'armorId': id,
                          'deployed': armor['helmet'] != true,
                        })
                      : null,
                ),
              ],
            ],
          ),
        ],
        if (ability == 'armor-model') ...[
          note('选择守护者或渗透者。已有型号可在休息结束后更换。'),
          actionButton(
            '定制护甲型号',
            usable &&
                    armor.isNotEmpty &&
                    (model == null || state['restId'] != null)
                ? () => _configure(context, data, state, armor)
                : null,
            primary: true,
          ),
          for (final effect in records(
            state['thunder'],
          ).where((row) => row['active'] == true))
            ListTile(
              contentPadding: EdgeInsets.zero,
              title: Text('${effect['target']} · 雷霆战拳'),
              subtitle: const Text('攻击你以外的目标时具备劣势。'),
              trailing: actionButton(
                '效果已应用',
                busy || effect['applied'] == true
                    ? null
                    : () => command('armor-thunder-applied', {
                        'effectId': effect['id'],
                        'appliedInScene': true,
                      }),
              ),
            ),
        ],
        if (ability == 'defensive-field')
          _field(
            context,
            data,
            state,
            armor,
            bonus && worn && model == 'guardian',
          ),
      ],
    );
  }

  Widget _field(
    BuildContext context,
    Json data,
    Json state,
    Json armor,
    bool ready,
  ) {
    final n = integer(data['fieldLimit']);
    final left = n - integer(state['fieldUsed']);
    final level = integer(
      records(
        character['classes'],
      ).where((row) => row['class_id'] == 'artificer').firstOrNull?['level'],
    );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        note('剩余 $left / $n 次 · 长休恢复。每次获得 $level 点临时生命。'),
        if (data['worn'] != true || armor['model'] != 'guardian')
          note('穿戴守护者型号的奥术护甲后可启用。'),
        actionButton(
          '启用防护场',
          ready && left > 0
              ? () => _confirm(
                  context,
                  '启用防护场',
                  '将当前 ${character['temp_hp'] ?? 0} 点临时生命替换为 $level 点。',
                  'defensive-field',
                  {'armorId': armor['id'], 'replaceTemporaryHp': true},
                )
              : null,
          primary: true,
        ),
        for (final field in records(state['fields']).take(3))
          note(
            '临时生命 ${field['previousHp']} → ${field['granted']} · 剩余 ${field['remaining']}',
          ),
      ],
    );
  }

  Future<void> _confirm(
    BuildContext context,
    String title,
    String description,
    String id,
    Json body,
  ) async {
    if (await confirm(context, title, description, action: '确认') &&
        context.mounted)
      await command(id, body);
  }

  Future<void> _configure(
    BuildContext context,
    Json data,
    Json state,
    Json armor,
  ) async {
    final configuring = ability == 'armor-model';
    final tools = {
      for (final row in records(data['tools']))
        '${row['itemKey']}': ruleName(row),
    };
    final suits = {
      for (final row in records(data['armorOptions']))
        if (row['itemKey'] != armor['itemKey'])
          '${row['itemKey']}': ruleName(row),
    };
    var suit = suits.keys.firstOrNull,
        toolsHeld = tools.keys.firstOrNull,
        ready = false;
    var model = '${armor['model'] ?? 'guardian'}',
        launcher = '${armor['launcher'] ?? 'chest'}';
    final result = await settlementDialog(
      context,
      title: configuring ? '护甲型号' : '奥术护甲',
      submit: '保存护甲',
      fields: (refresh) => [
        if (tools.isEmpty) note('需要随身携带铁匠工具。', color: danger),
        if (!configuring)
          selector('正穿着的护甲', suit, suits, (value) {
            suit = value;
            ready = false;
            refresh();
          }),
        if (configuring) ...[
          selector(
            '护甲型号',
            model,
            const {'guardian': '守护者', 'infiltrator': '渗透者'},
            (value) {
              model = value ?? 'guardian';
              refresh();
            },
          ),
          if (model == 'infiltrator')
            selector(
              '闪电发射器的位置',
              launcher,
              const {'chest': '胸甲', 'fist': '拳甲'},
              (value) {
                launcher = value ?? 'chest';
                refresh();
              },
            ),
        ],
        selector('手持的铁匠工具', toolsHeld, tools, (value) {
          toolsHeld = value;
          ready = false;
          refresh();
        }),
        settlementCheck(
          configuring ? '已手持铁匠工具完成定制' : '已穿着所选护甲，并持握铁匠工具',
          ready,
          (value) {
            ready = value;
            refresh();
          },
        ),
      ],
      selection: () {
        if (!ready ||
            toolsHeld == null ||
            !configuring && suit == null ||
            configuring &&
                model == armor['model'] &&
                (model == 'guardian' || launcher == armor['launcher']))
          return null;
        return {
          'toolKey': toolsHeld,
          'toolsHeld': true,
          if (configuring) ...{
            'armorId': armor['id'],
            'model': model,
            'launcher': launcher,
            if (state['restId'] != null) 'restId': state['restId'],
          } else ...{
            'itemKey': suit,
            'wearingArmor': true,
          },
        };
      },
    );
    if (result != null && context.mounted) await command(ability, result);
  }
}
