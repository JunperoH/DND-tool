import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

class NativeSorcererOrigins extends StatelessWidget {
  const NativeSorcererOrigins({
    super.key,
    required this.ability,
    required this.view,
    required this.command,
    required this.busy,
  });
  static const supported = {
    'dragon-wings',
    'otherworldly-wings',
    'unearthly-recovery',
    'sorcerous-restoration',
    'storm-guide',
    'wind-soul',
    'bastion-of-law',
  };
  final String ability;
  final Json view;
  final SettleSpell command;
  final bool busy;

  Json get combat => jsonMap(view['classActions']);
  Json get origin => jsonMap(jsonMap(combat['sorcerer'])['features']);
  bool get action =>
      !busy &&
      combat['ownTurn'] == true &&
      combat['cannotAct'] != true &&
      integer(jsonMap(view['vitals'])['hp']) > 0;
  bool get bonus => action && combat['bonusUsed'] != true;
  Map<String, String> get actionSources => {
    if (origin['normalAction'] == true) 'normal': '普通动作',
    if (origin['fighterAction'] == true) 'surge': '动作如潮的额外动作',
  };

  @override
  Widget build(BuildContext context) => switch (ability) {
    'dragon-wings' => _wings(context, dragon: true),
    'otherworldly-wings' => _wings(context, dragon: false),
    'unearthly-recovery' => _recovery(),
    'sorcerous-restoration' => note(
      '短休会自动恢复最多 4 点术法点。当前可恢复 ${integer(jsonMap(origin['points'])['used']).clamp(0, 4)} 点。',
    ),
    'storm-guide' => _storm(context),
    'wind-soul' => _windSoul(context),
    'bastion-of-law' => _bastion(context),
    _ => const SizedBox.shrink(),
  };

  Widget _panel(String title, List<Widget> children) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      PanelTitle(Icons.auto_awesome_outlined, title, color: arcane),
      ...children,
    ],
  );

  Widget _wings(BuildContext context, {required bool dragon}) {
    final wings = jsonMap(origin[dragon ? 'dragonWings' : 'wings']);
    final visible = wings.isNotEmpty;
    final name = dragon ? '龙翼' : '神圣之翼';
    final appearance = const {
      'eagle': '鹰翼',
      'bat': '蝠翼',
      'dragonfly': '蜻蜓翼',
      'spectral': '光谱羽翼',
    }[wings['appearance']];
    return _panel(name, [
      note(
        visible
            ? '已展开 · 飞行 ${origin[dragon ? 'dragonSpeed' : 'divineSpeed']} 尺${appearance == null ? '' : ' · $appearance'}'
            : '目前收起。',
      ),
      if (dragon)
        note('飞行速度等于当前速度。空中失去飞行能力时按坠落处理。')
      else
        note('羽翼在失能、死亡或主动收起时消失。'),
      actionButton(
        '${visible ? '收起' : '展开'}$name · 附赠动作',
        !bonus
            ? null
            : () async {
                if (dragon && !visible) {
                  await _manifestDragon(context);
                } else {
                  await command(ability, {
                    'manifest': !visible,
                    'bonusAvailable': true,
                  });
                }
              },
        primary: true,
      ),
    ]);
  }

  Future<void> _manifestDragon(BuildContext context) async {
    final worn = records(origin['armor']);
    bool fitted = worn.isEmpty;
    String? clothing;
    final choice = await settlementDialog(
      context,
      title: '展开龙翼',
      submit: '消耗附赠动作并展开',
      fields: (refresh) => [
        if (worn.isNotEmpty)
          settlementCheck(
            '已确认穿戴的护甲允许展开龙翼 · ${worn.map((row) => row['name']).join('、')}',
            fitted,
            (value) {
              fitted = value;
              refresh();
            },
          ),
        selector(
          '衣物处理',
          clothing,
          const {'adapted': '衣物已适配或没有遮挡', 'damage-accepted': '接受不适配衣物可能破损'},
          (value) {
            clothing = value;
            refresh();
          },
        ),
      ],
      selection: () => fitted && clothing != null
          ? {
              'manifest': true,
              'bonusAvailable': true,
              'clothing': clothing,
              'armorKeys': worn.map((row) => row['key']).toList(),
            }
          : null,
    );
    if (choice != null && context.mounted)
      await command('dragon-wings', choice);
  }

  Widget _recovery() {
    final vitals = jsonMap(view['vitals']);
    final maximum = integer(vitals['maxHp']);
    final usable = _remaining(jsonMap(origin['recovery']));
    final belowHalf = integer(vitals['hp']) * 2 < maximum;
    return _panel('神秘复原', [
      note('生命低于上限一半时，以附赠动作恢复 ${maximum ~/ 2} 点生命。每次长休后可用一次。'),
      if (usable == 0) note('本次已使用。'),
      actionButton(
        '恢复 ${maximum ~/ 2} 点生命',
        !bonus || !belowHalf || usable == 0
            ? null
            : () => command('unearthly-recovery', {'bonusAvailable': true}),
        primary: true,
      ),
    ]);
  }

  Widget _storm(BuildContext context) {
    final storm = jsonMap(origin['stormGuide']);
    final wind = jsonMap(storm['wind']);
    final rain = storm['rain'] == true;
    return _panel('风暴导向', [
      if (rain) note('降雨在你周围 20 尺内停止，范围随你移动。'),
      if (wind.isNotEmpty)
        note('风向 ${wind['direction']} · 还需 ${wind['ownEnds']} 次自身回合结束'),
      Wrap(
        spacing: 8,
        runSpacing: 8,
        children: [
          if (rain)
            actionButton(
              '结束停雨 · 附赠动作',
              bonus ? () => command('storm-guide', {'mode': 'end-rain'}) : null,
            )
          else
            actionButton(
              '令附近停雨 · 动作',
              action && actionSources.isNotEmpty
                  ? () => _stopRain(context)
                  : null,
            ),
          actionButton(
            '改变已有风向 · 附赠动作',
            bonus ? () => _guideWind(context) : null,
          ),
        ],
      ),
    ]);
  }

  Future<void> _stopRain(BuildContext context) async {
    final sources = actionSources;
    String source = sources.keys.first;
    bool raining = false;
    final choice = await settlementDialog(
      context,
      title: '停止近处降雨',
      submit: '消耗动作并停止降雨',
      fields: (refresh) => [
        note('20 尺半径的球形范围内停止降雨，范围随角色移动。'),
        selector('动作来源', source, sources, (value) {
          source = value ?? source;
          refresh();
        }),
        settlementCheck('角色所在地点目前正在下雨', raining, (value) {
          raining = value;
          refresh();
        }),
      ],
      selection: () =>
          raining ? {'mode': 'rain', 'raining': true, 'source': source} : null,
    );
    if (choice != null && context.mounted) await command('storm-guide', choice);
  }

  Future<void> _guideWind(BuildContext context) async {
    String direction = '';
    bool windy = false;
    final choice = await settlementDialog(
      context,
      title: '改变风向',
      submit: '消耗附赠动作并改变风向',
      fields: (refresh) => [
        note('调整 100 尺内现有的风向，风速保持原值。'),
        settlementInput('指定风向', (value) {
          direction = value.trim();
          refresh();
        }),
        settlementCheck('当前场景有风', windy, (value) {
          windy = value;
          refresh();
        }),
      ],
      selection: () => windy && direction.isNotEmpty
          ? {'mode': 'wind', 'windy': true, 'direction': direction}
          : null,
    );
    if (choice != null && context.mounted) await command('storm-guide', choice);
  }

  Widget _windSoul(BuildContext context) {
    final wind = jsonMap(origin['windSoul']);
    final share = jsonMap(wind['share']);
    final active = integer(share['remaining']) > 0;
    return _panel('清风之灵', [
      note('当前飞行速度 · ${origin['windSpeed']} 尺'),
      if (active) ...[
        note(
          '共享飞行 · ${jsonList(share['targets']).join('、')} · 剩余 ${share['remaining']} 秒',
        ),
        actionButton(
          '推进共享飞行时间',
          busy ? null : () => _windTime(context, integer(share['remaining'])),
        ),
      ],
      actionButton(
        '指定共享飞行的生物',
        action && actionSources.isNotEmpty && wind['used'] != true
            ? () => _shareWind(context)
            : null,
        primary: true,
      ),
      if (wind['used'] == true) note('短休或长休后可以再次共享飞行。'),
    ]);
  }

  Future<void> _shareWind(BuildContext context) async {
    final limit = integer(origin['windLimit']);
    final sources = actionSources;
    String source = sources.keys.first;
    final targets = <String>[];
    bool confirmed = false;
    final choice = await settlementDialog(
      context,
      title: '清风之灵 · 共享飞行',
      submit: '授予飞行',
      fields: (refresh) => [
        note('选择 30 尺内至多 $limit 个生物。它们及你自己的飞行速度为 30 尺，持续一小时。'),
        selector('动作来源', source, sources, (value) {
          source = value ?? source;
          refresh();
        }),
        for (var i = 0; i < targets.length; i++)
          settlementInput('受影响的生物 ${i + 1} 名称（选填）', (value) {
            targets[i] = value.trim();
            confirmed = false;
            refresh();
          }),
        if (targets.length < limit)
          actionButton('添加生物', () {
            targets.add('');
            confirmed = false;
            refresh();
          }),
        if (targets.isNotEmpty)
          actionButton('移除最后一个生物', () {
            targets.removeLast();
            confirmed = false;
            refresh();
          }),
        settlementCheck('已核对所选生物均在 30 尺内', confirmed, (value) {
          confirmed = value;
          refresh();
        }),
      ],
      selection: () {
        final names = [
          for (final (index, name) in targets.indexed)
            tableTargetName(name, context.language, number: index + 1),
        ];
        return confirmed &&
                names.map((name) => name.toLowerCase()).toSet().length ==
                    names.length
            ? {'source': source, 'targets': names, 'within30': true}
            : null;
      },
    );
    if (choice != null && context.mounted) await command('wind-soul', choice);
  }

  Future<void> _windTime(BuildContext context, int remaining) async {
    int? seconds = remaining;
    final choice = await settlementDialog(
      context,
      title: '推进共享飞行时间',
      submit: '登记经过的时间',
      fields: (refresh) => [
        settlementInput(
          '场景中经过的秒数',
          (value) {
            seconds = int.tryParse(value);
            refresh();
          },
          initial: '$remaining',
          numeric: true,
          limit: 7,
        ),
      ],
      selection: () => seconds != null && seconds! > 0 && seconds! <= 2592000
          ? {'seconds': seconds, 'elapsedInGame': true}
          : null,
    );
    if (choice != null && context.mounted)
      await command('wind-soul-time', choice);
  }

  Widget _bastion(BuildContext context) {
    final ward = jsonMap(origin['bastion']);
    final remaining = integer(ward['remaining']);
    final points = _remaining(jsonMap(origin['points'])).clamp(0, 5);
    return _panel('律法壁垒', [
      if (ward.isNotEmpty) note('${ward['name']} · 剩余 ${ward['remaining']}d8'),
      if (jsonMap(ward['last']) case final Json last when last.isNotEmpty)
        note('上次减伤 · ${jsonList(last['dice']).join(' + ')} = ${last['total']}'),
      Wrap(
        spacing: 8,
        runSpacing: 8,
        children: [
          actionButton(
            '消耗术法点并设立壁垒',
            !action || actionSources.isEmpty || points == 0
                ? null
                : () => _createWard(context, points),
            primary: true,
          ),
          if (ward['target'] == 'other' && remaining > 0)
            actionButton(
              '为目标掷壁垒减伤',
              busy ? null : () => _wardDice(context, ward),
            ),
        ],
      ),
    ]);
  }

  Future<void> _createWard(BuildContext context, int maximum) async {
    final sources = actionSources;
    String source = sources.keys.first, target = 'self', name = '';
    double? feet;
    int points = 1;
    bool visible = false, replace = false;
    final existing = integer(jsonMap(origin['bastion'])['remaining']) > 0;
    final choice = await settlementDialog(
      context,
      title: '设立律法壁垒',
      submit: '消耗术法点并设立',
      fields: (refresh) => [
        selector('动作来源', source, sources, (value) {
          source = value ?? source;
          refresh();
        }),
        selector('壁垒目标', target, const {'self': '自身', 'other': '可见的其他生物'}, (
          value,
        ) {
          target = value ?? 'self';
          refresh();
        }),
        selector(
          '术法点与壁垒骰',
          points,
          {for (var i = 1; i <= maximum; i++) i: '$i 术法点 · ${i}d8'},
          (value) {
            points = value ?? 1;
            refresh();
          },
        ),
        if (target == 'other') ...[
          settlementInput('生物名称（选填）', (value) {
            name = value.trim();
            visible = false;
            refresh();
          }),
          settlementInput('目标距离（尺）', (value) {
            feet = double.tryParse(value.trim());
            visible = false;
            refresh();
          }, limit: 8),
          settlementCheck('已确认该生物可见且在 30 尺内', visible, (value) {
            visible = value;
            refresh();
          }),
        ],
        if (existing)
          settlementCheck('用新的壁垒替换本次剩余的骰子', replace, (value) {
            replace = value;
            refresh();
          }),
      ],
      selection: () =>
          (!existing || replace) &&
              (target == 'self' ||
                  (visible &&
                      feet != null &&
                      feet!.isFinite &&
                      feet! >= 0 &&
                      feet! <= 30))
          ? {
              'target': target,
              'source': source,
              'points': points,
              'name': target == 'self'
                  ? '自身'
                  : tableTargetName(name, context.language),
              'feet': target == 'self' ? 0 : feet,
              if (target == 'other') 'visible': true,
            }
          : null,
    );
    if (choice != null && context.mounted)
      await command('bastion-of-law', choice);
  }

  Future<void> _wardDice(BuildContext context, Json ward) async {
    int count = 1;
    bool confirmed = false;
    final choice = await settlementDialog(
      context,
      title: '${ward['name']} · 律法壁垒',
      submit: '掷壁垒减伤',
      fields: (refresh) => [
        selector(
          '本次消耗的 d8',
          count,
          {for (var i = 1; i <= integer(ward['remaining']); i++) i: '${i}d8'},
          (value) {
            count = value ?? 1;
            refresh();
          },
        ),
        settlementCheck('目标刚承受伤害，使用掷骰结果减伤', confirmed, (value) {
          confirmed = value;
          refresh();
        }),
      ],
      selection: () => confirmed
          ? {'wardId': ward['id'], 'count': count, 'damageTaken': true}
          : null,
    );
    if (choice != null && context.mounted)
      await command('bastion-external', choice);
  }

  int _remaining(Json value) =>
      (integer(value['max']) - integer(value['used'])).clamp(0, 1000);
}
