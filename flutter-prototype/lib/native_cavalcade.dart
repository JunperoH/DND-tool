import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

const _planSteps = ['区域', '本人', '其他目标', '修复与确认'];
final _castLevels = {
  for (var level = 0; level <= 9; level++) '$level': circle(level),
};

String _effectName(Json row) =>
    row['kind'] == 'mirror' ? '镜影术' : '${row['name']}';

class NativeCavalcade extends StatefulWidget {
  const NativeCavalcade({
    super.key,
    required this.view,
    required this.command,
    required this.busy,
  });
  final Json view;
  final SettleSpell command;
  final bool busy;

  @override
  State<NativeCavalcade> createState() => _NativeCavalcadeState();
}

class _NativeCavalcadeState extends State<NativeCavalcade> {
  String? selectedId;

  @override
  Widget build(BuildContext context) {
    final sorcerer = jsonMap(jsonMap(widget.view['classActions'])['sorcerer']);
    final cavalcade = jsonMap(sorcerer['cavalcade']);
    final state = jsonMap(cavalcade['state']);
    final sources = records(sorcerer['actionSources']);
    final points = integer(sorcerer['availablePoints']);
    final repeat = state['used'] == true;
    final history = records(state['records']);
    final entry =
        history.where((row) => row['id'] == selectedId).firstOrNull ??
        history.firstOrNull;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const PanelTitle(Icons.settings_outlined, '时钟骑兵', color: arcane),
        note(
          '从自身延伸出的 30 尺立方区域。分配至多 100 点治疗，修复完整位于其中的受损物件，可解除所选目标所受的 6 环及以下法术。',
        ),
        Tag(repeat ? '再次使用需 7 术法点 · 剩余 $points' : '长休次数可用', color: arcane),
        actionButton(
          '安排时钟骑兵',
          widget.busy ||
                  cavalcade['ready'] != true ||
                  sources.isEmpty ||
                  repeat && points < 7
              ? null
              : () => _start(
                  context,
                  sources,
                  records(cavalcade['selfSpells']),
                  repeat,
                ),
          primary: true,
        ),
        if (entry != null) ...[
          const Divider(),
          selector('时钟骑兵记录', '${entry['id']}', {
            for (final (index, row) in history.indexed)
              '${row['id']}': '${index + 1} · ${row['cube']}',
          }, (value) => setState(() => selectedId = value)),
          _receipt(entry),
        ],
      ],
    );
  }

  Widget _receipt(Json row) => V4Panel(
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Tag(
          '${row['cube']} · ${row['appearance']} · ${row['points'] == 0 ? '长休次数' : '${row['points']} 术法点'}',
          color: arcane,
        ),
        note('本人恢复 ${row['selfRestored']} / ${row['selfHealing']} 点生命'),
        if (records(row['selfEnded']).isNotEmpty)
          note(
            '已解除自身法术 · ${records(row['selfEnded']).map((spell) => '${spell['name'] == 'Mirror Image' ? '镜影术' : spell['name']}（${circle(spell['level'])}）').join('、')}',
          ),
        for (final (index, target) in records(row['targets']).indexed) ...[
          const Divider(),
          Text(
            '${target['name']} · ${target['kind'] == 'object' ? '物件' : '生物'}',
          ),
          if (integer(target['healing']) > 0)
            note('分配 ${target['healing']} 点治疗'),
          if (target['dispel'] == true)
            for (final spell in records(target['spells']))
              note(
                '${integer(spell['level']) <= 6 ? '解除' : '保留'} · ${spell['name']}（${circle(spell['level'])}）',
              ),
          _apply(row, target, index, 'target'),
        ],
        for (final (index, item) in records(row['objects']).indexed)
          Wrap(
            spacing: 8,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              note('${item['name']} · 修复'),
              _apply(row, item, index, 'object'),
            ],
          ),
      ],
    ),
  );

  Widget _apply(Json record, Json row, int index, String kind) {
    if (row['applied'] == true) return note('已应用', color: success);
    return actionButton(
      kind == 'target' ? '目标卡已处理' : '物件已修复',
      widget.busy
          ? null
          : () => widget.command('cavalcade-applied', {
              'id': record['id'],
              'kind': kind,
              'index': index,
              'appliedInScene': true,
            }),
    );
  }

  Future<void> _start(
    BuildContext context,
    List<Json> sources,
    List<Json> selfSpells,
    bool repeat,
  ) async {
    final fields = await showDialog<Json>(
      context: context,
      builder: (context) => _CavalcadePlan(
        sources: sources,
        selfSpells: selfSpells,
        repeat: repeat,
      ),
    );
    if (!context.mounted || fields == null) return;
    if (await widget.command('clockwork-cavalcade', fields) && mounted)
      setState(() => selectedId = null);
  }
}

class _CavalcadePlan extends StatefulWidget {
  const _CavalcadePlan({
    required this.sources,
    required this.selfSpells,
    required this.repeat,
  });
  final List<Json> sources, selfSpells;
  final bool repeat;

  @override
  State<_CavalcadePlan> createState() => _CavalcadePlanState();
}

class _CavalcadePlanState extends State<_CavalcadePlan> {
  int step = 0;
  late String source = '${widget.sources.first['id']}';
  String cube = '', appearance = 'Modrons', objectsText = '';
  bool origin = false,
      selfInCube = false,
      selfDispel = false,
      allSpells = false,
      allObjects = false;
  int? selfHealing = 0;
  final selfLevels = <Object?, int>{};
  final aftereffects = <Object?>{};
  final targets = <Json>[];

  int get assigned =>
      (selfInCube ? selfHealing ?? 0 : 0) +
      targets.fold<int>(0, (total, row) => total + integer(row['healing']));

  int? _level(Json spell) => spell['level'] as int? ?? selfLevels[spell['id']];

  List<String> get objects => objectsText
      .split(RegExp(r'[\r\n]+'))
      .map((name) => name.trim())
      .where((name) => name.isNotEmpty)
      .toList();

  bool get areaReady =>
      cube.trim().isNotEmpty && appearance.trim().isNotEmpty && origin;
  bool get selfReady =>
      !selfInCube ||
      selfHealing != null &&
          selfHealing! <= 100 &&
          (!selfDispel ||
              widget.selfSpells.length <= 100 &&
                  widget.selfSpells.every(
                    (spell) =>
                        aftereffects.contains(spell['id']) ||
                        (_level(spell) ?? -1) >=
                            (spell['kind'] == 'mirror' ? 2 : 0),
                  ));
  bool get repairReady =>
      objects.length <= 200 &&
      objects.every((name) => name.length <= 160) &&
      objects.map((name) => name.toLowerCase()).toSet().length ==
          objects.length;
  bool get ready =>
      areaReady &&
      selfReady &&
      assigned <= 100 &&
      repairReady &&
      allSpells &&
      allObjects;

  @override
  Widget build(BuildContext context) => AlertDialog(
    title: const Text('时钟骑兵 · 区域计划'),
    content: SizedBox(
      width: 620,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Wrap(
            spacing: 7,
            runSpacing: 6,
            children: [
              for (final (index, label) in _planSteps.indexed)
                ChoiceChip(
                  label: Text(label),
                  selected: step == index,
                  onSelected: (_) => setState(() => step = index),
                ),
            ],
          ),
          note(
            '已分配 $assigned / 100 点治疗',
            color: assigned > 100 ? danger : arcane,
          ),
          const Divider(),
          Flexible(
            child: SingleChildScrollView(
              key: ValueKey(step),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: switch (step) {
                  0 => _area(),
                  1 => _self(),
                  2 => _others(),
                  _ => _repair(),
                },
              ),
            ),
          ),
        ],
      ),
    ),
    actions: [
      TextButton(
        onPressed: () => Navigator.pop(context),
        child: const Text('取消'),
      ),
      if (step > 0) actionButton('上一步', () => setState(() => step -= 1)),
      if (step < 3)
        actionButton('下一步', () => setState(() => step += 1), primary: true)
      else
        actionButton(
          widget.repeat ? '支付 7 术法点并执行计划' : '使用长休次数并执行计划',
          ready ? () => Navigator.pop(context, _selection()) : null,
          primary: true,
        ),
    ],
  );

  List<Widget> _area() => [
    selector(
      '动作来源',
      source,
      {for (final row in widget.sources) '${row['id']}': ruleName(row)},
      (value) {
        if (value != null) setState(() => source = value);
      },
    ),
    settlementInput(
      '立方区域位置与方向',
      (value) => setState(() {
        cube = value;
        origin = false;
      }),
      initial: cube,
      limit: 160,
    ),
    settlementInput(
      '精魂外观',
      (value) => setState(() => appearance = value),
      initial: appearance,
      limit: 160,
    ),
    settlementCheck(
      '30 尺立方区域从本人所在位置延伸',
      origin,
      (value) => setState(() => origin = value),
    ),
  ];

  List<Widget> _self() => [
    settlementCheck(
      '本人位于立方区域中',
      selfInCube,
      (value) => setState(() {
        selfInCube = value;
        allSpells = false;
      }),
    ),
    if (selfInCube) ...[
      settlementInput(
        '分配给本人的治疗',
        (value) => setState(() => selfHealing = int.tryParse(value)),
        initial: '${selfHealing ?? ''}',
        numeric: true,
        limit: 3,
      ),
      settlementCheck(
        '解除本人所受的 6 环及以下法术',
        selfDispel,
        (value) => setState(() {
          selfDispel = value;
          allSpells = false;
        }),
      ),
      if (selfDispel)
        for (final spell in widget.selfSpells) _selfSpell(spell),
    ],
  ];

  Widget _selfSpell(Json spell) {
    final id = spell['id'];
    final mirror = spell['kind'] == 'mirror';
    final ongoing = !aftereffects.contains(id);
    final level = _level(spell);
    return V4Panel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(_effectName(spell)),
          if (!mirror)
            settlementCheck(
              '这是仍在持续的法术',
              ongoing,
              (value) => setState(() {
                value ? aftereffects.remove(id) : aftereffects.add(id);
                allSpells = false;
              }),
            ),
          if (ongoing)
            if (spell['level'] != null)
              note('原施放环级 · ${circle(level)}', color: arcane)
            else
              selector(
                '原施放环级',
                level?.toString(),
                {
                  for (final entry in _castLevels.entries)
                    if (!mirror || int.parse(entry.key) >= 2)
                      entry.key: entry.value,
                },
                (value) {
                  if (value != null)
                    setState(() {
                      selfLevels[id] = int.parse(value);
                      allSpells = false;
                    });
                },
              ),
        ],
      ),
    );
  }

  List<Widget> _others() => [
    for (final (index, target) in targets.indexed)
      ListTile(
        title: Text(
          '${target['name']} · ${target['kind'] == 'creature' ? '生物' : '物件'}',
        ),
        subtitle: note(
          '治疗 ${target['healing']} · ${target['dispel'] == true ? '解除 6 环及以下法术' : '无需解除法术'}',
        ),
        onTap: () => _editTarget(index),
        trailing: IconButton(
          tooltip: '移除目标',
          onPressed: () => setState(() {
            targets.removeAt(index);
            allSpells = false;
          }),
          icon: const Icon(Icons.close),
        ),
      ),
    actionButton('添加区域内目标', targets.length >= 200 ? null : () => _editTarget()),
  ];

  List<Widget> _repair() => [
    note(
      areaReady ? '区域 · ${cube.trim()}' : '请先填写立方区域并确认起点。',
      color: areaReady ? arcane : danger,
    ),
    if (!selfReady) note('请核对本人疗量和每个持续法术的施放环级。', color: danger),
    note(
      '分配给本人 ${selfInCube ? selfHealing ?? 0 : 0} 点 · 其他目标 ${targets.length} 个',
    ),
    settlementInput(
      '完整位于区域内的受损物件（每行一个）',
      (value) => setState(() {
        objectsText = value;
        allObjects = false;
      }),
      initial: objectsText,
      limit: 32200,
      lines: 4,
    ),
    if (!repairReady) note('物件最多 200 个。每个名称需唯一且不超过 160 字。', color: danger),
    settlementCheck(
      '已列出所有完整位于区域内的受损物件',
      allObjects,
      (value) => setState(() => allObjects = value),
    ),
    settlementCheck(
      '已列出所有选中目标所受的持续法术',
      allSpells,
      (value) => setState(() => allSpells = value),
    ),
  ];

  Future<void> _editTarget([int? index]) async {
    final current = index == null ? const <String, dynamic>{} : targets[index];
    final names = {
      for (final (offset, row) in targets.indexed)
        if (offset != index) '${row['name']}'.toLowerCase(),
    };
    final target = await showDialog<Json>(
      context: context,
      builder: (context) => _CavalcadeTarget(current: current, taken: names),
    );
    if (!mounted || target == null) return;
    setState(() {
      if (index == null) {
        targets.add(target);
      } else {
        targets[index] = target;
      }
      allSpells = false;
    });
  }

  Json _selection() {
    final picked = widget.sources.firstWhere((row) => row['id'] == source);
    return {
      'source': picked['source'],
      if (picked['wildActionId'] != null)
        'wildActionId': picked['wildActionId'],
      'cube': cube.trim(),
      'appearance': appearance.trim(),
      'cubeFromYou': true,
      'selfHealing': selfInCube ? selfHealing : 0,
      'selfInCube': selfInCube,
      'selfDispel': selfInCube && selfDispel,
      'selfSpells': [
        if (selfInCube && selfDispel)
          for (final spell in widget.selfSpells)
            {
              'effectId': spell['id'],
              'ongoing': !aftereffects.contains(spell['id']),
              if (_level(spell) != null) 'level': _level(spell),
            },
      ],
      'targets': targets,
      'objects': objects,
      'allDamagedObjectsIncluded': true,
      'allSpellsIncluded': true,
    };
  }
}

class _CavalcadeTarget extends StatefulWidget {
  const _CavalcadeTarget({required this.current, required this.taken});
  final Json current;
  final Set<String> taken;

  @override
  State<_CavalcadeTarget> createState() => _CavalcadeTargetState();
}

class _CavalcadeTargetState extends State<_CavalcadeTarget> {
  late String name = '${widget.current['name'] ?? ''}',
      kind = '${widget.current['kind'] ?? 'creature'}';
  late int? healing = integer(widget.current['healing']);
  late bool dispel = widget.current['dispel'] == true,
      inside = widget.current['inCube'] == true;
  late final spells = records(
    widget.current['spells'],
  ).map((row) => {...row}).toList();

  @override
  Widget build(BuildContext context) {
    final target = tableTargetName(
      name,
      context.language,
      existing: widget.taken,
    );
    final duplicate = widget.taken.contains(target.toLowerCase());
    final ready =
        !duplicate &&
        inside &&
        (kind == 'object' || healing != null && healing! <= 100) &&
        (!dispel ||
            spells.every(
                  (row) =>
                      '${row['name'] ?? ''}'.trim().isNotEmpty &&
                      row['level'] != null,
                ) &&
                spells
                        .map((row) => '${row['name']}'.trim().toLowerCase())
                        .toSet()
                        .length ==
                    spells.length);
    return AlertDialog(
      title: const Text('时钟骑兵 · 区域内目标'),
      content: SizedBox(
        width: 460,
        child: SingleChildScrollView(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              settlementInput(
                '目标名称（选填）',
                (value) => setState(() {
                  name = value;
                  inside = false;
                }),
                initial: name,
                limit: 160,
              ),
              if (duplicate) note('此目标已列入计划。', color: danger),
              selector('目标种类', kind, const {
                'creature': '生物',
                'object': '物件',
              }, (value) => setState(() => kind = value ?? 'creature')),
              if (kind == 'creature')
                settlementInput(
                  '分配给目标的治疗',
                  (value) => setState(() => healing = int.tryParse(value)),
                  initial: '${healing ?? ''}',
                  numeric: true,
                  limit: 3,
                ),
              settlementCheck(
                '解除所受的 6 环及以下法术',
                dispel,
                (value) => setState(() => dispel = value),
              ),
              if (dispel) ...[
                for (final (index, spell) in spells.indexed)
                  KeyedSubtree(
                    key: ObjectKey(spell),
                    child: _spell(spell, index),
                  ),
                actionButton(
                  '添加目标所受法术',
                  spells.length >= 100
                      ? null
                      : () => setState(() => spells.add(<String, dynamic>{})),
                ),
              ],
              settlementCheck(
                '确认目标位于立方区域内',
                inside,
                (value) => setState(() => inside = value),
              ),
            ],
          ),
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(context),
          child: const Text('取消'),
        ),
        actionButton(
          '保存区域目标',
          ready
              ? () => Navigator.pop(context, {
                  'name': target,
                  'kind': kind,
                  'healing': kind == 'object' ? 0 : healing,
                  'dispel': dispel,
                  'inCube': true,
                  'spells': [
                    if (dispel)
                      for (final spell in spells)
                        {
                          'name': '${spell['name']}'.trim(),
                          'level': spell['level'],
                        },
                  ],
                })
              : null,
          primary: true,
        ),
      ],
    );
  }

  Widget _spell(Json spell, int index) => V4Panel(
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        settlementInput(
          '法术 ${index + 1} 名称',
          (value) => setState(() => spell['name'] = value),
          initial: '${spell['name'] ?? ''}',
          limit: 160,
        ),
        selector(
          '法术 ${index + 1} 施放环级',
          spell['level']?.toString(),
          _castLevels,
          (value) {
            if (value != null)
              setState(() => spell['level'] = int.parse(value));
          },
        ),
        actionButton(
          '移除法术 ${index + 1}',
          () => setState(() => spells.removeAt(index)),
        ),
      ],
    ),
  );
}
