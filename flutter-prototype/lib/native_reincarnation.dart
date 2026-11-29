import 'package:flutter/material.dart';

import 'character.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'rules_client.dart';
import 'theme.dart';

const _rejected = {
  'not-humanoid': '死者不属于类人生物',
  'soul-not-free': '灵魂无法自由返回',
  'unwilling': '灵魂不愿返回',
};
const _categories = {
  'skills': '技能熟练',
  'tools': '工具熟练',
  'languages': '语言',
  'spells': '法术',
};

class NativeReincarnation extends StatelessWidget {
  const NativeReincarnation({
    super.key,
    required this.character,
    required this.state,
    required this.engine,
    required this.busy,
    required this.commit,
  });
  final Json character, state;
  final RulesClient engine;
  final bool busy;
  final Future<bool> Function(Json) commit;

  @override
  Widget build(BuildContext context) {
    final events = records(state['events']);
    final pending = events
        .where(
          (row) =>
              row['status'] == 'pending-soul' ||
              row['status'] == 'pending-body',
        )
        .firstOrNull;
    final windows = records(
      state['windows'],
    ).where((row) => integer(row['seconds']) > 0);
    final history = events
        .where((row) => row['status'] == 'failed' || row['status'] == 'revived')
        .take(2);
    if (pending == null && windows.isEmpty && history.isEmpty)
      return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.only(top: 10),
      child: V4Panel(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const PanelTitle(
              Icons.auto_awesome_outlined,
              '浪涌转生',
              color: arcane,
            ),
            for (final row in windows)
              note(
                '保护剩余 ${row['seconds']} 秒 · ${row['repeat'] == 'once' ? '最多触发一次' : '期间可再次触发'} · 已触发 ${row['triggered']} 次',
              ),
            if (pending != null) ...[
              note('角色已经死亡。请先完成即时转生，再进行其他动作。'),
              if (pending['status'] == 'pending-soul')
                _SoulDecision(
                  key: ValueKey(pending['id']),
                  event: pending,
                  revision: integer(character['revision']),
                  engine: engine,
                  busy: busy,
                  commit: commit,
                )
              else
                _NewBody(
                  key: ValueKey((pending['id'], character['revision'])),
                  event: pending,
                  character: character,
                  engine: engine,
                  busy: busy,
                  commit: commit,
                ),
            ],
            for (final row in history)
              if (row['status'] == 'failed')
                note('灵魂未返回 · ${_rejected[row['reason']]}')
              else
                note(
                  '已转生 · 生命 ${row['hitPoints']} / ${row['maxHp']} · ${row['hpRuling']}',
                ),
          ],
        ),
      ),
    );
  }
}

class _SoulDecision extends StatefulWidget {
  const _SoulDecision({
    super.key,
    required this.event,
    required this.revision,
    required this.engine,
    required this.busy,
    required this.commit,
  });
  final Json event;
  final int revision;
  final RulesClient engine;
  final bool busy;
  final Future<bool> Function(Json) commit;
  @override
  State<_SoulDecision> createState() => _SoulDecisionState();
}

class _SoulDecisionState extends State<_SoulDecision> {
  late final Future<dynamic> races = widget.engine.call('/races');

  @override
  Widget build(BuildContext context) => FutureBuilder(
    future: races,
    builder: (context, snapshot) => actionButton(
      '处理死亡资格和灵魂意愿',
      widget.busy ? null : () => _decide(context, records(snapshot.data)),
      primary: true,
    ),
  );

  Future<void> _decide(BuildContext context, List<Json> races) async {
    String? decision, raceId, subraceId;
    String mode = 'roll', basis = '';
    bool eligible = false;
    final choice = await settlementDialog(
      context,
      title: '转生 · 核对灵魂',
      submit: '保存灵魂决定',
      fields: (refresh) {
        final subraces = records(
          races.where((row) => row['id'] == raceId).firstOrNull?['subraces'],
        );
        return [
          selector(
            '是否返回新身体',
            decision,
            const {'return': '愿意返回', ..._rejected},
            (value) {
              decision = value;
              eligible = false;
              refresh();
            },
          ),
          if (decision == 'return') ...[
            settlementCheck('确认死者为类人生物，且灵魂自由、愿意返回', eligible, (value) {
              eligible = value;
              refresh();
            }),
            selector(
              '新身体的来源',
              mode,
              {'roll': '在转生表掷 d100', if (races.isNotEmpty) 'dm': '由主持人指定'},
              (value) {
                mode = value ?? 'roll';
                refresh();
              },
            ),
            if (mode == 'dm') ...[
              selector(
                '新种族',
                raceId,
                {for (final row in races) '${row['id']}': ruleName(row)},
                (value) {
                  raceId = value;
                  subraceId = null;
                  refresh();
                },
              ),
              if (subraces.isNotEmpty)
                selector(
                  '新亚种族',
                  subraceId,
                  {for (final row in subraces) '${row['id']}': ruleName(row)},
                  (value) {
                    subraceId = value;
                    refresh();
                  },
                ),
              settlementInput('主持人指定的依据', (value) {
                basis = value.trim();
                refresh();
              }, limit: 500),
            ],
            note('保存后会固定这次转生的身体。'),
          ],
        ];
      },
      selection: () {
        if (decision == null) return null;
        if (decision != 'return') return {'returns': false, 'reason': decision};
        if (!eligible || (mode == 'dm' && (raceId == null || basis.isEmpty)))
          return null;
        return {
          'returns': true,
          'humanoid': true,
          'soulFree': true,
          'willing': true,
          'body': {
            'kind': mode,
            if (mode == 'dm') ...{
              'body': {'raceId': raceId, 'subraceId': subraceId},
              'ruling': basis,
            },
          },
        };
      },
    );
    if (choice != null && context.mounted) {
      await widget.commit({
        'type': 'soul',
        'eventId': widget.event['id'],
        'expectedRevision': widget.revision,
        'choice': choice,
      });
    }
  }
}

class _NewBody extends StatefulWidget {
  const _NewBody({
    super.key,
    required this.event,
    required this.character,
    required this.engine,
    required this.busy,
    required this.commit,
  });
  final Json event, character;
  final RulesClient engine;
  final bool busy;
  final Future<bool> Function(Json) commit;
  @override
  State<_NewBody> createState() => _NewBodyState();
}

class _NewBodyState extends State<_NewBody> {
  late Future<dynamic> input = _load();
  final retained = {
    for (final attribute in _categories.keys) attribute: <String>{},
  };
  final classSpells = <String, Json>{};
  final legacyScores = <String, int>{};
  final choices = <Json>[];
  List<Json> groups = [];
  Json? preview;
  String? error;
  bool reviewed = false, supplyBase = false, loading = false;

  String get route => '/characters/${widget.character['id']}/reincarnation';
  int get revision => integer(widget.character['revision']);
  Json get review => {
    'confirmed': true,
    for (final part in retained.entries) part.key: part.value.toList(),
    'sharedSpells': classSpells.values.toList(),
    if (supplyBase) 'legacyBaseScores': legacyScores,
  };

  Future<(Json, Map<String, String>)> _load() async {
    final results = await Future.wait([
      widget.engine.call('$route/sources'),
      widget.engine.call('/rules/labels'),
      widget.engine.call('/races'),
    ]);
    final races = records(results[2]);
    return (
      jsonMap(results[0]),
      {
        for (final row in [
          ...records(results[1]),
          ...races,
          ...races.expand((race) => records(race['subraces'])),
        ])
          '${row['id']}': ruleName(row),
      },
    );
  }

  @override
  Widget build(BuildContext context) => FutureBuilder(
    future: input,
    builder: (context, snapshot) {
      if (snapshot.hasError) {
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            note('未读取到旧身体的来源记录。${snapshot.error}', color: danger),
            actionButton(
              '重新读取来源',
              widget.busy ? null : () => setState(() => input = _load()),
            ),
          ],
        );
      }
      if (!snapshot.hasData) return const LinearProgressIndicator();
      final (source, names) = snapshot.data as (Json, Map<String, String>);
      return _body(context, source, names);
    },
  );

  Widget _body(BuildContext context, Json source, Map<String, String> names) {
    String name(Object? id) => names['$id'] ?? '$id';
    final selected = jsonMap(widget.event['selected']);
    final body = jsonMap(selected['body']);
    final ready = preview?['ready'] == true && preview?['revision'] == revision;
    final blocked = widget.busy || loading;
    final abilitiesReady =
        !supplyBase ||
        abilities.keys.every((id) => (legacyScores[id] ?? 0) > 0);
    final sharedReady = records(
      source['sharedSpells'],
    ).every((row) => classSpells.containsKey(row['spellId']));
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        note(
          '新身体 · ${name(body['subraceId'] ?? body['raceId'])} · ${selected['roll'] == null ? selected['ruling'] : 'd100 = ${selected['roll']}'}',
          color: arcane,
        ),
        const PanelTitle(Icons.library_books_outlined, '保留非种族来源'),
        for (final entry in _categories.entries) ...[
          if (jsonList(jsonMap(source['known'])[entry.key]).isNotEmpty)
            note(
              '${entry.value}已确认 · ${jsonList(jsonMap(source['known'])[entry.key]).map(name).join('、')}',
            ),
          for (final id in jsonList(
            jsonMap(source['uncertain'])[entry.key],
          ).whereType<String>())
            _check(
              '保留${entry.value} · ${name(id)}',
              retained[entry.key]!.contains(id),
              blocked,
              (value) {
                final options = retained[entry.key]!;
                if (value) {
                  options.add(id);
                } else {
                  options.remove(id);
                }
                reviewed = false;
              },
            ),
        ],
        for (final row in records(source['sharedSpells']))
          _shared(row, names, blocked),
        if (jsonList(source['removedSpells']).isNotEmpty)
          note(
            '旧种族独占法术将移除 · ${jsonList(source['removedSpells']).map(name).join('、')}',
          ),
        _check(
          '已核对职业、背景与其他非种族来源',
          reviewed,
          blocked,
          (value) => reviewed = value,
        ),
        _check(
          '补填旧存档的六项初始属性',
          supplyBase,
          blocked,
          (value) => supplyBase = value,
        ),
        if (supplyBase) ...[
          note('填写种族、等级增长及专长加值前的原始属性。'),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              for (final (id, label) in abilities.entries.map(
                (entry) => (entry.key, entry.value),
              ))
                SizedBox(
                  width: 116,
                  child: settlementInput(
                    label,
                    (value) => _change(() {
                      legacyScores[id] = int.tryParse(value) ?? 0;
                    }),
                    numeric: true,
                    limit: 3,
                    initial: legacyScores[id]?.toString() ?? '',
                  ),
                ),
            ],
          ),
        ],
        if (groups.isNotEmpty) const PanelTitle(Icons.checklist, '新身体的必选项'),
        for (final group in groups)
          if (group['owner_type'] != 'feat' ||
              choices.any(
                (row) =>
                    row['optionType'] == 'feat' &&
                    row['optionId'] == group['owner_id'],
              ))
            _group(group, names, blocked),
        actionButton(
          '预览新身体和规则选择',
          blocked || !reviewed || !abilitiesReady || !sharedReady
              ? null
              : _calculate,
        ),
        if (loading) const LinearProgressIndicator(),
        if (preview case final Json result) ...[
          note(
            '新生命上限 ${result['maxHp']} · AC ${jsonMap(result['snapshot'])['armorClass']} · 速度 ${jsonMap(result['snapshot'])['speed']} 尺',
          ),
          for (final issue in records(result['featIssues']))
            note('${issue['name']} · ${issue['prerequisite']}', color: danger),
          if (records(result['missing']).isNotEmpty)
            note('还有 ${records(result['missing']).length} 组必选项需要填写。'),
        ],
        if (error != null) note(error!, color: danger),
        if (ready)
          actionButton(
            '确认复活生命并落实新身体',
            blocked ? null : () => _finish(context, preview!),
            primary: true,
          ),
      ],
    );
  }

  Widget _shared(Json row, Map<String, String> names, bool blocked) {
    final id = '${row['spellId']}';
    final selected = classSpells[id];
    final byClass = jsonList(row['classIds']).whereType<String>().toList();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        selector(
          '${names[id] ?? id} · 保留职业来源',
          selected == null ? null : selected['classId'] ?? 'inactive',
          {
            for (final source in byClass) source: names[source] ?? source,
            if (byClass.isEmpty) 'inactive': '仅保留法术知识',
          },
          (value) {
            if (blocked || value == null) return;
            _change(() {
              classSpells[id] = {
                'spellId': id,
                'classId': value == 'inactive' ? null : value,
                'prepared': false,
              };
              reviewed = false;
            });
          },
        ),
        if (integer(row['level']) > 0 && selected?['classId'] != null)
          _check('原本也通过该职业准备了此法术', selected?['prepared'] == true, blocked, (
            value,
          ) {
            classSpells[id]!['prepared'] = value;
            reviewed = false;
          }),
      ],
    );
  }

  Widget _group(Json group, Map<String, String> names, bool blocked) {
    final id = group['id'];
    final count = choices.where((row) => row['choiceId'] == id).length;
    final maximum = integer(group['choose_count']);
    return ExpansionTile(
      title: Text(
        '${group['name_zh'] ?? group['name_en']} · $count / $maximum',
      ),
      initiallyExpanded: count < maximum,
      children: [
        for (final option in records(group['options']))
          if (_picked(id, option) case final bool picked)
            _check(
              option['name_zh'] ??
                  option['name_en'] ??
                  names[option['option_id']] ??
                  '${option['option_id']}',
              picked,
              blocked || (!picked && count >= maximum),
              (value) {
                final optionId = option['option_id'],
                    type = option['option_type'];
                choices.removeWhere(
                  (row) =>
                      row['choiceId'] == id &&
                      row['optionId'] == optionId &&
                      row['optionType'] == type,
                );
                if (value) {
                  choices.add({
                    'choiceId': id,
                    'optionType': type,
                    'optionId': optionId,
                    'ownerType': group['owner_type'],
                    'ownerId': group['owner_id'],
                  });
                } else if (type == 'feat') {
                  choices.removeWhere(
                    (row) =>
                        row['ownerType'] == 'feat' &&
                        row['ownerId'] == optionId,
                  );
                }
              },
            ),
      ],
    );
  }

  bool _picked(Object? id, Json option) => choices.any(
    (row) =>
        row['choiceId'] == id &&
        row['optionId'] == option['option_id'] &&
        row['optionType'] == option['option_type'],
  );

  Widget _check(
    String label,
    bool value,
    bool disabled,
    ValueChanged<bool> change,
  ) => CheckboxListTile(
    dense: true,
    title: Text(label),
    contentPadding: EdgeInsets.zero,
    controlAffinity: ListTileControlAffinity.leading,
    value: value,
    onChanged: disabled
        ? null
        : (value) => _change(() => change(value == true)),
  );

  void _change(VoidCallback change) => setState(() {
    change();
    preview = null;
    error = null;
  });

  Future<void> _calculate() async {
    setState(() {
      loading = true;
      error = null;
    });
    try {
      final result = jsonMap(
        await widget.engine.call(
          '$route/preview',
          method: 'POST',
          body: {
            'eventId': widget.event['id'],
            'review': review,
            'choices': choices,
          },
        ),
      );
      if (!mounted) return;
      setState(() {
        preview = result;
        groups = records(result['groups']);
      });
    } catch (failure) {
      if (mounted)
        setState(() {
          error = '新身体预览失败 · $failure';
          preview = null;
        });
    } finally {
      if (mounted) setState(() => loading = false);
    }
  }

  Future<void> _finish(BuildContext context, Json plan) async {
    final maxHp = integer(plan['maxHp']);
    int? hp;
    String ruling = '';
    final selection = await settlementDialog(
      context,
      title: '确认转生后生命',
      submit: '复活并保存角色',
      fields: (refresh) => [
        note('新身体的生命上限为 $maxHp 点。请按主持人裁定填写恢复生命。'),
        settlementInput(
          '转生后生命（1–$maxHp）',
          (value) {
            hp = int.tryParse(value);
            refresh();
          },
          numeric: true,
          limit: 5,
        ),
        settlementInput('生命裁定说明', (value) {
          ruling = value.trim();
          refresh();
        }, limit: 500),
      ],
      selection: () =>
          hp != null && hp! > 0 && hp! <= maxHp && ruling.isNotEmpty
          ? {'hitPoints': hp, 'hpRuling': ruling}
          : null,
    );
    if (selection != null && context.mounted) {
      await widget.commit({
        ...selection,
        'type': 'finish',
        'eventId': widget.event['id'],
        'expectedRevision': plan['revision'],
        'review': review,
        'choices': choices,
      });
    }
  }
}
