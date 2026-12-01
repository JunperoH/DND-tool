import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

class NativeGenius extends StatelessWidget {
  const NativeGenius({
    super.key,
    required this.view,
    required this.command,
    required this.busy,
  });
  final Json view;
  final SettleSpell command;
  final bool busy;

  @override
  Widget build(BuildContext context) {
    final data = jsonMap(jsonMap(view['classActions'])['genius']);
    final allowed = !busy && data['canUse'] == true;
    final bonus = integer(data['bonus']);
    final history = jsonMap(data['result']);
    final evidence = jsonMap(history['genius']);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const PanelTitle(Icons.lightbulb_outline, '灵光一闪', color: arcane),
        note(
          '使用反应提供智力调整值 ${signed(bonus)} · 剩余 ${data['remaining']} / ${data['uses']} · 长休恢复',
        ),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            actionButton(
              '为自身检定或豁免加值',
              allowed ? () => _roll(context, other: false) : null,
              primary: true,
            ),
            actionButton(
              '协助 30 尺内的生物掷骰',
              allowed ? () => _roll(context, other: true) : null,
            ),
          ],
        ),
        for (final row in records(data['checks']))
          actionButton(
            '追加 · ${ruleName(row)} · ${jsonMap(row['current'])['total']}',
            allowed
                ? () => applyGeniusAfter(
                    context,
                    command,
                    {
                      'kind': 'check',
                      'checkId': row['id'],
                      'resultId': jsonMap(row['current'])['id'],
                    },
                    integer(jsonMap(row['current'])['total']),
                    bonus,
                    target: row['target'] as String?,
                  )
                : null,
          ),
        for (final row in records(data['saves']))
          actionButton(
            '追加 · ${ruleName(row)} · ${row['total']}',
            allowed
                ? () => applyGeniusAfter(
                    context,
                    command,
                    {'kind': 'save', 'rollId': row['id']},
                    integer(row['total']),
                    bonus,
                  )
                : null,
          ),
        if (history.isNotEmpty)
          note(
            '上次 · ${evidence['target']} · ${evidence['baseTotal']} ${signed(integer(evidence['bonus']))} = ${history['total']}',
          ),
      ],
    );
  }

  Future<void> _roll(BuildContext context, {required bool other}) async {
    String kind = 'check',
        attribute = 'int',
        skill = '',
        mode = 'normal',
        details = '',
        target = '',
        reason = '';
    int? modifier = 0, difficulty;
    bool difficultyValid = true;
    double? feet = 30;
    bool visible = false,
        confirmed = false,
        fear = false,
        sight = false,
        hearing = false;
    final skills = jsonMap(jsonMap(view['checks'])['skills']);
    final choice = await settlementDialog(
      context,
      title: other ? '使用灵光一闪协助目标' : '使用灵光一闪完成本卡掷骰',
      submit: '消耗反应并投掷',
      fields: (refresh) => [
        selector('掷骰用途', kind, const {'check': '属性或技能检定', 'save': '豁免'}, (
          value,
        ) {
          kind = value ?? 'check';
          confirmed = false;
          refresh();
        }),
        if (other) ...[
          settlementInput('目标名称（选填）', (value) {
            target = value.trim();
            visible = false;
            confirmed = false;
            refresh();
          }),
          settlementInput(
            '距离（至多 30 尺）',
            (value) {
              feet = double.tryParse(value.trim());
              visible = false;
              confirmed = false;
              refresh();
            },
            initial: '30',
            limit: 8,
          ),
          settlementCheck('可以看见该目标', visible, (value) {
            visible = value;
            refresh();
          }),
        ] else ...[
          selector('指定属性', attribute, abilities, (value) {
            attribute = value ?? 'int';
            skill = '';
            confirmed = false;
            refresh();
          }),
          if (kind == 'check') ...[
            selector(
              '关联技能',
              skill,
              {
                '': '纯属性检定',
                for (final row in skills.entries)
                  row.key: '${jsonList(row.value)[1]}',
              },
              (value) {
                skill = value ?? '';
                confirmed = false;
                refresh();
              },
            ),
            settlementCheck('恐惧来源在视野内', fear, (value) {
              fear = value;
              refresh();
            }),
            settlementCheck('仅依赖视力', sight, (value) {
              sight = value;
              if (value) hearing = false;
              refresh();
            }),
            settlementCheck('仅依赖听力', hearing, (value) {
              hearing = value;
              if (value) sight = false;
              refresh();
            }),
          ] else
            settlementCheck('可以看见引发豁免的效果', visible, (value) {
              visible = value;
              refresh();
            }),
        ],
        selector('额外优势或劣势', mode, settlementModes, (value) {
          mode = value ?? 'normal';
          refresh();
        }),
        settlementInput(
          other ? '目标本身的总调整值' : '其他调整',
          (value) {
            modifier = value.trim().isEmpty ? 0 : int.tryParse(value.trim());
            confirmed = false;
            refresh();
          },
          numeric: true,
          signed: true,
          initial: '0',
          limit: 5,
        ),
        if (!other && kind == 'check' && (modifier ?? 0) != 0)
          settlementInput('其他调整的来源', (value) {
            reason = value.trim();
            confirmed = false;
            refresh();
          }, limit: 200),
        settlementInput(other ? '目标正在进行的检定或豁免' : '掷骰事项（选填）', (value) {
          details = value.trim();
          confirmed = false;
          refresh();
        }, limit: 200),
        if (kind == 'check')
          settlementInput(
            '检定难度（选填）',
            (value) {
              difficulty = int.tryParse(value);
              difficultyValid =
                  value.isEmpty ||
                  (difficulty != null &&
                      difficulty! >= 1 &&
                      difficulty! <= 1000);
              confirmed = false;
              refresh();
            },
            numeric: true,
            limit: 4,
          ),
        settlementCheck('这是正在进行的掷骰，本次使用灵光一闪', confirmed, (value) {
          confirmed = value;
          refresh();
        }),
      ],
      selection: () {
        final adjustment = modifier, distance = feet;
        if (!confirmed ||
            adjustment == null ||
            adjustment.abs() > (!other && kind == 'save' ? 100 : 1000))
          return null;
        if (kind == 'check' && !difficultyValid) return null;
        if (other &&
            (!visible ||
                details.isEmpty ||
                distance == null ||
                !distance.isFinite ||
                distance < 0 ||
                distance > 30))
          return null;
        if (!other && kind == 'check' && adjustment != 0 && reason.isEmpty)
          return null;
        final roll = other
            ? {
                'ability': 'external-check-or-save',
                'kind': kind,
                'target': tableTargetName(target, context.language),
                'distance': distance,
                'visible': true,
                'modifier': adjustment,
                'mode': mode,
                'context': details,
                'canRoll': true,
                if (kind == 'check' && difficulty != null) 'dc': difficulty,
              }
            : kind == 'check'
            ? {
                'ability': 'roll-ability-check',
                'attribute': attribute,
                if (skill.isNotEmpty) 'skill': skill,
                'mode': mode,
                'extraBonus': adjustment,
                'extraReason': reason,
                'context': details,
                'fearSourceVisible': fear,
                'sightOnly': sight,
                'hearingOnly': hearing,
                if (difficulty != null) 'dc': difficulty,
              }
            : {
                'ability': 'roll-saving-throw',
                'save': attribute,
                'saveMode': mode,
                'visibleEffect': visible,
                'otherModifier': adjustment,
                'context': details,
              };
        return {'whenRolling': true, 'roll': roll};
      },
    );
    if (choice != null && context.mounted)
      await command('flash-of-genius', choice);
  }
}

Future<void> applyGeniusAfter(
  BuildContext context,
  SettleSpell command,
  Json source,
  int total,
  int bonus, {
  String? target,
}) async {
  double? feet = 30;
  bool visible = false, confirmed = false;
  final choice = await settlementDialog(
    context,
    title: '为当前结果追加灵光一闪',
    submit: '消耗反应并追加',
    fields: (refresh) => [
      note('当前合计 $total ${signed(bonus)} = ${total + bonus}'),
      if (target != null) ...[
        note('检定生物 · $target'),
        settlementInput(
          '目标距离（至多 30 尺）',
          (value) {
            feet = double.tryParse(value.trim());
            visible = false;
            confirmed = false;
            refresh();
          },
          initial: '30',
          limit: 8,
        ),
        settlementCheck('可以看见该目标', visible, (value) {
          visible = value;
          refresh();
        }),
      ],
      settlementCheck('仍在结算本次结果，尚未应用后续效果', confirmed, (value) {
        confirmed = value;
        refresh();
      }),
    ],
    selection: () =>
        confirmed &&
            (target == null ||
                (visible &&
                    feet != null &&
                    feet!.isFinite &&
                    feet! >= 0 &&
                    feet! <= 30))
        ? {
            'source': source,
            'stillResolving': true,
            if (target != null)
              'otherTarget': {'distance': feet, 'visible': true},
          }
        : null,
  );
  if (choice != null && context.mounted)
    await command('flash-of-genius-after', choice);
}
