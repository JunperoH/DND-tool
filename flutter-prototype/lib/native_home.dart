import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_ui.dart';
import 'theme.dart';

class NativeHome extends StatelessWidget {
  const NativeHome({
    super.key,
    required this.roster,
    required this.lastOpened,
    required this.busy,
    required this.showRoster,
    required this.create,
    required this.open,
  });

  final Future<dynamic> roster;
  final Object? lastOpened;
  final bool busy;
  final VoidCallback showRoster, create;
  final void Function(Object, {bool profile}) open;

  @override
  Widget build(BuildContext context) {
    final l = context.l;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        V4ArtworkPanel(
          padding: const EdgeInsets.symmetric(horizontal: 26, vertical: 37),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              heading(
                l('跑团工作台', 'Tabletop Console'),
                subtitle: l(
                  '管理角色，在同一个工作台准备法术、跑团和查阅规则。',
                  'Manage characters, prepare spells and consult the rules at the table.',
                ),
              ),
              const SizedBox(height: 14),
              Wrap(
                spacing: 9,
                runSpacing: 7,
                children: [
                  actionButton(
                    l('查看角色', 'View characters'),
                    busy ? null : showRoster,
                    primary: true,
                  ),
                  actionButton(
                    l('创建角色', 'Create character'),
                    busy ? null : create,
                  ),
                ],
              ),
            ],
          ),
        ),
        FutureBuilder(
          future: roster,
          builder: (context, snapshot) {
            if (snapshot.hasError)
              return V4Panel(child: note('${snapshot.error}', color: danger));
            if (!snapshot.hasData) return const LinearProgressIndicator();
            final rows = records(snapshot.data);
            if (rows.isEmpty) return const SizedBox.shrink();
            final last = rows
                .where((row) => row['id'] == lastOpened)
                .firstOrNull;
            final recent = [
              if (last != null) last,
              ...rows.where((row) => row['id'] != lastOpened),
            ].take(4);
            return Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const SizedBox(height: 18),
                Wrap(
                  alignment: WrapAlignment.spaceBetween,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    PanelTitle(
                      Icons.sports_martial_arts,
                      l('快速回到跑团桌面', 'Resume at the table'),
                    ),
                    TextButton(
                      onPressed: busy ? null : showRoster,
                      child: Text(l('查看全部角色', 'View full roster')),
                    ),
                  ],
                ),
                const SizedBox(height: 8),
                LayoutBuilder(
                  builder: (context, size) {
                    final columns = size.maxWidth >= 1070
                        ? 4
                        : size.maxWidth >= 560
                        ? 2
                        : 1;
                    final width =
                        (size.maxWidth - (columns - 1) * 10) / columns;
                    return Wrap(
                      spacing: 10,
                      runSpacing: 10,
                      children: [
                        for (final row in recent)
                          SizedBox(
                            key: ValueKey(row['id']),
                            width: width,
                            child: _card(context, row),
                          ),
                      ],
                    );
                  },
                ),
              ],
            );
          },
        ),
      ],
    );
  }

  Widget _card(BuildContext context, Json row) {
    final l = context.l;
    final language = context.language.locale.languageCode;
    final id = row['id'] as Object;
    final classes = records(
      row['classNames'],
    ).map((label) => label[language]).whereType<String>().join(' / ');
    final race = jsonMap(row['raceName'])[language] ?? row['race_id'];
    final summary = [
      race,
      classes.isEmpty ? row['class_id'] : classes,
    ].whereType<String>().join(' · ');
    final status = jsonMap(row['status']);
    final hp = integer(status['hp']), maximum = integer(status['maxHp']);
    final temp = integer(status['tempHp']);
    final ratio = maximum > 0 ? (hp / maximum).clamp(0.0, 1.0) : 0.0;
    final tone = ratio <= .25
        ? danger
        : ratio <= .5
        ? brass
        : success;
    return V4Panel(
      padding: const EdgeInsets.all(12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          InkWell(
            onTap: busy ? null : () => open(id),
            child: Row(
              children: [
                Expanded(
                  child: Text(
                    '${row['name']}',
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      fontWeight: FontWeight.w800,
                      fontSize: 16,
                    ),
                  ),
                ),
                if (id == lastOpened) Tag(l('上次', 'Last'), color: gold),
                Tag('Lv.${row['level']}'),
              ],
            ),
          ),
          if (summary.isNotEmpty) note(summary),
          if (status.isNotEmpty) ...[
            const SizedBox(height: 6),
            Wrap(
              spacing: 6,
              runSpacing: 4,
              children: [
                Tag(
                  '${l('生命', 'HP')} $hp/${status['maxHp'] ?? '—'}',
                  color: tone,
                ),
                if (temp > 0) Tag('+$temp', color: arcane),
                if (status['concentrationDc'] case final num dc)
                  Tag('${l('专注', 'Concentration')} DC $dc', color: gold),
              ],
            ),
            const SizedBox(height: 6),
            LinearProgressIndicator(
              value: ratio,
              minHeight: 5,
              color: context.v4Color(tone),
              backgroundColor: context.v4Color(recess),
            ),
          ],
          const Divider(height: 15),
          Wrap(
            spacing: 6,
            runSpacing: 4,
            children: [
              actionButton(l('进入战斗', 'Combat'), busy ? null : () => open(id)),
              TextButton(
                onPressed: busy ? null : () => open(id, profile: true),
                child: Text(l('角色档案', 'Profile')),
              ),
            ],
          ),
        ],
      ),
    );
  }
}
