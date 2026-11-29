import 'package:flutter/material.dart';

import 'character.dart';
import 'native_ui.dart';
import 'theme.dart';

class NativeSorcererLearning extends StatelessWidget {
  const NativeSorcererLearning({
    super.key,
    required this.learning,
    required this.revision,
    required this.busy,
    required this.command,
    required this.repair,
    required this.edit,
  });

  final Json learning;
  final int? revision;
  final bool busy;
  final Future<bool> Function(String, Json) command;
  final Future<bool> Function(Json) repair;
  final VoidCallback edit;

  @override
  Widget build(BuildContext context) {
    final psionic = jsonMap(learning['psionic']);
    final clockwork = jsonMap(learning['clockwork']);
    final ordinary = jsonMap(learning['ordinary']);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (psionic.isNotEmpty)
          _BonusSpellLearning(
            key: const ValueKey('psionic'),
            data: psionic,
            clockwork: false,
            busy: busy,
            command: command,
          ),
        if (clockwork.isNotEmpty)
          _BonusSpellLearning(
            key: const ValueKey('clockwork'),
            data: clockwork,
            clockwork: true,
            busy: busy,
            command: command,
          ),
        if (ordinary.isNotEmpty)
          _LearningPanel(
            title: '术士法术学习记录',
            expanded: true,
            child: jsonList(ordinary['review']).isNotEmpty
                ? _SorcererSpellReview(
                    key: ValueKey(revision),
                    ordinary: ordinary,
                    revision: revision,
                    busy: busy,
                    onSave: repair,
                  )
                : _OrdinarySpellLearning(
                    ordinary: ordinary,
                    edit: busy ? null : edit,
                  ),
          ),
      ],
    );
  }
}

class _LearningPanel extends StatelessWidget {
  const _LearningPanel({
    required this.title,
    required this.child,
    this.expanded = false,
  });

  final String title;
  final Widget child;
  final bool expanded;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(bottom: 9),
    child: V4Panel(
      padding: EdgeInsets.zero,
      child: ExpansionTile(
        title: Text(title, style: const TextStyle(fontWeight: FontWeight.w700)),
        iconColor: context.v4Color(brass),
        initiallyExpanded: expanded,
        maintainState: true,
        childrenPadding: const EdgeInsets.fromLTRB(16, 3, 16, 16),
        expandedCrossAxisAlignment: CrossAxisAlignment.stretch,
        children: [child],
      ),
    ),
  );
}

class _BonusSpellLearning extends StatefulWidget {
  const _BonusSpellLearning({
    super.key,
    required this.data,
    required this.clockwork,
    required this.busy,
    required this.command,
  });

  final Json data;
  final bool clockwork, busy;
  final Future<bool> Function(String, Json) command;

  @override
  State<_BonusSpellLearning> createState() => _BonusSpellLearningState();
}

class _BonusSpellLearningState extends State<_BonusSpellLearning> {
  static const manifestations = {
    1: '幽灵齿轮悬浮在身后',
    2: '眼中旋转着时钟指针',
    3: '皮肤泛出黄铜光泽',
    4: '漂浮的公式与几何物体覆盖身体',
    5: '施法法器暂时变成微型发条机构',
    6: '自己与受魔法影响者听到齿轮滴答或钟声',
  };
  static const schools = {
    'abjuration': '防护',
    'transmutation': '变化',
    'divination': '预言',
    'enchantment': '惑控',
  };

  int? opportunity, manifestation;
  String? grant, replacement;

  Future<void> _manifest([int? choice]) async {
    final saved = await widget.command('clockwork-manifestation', {
      if (choice != null) 'choice': choice,
    });
    if (mounted && saved) setState(() => manifestation = null);
  }

  @override
  Widget build(BuildContext context) {
    final clockwork = widget.clockwork;
    final rows = records(widget.data['rows']);
    final levels = jsonList(widget.data['pending']).whereType<int>().toList();
    final level = levels.contains(opportunity)
        ? opportunity
        : levels.firstOrNull;
    final grants = rows
        .where((row) => jsonList(row['levels']).contains(level))
        .toList();
    final slot = grants.where((row) => row['spell'] == grant).firstOrNull;
    final candidates = records(slot?['candidates']);
    final selected = candidates
        .where((row) => row['id'] == replacement)
        .firstOrNull;
    final savedManifestation = widget.data['manifestation'] as int?;
    final choice = manifestation ?? savedManifestation ?? 1;
    return _LearningPanel(
      title: clockwork ? '时钟魔法 · 升级替换' : '灵能法术 · 升级替换',
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          note(
            clockwork
                ? '每个新术士等级可独立替换一项赠法。新法术须同环，来自术士、邪术师或法师的防护或变化学派。开始游戏行动或休息会关闭未用机会。'
                : '每个新术士等级可独立替换一项赠法，含戏法。新法术须同环，来自术士、邪术师或法师的预言或惑控学派。开始游戏行动或休息会关闭未用机会。',
          ),
          const SizedBox(height: 9),
          Wrap(
            spacing: 6,
            runSpacing: 6,
            children: [
              for (final row in rows)
                Tag('${ruleName(row)} · ${circle(row['level'])}'),
            ],
          ),
          if (clockwork) ...[
            const Divider(height: 24),
            selector<int>(
              '施法时的秩序显现',
              choice,
              manifestations,
              (value) => setState(() => manifestation = value),
            ),
            const SizedBox(height: 7),
            Wrap(
              spacing: 7,
              runSpacing: 4,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                actionButton(
                  '保存显现',
                  widget.busy ? null : () => _manifest(choice),
                ),
                actionButton(
                  '掷 d6 随机选择',
                  widget.busy ? null : () => _manifest(),
                ),
                if (manifestations[savedManifestation]
                    case final String current)
                  note('当前显现 · $current', color: brass),
              ],
            ),
          ],
          const Divider(height: 24),
          if (level == null)
            note('当前没有未使用的升级替换机会。')
          else ...[
            selector<int>(
              '使用哪一级机会',
              level,
              {for (final at in levels) at: '术士 $at 级'},
              (value) => setState(() {
                opportunity = value;
                grant = null;
                replacement = null;
              }),
            ),
            const SizedBox(height: 9),
            selector<String>(
              '要替换的赠法',
              slot?['spell'] as String?,
              {
                for (final row in grants)
                  '${row['spell']}':
                      '${ruleName(row)} · ${circle(row['level'])}',
              },
              (value) => setState(() {
                grant = value;
                replacement = null;
              }),
            ),
            const SizedBox(height: 9),
            selector<String>(
              '学习新法术',
              selected?['id'] as String?,
              {
                for (final row in candidates)
                  '${row['id']}':
                      '${ruleName(row)} · ${schools[row['school']]}',
              },
              (value) => setState(() => replacement = value),
            ),
            if (slot != null && candidates.isEmpty) note('这项赠法没有符合条件的替换法术。'),
            const SizedBox(height: 9),
            actionButton(
              '确认升级替换',
              widget.busy || slot == null || selected == null
                  ? null
                  : () async {
                      final saved = await widget.command(
                        clockwork ? 'clockwork-replace' : 'psionic-replace',
                        {
                          'at': level,
                          'slot': slot['spell'],
                          'spell': selected['id'],
                        },
                      );
                      if (mounted && saved)
                        setState(() {
                          grant = null;
                          replacement = null;
                        });
                    },
              primary: true,
            ),
          ],
        ],
      ),
    );
  }
}

class _OrdinarySpellLearning extends StatelessWidget {
  const _OrdinarySpellLearning({required this.ordinary, required this.edit});

  final Json ordinary;
  final VoidCallback? edit;

  @override
  Widget build(BuildContext context) {
    final pending = jsonList(ordinary['pending']);
    final used = jsonList(ordinary['used']);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        note(
          pending.isEmpty
              ? '当前没有待处理的升级换法机会。'
              : '${pending.join('、')} 级各有一次换法机会，普通法术与神圣魔法赠法共用次数。',
        ),
        note('删除法术、休息或重升旧等级不会返还次数。开始游戏操作会结束本次升级未使用的换法机会。'),
        if (used.isNotEmpty) note('已使用等级 · ${used.join('、')}', color: brass),
        actionButton('编辑角色与法术', edit),
        for (final change in records(ordinary['changes'])) ...[
          const Divider(),
          note(
            '术士 ${change['level']} 级 · 学会 ${_names(change['learned'])} · 替换等级 ${_names(change['replacedLevels'])}',
          ),
        ],
      ],
    );
  }

  String _names(Object? value) {
    final rows = jsonList(value);
    return rows.isEmpty ? '—' : rows.join('、');
  }
}

class _SorcererSpellReview extends StatefulWidget {
  const _SorcererSpellReview({
    super.key,
    required this.ordinary,
    required this.revision,
    required this.busy,
    required this.onSave,
  });

  final Json ordinary;
  final int? revision;
  final bool busy;
  final Future<bool> Function(Json) onSave;

  @override
  State<_SorcererSpellReview> createState() => _SorcererSpellReviewState();
}

class _SorcererSpellReviewState extends State<_SorcererSpellReview> {
  static const remove = 'remove';
  late final rows = records(widget.ordinary['reviewSpells']);
  late final selected = {
    for (final row in rows) '${row['id']}': _defaultSource(row),
  };

  String? _defaultSource(Json row) {
    final sources = records(row['sources']);
    final current = row['source'] as String?;
    if (sources.any((source) => source['id'] == current)) return current;
    return sources.length == 1 ? sources.single['id'] as String : null;
  }

  @override
  Widget build(BuildContext context) {
    final known = selected.values
        .where((source) => source == 'sorcerer')
        .length;
    final max = integer(widget.ordinary['maxKnown']);
    final revision = widget.revision;
    final valid =
        revision != null &&
        known <= max &&
        selected.values.every((value) => value != null);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        note('核对旧存档法术的施法职业。超额或已不再掌握的法术可从法术表移除。保存后会按当前术士等级重建学习记录。'),
        note(
          '术士 ${widget.ordinary['level']} 级 · 普通已知法术 $known/$max',
          color: known > max ? danger : brass,
        ),
        if (known > max) note('普通已知法术超出上限，请改选可用的施法职业或移除超额法术。', color: danger),
        const SizedBox(height: 9),
        for (final row in rows)
          Padding(
            padding: const EdgeInsets.only(bottom: 9),
            child: selector<String>(
              '${ruleName(row)} · ${circle(row['level'])}',
              selected[row['id']],
              {
                for (final source in records(row['sources']))
                  '${source['id']}': ruleName(source),
                remove: '从法术表移除',
              },
              (value) => setState(() => selected['${row['id']}'] = value),
            ),
          ),
        actionButton(
          '保存术士法术核对',
          widget.busy || !valid
              ? null
              : () => widget.onSave({
                  'expectedRevision': revision,
                  'selections': selected.map(
                    (id, source) =>
                        MapEntry(id, source == remove ? null : source),
                  ),
                }),
          primary: true,
        ),
      ],
    );
  }
}
