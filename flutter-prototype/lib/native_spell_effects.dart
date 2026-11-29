import 'package:flutter/material.dart';

import 'character.dart';
import 'native_confusion.dart';
import 'native_mirror_image.dart';
import 'native_spell_settlement.dart';
import 'native_speed_spells.dart';
import 'native_ui.dart';
import 'theme.dart';

class NativeSpellEffects extends StatelessWidget {
  const NativeSpellEffects({
    super.key,
    required this.cast,
    required this.command,
    required this.busy,
  });
  final Json cast;
  final SettleSpell command;
  final bool busy;

  @override
  Widget build(BuildContext context) {
    final haste = jsonMap(cast['haste']);
    final strider = jsonMap(cast['longstrider']);
    final grease = jsonMap(cast['grease']);
    final travel = jsonMap(cast['dimensionDoor']);
    final step = jsonMap(cast['teleport']);
    final hasteTime = integer(cast['hasteAvailable']);
    final extended = cast['metamagic'] == 'extended';
    final striderTime = cast['longstriderAvailable'] == true
        ? (extended ? 7200 : 3600)
        : 0;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        for (final (kind, record, available) in [
          ('haste', haste, hasteTime),
          ('longstrider', strider, striderTime),
        ])
          if (record.isNotEmpty || available > 0)
            NativeSpeedSpell(
              kind: kind,
              plan: {
                'casts': [
                  if (available > 0)
                    {
                      'id': cast['id'],
                      'caster': cast['casterName'],
                      'available': available,
                      'extended': extended,
                    },
                ],
                'receipts': [if (record.isNotEmpty) record],
                'actionReady':
                    kind == 'haste' && cast['canUseHasteAction'] == true,
              },
              busy: busy,
              command: command,
            ),
        if (grease.isNotEmpty) _grease(context, grease),
        if (cast['spellId'] == 'confusion')
          NativeConfusion(cast: cast, command: command, busy: busy),
        if (travel.isNotEmpty) _dimensionDoor(context, travel),
        if (jsonMap(cast['mirror']) case final Json mirror
            when mirror.isNotEmpty)
          NativeMirrorImage(state: mirror, busy: busy, command: command),
        if (step.isNotEmpty) ...[
          const PanelTitle(Icons.explore_outlined, '迷踪步', color: arcane),
          note(
            '已传送至 ${step['to']} · ${step['feet']} 尺${step['plane'] == null ? '' : ' · ${step['plane']}'}',
          ),
        ],
      ],
    );
  }

  Widget _dimensionDoor(BuildContext context, Json travel) {
    final failed = travel['failed'] == true;
    final companion = jsonMap(travel['companion']);
    final scene = jsonMap(travel['companionSceneResolution']);
    final linked = jsonMap(travel['companionResolution']);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const PanelTitle(Icons.explore_outlined, '任意门', color: arcane),
        note(
          failed
              ? '落点 ${travel['to']} 已被占据 · 4d6 ${jsonList(travel['failureDice']).join('+')} = ${travel['forceDamage']} 力场 · 自身实受 ${travel['selfDamage'] ?? travel['forceDamage']}'
              : '抵达 ${travel['to']} · ${travel['feet']} 尺',
        ),
        if (companion.isNotEmpty)
          note(
            '${companion['name']} · ${travel['companionPending'] == true
                ? '待结算同行结果'
                : linked.isNotEmpty
                ? '角色 #${linked['characterId']} 已结算${failed ? ' · ${linked['damage']} 力场伤害' : ' · ${linked['plane']}'}'
                : scene.isNotEmpty && failed
                ? '已结算 ${scene['damage']} 力场伤害'
                : '同行结果已记录'}',
          ),
        if (travel['companionPending'] == true &&
            cast['canSettleDoorScene'] != true)
          note(
            travel['casterCharacterId'] == null
                ? '旧回执需先在同行回执中登记原施法者。'
                : '原施法者为角色 #${travel['casterCharacterId']}。',
          ),
        if (cast['canSettleDoorScene'] == true)
          actionButton(
            '记录同伴的场景结果',
            busy ? null : () => _doorCompanion(context, travel, companion),
          ),
      ],
    );
  }

  Future<void> _doorCompanion(
    BuildContext context,
    Json travel,
    Json companion,
  ) async {
    final failed = travel['failed'] == true;
    final known = travel['plane'] ?? travel['destinationPlane'];
    var plane = '${known ?? ''}',
        hp = '',
        temporary = '0',
        adjustment = '0',
        source = '',
        save = '';
    var immune = false,
        resistant = false,
        vulnerable = false,
        concentrate = false,
        confirmed = false;
    int finalDamage() {
      var total =
          (integer(travel['forceDamage']) - (int.tryParse(adjustment) ?? 0))
              .clamp(0, 48);
      if (resistant) total ~/= 2;
      if (vulnerable) total *= 2;
      return immune ? 0 : total;
    }

    bool needsSave() =>
        concentrate &&
        finalDamage() > 0 &&
        (int.tryParse(hp) ?? 0) >
            (finalDamage() - (int.tryParse(temporary) ?? 0)).clamp(0, 48);
    final result = await settlementDialog(
      context,
      title: '${companion['name']} · 任意门',
      submit: '保存同行结果',
      fields: (refresh) => [
        if (known == null)
          settlementInput('本次施法所在的位面', (value) {
            plane = value.trim();
            refresh();
          }, limit: 160)
        else
          note('位面 · $plane'),
        if (failed) ...[
          settlementInput(
            '受伤前生命',
            (value) {
              hp = value;
              refresh();
            },
            numeric: true,
            limit: 7,
          ),
          settlementInput(
            '受伤前临时生命',
            (value) {
              temporary = value;
              refresh();
            },
            initial: temporary,
            numeric: true,
            limit: 7,
          ),
          settlementInput(
            '固定减伤',
            (value) {
              adjustment = value;
              refresh();
            },
            initial: adjustment,
            numeric: true,
            limit: 7,
          ),
          settlementCheck('力场抗性', resistant, (value) {
            resistant = value;
            refresh();
          }),
          settlementCheck('力场易伤', vulnerable, (value) {
            vulnerable = value;
            refresh();
          }),
          settlementCheck('力场免疫', immune, (value) {
            immune = value;
            refresh();
          }),
          if (immune ||
              resistant ||
              vulnerable ||
              (int.tryParse(adjustment) ?? 0) > 0)
            settlementInput(
              '减免来源',
              (value) {
                source = value.trim();
                refresh();
              },
              initial: source,
              limit: 160,
            ),
          note('减免后 ${finalDamage()} 力场伤害。'),
          settlementCheck('同伴原先正在维持专注', concentrate, (value) {
            concentrate = value;
            refresh();
          }),
          if (needsSave())
            settlementInput(
              '同伴在线下判定的专注豁免总值',
              (value) {
                save = value;
                refresh();
              },
              numeric: true,
              signed: true,
              limit: 5,
            ),
        ],
        settlementCheck('该同伴的场景结果已按桌上状态确认', confirmed, (value) {
          confirmed = value;
          refresh();
        }),
      ],
      selection: () {
        final before = int.tryParse(hp),
            temp = int.tryParse(temporary),
            reduction = int.tryParse(adjustment),
            saveTotal = int.tryParse(save);
        final defense =
            immune || resistant || vulnerable || (reduction ?? 0) > 0;
        if (!confirmed ||
            plane.isEmpty ||
            failed &&
                (before == null ||
                    before > 1000000 ||
                    temp == null ||
                    temp > 1000000 ||
                    reduction == null ||
                    reduction > 1000000 ||
                    defense && source.isEmpty ||
                    concentrate && before == 0 ||
                    needsSave() &&
                        (saveTotal == null || saveTotal.abs() > 1000)))
          return null;
        return {
          'castId': cast['id'],
          'plane': plane,
          'appliedInScene': true,
          if (failed)
            'damage': {
              'hpBefore': before,
              'tempHpBefore': temp,
              'reduction': reduction,
              'resistant': resistant,
              'vulnerable': vulnerable,
              'immune': immune,
              if (defense) 'defenseSource': source,
              if (concentrate)
                'concentration': {if (needsSave()) 'saveTotal': saveTotal},
            },
        };
      },
    );
    if (result != null && context.mounted)
      await command('dimension-door-scene', result);
  }

  Widget _grease(BuildContext context, Json grease) {
    final position = jsonMap(grease['greaseSelf']);
    final targets = records(jsonMap(cast['saves'])['targets']);
    final inside = position['inside'] == true;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const PanelTitle(Icons.water_drop_outlined, '油腻术区域', color: arcane),
        note(
          '剩余 ${grease['seconds']} 秒${position.isEmpty
              ? ''
              : inside
              ? ' · 你在区域内'
              : ' · 你在区域外'}',
        ),
        if (integer(grease['seconds']) > 0 && grease['ending'] != true)
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              if (grease['selfTargetIndex'] == null) ...[
                if (targets.isNotEmpty)
                  actionButton(
                    '将现有目标关联为自身',
                    busy ? null : () => _greaseSelf(context, targets),
                  ),
                actionButton(
                  '将自身加入豁免',
                  busy
                      ? null
                      : () => _confirmCommand(
                          context,
                          '进入区域',
                          '确认自身正位于油腻术区域内。',
                          'spell-save-add-target',
                          {
                            'castId': cast['id'],
                            'name': cast['casterName'],
                            'eligibleTarget': true,
                            'selfTarget': true,
                          },
                        ),
                ),
              ] else
                for (final label
                    in position.isEmpty
                        ? const {
                            'inside': '记录当前在区域内',
                            'outside': '记录当前在区域外',
                          }.entries
                        : {
                            inside ? 'left' : 'entered': inside
                                ? '离开区域'
                                : '进入区域',
                          }.entries)
                  actionButton(
                    label.value,
                    busy
                        ? null
                        : () => _confirmCommand(
                            context,
                            '油腻术',
                            '确认实际位置已按桌上行动变更。',
                            'spell-grease-position',
                            {
                              'castId': cast['id'],
                              'position': label.key,
                              'positionConfirmed': true,
                            },
                          ),
                  ),
            ],
          ),
      ],
    );
  }

  Future<void> _greaseSelf(BuildContext context, List<Json> targets) async {
    int? index;
    var inside = false;
    final choice = await settlementDialog(
      context,
      title: '关联油腻术目标',
      submit: '确认',
      fields: (refresh) => [
        selector(
          '你对应的目标',
          index,
          {for (final (i, row) in targets.indexed) i: '${row['name']}'},
          (value) {
            index = value;
            refresh();
          },
        ),
        settlementCheck('当前在油腻区域内', inside, (value) {
          inside = value;
          refresh();
        }),
      ],
      selection: () => index != null
          ? {
              'castId': cast['id'],
              'index': index,
              'targetIsSelf': true,
              'inside': inside,
              'positionConfirmed': true,
            }
          : null,
    );
    if (choice != null && context.mounted)
      await command('spell-grease-identify-self', choice);
  }

  Future<void> _confirmCommand(
    BuildContext context,
    String title,
    String message,
    String id,
    Json selection,
  ) async {
    if (await confirm(context, title, message, action: '确认') && context.mounted)
      await command(id, selection);
  }
}
