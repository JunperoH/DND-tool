import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_ui.dart';
import 'theme.dart';

class NativeSkillOverview extends StatelessWidget {
  const NativeSkillOverview({
    super.key,
    required this.overview,
    required this.sourceName,
  });

  final Json overview;
  final String Function(Object?) sourceName;

  @override
  Widget build(BuildContext context) {
    final l = context.l;
    final rows = records(overview['rows']);
    final bonus = signed(integer(overview['bonus']));
    (String, Color) stateLabel(Object? state) => switch (state) {
      'proficient' => (l('有熟练', 'Proficient'), success),
      'expertise' => (l('双倍熟练', 'Expertise'), arcane),
      'half-up' => (l('半熟练 · 向上取整', 'Half · rounded up'), brass),
      'half-down' => (l('半熟练 · 向下取整', 'Half · rounded down'), brass),
      _ => (l('无熟练', 'Not proficient'), muted),
    };
    return V4Panel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: 8,
        children: [
          heading(
            l('熟练状态', 'Proficiency status'),
            subtitle: l(
              '状态由角色构筑决定。每项显示所属属性、熟练部分的加值和来源。',
              'Your build determines these states. Each skill shows its ability, proficiency contribution and sources.',
            ),
            trailing: Tag(l('角色熟练加值 $bonus', 'Proficiency bonus $bonus')),
          ),
          Wrap(
            spacing: 6,
            runSpacing: 6,
            children: [
              for (final (label, value) in [
                (l('无熟练', 'Not proficient'), l('不加熟练', 'No proficiency bonus')),
                (l('有熟练', 'Proficient'), l('加入熟练加值', 'Add proficiency bonus')),
                (l('双倍熟练', 'Expertise'), l('加入两倍熟练加值', 'Add twice the bonus')),
                (
                  l('半熟练', 'Half proficiency'),
                  l('由职业特性授予', 'Granted by a class feature'),
                ),
              ])
                Tooltip(message: value, child: Tag(label)),
            ],
          ),
          const Divider(height: 8),
          Text(l('全部技能一览', 'All skills')),
          LayoutBuilder(
            builder: (context, size) {
              final columns = size.maxWidth >= 980
                  ? 3
                  : (size.maxWidth >= 620 ? 2 : 1);
              final width = (size.maxWidth - (columns - 1) * 8) / columns;
              return Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  for (final row in rows)
                    Builder(
                      builder: (context) {
                        final (title, color) = stateLabel(row['state']);
                        final sources = jsonList(
                          row['sourceIds'],
                        ).map(sourceName).toSet();
                        final contribution = signed(
                          integer(row['contribution']),
                        );
                        return SizedBox(
                          key: ValueKey('wizard-skill-status-${row['id']}'),
                          width: width,
                          child: V4Panel(
                            padding: const EdgeInsets.all(10),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              spacing: 6,
                              children: [
                                Row(
                                  children: [
                                    Expanded(
                                      child: Text(
                                        ruleName(
                                          row,
                                          language: context.language,
                                        ),
                                      ),
                                    ),
                                    V4Text(
                                      abilityName(
                                        '${row['abilityId']}',
                                        context.language,
                                      ),
                                      color: muted,
                                    ),
                                  ],
                                ),
                                Wrap(
                                  spacing: 6,
                                  runSpacing: 5,
                                  children: [
                                    Tag(title, color: color),
                                    Tag(contribution, color: color),
                                    if (row['automatic'] == true)
                                      Tag(l('自动', 'Automatic'), color: success),
                                  ],
                                ),
                                if (sources.isNotEmpty)
                                  note(sources.join(l('、', ', '))),
                              ],
                            ),
                          ),
                        );
                      },
                    ),
                ],
              );
            },
          ),
        ],
      ),
    );
  }
}
