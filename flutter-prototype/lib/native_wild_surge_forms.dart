import 'package:flutter/material.dart';

import 'character.dart';
import 'native_genius.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

const _saveSpells = {'bless': '祝福术', 'bane': '灾祸术', 'resistance': '抵抗术'};

class NativeWildSurgeForms extends StatelessWidget {
  const NativeWildSurgeForms({
    super.key,
    required this.surge,
    required this.turn,
    required this.busy,
    required this.command,
  });
  final Json surge;
  final int turn;
  final bool busy;
  final SettleSpell command;

  @override
  Widget build(BuildContext context) {
    final levitations = records(surge['aerial']);
    final flights = records(surge['flights']);
    final polymorph = jsonMap(surge['polymorph']);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        for (final row in levitations)
          if (row['affected'] == true &&
              (integer(row['seconds']) > 0 ||
                  jsonMap(row['cast'])['id'] == surge['aerialLanding']))
            _levitation(context, row, levitations),
        for (final row in flights)
          if (row['affected'] == true && row['landing'] == null)
            _flight(context, row, flights, levitations),
        for (final row in records(surge['polymorphs']))
          if (row['outcome'] == 'pending-save' ||
              (polymorph.isNotEmpty &&
                  jsonMap(row['cast'])['id'] == polymorph['id']))
            _polymorph(context, row, polymorph),
      ],
    );
  }

  Widget _levitation(BuildContext context, Json row, List<Json> all) {
    final id = jsonMap(row['cast'])['id'];
    final remaining = integer(row['seconds']);
    final spent = all
        .expand((item) => records(item['moves']))
        .where((move) => move['turn'] == turn)
        .fold<double>(
          0,
          (total, move) => total + (move['delta'] as num? ?? 0).abs(),
        );
    final available = (20 - spent).clamp(0, 20).toDouble();
    final canMove =
        !busy && surge['canMove'] == true && surge['controllingAerial'] == id;
    return _section('浪涌浮空术', [
      note(
        '${row['location']} · 相对高度 ${row['heightChange']} 尺 · 剩余 $remaining 秒',
      ),
      if (remaining > 0)
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            if (surge['controllingAerial'] == id) ...[
              actionButton(
                '升降 · 剩余 $available 尺',
                !canMove || available == 0
                    ? null
                    : () => _move(context, row, available),
              ),
              actionButton(
                '借固定表面移动',
                !canMove
                    ? null
                    : () => _move(context, row, 10000, support: true),
              ),
            ],
            actionButton(
              '记录浮空术被驱散',
              busy
                  ? null
                  : () => _confirmed(
                      context,
                      '驱散浮空术',
                      '确认这道浮空术已经成功被驱散。',
                      'wild-surge-aerial-dispelled',
                      {'castId': id, 'dispelResolved': true},
                    ),
            ),
          ],
        )
      else if (surge['aerialLanding'] == id)
        actionButton('登记缓缓落地', busy ? null : () => _aerialLanding(context, id)),
    ]);
  }

  Future<void> _move(
    BuildContext context,
    Json row,
    double maximum, {
    bool support = false,
  }) async {
    double? distance;
    String location = '';
    bool path = false, movement = false, difficult = false, useWalking = false;
    final choice = await settlementDialog(
      context,
      title: support ? '借固定表面移动' : '浮空升降',
      submit: '登记浮空移动',
      fields: (refresh) => [
        note('当前所在位置 · ${row['location']}'),
        settlementInput(support ? '移动距离（尺）' : '高度变化（负值下降，至多 $maximum 尺）', (
          value,
        ) {
          distance = double.tryParse(value.trim());
          movement = false;
          path = false;
          refresh();
        }, limit: 8),
        settlementInput('移动后的位置', (value) {
          location = value.trim();
          path = false;
          refresh();
        }, limit: 160),
        if (support) ...[
          settlementCheck('经由固定表面移动，沿途也可借力', path, (value) {
            path = value;
            refresh();
          }),
          settlementCheck('经过困难地形', difficult, (value) {
            difficult = value;
            movement = false;
            refresh();
          }),
          settlementCheck('按步行速度计算攀爬耗费', useWalking, (value) {
            useWalking = value;
            movement = false;
            refresh();
          }),
        ] else
          settlementCheck('垂直路径畅通', path, (value) {
            path = value;
            refresh();
          }),
        settlementCheck('有足够的移动距离', movement, (value) {
          movement = value;
          refresh();
        }),
      ],
      selection: () {
        final feet = distance;
        if (!path ||
            !movement ||
            location.isEmpty ||
            feet == null ||
            !feet.isFinite ||
            feet == 0 ||
            feet.abs() > maximum ||
            (support && feet < 0))
          return null;
        return {
          'castId': jsonMap(row['cast'])['id'],
          'location': location,
          'movementAvailable': true,
          'pathClear': true,
          if (support) ...{
            'feet': feet,
            'fixedSupport': true,
            'difficult': difficult,
            if (useWalking) 'walkingSpeed': true,
          } else
            'delta': feet,
        };
      },
    );
    if (choice != null && context.mounted) {
      await command(
        support ? 'wild-surge-levitate-support' : 'wild-surge-levitate-move',
        choice,
      );
    }
  }

  Future<void> _aerialLanding(BuildContext context, Object? id) async {
    String location = '';
    bool confirmed = false;
    final choice = await settlementDialog(
      context,
      title: '浮空术结束 · 缓缓落地',
      submit: '登记落点',
      fields: (refresh) => [
        settlementInput('实际落地位置', (value) {
          location = value.trim();
          confirmed = false;
          refresh();
        }, limit: 160),
        settlementCheck('角色已经缓缓落地', confirmed, (value) {
          confirmed = value;
          refresh();
        }),
      ],
      selection: () => confirmed && location.isNotEmpty
          ? {'castId': id, 'location': location, 'gentlyReachedGround': true}
          : null,
    );
    if (choice != null && context.mounted)
      await command('wild-surge-aerial-settled', choice);
  }

  Json _flightTarget(Json row) {
    final options = records(row['candidates']);
    final index = integer(row['targetRoll']) - 1;
    return index >= 0 && index < options.length ? options[index] : {};
  }

  Widget _flight(
    BuildContext context,
    Json row,
    List<Json> all,
    List<Json> levitations,
  ) {
    final id = jsonMap(row['cast'])['id'];
    final target = _flightTarget(row);
    final supported =
        target['self'] == true &&
        (all.any(
              (other) =>
                  other != row &&
                  integer(other['seconds']) > 0 &&
                  _flightTarget(other)['self'] == true,
            ) ||
            levitations.any(
              (other) =>
                  other['affected'] == true &&
                  (integer(other['seconds']) > 0 || other['settled'] == null),
            ));
    return _section('浪涌飞行术', [
      note(
        '随机结果 ${row['targetRoll']} · ${target['name']} · 飞行速度 60 尺 · 剩余 ${row['seconds']} 秒',
      ),
      Wrap(
        spacing: 8,
        runSpacing: 8,
        children: [
          if (row['applied'] != true && integer(row['seconds']) > 0)
            actionButton(
              '同步飞行 · ${target['name']}',
              busy
                  ? null
                  : () => _confirmed(
                      context,
                      '同步飞行',
                      '确认已在 ${target['name']} 的角色卡登记飞行速度和持续时间。',
                      'wild-surge-flight-applied',
                      {'castId': id, 'appliedOnTarget': true},
                    ),
            ),
          if (integer(row['seconds']) > 0)
            actionButton(
              '记录飞行术被驱散',
              busy
                  ? null
                  : () => _confirmed(
                      context,
                      '驱散飞行术',
                      '确认这道飞行术已成功被驱散。',
                      'wild-surge-flight-dispelled',
                      {'castId': id, 'dispelResolved': true},
                    ),
            )
          else
            actionButton(
              '结算飞行术结束 · ${target['name']}',
              busy
                  ? null
                  : () => _flightLanding(context, id, target, supported),
            ),
        ],
      ),
    ]);
  }

  Future<void> _flightLanding(
    BuildContext context,
    Object? id,
    Json target,
    bool supported,
  ) async {
    String outcome = supported ? 'supported' : 'grounded', detail = '';
    double? distance;
    bool confirmed = false, slowFall = false;
    final self = target['self'] == true;
    final choice = await settlementDialog(
      context,
      title: '${target['name']} · 飞行术结束',
      submit: '结算落地',
      fields: (refresh) => [
        if (supported) note('另一道飞行术或浮空术仍能支撑角色。'),
        selector(
          '落地结果',
          outcome,
          {
            'grounded': '已在地面',
            'supported': '受到其他效果或物体支撑',
            'feather-fall': '羽落术保护',
            if (!supported) 'fall': '发生坠落',
          },
          (value) {
            outcome = value ?? 'grounded';
            confirmed = false;
            refresh();
          },
        ),
        if (outcome == 'fall') ...[
          settlementInput('实际坠落距离（尺）', (value) {
            distance = double.tryParse(value.trim());
            confirmed = false;
            refresh();
          }, limit: 10),
          if (self && surge['slowFall'] == true)
            settlementCheck('使用反应发动轻身坠', slowFall, (value) {
              slowFall = value;
              confirmed = false;
              refresh();
            }),
          if (self && distance != null && distance!.isFinite && distance! >= 10)
            note('本卡将掷 ${(distance! ~/ 10).clamp(0, 20)}d6 坠落伤害。'),
        ],
        settlementInput('场景中的落地或保护说明', (value) {
          detail = value.trim();
          confirmed = false;
          refresh();
        }, limit: 300),
        settlementCheck(self ? '已核对当前落地情形' : '已在目标卡完成应有的落地及承伤结算', confirmed, (
          value,
        ) {
          confirmed = value;
          refresh();
        }),
      ],
      selection: () {
        final feet = distance;
        if (!confirmed ||
            detail.isEmpty ||
            (outcome == 'fall' &&
                (feet == null || !feet.isFinite || feet <= 0 || feet > 100000)))
          return null;
        return {
          'castId': id,
          'outcome': outcome,
          'note': detail,
          'resolvedInScene': true,
          if (outcome == 'fall') ...{
            'distance': feet,
            if (self && slowFall) 'slowFall': true,
          },
        };
      },
    );
    if (choice != null && context.mounted)
      await command('wild-surge-flight-land', choice);
  }

  Widget _polymorph(BuildContext context, Json row, Json form) {
    final id = jsonMap(row['cast'])['id'];
    final pending = row['outcome'] == 'pending-save';
    final roll = jsonMap(pending ? surge['polymorphSave'] : row['save']);
    final used = records(roll['saveSpellAdjustments']);
    final available = {..._saveSpells}
      ..removeWhere(
        (key, label) => used.any((effect) => effect['spellId'] == key),
      );
    return _section('浪涌变形术 · 四环', [
      if (roll.isNotEmpty) note('感知豁免 · ${roll['total']} / DC ${row['dc']}'),
      for (final item in used)
        note(
          '${item['caster']} · ${_saveSpells[item['spellId']]} · ${item['adjustment']}',
        ),
      if (pending) ...[
        note('先完成适用的加减值或重掷，再确认本次豁免。'),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            if (available.isNotEmpty)
              actionButton(
                '应用场景中的豁免法术',
                busy || roll.isEmpty
                    ? null
                    : () => _adjustSave(context, id, roll['id'], available),
              ),
            if (surge['polymorphGenius'] is int && roll.isNotEmpty)
              actionButton(
                '追加灵光一闪',
                busy
                    ? null
                    : () => applyGeniusAfter(
                        context,
                        command,
                        {'kind': 'save', 'rollId': roll['id']},
                        integer(roll['total']),
                        integer(surge['polymorphGenius']),
                      ),
              ),
            actionButton(
              '确认豁免并落实结果',
              busy || roll.isEmpty
                  ? null
                  : () => command('wild-surge-polymorph-resolve', {
                      'castId': id,
                      'rollId': roll['id'],
                    }),
              primary: true,
            ),
          ],
        ),
      ] else if (form.isNotEmpty && form['id'] == id) ...[
        note(
          '绵羊生命 ${form['currentHp']} / ${jsonMap(form['form'])['maxHp']} · 剩余 ${form['remainingSeconds']} 秒',
        ),
        actionButton(
          '登记驱散并恢复原形',
          busy
              ? null
              : () => _confirmed(
                  context,
                  '驱散变形术',
                  '确认这道变形术已成功被驱散。',
                  'wild-surge-polymorph-dispelled',
                  {'castId': id, 'dispelResolved': true},
                ),
        ),
      ],
    ]);
  }

  Future<void> _adjustSave(
    BuildContext context,
    Object? castId,
    Object? rollId,
    Map<String, String> available,
  ) async {
    String spell = available.keys.first, caster = '', source = '';
    bool active = false, unused = false;
    final choice = await settlementDialog(
      context,
      title: '为这次感知豁免加减法术骰',
      submit: '掷 1d4 并调整豁免',
      fields: (refresh) => [
        selector('场景法术', spell, available, (value) {
          spell = value ?? spell;
          active = false;
          unused = false;
          refresh();
        }),
        settlementInput('施法者名称', (value) {
          caster = value.trim();
          active = false;
          refresh();
        }),
        settlementInput('该施法的场景回执', (value) {
          source = value.trim();
          active = false;
          refresh();
        }),
        settlementCheck('该法术在本次豁免时生效，且施法者仍在维持专注', active, (value) {
          active = value;
          refresh();
        }),
        if (spell == 'resistance')
          settlementCheck('该抵抗术尚未消耗，本次使用后结束', unused, (value) {
            unused = value;
            refresh();
          }),
      ],
      selection: () =>
          caster.isNotEmpty &&
              source.isNotEmpty &&
              active &&
              (spell != 'resistance' || unused)
          ? {
              'castId': castId,
              'rollId': rollId,
              'spellId': spell,
              'caster': caster,
              'source': source,
              'activeDuringSave': true,
              'concentrationConfirmed': true,
              if (spell == 'resistance') 'resistanceUnused': true,
            }
          : null,
    );
    if (choice != null && context.mounted)
      await command('wild-surge-polymorph-save-spell', choice);
  }

  Widget _section(String title, List<Widget> children) => Padding(
    padding: const EdgeInsets.only(top: 12),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        PanelTitle(Icons.auto_awesome_outlined, title, color: arcane),
        ...children,
      ],
    ),
  );

  Future<void> _confirmed(
    BuildContext context,
    String title,
    String detail,
    String action,
    Json payload,
  ) async {
    if (await confirm(context, title, detail, action: '确认') &&
        context.mounted) {
      await command(action, payload);
    }
  }
}
