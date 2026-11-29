import 'package:flutter/material.dart';

import 'character.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

const formSizes = {
  'Tiny': '微型',
  'Small': '小型',
  'Medium': '中型',
  'Large': '大型',
  'Huge': '巨型',
  'Gargantuan': '超巨型',
};

class FormDamageFlags {
  final selected = <String>{};

  Json get choice => {for (final flag in selected) flag: true};

  Widget fields(VoidCallback refresh, {String label = '伤害'}) => Wrap(
    spacing: 7,
    runSpacing: 4,
    children: [
      for (final (type, text) in const [
        ('resistant', '抗性'),
        ('vulnerable', '易伤'),
        ('immune', '免疫'),
      ])
        FilterChip(
          label: Text('$label$text'),
          selected: selected.contains(type),
          onSelected: (value) {
            if (value) {
              selected.add(type);
            } else {
              selected.remove(type);
            }
            refresh();
          },
        ),
    ],
  );
}

class _AreaTarget {
  var name = '', size = 'Medium';
  var inside = false;
}

class NativeShapeSpecialActions extends StatelessWidget {
  const NativeShapeSpecialActions({
    super.key,
    required this.controls,
    required this.druid,
    required this.turn,
    required this.ownTurn,
    required this.busy,
    required this.command,
  });

  final Json controls, druid;
  final int turn;
  final bool ownTurn, busy;
  final SettleSpell command;

  @override
  Widget build(BuildContext context) {
    final shape = jsonMap(druid['shape']);
    final form = jsonMap(shape['form']);
    final swarm = switch (form['id']) {
      'air-elemental' => 'whirlwind',
      'water-elemental' => 'whelm',
      _ => null,
    };
    final swallow = jsonMap(controls['swallow']);
    final sources = {
      for (final source in jsonList(controls['formActionSources']))
        '$source': source == 'surge' ? '动作如潮' : '本回合动作',
    };
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (swarm != null) _area(context, shape, form, swarm, sources),
        if (form['id'] == 'fire-elemental') ...[
          const PanelTitle(Icons.local_fire_department_outlined, '火焰形态'),
          actionButton('记录火焰触发', busy ? null : () => _fire(context, shape)),
        ],
        if (swallow.isNotEmpty) ...[
          const PanelTitle(Icons.pets_outlined, '吞咽'),
          note(
            swallow['used'] == true
                ? '已有吞入的目标。'
                : '对已抓抱的${formSizes[swallow['size']]}或更小的生物进行一次啮咬。命中后吞入目标。',
          ),
          actionButton(
            '选择吞咽目标',
            busy ||
                    sources.isEmpty ||
                    swallow['used'] == true ||
                    records(swallow['targets']).isEmpty
                ? null
                : () => _swallow(context, shape, form, swallow, sources),
          ),
        ],
      ],
    );
  }

  Widget _area(
    BuildContext context,
    Json shape,
    Json form,
    String kind,
    Map<String, String> sources,
  ) {
    final name = kind == 'whirlwind' ? '旋风' : '淹没';
    final en = kind == 'whirlwind' ? 'Whirlwind' : 'Whelm';
    final action = records(
      form['actions'],
    ).where((row) => row['nameEn'] == en).firstOrNull;
    if (action == null) return const SizedBox.shrink();
    final spent = jsonMap(jsonMap(shape['spentActions'])[action['id']]);
    final recharge =
        ownTurn &&
        turn > integer(spent['spentTurn']) &&
        turn != spent['rechargeTurn'];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        PanelTitle(Icons.waves_outlined, name),
        note(
          kind == 'whirlwind'
              ? '共用 3d8+2 钝击骰，各目标分别作 DC 13 力量豁免。'
              : '共用 2d8+4 钝击骰，各目标分别作 DC 15 力量豁免。',
        ),
        if (spent.isEmpty)
          actionButton(
            '施展$name',
            busy || sources.isEmpty
                ? null
                : () => _areaTargets(context, shape, kind, name, sources),
          )
        else ...[
          note('已使用 · 后续自身回合开始时充能 4–6'),
          actionButton(
            '掷 d6 检查${name}充能',
            busy || !recharge
                ? null
                : () => command('wild-shape-recharge', {
                    'shapeId': shape['id'],
                    'actionId': action['id'],
                  }),
          ),
        ],
      ],
    );
  }

  Future<void> _areaTargets(
    BuildContext context,
    Json shape,
    String kind,
    String name,
    Map<String, String> sources,
  ) async {
    var source = sources.keys.first;
    final targets = [_AreaTarget()];
    final choice = await settlementDialog(
      context,
      title: '$name · 选择空间内的生物',
      submit: '使用动作并掷共用伤害',
      fields: (refresh) => [
        selector('动作来源', source, sources, (value) {
          source = value ?? source;
          refresh();
        }),
        for (final (index, target) in targets.indexed) ...[
          settlementInput(
            '范围目标 ${index + 1}',
            (value) {
              target.name = value.trim();
              target.inside = false;
              refresh();
            },
            key: ObjectKey(target),
            initial: target.name,
          ),
          selector('目标 ${index + 1} 体型', target.size, formSizes, (value) {
            target.size = value ?? 'Medium';
            refresh();
          }),
          settlementCheck('目标 ${index + 1} 在元素的空间内', target.inside, (value) {
            target.inside = value;
            refresh();
          }),
          if (targets.length > 1)
            actionButton('移除目标 ${index + 1}', () {
              targets.remove(target);
              refresh();
            }),
        ],
        if (targets.length < 20)
          actionButton('添加范围目标', () {
            targets.add(_AreaTarget());
            refresh();
          }),
      ],
      selection: () {
        final names = targets
            .map((target) => target.name.toLowerCase())
            .toSet();
        if (names.contains('') ||
            names.length != targets.length ||
            targets.any((target) => !target.inside))
          return null;
        return {
          'shapeId': shape['id'],
          'kind': kind,
          'source': source,
          'targets': [
            for (final target in targets)
              {'target': target.name, 'size': target.size, 'inSpace': true},
          ],
        };
      },
    );
    if (context.mounted && choice != null)
      await command('wild-shape-area', choice);
  }

  Future<void> _fire(BuildContext context, Json shape) async {
    var target = '', cause = 'entered-space', confirmed = false;
    final flags = FormDamageFlags();
    bool used() =>
        cause == 'entered-space' &&
        records(druid['fireEntries']).any(
          (entry) =>
              entry['turn'] == turn &&
              '${entry['target']}'.toLowerCase() == target.toLowerCase(),
        );
    bool pending() =>
        cause == 'entered-space' &&
        records(druid['specials']).any(
          (row) =>
              row['kind'] == 'burn' &&
              row['status'] == 'active' &&
              row['result'] != null &&
              row['applied'] != true &&
              '${row['target']}'.toLowerCase() == target.toLowerCase(),
        );
    final choice = await settlementDialog(
      context,
      title: '火焰形态 · 触发 1d10',
      submit: '掷火焰伤害',
      fields: (refresh) => [
        settlementInput('火焰触发目标', (value) {
          target = value.trim();
          confirmed = false;
          refresh();
        }),
        selector(
          '火焰触发原因',
          cause,
          const {
            'entered-space': '本回合首次进入生物空间并点燃',
            'touched': '生物触碰了此形态',
            'melee-within5': '生物在 5 尺内近战命中此形态',
          },
          (value) {
            cause = value ?? cause;
            confirmed = false;
            refresh();
          },
        ),
        flags.fields(refresh, label: '火焰'),
        if (used()) note('本回合已对该生物结算进入空间伤害。', color: danger),
        if (pending()) note('请先确认该目标上一条未落实的燃烧伤害。', color: danger),
        settlementCheck('上述触发已经发生', confirmed, (value) {
          confirmed = value;
          refresh();
        }),
      ],
      selection: () => target.isEmpty || !confirmed || used() || pending()
          ? null
          : {
              'shapeId': shape['id'],
              'target': target,
              'cause': cause,
              'confirmed': true,
              ...flags.choice,
            },
    );
    if (context.mounted && choice != null)
      await command('wild-shape-fire-contact', choice);
  }

  Future<void> _swallow(
    BuildContext context,
    Json shape,
    Json form,
    Json swallow,
    Map<String, String> sources,
  ) async {
    final held = records(swallow['targets']);
    final bite = records(
      form['actions'],
    ).where((row) => row['nameEn'] == 'Bite').firstOrNull;
    if (bite == null) return;
    var target = held.first;
    final sizes = Map.fromEntries(
      formSizes.entries.take(
        formSizes.keys.toList().indexOf('${swallow['size']}') + 1,
      ),
    );
    var size = '${swallow['size']}',
        source = sources.keys.first,
        mode = 'normal';
    var blind = false,
        restrained = target['restrained'] != true,
        notCharmer = false,
        fear = false;
    final choice = await settlementDialog(
      context,
      title: '吞咽 · 啮咬已抓抱的目标',
      submit: '掷吞咽攻击',
      fields: (refresh) => [
        selector(
          '抓抱中的生物',
          target['id'] as String?,
          {for (final row in held) '${row['id']}': '${row['target']}'},
          (value) {
            target = held.firstWhere((row) => row['id'] == value);
            blind = false;
            restrained = target['restrained'] != true;
            notCharmer = false;
            refresh();
          },
        ),
        selector('吞咽目标体型', size, sizes, (value) {
          size = value ?? size;
          refresh();
        }),
        selector('动作来源', source, sources, (value) {
          source = value ?? source;
          refresh();
        }),
        selector('攻击投掷方式', mode, settlementModes, (value) {
          mode = value ?? mode;
          refresh();
        }),
        settlementCheck('目标免疫目盲', blind, (value) {
          blind = value;
          refresh();
        }),
        settlementCheck('目标免疫束缚', restrained, (value) {
          restrained = value;
          refresh();
        }),
        if (controls['charmed'] == true)
          settlementCheck('目标不是魅惑我的生物', notCharmer, (value) {
            notCharmer = value;
            refresh();
          }),
        if (controls['frightened'] == true)
          settlementCheck('看得见恐惧来源', fear, (value) {
            fear = value;
            refresh();
          }),
      ],
      selection: () => controls['charmed'] == true && !notCharmer
          ? null
          : {
              'shapeId': shape['id'],
              'actionId': bite['id'],
              'target': target['target'],
              'mode': mode,
              'source': source,
              'kind': 'attack',
              'swallow': true,
              'swallowSize': size,
              'swallowBlindImmune': blind,
              'swallowRestrainedImmune': restrained,
              if (notCharmer) 'targetNotCharmer': true,
              if (fear) 'fearSourceVisible': true,
            },
    );
    if (context.mounted && choice != null)
      await command('wild-shape-roll', choice);
  }
}
