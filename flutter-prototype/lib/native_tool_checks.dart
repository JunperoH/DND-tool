import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

const toolExpertiseFeature = 'artificer--tool-expertise--lvl6';

class NativeToolCheck extends StatelessWidget {
  const NativeToolCheck({
    super.key,
    required this.plan,
    required this.command,
    required this.busy,
    this.feature = false,
  });

  final Json plan;
  final SettleSpell command;
  final bool busy, feature;

  @override
  Widget build(BuildContext context) {
    final tools = records(plan['options']);
    final blocked = plan['blocked'] == true;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (feature && plan['expertise'] == true)
          note('工具专精使已熟练工具的熟练加值翻倍一次。进行检定时选择背包中可操作的工具。'),
        if (feature && tools.isEmpty) note('背包中暂无可用于检定的工具。'),
        if (blocked) note('当前角色状态无法进行工具检定。', color: danger),
        actionButton(
          '工具检定',
          busy || tools.isEmpty || blocked ? null : () => _roll(context, tools),
        ),
      ],
    );
  }

  Future<void> _roll(BuildContext context, List<Json> tools) async {
    String? itemKey;
    var attribute = 'dex',
        mode = 'normal',
        bonus = '',
        reason = '',
        task = '',
        dragonName = '';
    var usable = false, fear = false, balance = false, dragon = false;
    final balanceUses = integer(plan['restoreBalance']);
    String effectiveMode() {
      final modes = jsonMap(jsonMap(plan['modes'])[attribute]);
      return '${jsonMap(modes[fear ? 'afraid' : 'usual'])[mode] ?? mode}';
    }

    final selection = await settlementDialog(
      context,
      title: '工具检定',
      submit: '掷工具检定',
      fields: (refresh) {
        final tool = tools
            .where((row) => row['itemKey'] == itemKey)
            .firstOrNull;
        final preview = jsonMap(jsonMap(tool?['attributes'])[attribute]);
        final evidence = jsonMap(preview['tool']);
        final actualMode = effectiveMode();
        final floor = integer(preview['floor'], 1);
        return [
          selector(
            '背包中的工具',
            itemKey,
            {for (final row in tools) '${row['itemKey']}': '${row['name']}'},
            (value) {
              itemKey = value;
              usable = false;
              refresh();
            },
          ),
          selector('工具检定属性', attribute, abilities, (value) {
            attribute = value ?? 'dex';
            usable = false;
            balance = false;
            dragon = false;
            refresh();
          }),
          if (evidence.isNotEmpty) ...[
            Tag(_toolContribution(evidence, context.language), color: arcane),
            note(
              '基础检定加值 ${_modifier(preview['bonus'])}'
              '${floor > 1 ? ' · d20 最低视为 $floor' : ''}',
            ),
            settlementCheck('已确认这套工具可以使用，属性和用途符合当前场景', usable, (value) {
              usable = value;
              refresh();
            }),
          ],
          selector('掷骰方式', mode, settlementModes, (value) {
            mode = value ?? 'normal';
            balance = false;
            refresh();
          }),
          if (plan['frightened'] == true)
            settlementCheck('恐慌来源在视线内', fear, (value) {
              fear = value;
              balance = false;
              refresh();
            }),
          if (balanceUses > 0 && actualMode != 'normal')
            settlementCheck(
              '恢复平衡 · 能看见自己 · 消耗反应与 1 次（剩余 $balanceUses 次）',
              balance,
              (value) {
                balance = value;
                refresh();
              },
            ),
          if (actualMode != mode || balance)
            note(
              '最终掷骰方式 · ${settlementModes[balance ? 'normal' : actualMode]}',
            ),
          if (attribute == 'cha' && plan['dragonAncestor'] == true) ...[
            settlementCheck('本次魅力检定正在与龙互动', dragon, (value) {
              dragon = value;
              refresh();
            }),
            if (dragon)
              settlementInput('互动的龙名称（选填）', (value) {
                dragonName = value.trim();
                refresh();
              }, initial: dragonName),
          ],
          settlementInput(
            '其他调整',
            (value) {
              bonus = value.trim();
              refresh();
            },
            numeric: true,
            signed: true,
            limit: 5,
          ),
          if ((int.tryParse(bonus) ?? 0) != 0)
            settlementInput(
              '调整来源',
              (value) {
                reason = value.trim();
                refresh();
              },
              initial: reason,
              limit: 200,
            ),
          settlementInput('检定事项（选填）', (value) {
            task = value.trim();
            refresh();
          }, limit: 200),
        ];
      },
      selection: () {
        final extra = bonus.isEmpty ? 0 : int.tryParse(bonus);
        if (itemKey == null ||
            !usable ||
            extra == null ||
            extra.abs() > 1000 ||
            (extra != 0 && reason.isEmpty)) {
          return null;
        }
        return {
          'attribute': attribute,
          'mode': mode,
          'tool': {'itemKey': itemKey, 'usable': true},
          'fearSourceVisible': fear,
          if (balance) 'restoreBalance': {'visible': true},
          if (dragon)
            'dragonInteraction': {
              'target': tableTargetName(dragonName, context.language),
              'dragon': true,
            },
          'extraBonus': extra,
          'extraReason': extra == 0 ? '' : reason,
          'context': task,
        };
      },
    );
    if (selection != null && context.mounted) {
      await command('roll-ability-check', selection);
    }
  }
}

String _modifier(Object? value) {
  final amount = integer(value);
  return amount >= 0 ? '+$amount' : '$amount';
}

String _toolContribution(Json tool, DesktopLanguage language) {
  final l = language.text;
  final doubled = jsonList(tool['expertiseSources']).isNotEmpty;
  final kind = doubled
      ? l('工具专精（翻倍一次）', 'Tool Expertise (doubled once)')
      : tool['proficient'] == true
      ? l('工具熟练', 'Tool proficiency')
      : integer(tool['contribution']) > 0
      ? l('半熟练', 'Half proficiency')
      : l('未记录工具熟练', 'No tool proficiency recorded');
  return '$kind · ${l('熟练贡献', 'Proficiency contribution')} ${_modifier(tool['contribution'])}';
}

class NativeToolCheckReceipt extends StatelessWidget {
  const NativeToolCheckReceipt({super.key, required this.check});
  final Json check;

  @override
  Widget build(BuildContext context) {
    final tool = jsonMap(check['tool']);
    if (tool.isEmpty) return const SizedBox.shrink();
    final language = context.language;
    return note(
      '${ruleName(tool, language: language)} · ${_toolContribution(tool, language)}',
    );
  }
}
