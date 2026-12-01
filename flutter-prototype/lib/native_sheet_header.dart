import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'profile.dart';
import 'theme.dart';

const nativeSheetMaxWidth = 1424.0;

double nativeSheetInset(double width) => (width * .02).clamp(10.4, 24.0);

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
      (1, l('档案', 'Profile'), Icons.person_outline, null),
      (0, l('战斗', 'Combat'), Icons.bolt_outlined, null),
      (
        2,
        l('法术', 'Spells'),
        Icons.auto_awesome_outlined,
        jsonList(record['spells']).length,
      ),
      (
        3,
        l('背包', 'Inventory'),
        Icons.backpack_outlined,
        jsonList(record['inventory']).length,
      ),
      (
        4,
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
            spacing: 3,
            children: [
              Text(
                character.name,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: v4HeadingStyle(
                  16,
                ).copyWith(height: 1.18, letterSpacing: 0),
              ),
              Tooltip(
                message: classLabel,
                child: Text(
                  classLabel,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    fontSize: 12,
                    height: 1.3,
                    letterSpacing: 0,
                    color: context.v4Color(muted),
                  ),
                ),
              ),
            ],
          ),
        ),
      ],
    );
    final navigation = Row(
      mainAxisSize: MainAxisSize.min,
      spacing: 4,
      children: [
        for (final (index, label, icon, count) in tabs)
          ChoiceChip(
            key: ValueKey('sheet-tab-$index'),
            selected: tab == index,
            padding: const EdgeInsets.symmetric(horizontal: 6),
            labelPadding: const EdgeInsets.symmetric(horizontal: 4),
            visualDensity: VisualDensity.compact,
            showCheckmark: false,
            backgroundColor: Colors.transparent,
            selectedColor: context.v4Color(raised),
            side: BorderSide(
              color: tab == index ? context.v4Color(frame) : Colors.transparent,
            ),
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(6),
            ),
            labelStyle: TextStyle(
              color: context.v4Color(tab == index ? gold : muted),
              fontSize: 13,
              height: 1.25,
              letterSpacing: 0,
              fontWeight: FontWeight.w600,
            ),
            avatar: V4Icon(icon, color: tab == index ? gold : muted, size: 14),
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
      ],
    );
    final screen = MediaQuery.sizeOf(context);
    final inset = nativeSheetInset(screen.width);
    final shortMobile = mobile && screen.height < 480;
    return Material(
      key: const ValueKey('sheet-sticky-header'),
      color: context.v4Color(recess),
      child: DecoratedBox(
        decoration: BoxDecoration(
          border: Border(bottom: BorderSide(color: context.v4Color(frame))),
        ),
        child: Center(
          child: Padding(
            padding: EdgeInsets.fromLTRB(
              inset,
              shortMobile ? 5 : 9,
              inset,
              shortMobile ? 5 : 10,
            ),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: nativeSheetMaxWidth),
              child: LayoutBuilder(
                builder: (context, size) {
                  final width = size.maxWidth + inset * 2;
                  final inline = !mobile && width >= 1024;
                  final actions = utilities(
                    compact: width < 640,
                    showShortcut: width >= 1280,
                  );
                  return Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    mainAxisSize: MainAxisSize.min,
                    spacing: shortMobile ? 4 : 8,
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
                                  key: const ValueKey('sheet-navigation-frame'),
                                  decoration: BoxDecoration(
                                    color: context.v4Color(recess),
                                    border: Border.all(
                                      color: context.v4Color(hairline),
                                    ),
                                    borderRadius: BorderRadius.circular(10),
                                  ),
                                  child: Padding(
                                    padding: const EdgeInsets.all(4),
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
                          child: Container(
                            width: double.infinity,
                            padding: const EdgeInsets.only(top: 3),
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
