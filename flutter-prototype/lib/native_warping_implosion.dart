import 'package:flutter/material.dart';

import 'character.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

class NativeWarpingImplosion extends StatelessWidget {
  const NativeWarpingImplosion({
    super.key,
    required this.view,
    required this.command,
    required this.busy,
  });
  final Json view;
  final SettleSpell command;
  final bool busy;

  Json get sorcerer => jsonMap(jsonMap(view['classActions'])['sorcerer']);
  Json get state => jsonMap(sorcerer['implosion']);

  @override
  Widget build(BuildContext context) {
    final sources = records(sorcerer['actionSources']);
    final points = integer(sorcerer['availablePoints']);
    final repeat = state['used'] == true;
    final plane = jsonMap(
      jsonMap(sorcerer['surge'])['planarPosition'],
    )['plane'];
    final history = records(state['records']);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const PanelTitle(Icons.blur_circular, '扭曲爆裂', color: arcane),
        note('传送至 120 尺内可见空位。原处 30 尺内生物各掷力量豁免。失败受 3d10 力场伤害并被拉近，成功伤害减半。'),
        Tag(repeat ? '再次使用需 5 术法点 · 剩余 $points' : '长休次数可用', color: arcane),
        if (plane != null) note('当前位面 · $plane'),
        actionButton(
          '传送并爆裂',
          busy || sources.isEmpty || repeat && points < 5
              ? null
              : () => _start(context, sources, repeat, plane),
          primary: true,
        ),
        for (final record in history) _receipt(context, record),
      ],
    );
  }

  Widget _receipt(BuildContext context, Json record) {
    final targets = records(record['targets']);
    final total = targets.where((row) => row['applied'] == true).length;
    return V4Panel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          note('${record['from']} → ${record['to']} · ${record['feet']} 尺'),
          Tag(
            '3d10 [${jsonList(record['dice']).join(' / ')}] = ${record['base']} · 力量 DC ${record['dc']}',
            color: arcane,
          ),
          if (targets.isNotEmpty) note('已处理 $total / ${targets.length} 个目标'),
          for (final (index, target) in targets.indexed) ...[
            const Divider(),
            _target(context, record, target, index),
          ],
        ],
      ),
    );
  }

  Widget _target(BuildContext context, Json record, Json target, int index) {
    final save = jsonMap(target['save']);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          '${target['name']}',
          style: const TextStyle(fontWeight: FontWeight.bold),
        ),
        if (save.isEmpty)
          actionButton(
            '结算力量豁免',
            busy ? null : () => _save(context, record, target, index),
          )
        else ...[
          note(
            [
              if (save['automaticFailure'] != null)
                '自动失败'
              else
                '豁免 ${save['total']} / DC ${record['dc']} · ${save['passed'] == true ? '成功' : '失败'}',
              '${save['damage']} 点力场伤害',
              if ('${save['pullTo'] ?? ''}'.isNotEmpty) '拉至 ${save['pullTo']}',
            ].join(' · '),
          ),
          if (target['applied'] == true)
            note('效果已应用', color: success)
          else
            actionButton(
              '伤害与拉拽已应用',
              busy
                  ? null
                  : () => command('implosion-applied', {
                      'id': record['id'],
                      'index': index,
                      'appliedToTarget': true,
                    }),
            ),
        ],
      ],
    );
  }

  Future<void> _start(
    BuildContext context,
    List<Json> sources,
    bool repeat,
    Object? plane,
  ) async {
    var from = '', to = '', list = '';
    double? feet = 120;
    var visible = false, all = false, spend = false, notCharmer = false;
    final charmed = jsonMap(view['spellCasting'])['charmed'] == true;
    var source = '${sources.first['id']}';
    List<String> targets() => list
        .split(RegExp(r'[\r\n,，]+'))
        .map((name) => name.trim())
        .where((name) => name.isNotEmpty)
        .toList();
    final event = await settlementDialog(
      context,
      title: '扭曲爆裂 · 传送与原处目标',
      submit: '传送并掷 3d10',
      fields: (refresh) => [
        selector(
          '动作来源',
          source,
          {for (final row in sources) '${row['id']}': ruleName(row)},
          (value) {
            if (value != null) source = value;
            refresh();
          },
        ),
        settlementInput('原位置', (value) {
          from = value.trim();
          all = false;
          refresh();
        }, limit: 160),
        settlementInput('目的地', (value) {
          to = value.trim();
          visible = false;
          refresh();
        }, limit: 160),
        settlementInput(
          '传送距离（尺）',
          (value) {
            feet = double.tryParse(value);
            visible = false;
            refresh();
          },
          numeric: true,
          decimal: true,
          initial: '120',
          limit: 8,
        ),
        if (plane != null) note('目的地位于同一位面 · $plane'),
        settlementCheck('目的地可见且未被占据', visible, (value) {
          visible = value;
          refresh();
        }),
        settlementInput(
          '原处 30 尺内的生物（每行一个）',
          (value) {
            list = value;
            all = false;
            notCharmer = false;
            refresh();
          },
          limit: 6440,
          lines: 3,
        ),
        settlementCheck('已列出原处范围内所有生物', all, (value) {
          all = value;
          refresh();
        }),
        if (charmed && targets().isNotEmpty)
          settlementCheck('受影响的生物均不是魅惑来源', notCharmer, (value) {
            notCharmer = value;
            refresh();
          }),
        if (repeat)
          settlementCheck('消耗 5 术法点再次使用', spend, (value) {
            spend = value;
            refresh();
          }),
      ],
      selection: () {
        final distance = feet;
        final names = targets();
        if (from.isEmpty ||
            to.isEmpty ||
            distance == null ||
            !distance.isFinite ||
            distance < 0 ||
            distance > 120 ||
            !visible ||
            !all ||
            repeat && !spend ||
            charmed && names.isNotEmpty && !notCharmer ||
            names.length > 40 ||
            names.any((name) => name.length > 160) ||
            names.map((name) => name.toLowerCase()).toSet().length !=
                names.length)
          return null;
        final picked = sources.firstWhere((row) => row['id'] == source);
        return {
          'source': picked['source'],
          if (picked['wildActionId'] != null)
            'wildActionId': picked['wildActionId'],
          if (plane != null) 'destinationPlane': plane,
          'from': from,
          'to': to,
          'feet': distance,
          'targets': names,
          'visibleUnoccupied': true,
          'allCreaturesWithin30': true,
          'spendPoints': repeat,
          'targetNotCharmer': notCharmer,
        };
      },
    );
    if (context.mounted && event != null)
      await command('warping-implosion', event);
  }

  Future<void> _save(
    BuildContext context,
    Json record,
    Json target,
    int index,
  ) async {
    var mode = 'normal', condition = '', pullTo = '';
    var closest = false, immune = false, resistant = false, vulnerable = false;
    int? bonus = 0;
    final data = await settlementDialog(
      context,
      title: '${target['name']} · 扭曲爆裂',
      submit: '结算目标豁免',
      fields: (refresh) => [
        note('力量 DC ${record['dc']} · 基础力场伤害 ${record['base']}'),
        selector(
          '自动失败状态',
          condition,
          const {
            '': '无',
            'paralyzed': '麻痹',
            'petrified': '石化',
            'stunned': '震慑',
            'unconscious': '昏迷',
          },
          (value) {
            condition = value ?? '';
            refresh();
          },
        ),
        if (condition.isEmpty) ...[
          settlementInput(
            '力量豁免调整值',
            (value) {
              bonus = value.trim().isEmpty ? 0 : int.tryParse(value);
              refresh();
            },
            numeric: true,
            signed: true,
            initial: '${bonus ?? ''}',
            limit: 4,
          ),
          selector('目标投掷方式', mode, settlementModes, (value) {
            mode = value ?? 'normal';
            refresh();
          }),
        ],
        settlementInput('失败时拉拽落点', (value) {
          pullTo = value.trim();
          closest = false;
          refresh();
        }, limit: 160),
        settlementCheck('落点沿直线指向原位置，且为最近的可用空位', closest, (value) {
          closest = value;
          refresh();
        }),
        settlementCheck('力场抗性', resistant, (value) {
          resistant = value;
          refresh();
        }),
        settlementCheck('力场免疫', immune, (value) {
          immune = value;
          refresh();
        }),
        settlementCheck('力场易伤', vulnerable, (value) {
          vulnerable = value;
          refresh();
        }),
      ],
      selection: () {
        final modifier = condition.isNotEmpty ? 0 : bonus;
        if (!closest ||
            pullTo.isEmpty ||
            modifier == null ||
            modifier.abs() > 100)
          return null;
        return {
          'id': record['id'],
          'index': index,
          'bonus': modifier,
          'advantage': condition.isEmpty && mode == 'advantage',
          'disadvantage': condition.isEmpty && mode == 'disadvantage',
          if (condition.isNotEmpty) 'automaticFailure': condition,
          'pullTo': pullTo,
          'closestUnoccupied': true,
          'immune': immune,
          'resistant': resistant,
          'vulnerable': vulnerable,
        };
      },
    );
    if (context.mounted && data != null) await command('implosion-save', data);
  }
}
