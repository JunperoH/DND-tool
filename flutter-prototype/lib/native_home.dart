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
  Widget build(BuildContext context) => Center(
    child: ConstrainedBox(
      constraints: const BoxConstraints(maxWidth: 1152),
      child: _content(context),
    ),
  );

  Widget _content(BuildContext context) {
    final l = context.l;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _hero(context),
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
                const SizedBox(height: 25),
                Wrap(
                  alignment: WrapAlignment.spaceBetween,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    PanelTitle(
                      Icons.sports_martial_arts,
                      l('快速回到跑团桌面', 'Resume at the table'),
                    ),
                    TextButton.icon(
                      onPressed: busy ? null : showRoster,
                      iconAlignment: IconAlignment.end,
                      icon: const Icon(Icons.arrow_forward, size: 14),
                      label: Text(l('查看全部角色', 'View full roster')),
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
        const SizedBox(height: 26),
        _highlights(context),
      ],
    );
  }

  Widget _hero(BuildContext context) {
    final l = context.l;
    final viewport = MediaQuery.sizeOf(context).width;
    final inset = (viewport * .045).clamp(28.0, 57.6);
    final bodySize = viewport < 640 ? 14.0 : 16.0;
    final buttonStyle = FilledButton.styleFrom(minimumSize: const Size(0, 44));
    return V4ArtworkPanel(
      padding: EdgeInsets.all(inset),
      child: ConstrainedBox(
        constraints: BoxConstraints(maxWidth: 608 - 2 * inset),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            DecoratedBox(
              decoration: BoxDecoration(
                color: Colors.black45,
                borderRadius: BorderRadius.circular(20),
                border: Border.all(color: gold.withValues(alpha: .4)),
              ),
              child: const Padding(
                padding: EdgeInsets.symmetric(horizontal: 12, vertical: 4),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    V4Icon(Icons.explore_outlined, size: 13, color: gold),
                    SizedBox(width: 6),
                    Flexible(
                      child: V4Text(
                        'D&D 5e · TABLETOP CONSOLE V4',
                        color: gold,
                        style: TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w700,
                          letterSpacing: .55,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 16),
            Semantics(
              header: true,
              child: Text(
                l('跑团角色卡', 'Tabletop character sheets'),
                style: v4HeadingStyle((viewport * .046).clamp(32.0, 53.6))
                    .copyWith(
                      height: 1.12,
                      color: const Color(0xfffbf5ea),
                      shadows: const [
                        Shadow(
                          blurRadius: 20,
                          offset: Offset(0, 4),
                          color: Colors.black54,
                        ),
                      ],
                    ),
              ),
            ),
            const SizedBox(height: 16),
            Text(
              l(
                '建卡、查看角色数据，或在桌上掷骰时快速查数值。',
                'Build an adventurer, check their stats, and roll at the table.',
              ),
              style: TextStyle(
                color: const Color(0xffdfd2bc),
                fontSize: bodySize,
                height: 24 / bodySize,
              ),
            ),
            const SizedBox(height: 24),
            Wrap(
              spacing: 10,
              runSpacing: 8,
              children: [
                FilledButton.icon(
                  style: buttonStyle,
                  onPressed: busy ? null : showRoster,
                  icon: const Icon(Icons.article_outlined, size: 17),
                  label: Text(l('打开角色列表', 'Open character list')),
                ),
                OutlinedButton.icon(
                  style: OutlinedButton.styleFrom(
                    minimumSize: const Size(0, 44),
                    foregroundColor: ink,
                    backgroundColor: Colors.black45,
                  ),
                  onPressed: busy ? null : create,
                  icon: const Icon(Icons.person_add_alt_1_outlined, size: 17),
                  label: Text(l('创建角色', 'Create character')),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _highlights(BuildContext context) {
    final l = context.l;
    final items = [
      (
        Icons.bolt_outlined,
        l('战斗工作台', 'Combat Desk'),
        l(
          '固定角色栏、行动列表、施法结算和战术栏始终在同一工作区。',
          'Use the fixed character bar, cast resolution, action list, and tactical dock in one place.',
        ),
      ),
      (
        Icons.auto_awesome_outlined,
        l('法术位与快捷豁免', 'Spell Slots & Quick Saves'),
        l(
          '法术簿可直接管理法术位，按 1–6 快速进行对应的豁免掷骰。',
          'Manage slots in the spellbook and roll the corresponding save with keys 1–6.',
        ),
      ),
      (
        Icons.article_outlined,
        l('本地角色数据', 'Local Character Data'),
        l(
          '角色和规则数据存于本机，支持导入、导出和暗色、羊皮双主题。',
          'Characters and rules stay on this device, with save import and export and two themes.',
        ),
      ),
    ];
    return LayoutBuilder(
      builder: (context, size) {
        const gap = 12.0;
        final width = size.maxWidth >= 650
            ? (size.maxWidth - 2 * gap) / 3
            : size.maxWidth;
        return Wrap(
          spacing: gap,
          runSpacing: gap,
          children: [
            for (final (icon, title, description) in items)
              SizedBox(
                width: width,
                child: V4Panel(
                  padding: const EdgeInsets.all(15),
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      DecoratedBox(
                        decoration: BoxDecoration(
                          color: context.v4Color(selection),
                          border: Border.all(color: context.v4Color(frame)),
                          borderRadius: BorderRadius.circular(7),
                        ),
                        child: SizedBox.square(
                          dimension: 36,
                          child: V4Icon(icon, color: brass, size: 18),
                        ),
                      ),
                      const SizedBox(width: 11),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              title,
                              style: const TextStyle(
                                fontSize: 14,
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                            const SizedBox(height: 3),
                            note(description),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
              ),
          ],
        );
      },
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
      padding: EdgeInsets.zero,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Material(
            type: MaterialType.transparency,
            child: InkWell(
              key: ValueKey('home-resume-$id'),
              borderRadius: const BorderRadius.vertical(
                top: Radius.circular(10),
              ),
              onTap: busy ? null : () => open(id),
              child: Padding(
                padding: const EdgeInsets.all(14),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Row(
                      children: [
                        Expanded(
                          child: Text(
                            '${row['name']}',
                            overflow: TextOverflow.ellipsis,
                            style: v4HeadingStyle(16),
                          ),
                        ),
                        if (id == lastOpened) Tag(l('上次', 'Last'), color: gold),
                        Tag('Lv.${row['level']}'),
                      ],
                    ),
                    if (summary.isNotEmpty) note(summary),
                    if (status.isNotEmpty) ...[
                      const SizedBox(height: 8),
                      Wrap(
                        spacing: 5,
                        runSpacing: 3,
                        crossAxisAlignment: WrapCrossAlignment.center,
                        children: [
                          V4Icon(Icons.favorite_border, color: tone, size: 13),
                          Text(
                            '$hp/${status['maxHp'] ?? '—'}',
                            style: v4NumericStyle(12, weight: FontWeight.w700),
                          ),
                          if (temp > 0)
                            V4Text(
                              '+$temp',
                              color: arcane,
                              style: const TextStyle(fontSize: 12),
                            ),
                          if (status['concentrationDc'] case final num dc)
                            V4Text(
                              'DC $dc',
                              color: brass,
                              style: const TextStyle(
                                fontSize: 11,
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                        ],
                      ),
                      const SizedBox(height: 5),
                      LinearProgressIndicator(
                        value: ratio,
                        minHeight: 4,
                        borderRadius: BorderRadius.circular(4),
                        color: context.v4Color(tone),
                        backgroundColor: context.v4Color(recess),
                        semanticsLabel: l('生命值', 'Hit points'),
                      ),
                    ],
                  ],
                ),
              ),
            ),
          ),
          const Divider(height: 1),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
            child: Wrap(
              alignment: WrapAlignment.spaceBetween,
              spacing: 5,
              children: [
                TextButton.icon(
                  onPressed: busy ? null : () => open(id),
                  iconAlignment: IconAlignment.end,
                  icon: const Icon(Icons.arrow_forward, size: 13),
                  label: Text(l('进入战斗', 'Combat')),
                ),
                TextButton(
                  onPressed: busy ? null : () => open(id, profile: true),
                  child: Text(l('角色档案', 'Profile')),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
