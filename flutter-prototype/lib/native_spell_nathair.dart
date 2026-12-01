import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

class NativeNathairArea extends StatelessWidget {
  const NativeNathairArea({
    super.key,
    required this.flow,
    required this.command,
    required this.busy,
    required this.language,
  });

  final Json flow;
  final SettleSpell command;
  final bool busy;
  final DesktopLanguage language;

  @override
  Widget build(BuildContext context) {
    final l = language.text;
    final pulse = jsonMap(flow['pulse']), effect = jsonMap(flow['effect']);
    final number = integer(pulse['number']),
        movement = integer(pulse['movement']);
    final earlier = flow['active'] != true || flow['newTurn'] == true;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        PanelTitle(
          Icons.crop_square,
          l('恶作剧区域 · 20 尺方体', 'Mischief area · 20-ft cube'),
          color: arcane,
        ),
        if (pulse.isNotEmpty) ...[
          note(
            '${l('区域中心', 'Cube center')} · ${pulse['center']}'
            '${movement > 0 ? l(' · 移动 $movement 尺', ' · Moved $movement ft') : ''}',
          ),
          V4Text(
            '${earlier ? '${l('已记录的效果', 'Recorded effect')} · ' : ''}'
            'd4 = ${pulse['face']} · ${pairedRuleText(effect['label'], language)}',
            color: arcane,
          ),
          if (pairedRuleText(effect['result'], language)
              case final String description)
            note(description),
        ],
        if (flow['pending'] == true)
          note(l('请先处理本次区域豁免。', 'Settle the current area saves first.')),
        if (flow['canRoll'] == true)
          actionButton(
            pulse.isEmpty
                ? l('放置区域 · 掷 d4', 'Place cube · Roll d4')
                : l('回合开始 · 掷 d4', 'Start of turn · Roll d4'),
            busy ? null : () => _roll(context, number),
            primary: true,
          ),
        if (flow['canRegister'] == true)
          Wrap(
            spacing: 7,
            runSpacing: 7,
            children: [
              actionButton(
                l('登记区域目标', 'Register area target'),
                busy ? null : () => _register(context, number),
              ),
              for (final target in records(flow['targets']))
                if (target['removable'] == true)
                  actionButton(
                    l('移除 ${target['name']}', 'Remove ${target['name']}'),
                    busy
                        ? null
                        : () => command('spell-nathair-target', {
                            'number': number,
                            'name': target['name'],
                            'inCube': false,
                            'confirmed': true,
                          }),
                  ),
            ],
          ),
      ],
    );
  }

  Future<void> _roll(BuildContext context, int previous) async {
    final l = language.text;
    final first = previous == 0;
    var move = false, center = '';
    int? feet = 5;
    final data = await settlementDialog(
      context,
      title: first
          ? l('放置恶作剧区域', 'Place the Mischief cube')
          : l('回合开始 · 恶作剧区域', 'Start of turn · Mischief cube'),
      submit: l('掷 d4', 'Roll d4'),
      fields: (refresh) => [
        if (!first)
          settlementCheck(l('掷骰前移动区域', 'Move the cube before rolling'), move, (
            value,
          ) {
            move = value;
            refresh();
          }),
        if (first || move)
          settlementInput(
            l(
              first ? '区域中心' : '新的区域中心',
              first ? 'Cube center' : 'New cube center',
            ),
            (value) {
              center = value.trim();
              refresh();
            },
            initial: center,
            limit: 120,
          ),
        if (move)
          settlementInput(
            l('移动距离（尺）', 'Distance moved (ft)'),
            (value) {
              feet = int.tryParse(value);
              refresh();
            },
            initial: '${feet ?? ''}',
            numeric: true,
            limit: 2,
          ),
      ],
      selection: () {
        if (((first || move) && center.isEmpty) ||
            (move && (feet == null || feet! < 1 || feet! > 10)))
          return null;
        return {
          'number': previous + 1,
          'event': first
              ? {'kind': 'place', 'center': center, 'visibleInRange': true}
              : move
              ? {
                  'kind': 'move',
                  'center': center,
                  'feet': feet,
                  'turnStarted': true,
                }
              : {'kind': 'stay', 'turnStarted': true},
        };
      },
    );
    if (context.mounted && data != null)
      await command('spell-nathair-pulse', data);
  }

  Future<void> _register(BuildContext context, int number) async {
    final l = language.text;
    var name = '';
    final data = await settlementDialog(
      context,
      title: l('登记区域目标', 'Register area target'),
      submit: l('登记目标', 'Register creature'),
      fields: (refresh) => [
        settlementInput(
          l('区域内的生物名称（选填）', 'Creature name in the cube (optional)'),
          (value) {
            name = value.trim();
            refresh();
          },
        ),
      ],
      selection: () => {
        'number': number,
        'name': tableTargetName(
          name,
          language,
          number: 1,
          existing: records(flow['targets']).map((row) => '${row['name']}'),
        ),
        'inCube': true,
        'confirmed': true,
      },
    );
    if (context.mounted && data != null)
      await command('spell-nathair-target', data);
  }
}
