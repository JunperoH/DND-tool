import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'profile.dart';
import 'theme.dart';

class NativeSheetHeader extends StatelessWidget {
  const NativeSheetHeader({
    super.key,
    required this.character,
    required this.catalog,
    required this.record,
    required this.tab,
    required this.onTab,
    required this.back,
    required this.utilities,
    required this.overview,
    this.mobile = false,
  });

  final Character character;
  final RulesCatalog catalog;
  final Json record;
  final int tab;
  final ValueChanged<int> onTab;
  final VoidCallback? back;
  final Widget Function({required bool compact, required bool showShortcut})
  utilities;
  final Widget overview;
  final bool mobile;

  @override
  Widget build(BuildContext context) {
    final l = context.l;
    final language = context.language;
    final classLabel = characterClassLabel(character, catalog, language);
    final tabs = [
      (l('战斗', 'Combat'), Icons.bolt_outlined, null),
      (l('档案', 'Profile'), Icons.person_outline, null),
      (
        l('法术', 'Spells'),
        Icons.auto_awesome_outlined,
        jsonList(record['spells']).length,
      ),
      (
        l('背包', 'Inventory'),
        Icons.backpack_outlined,
        jsonList(record['inventory']).length,
      ),
      (
        l('特性', 'Features'),
        Icons.menu_book_outlined,
        jsonList(record['features']).length,
      ),
    ];
    final identity = Row(
      children: [
        IconButton(
          tooltip: l('返回角色列表', 'Back to characters'),
          onPressed: back,
          icon: const Icon(Icons.arrow_back, size: 19),
        ),
        CharacterPortrait(character: character, size: 36),
        const SizedBox(width: 9),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                character.name,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: v4HeadingStyle(16),
              ),
              Tooltip(
                message: classLabel,
                child: Text(
                  classLabel,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(fontSize: 11, color: context.v4Color(muted)),
                ),
              ),
            ],
          ),
        ),
      ],
    );
    final navigation = Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        for (final (index, (label, icon, count)) in tabs.indexed)
          Padding(
            padding: const EdgeInsets.only(right: 4),
            child: ChoiceChip(
              key: ValueKey('sheet-tab-$index'),
              selected: tab == index,
              padding: const EdgeInsets.symmetric(horizontal: 6),
              labelPadding: const EdgeInsets.symmetric(horizontal: 4),
              visualDensity: VisualDensity.compact,
              showCheckmark: false,
              backgroundColor: Colors.transparent,
              selectedColor: context.v4Color(raised),
              side: BorderSide(
                color: tab == index
                    ? context.v4Color(frame)
                    : Colors.transparent,
              ),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(6),
              ),
              labelStyle: TextStyle(
                color: context.v4Color(tab == index ? gold : muted),
                fontSize: 13,
                fontWeight: FontWeight.w600,
              ),
              avatar: V4Icon(
                icon,
                color: tab == index ? gold : muted,
                size: 14,
              ),
              label: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(label),
                  if (count != null) ...[
                    const SizedBox(width: 5),
                    DecoratedBox(
                      decoration: BoxDecoration(
                        color: context.v4Color(recess),
                        borderRadius: BorderRadius.circular(8),
                      ),
                      child: Padding(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 5,
                          vertical: 1,
                        ),
                        child: V4Text(
                          '$count',
                          color: tab == index ? gold : muted,
                          style: v4NumericStyle(10),
                        ),
                      ),
                    ),
                  ],
                ],
              ),
              onSelected: (_) => onTab(index),
            ),
          ),
      ],
    );
    return Material(
      key: const ValueKey('sheet-sticky-header'),
      color: context.v4Color(recess),
      child: DecoratedBox(
        decoration: BoxDecoration(
          border: Border(bottom: BorderSide(color: context.v4Color(frame))),
        ),
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 1414),
            child: Padding(
              padding: const EdgeInsets.fromLTRB(15, 5, 15, 5),
              child: LayoutBuilder(
                builder: (context, size) {
                  final width = size.maxWidth + 30;
                  final inline = !mobile && width >= 1024;
                  final actions = utilities(
                    compact: width < 640,
                    showShortcut: width >= 1280,
                  );
                  return Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Row(
                        children: [
                          if (inline) ...[
                            SizedBox(width: width * .19, child: identity),
                            const SizedBox(width: 8),
                            Expanded(
                              child: Align(
                                alignment: Alignment.center,
                                child: DecoratedBox(
                                  decoration: BoxDecoration(
                                    color: context.v4Color(recess),
                                    border: Border.all(
                                      color: context.v4Color(hairline),
                                    ),
                                    borderRadius: BorderRadius.circular(8),
                                  ),
                                  child: Padding(
                                    padding: const EdgeInsets.symmetric(
                                      horizontal: 3,
                                    ),
                                    child: SingleChildScrollView(
                                      scrollDirection: Axis.horizontal,
                                      child: navigation,
                                    ),
                                  ),
                                ),
                              ),
                            ),
                            const SizedBox(width: 8),
                          ] else
                            Expanded(child: identity),
                          actions,
                        ],
                      ),
                      if (!inline && !mobile)
                        DecoratedBox(
                          decoration: BoxDecoration(
                            border: Border(
                              top: BorderSide(color: context.v4Color(hairline)),
                            ),
                          ),
                          child: SizedBox(
                            width: double.infinity,
                            child: SingleChildScrollView(
                              scrollDirection: Axis.horizontal,
                              child: navigation,
                            ),
                          ),
                        ),
                      overview,
                    ],
                  );
                },
              ),
            ),
          ),
        ),
      ),
    );
  }
}
