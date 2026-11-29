import 'package:flutter/material.dart';

import 'character.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

class NativeStormFury extends StatefulWidget {
  const NativeStormFury({
    super.key,
    required this.view,
    required this.command,
    required this.busy,
  });
  final Json view;
  final SettleSpell command;
  final bool busy;

  @override
  State<NativeStormFury> createState() => _NativeStormFuryState();
}

class _NativeStormFuryState extends State<NativeStormFury> {
  String? selected;
  Json get combat => jsonMap(widget.view['classActions']);

  @override
  Widget build(BuildContext context) {
    final log = records(jsonMap(combat['sorcerer'])['stormFury']);
    final record =
        log.where((row) => row['id'] == selected).firstOrNull ??
        log.where((row) => row['applied'] != true).firstOrNull ??
        log.firstOrNull;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const PanelTitle(Icons.thunderstorm_outlined, '暴风狂怒', color: arcane),
        note('被近战攻击命中时可使用反应，对攻击者造成等于术士等级的闪电伤害。目标力量豁免失败时，再沿直线推离至多 20 尺。'),
        actionButton(
          '反应 · 近战受击',
          widget.busy ||
                  combat['cannotAct'] == true ||
                  combat['reactionUsed'] == true ||
                  jsonMap(
                        jsonMap(widget.view['initiative'])['encounter'],
                      )['surprise'] ==
                      'active'
              ? null
              : () => _react(context),
          primary: true,
        ),
        if (record != null) ...[
          const Divider(),
          selector('受击记录', '${record['id']}', {
            for (final row in log)
              '${row['id']}': '${row['attacker']} · ${row['damage']} 点闪电',
          }, (value) => setState(() => selected = value)),
          Tag(
            '${record['attacker']} · ${record['damage']} 点闪电 · 力量豁免 DC ${record['dc']}',
            color: arcane,
          ),
          if (record['save'] == null && record['applied'] != true)
            actionButton(
              '掷攻击者的力量豁免',
              widget.busy ? null : () => _save(context, record),
              primary: true,
            )
          else if (jsonMap(record['save']) case final save
              when save.isNotEmpty) ...[
            note(
              'd20 [${jsonList(save['dice']).join(', ')}] ${signed(integer(save['bonus']))} = ${save['total']} · ${save['passed'] == true ? '成功，未推离' : '失败，推离 ${save['feet']} 尺'}',
            ),
            if (record['applied'] == true)
              note('伤害与推离已应用。', color: success)
            else
              actionButton(
                '应用伤害与推离',
                widget.busy
                    ? null
                    : () async {
                        if (await confirm(
                              context,
                              '暴风狂怒回执',
                              '确认已在场景和目标卡应用本次闪电伤害及对应位移。',
                              action: '登记',
                            ) &&
                            context.mounted)
                          await widget.command('storm-fury-applied', {
                            'id': record['id'],
                            'appliedToTarget': true,
                          });
                      },
              ),
          ],
        ],
      ],
    );
  }

  Future<void> _react(BuildContext context) async {
    final charmed = jsonMap(widget.view['spellCasting'])['charmed'] == true;
    var attacker = '';
    var hit = false,
        notCharmer = false,
        resistant = false,
        immune = false,
        vulnerable = false;
    final data = await settlementDialog(
      context,
      title: '暴风狂怒 · 近战命中反应',
      submit: '消耗反应并登记伤害',
      fields: (refresh) => [
        settlementInput('攻击者', (value) {
          attacker = value.trim();
          hit = false;
          notCharmer = false;
          refresh();
        }),
        settlementCheck('该攻击者刚以近战攻击命中我', hit, (value) {
          hit = value;
          refresh();
        }),
        if (charmed)
          settlementCheck('攻击者没有魅惑我', notCharmer, (value) {
            notCharmer = value;
            refresh();
          }),
        settlementCheck('攻击者具备闪电抗性', resistant, (value) {
          resistant = value;
          refresh();
        }),
        settlementCheck('攻击者免疫闪电伤害', immune, (value) {
          immune = value;
          refresh();
        }),
        settlementCheck('攻击者具有闪电易伤', vulnerable, (value) {
          vulnerable = value;
          refresh();
        }),
      ],
      selection: () => attacker.isNotEmpty && hit && (!charmed || notCharmer)
          ? {
              'attacker': attacker,
              'meleeHitNow': true,
              'targetNotCharmer': notCharmer,
              'resistant': resistant,
              'immune': immune,
              'vulnerable': vulnerable,
            }
          : null,
    );
    if (!context.mounted || data == null) return;
    if (await widget.command('storm-fury', data) && mounted)
      setState(() => selected = null);
  }

  Future<void> _save(BuildContext context, Json record) async {
    var mode = 'normal', straight = false;
    double? feet = 20;
    int? bonus = 0;
    final data = await settlementDialog(
      context,
      title: '${record['attacker']} · 暴风狂怒',
      submit: '结算力量豁免',
      fields: (refresh) => [
        note('力量豁免 DC ${record['dc']} · 闪电伤害 ${record['damage']}'),
        settlementInput(
          '力量豁免调整值',
          (value) {
            bonus = value.trim().isEmpty ? 0 : int.tryParse(value);
            refresh();
          },
          initial: '0',
          numeric: true,
          signed: true,
          limit: 4,
        ),
        selector('豁免投掷方式', mode, settlementModes, (value) {
          mode = value ?? 'normal';
          refresh();
        }),
        settlementInput(
          '失败时推离距离（尺）',
          (value) {
            feet = double.tryParse(value);
            straight = false;
            refresh();
          },
          initial: '20',
          numeric: true,
          decimal: true,
          limit: 8,
        ),
        settlementCheck('沿直线远离我，已考虑场景中的障碍', straight, (value) {
          straight = value;
          refresh();
        }),
      ],
      selection: () {
        final distance = feet, adjustment = bonus;
        if (!straight ||
            distance == null ||
            !distance.isFinite ||
            distance < 0 ||
            distance > 20 ||
            adjustment == null ||
            adjustment.abs() > 100)
          return null;
        return {
          'id': record['id'],
          'bonus': adjustment,
          'feet': distance,
          'straightAway': true,
          'advantage': mode == 'advantage',
          'disadvantage': mode == 'disadvantage',
        };
      },
    );
    if (context.mounted && data != null)
      await widget.command('storm-fury-save', data);
  }
}
