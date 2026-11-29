import 'package:flutter/material.dart';

import 'character.dart';
import 'native_spell_settlement.dart';
import 'native_speed_spells.dart';
import 'native_ui.dart';
import 'theme.dart';

const _locomotion = {'walk': '步行／爬行', 'climb': '攀爬', 'swim': '游泳', 'fly': '飞行'};

String _feet(num value) =>
    value == value.toInt() ? '${value.toInt()}' : '$value';

class NativeMovement extends StatelessWidget {
  const NativeMovement({
    super.key,
    required this.tracked,
    required this.plan,
    required this.busy,
    required this.command,
    this.speedEffects = const {},
  });

  final bool tracked, busy;
  final Json plan, speedEffects;
  final SettleSpell command;

  @override
  Widget build(BuildContext context) {
    if (tracked && plan.isEmpty) return const SizedBox.shrink();
    final standing = jsonMap(plan['stand']);
    final walk = jsonMap(jsonMap(plan['modes'])['walk']);
    final sources = records(plan['dashSources']);
    final receipt = jsonMap(plan['last']);
    return V4Panel(
      child: ExpansionTile(
        tilePadding: EdgeInsets.zero,
        title: const PanelTitle(Icons.directions_walk, '移动'),
        subtitle: tracked
            ? note('已用 ${plan['spent']} 尺 · 疾走 ${plan['dashes']} 次')
            : null,
        expandedCrossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (!tracked)
            note('手动模式下，移动距离与时机由桌上裁定。')
          else ...[
            if (walk['remaining'] is num)
              note('步行剩余 ${_feet(walk['remaining'] as num)} 尺', color: arcane),
            if (plan['prone'] == true)
              note(
                standing['speed'] == 0
                    ? '移动速度为 0，当前无法起身。'
                    : standing['cost'] == null
                    ? '起身需要已知的步行速度。'
                    : '倒地 · 起身消耗 ${standing['cost']} 尺移动额度。',
              ),
            if (plan['canMove'] == false) note('普通移动暂不可用。浮空术和困惑术有各自的移动入口。'),
            Wrap(
              spacing: 8,
              runSpacing: 6,
              children: [
                actionButton(
                  '记录移动',
                  busy || plan['canMove'] != true ? null : () => _move(context),
                  primary: true,
                ),
                actionButton(
                  '使用动作疾走',
                  busy || sources.isEmpty
                      ? null
                      : () => _dash(context, sources),
                ),
                if (plan['prone'] == true)
                  actionButton(
                    '起身',
                    busy || standing['ready'] != true
                        ? null
                        : () => _stand(context, standing['cost']),
                  ),
              ],
            ),
            if (receipt['summary'] is String)
              note('${receipt['summary']}', color: success),
          ],
          if (speedEffects.isNotEmpty)
            for (final kind in const ['haste', 'longstrider'])
              NativeSpeedSpell(
                kind: kind,
                plan: jsonMap(speedEffects[kind]),
                busy: busy,
                command: command,
                external: speedEffects['canReceive'] == true,
              ),
        ],
      ),
    );
  }

  Future<void> _move(BuildContext context) async {
    var mode = 'walk', range = '5', route = '';
    var walking = false, difficult = false, confirmed = false;
    Json detail() =>
        jsonMap(jsonMap(plan[walking ? 'walking' : 'modes'])[mode]);
    final prone = plan['prone'] == true;
    num cost(num distance) =>
        distance *
        (1 +
            integer(detail()['extraCost']) +
            (prone ? 1 : 0) +
            (difficult ? 1 : 0));
    final fields = await settlementDialog(
      context,
      title: '记录一段移动',
      submit: '消耗移动额度',
      fields: (refresh) {
        void edited() {
          confirmed = false;
          refresh();
        }

        final distance = num.tryParse(range.trim());
        final current = detail();
        final remaining = current['remaining'];
        return [
          selector('使用速度', mode, _locomotion, (value) {
            mode = value ?? mode;
            walking = false;
            edited();
          }),
          if (mode == 'climb' || mode == 'swim')
            settlementCheck('使用步行速度', walking, (value) {
              walking = value;
              edited();
            }),
          if (remaining is num && current['speed'] is num)
            note(
              '当前速度 ${_feet(current['speed'] as num)} 尺 · 该速度剩余 ${_feet(remaining)} 尺',
              color: arcane,
            )
          else
            note('该方式需要已记录的速度来源。'),
          settlementInput(
            '移动距离（尺）',
            (value) {
              range = value;
              edited();
            },
            initial: range,
            numeric: true,
            decimal: true,
            limit: 11,
          ),
          settlementCheck('这段路线是困难地形', difficult, (value) {
            difficult = value;
            edited();
          }),
          if (prone && mode == 'fly')
            note('请先起身再飞行。', color: danger)
          else if (distance != null && distance.isFinite && distance > 0)
            note(
              '本段消耗 ${_feet(cost(distance))} 尺。${prone ? '已计入倒地爬行。' : ''}',
              color: remaining is num && cost(distance) > remaining
                  ? danger
                  : muted,
            ),
          settlementInput(
            '路线与终点',
            (value) {
              route = value;
              edited();
            },
            limit: 300,
            lines: 2,
          ),
          settlementCheck('已核对路线通行、空间与地图位置', confirmed, (value) {
            confirmed = value;
            refresh();
          }),
        ];
      },
      selection: () {
        final distance = num.tryParse(range.trim()),
            remaining = detail()['remaining'];
        if (!confirmed ||
            route.trim().isEmpty ||
            (prone && mode == 'fly') ||
            distance == null ||
            !distance.isFinite ||
            distance <= 0 ||
            distance > 10000 ||
            remaining is! num ||
            cost(distance) > remaining)
          return null;
        return {
          'locomotion': mode,
          'walkingSpeed': walking,
          'feet': distance,
          'difficult': difficult,
          'route': route.trim(),
          'pathConfirmed': true,
        };
      },
    );
    if (context.mounted && fields != null)
      await command('ordinary-move', fields);
  }

  Future<void> _dash(BuildContext context, List<Json> sources) async {
    var id = '${sources.first['id']}';
    final selected = await settlementDialog(
      context,
      title: '使用动作疾走',
      submit: '消耗所选动作',
      fields: (refresh) => [
        selector(
          '疾走动作来源',
          id,
          {
            for (final source in sources)
              '${source['id']}': '${source['name']}',
          },
          (value) {
            id = value ?? id;
            refresh();
          },
        ),
        note('本回合增加一份等于当前速度的移动额度。已移动的距离仍计入本回合。'),
      ],
      selection: () {
        final source = sources.firstWhere((source) => source['id'] == id);
        return {
          'source': source['source'],
          if (source['wildActionId'] != null)
            'wildActionId': source['wildActionId'],
        };
      },
    );
    if (context.mounted && selected != null)
      await command('ordinary-dash', selected);
  }

  Future<void> _stand(BuildContext context, Object? cost) async {
    if (await confirm(
          context,
          '起身',
          '确认当前位置与效果允许起身。将消耗 $cost 尺移动额度。',
          action: '确认起身',
        ) &&
        context.mounted) {
      await command('stand-up', {'canStand': true});
    }
  }
}
