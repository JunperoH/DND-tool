import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_favored_use.dart';
import 'native_genius.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

Json savingThrowOptions(Json plan) => jsonMap(plan['options']);

bool canRollSavingThrow(Json plan, String save) {
  final option = jsonMap(savingThrowOptions(plan)[save]);
  return option.isNotEmpty &&
      plan['blocked'] != true &&
      option['autoFail'] != true;
}

int? _otherModifier(String input, int limit) {
  final text = input.trim();
  if (text.isEmpty) return 0;
  if (!RegExp(r'^[+-]?\d+$').hasMatch(text)) return null;
  final value = int.tryParse(text);
  return value != null && value.abs() <= limit ? value : null;
}

String _effectiveMode(Json option, String mode, bool visible, String mental) {
  final variant = visible
      ? (mental.isEmpty ? 'visible' : 'visibleMental')
      : (mental.isEmpty ? 'base' : 'mental');
  return '${jsonMap(jsonMap(option['modes'])[variant])[mode] ?? mode}';
}

String _diceFormula(
  DesktopLanguage language,
  String mode,
  int modifier,
  int floor,
) {
  final l = language.text;
  final dice = switch (mode) {
    'advantage' => l('2d20 取高', '2d20 keep highest'),
    'disadvantage' => l('2d20 取低', '2d20 keep lowest'),
    _ => '1d20',
  };
  return l(
    '$dice ${signed(modifier)}${floor > 1 ? ' · d20 最低视为 $floor' : ''}',
    '$dice ${signed(modifier)}${floor > 1 ? ' · d20 minimum $floor' : ''}',
  );
}

class NativeSavingThrowRibbon extends StatefulWidget {
  const NativeSavingThrowRibbon({
    super.key,
    required this.plan,
    required this.command,
    required this.busy,
    this.openAdvanced,
    this.shortcutsEnabled = true,
  });

  final Json plan;
  final SettleSpell command;
  final bool busy;
  final VoidCallback? openAdvanced;
  final bool shortcutsEnabled;

  @override
  State<NativeSavingThrowRibbon> createState() => _SavingThrowRibbonState();
}

class _SavingThrowRibbonState extends State<NativeSavingThrowRibbon> {
  static const digitKeys = [
    LogicalKeyboardKey.digit1,
    LogicalKeyboardKey.digit2,
    LogicalKeyboardKey.digit3,
    LogicalKeyboardKey.digit4,
    LogicalKeyboardKey.digit5,
    LogicalKeyboardKey.digit6,
  ];
  static const padKeys = [
    LogicalKeyboardKey.numpad1,
    LogicalKeyboardKey.numpad2,
    LogicalKeyboardKey.numpad3,
    LogicalKeyboardKey.numpad4,
    LogicalKeyboardKey.numpad5,
    LogicalKeyboardKey.numpad6,
  ];
  final menus = {for (final save in abilities.keys) save: MenuController()};
  (String, int)? lastQuickSave;
  bool rolling = false;

  @override
  void initState() {
    super.initState();
    HardwareKeyboard.instance.addHandler(_shortcuts);
  }

  @override
  void dispose() {
    HardwareKeyboard.instance.removeHandler(_shortcuts);
    super.dispose();
  }

  bool get disabled => widget.busy || rolling;

  bool _shortcuts(KeyEvent event) {
    final keyboard = HardwareKeyboard.instance;
    if (event is! KeyDownEvent ||
        !widget.shortcutsEnabled ||
        disabled ||
        keyboard.isAltPressed ||
        keyboard.isControlPressed ||
        keyboard.isMetaPressed ||
        keyboard.isShiftPressed ||
        ModalRoute.of(context)?.isCurrent != true ||
        menus.values.any((menu) => menu.isOpen)) {
      return false;
    }
    final focus = FocusManager.instance.primaryFocus?.context;
    if (focus?.widget is EditableText ||
        focus?.findAncestorWidgetOfExactType<EditableText>() != null)
      return false;
    final key = event.logicalKey;
    final index = digitKeys.contains(key)
        ? digitKeys.indexOf(key)
        : padKeys.indexOf(key);
    final request = key == LogicalKeyboardKey.keyR
        ? lastQuickSave
        : index < 0
        ? null
        : (abilities.keys.elementAt(index), 0);
    if (request == null || !canRollSavingThrow(widget.plan, request.$1))
      return false;
    unawaited(_quickRoll(request.$1, request.$2));
    return true;
  }

  Future<bool> _quickRoll(String save, int modifier) async {
    if (disabled || !canRollSavingThrow(widget.plan, save)) return false;
    setState(() => rolling = true);
    try {
      final saved = await widget.command('roll-saving-throw', {
        'save': save,
        'otherModifier': modifier,
      });
      if (saved && mounted) lastQuickSave = (save, modifier);
      return saved;
    } finally {
      if (mounted) setState(() => rolling = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l;
    final options = savingThrowOptions(widget.plan);
    final latest = jsonMap(widget.plan['latest']);
    if (options.isEmpty) return const SizedBox.shrink();
    final width = MediaQuery.sizeOf(context).width;
    final advancedLabel = l('高级豁免', 'Advanced save');
    final openAdvanced = disabled
        ? null
        : widget.openAdvanced ??
              () => openAdvancedSavingThrow(
                context,
                plan: widget.plan,
                command: widget.command,
              );
    final title = Tooltip(
      message: l(
        '1–6 掷对应豁免，R 重掷上次快捷豁免',
        '1–6 roll the corresponding save. R repeats the last quick save.',
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          const V4Icon(Icons.shield_outlined, color: brass, size: 13),
          const SizedBox(width: 5),
          V4Text(
            l('豁免', 'Saves'),
            color: brass,
            style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700),
          ),
        ],
      ),
    );
    final rolls = Wrap(
      spacing: 6,
      runSpacing: 6,
      children: [
        for (final (index, entry) in abilities.entries.indexed)
          if (options.containsKey(entry.key))
            _chip(
              index + 1,
              entry,
              jsonMap(options[entry.key]),
              showShortcut: width >= 768,
            ),
      ],
    );
    final advanced = width < 640
        ? IconButton(
            tooltip: advancedLabel,
            style: IconButton.styleFrom(
              padding: EdgeInsets.zero,
              minimumSize: const Size(30, 32),
              tapTargetSize: MaterialTapTargetSize.shrinkWrap,
              visualDensity: VisualDensity.standard,
            ),
            onPressed: openAdvanced,
            icon: const Icon(Icons.more_horiz, size: 16),
          )
        : TextButton.icon(
            style: TextButton.styleFrom(
              minimumSize: const Size(0, 32),
              padding: const EdgeInsets.symmetric(horizontal: 6),
              tapTargetSize: MaterialTapTargetSize.shrinkWrap,
              textStyle: const TextStyle(fontSize: 12),
            ),
            onPressed: openAdvanced,
            icon: const Icon(Icons.more_horiz, size: 16),
            label: Text(advancedLabel),
          );
    final result = latest.isEmpty
        ? null
        : Semantics(
            liveRegion: true,
            child: Tag(
              '${ruleName(latest, language: context.language)} · ${latest['total']}',
              color: arcane,
            ),
          );
    return V4Panel(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 7),
      child: width < 768
          ? Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              spacing: 6,
              children: [
                Row(
                  spacing: 6,
                  children: [
                    Expanded(
                      child: Wrap(
                        spacing: 8,
                        runSpacing: 4,
                        crossAxisAlignment: WrapCrossAlignment.center,
                        children: [title, ?result],
                      ),
                    ),
                    advanced,
                  ],
                ),
                rolls,
              ],
            )
          : Wrap(
              spacing: 6,
              runSpacing: 6,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [title, rolls, advanced, ?result],
            ),
    );
  }

  Widget _chip(
    int index,
    MapEntry<String, String> entry,
    Json option, {
    required bool showShortcut,
  }) {
    final l = context.l;
    final label = abilityName(entry.key, context.language);
    final enabled = !disabled && canRollSavingThrow(widget.plan, entry.key);
    final menu = menus[entry.key]!;
    final total = signed(integer(option['total']));
    return MenuAnchor(
      controller: menu,
      alignmentOffset: const Offset(0, 7),
      consumeOutsideTap: true,
      menuChildren: [
        _QuickSaveDetails(
          label: label,
          option: option,
          enabled: enabled,
          floor: integer(widget.plan['minimum'], 1),
          limit: integer(widget.plan['modifierLimit'], 100),
          close: menu.close,
          roll: (modifier) => _quickRoll(entry.key, modifier),
        ),
      ],
      builder: (context, controller, _) => DecoratedBox(
        decoration: BoxDecoration(
          color: context.v4Color(panel),
          border: Border.all(
            color: context.v4Color(
              option['proficiency'] == null ? hairline : frame,
            ),
          ),
          borderRadius: BorderRadius.circular(7),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextButton(
              key: ValueKey('quick-save-${entry.key}'),
              style: TextButton.styleFrom(
                padding: const EdgeInsets.symmetric(horizontal: 8),
                minimumSize: const Size(0, 32),
                tapTargetSize: MaterialTapTargetSize.shrinkWrap,
              ),
              onPressed: enabled ? () => _quickRoll(entry.key, 0) : null,
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  if (showShortcut) ...[
                    V4Text('$index', color: muted, style: v4NumericStyle(10)),
                    const SizedBox(width: 5),
                  ],
                  V4Text(
                    l(label, entry.key.toUpperCase()),
                    color: enabled ? ink : muted,
                    style: const TextStyle(fontSize: 12),
                  ),
                  const SizedBox(width: 5),
                  V4Text(
                    total,
                    color: enabled ? brass : muted,
                    style: v4NumericStyle(13, weight: FontWeight.w700),
                  ),
                  if (option['proficiency'] != null)
                    Container(
                      width: 6,
                      height: 6,
                      margin: const EdgeInsets.only(left: 5),
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        color: context.v4Color(brass),
                      ),
                    ),
                ],
              ),
            ),
            Container(width: 1, height: 32, color: context.v4Color(hairline)),
            IconButton(
              key: ValueKey('save-details-${entry.key}'),
              tooltip: l('${label}豁免明细', '$label save details'),
              style: IconButton.styleFrom(
                padding: EdgeInsets.zero,
                minimumSize: const Size(24, 32),
                tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                visualDensity: VisualDensity.standard,
              ),
              icon: const Icon(Icons.more_horiz, size: 13),
              onPressed: () =>
                  controller.isOpen ? controller.close() : controller.open(),
            ),
          ],
        ),
      ),
    );
  }
}

class _QuickSaveDetails extends StatefulWidget {
  const _QuickSaveDetails({
    required this.label,
    required this.option,
    required this.floor,
    required this.enabled,
    required this.limit,
    required this.roll,
    required this.close,
  });

  final String label;
  final Json option;
  final int floor, limit;
  final bool enabled;
  final VoidCallback close;
  final Future<bool> Function(int) roll;

  @override
  State<_QuickSaveDetails> createState() => _QuickSaveDetailsState();
}

class _QuickSaveDetailsState extends State<_QuickSaveDetails> {
  String text = '';
  bool pending = false;
  bool failed = false;

  Future<void> _submit(int modifier) async {
    if (pending || !widget.enabled) return;
    setState(() {
      pending = true;
      failed = false;
    });
    final saved = await widget.roll(modifier);
    if (!mounted) return;
    if (saved)
      widget.close();
    else
      setState(() {
        pending = false;
        failed = true;
      });
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l;
    final option = widget.option, value = _otherModifier(text, widget.limit);
    final total = integer(option['total']) + (value ?? 0);
    final form = integer(option['formAdjustment']);
    final mode = _effectiveMode(option, 'normal', false, '');
    final canSubmit = widget.enabled && !pending && value != null;
    return SizedBox(
      width: 298,
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: V4Text(
                    l(
                      '${widget.label}豁免 ${signed(total)}',
                      '${widget.label} save ${signed(total)}',
                    ),
                    color: gold,
                    style: const TextStyle(
                      fontSize: 17,
                      fontWeight: FontWeight.bold,
                    ),
                  ),
                ),
                IconButton(
                  onPressed: widget.close,
                  icon: const Icon(Icons.close, size: 17),
                  tooltip: l('关闭', 'Close'),
                ),
              ],
            ),
            const Divider(),
            _modifierLine(
              l('属性调整', 'Ability modifier'),
              signed(integer(option['modifier'])),
            ),
            _modifierLine(
              l('熟练加值', 'Proficiency bonus'),
              option['proficiency'] == null
                  ? '—'
                  : signed(integer(option['proficiency'])),
            ),
            if (form != 0)
              _modifierLine(l('形态调整', 'Form adjustment'), signed(form)),
            if (option['autoFail'] == true)
              note(
                l(
                  '当前状态使此豁免自动失败。',
                  'Your current condition causes this save to fail automatically.',
                ),
                color: danger,
              )
            else
              note(
                _diceFormula(context.language, mode, total, widget.floor),
                color: arcane,
              ),
            const SizedBox(height: 9),
            Row(
              children: [
                Expanded(
                  child: TextField(
                    autofocus: widget.enabled,
                    enabled: widget.enabled && !pending,
                    keyboardType: const TextInputType.numberWithOptions(
                      signed: true,
                    ),
                    decoration: InputDecoration(
                      labelText: l('其他调整', 'Other modifier'),
                      hintText: '0',
                    ),
                    onChanged: (value) => setState(() {
                      text = value;
                      failed = false;
                    }),
                    onSubmitted: canSubmit ? (_) => _submit(value) : null,
                  ),
                ),
                const SizedBox(width: 8),
                actionButton(
                  l('掷骰', 'Roll'),
                  canSubmit ? () => _submit(value) : null,
                  primary: true,
                ),
              ],
            ),
            if (value == null)
              note(
                l(
                  '请输入 −${widget.limit} 到 +${widget.limit} 的整数。',
                  'Enter an integer from −${widget.limit} to +${widget.limit}.',
                ),
                color: danger,
              ),
            if (failed)
              note(
                l(
                  '豁免未保存，请检查角色状态后重试。',
                  'The save could not be recorded. Check the character’s state and try again.',
                ),
                color: danger,
              ),
          ],
        ),
      ),
    );
  }
}

Widget _modifierLine(String label, String value) => Padding(
  padding: const EdgeInsets.symmetric(vertical: 2),
  child: Row(
    mainAxisAlignment: MainAxisAlignment.spaceBetween,
    children: [
      V4Text(label, color: muted),
      V4Text(
        value,
        color: ink,
        style: const TextStyle(fontWeight: FontWeight.w700),
      ),
    ],
  ),
);

class _SaveDraft {
  _SaveDraft(this.save);
  String save, mode = 'normal', mental = '';
  bool visible = false, balance = false;

  void select(String next) {
    save = next;
    mode = 'normal';
    mental = '';
    visible = false;
    balance = false;
  }

  Json get context => {
    'save': save,
    'saveMode': mode,
    'visibleEffect': visible,
    if (mental.isNotEmpty) 'mentalEffect': mental,
  };

  String effective(Json option) =>
      _effectiveMode(option, mode, visible, mental);

  List<Widget> controls(
    DesktopLanguage language,
    Json plan,
    VoidCallback refresh,
  ) {
    final l = language.text;
    return [
      selector(
        l('其他优势／劣势', 'Other advantage or disadvantage'),
        mode,
        settlementModeLabels(language),
        (value) {
          mode = value ?? 'normal';
          balance = false;
          refresh();
        },
      ),
      if (save == 'dex')
        settlementCheck(
          l(
            '能看见造成本次敏捷豁免的效果',
            'You can see the effect that triggered this Dexterity save',
          ),
          visible,
          (value) {
            visible = value;
            balance = false;
            refresh();
          },
        ),
      if (plan['psychicDefenses'] == true)
        selector(
          l('心灵防御 · 本次抵抗的效果', 'Psychic Defenses · Effect being resisted'),
          mental,
          {
            '': l('其他效果', 'Other effect'),
            'charmed': l('魅惑', 'Charmed'),
            'frightened': l('恐慌', 'Frightened'),
          },
          (value) {
            mental = value ?? '';
            balance = false;
            refresh();
          },
        ),
    ];
  }
}

Map<String, String> _labels(Json options, DesktopLanguage language) => {
  for (final row in abilities.entries)
    if (options.containsKey(row.key))
      row.key:
          '${abilityName(row.key, language)} ${signed(integer(jsonMap(options[row.key])['total']))}',
};

Future<void> openAdvancedSavingThrow(
  BuildContext context, {
  required Json plan,
  required SettleSpell command,
}) async {
  if (savingThrowOptions(plan).isEmpty) return;
  await showDialog<void>(
    context: context,
    builder: (dialog) => AlertDialog(
      title: Text(dialog.l('角色豁免', 'Character saving throw')),
      scrollable: true,
      content: SizedBox(
        width: 520,
        child: NativeAdvancedSavingThrow(
          plan: plan,
          command: command,
          onSaved: () => Navigator.pop(dialog),
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(dialog),
          child: Text(dialog.l('取消', 'Cancel')),
        ),
      ],
    ),
  );
}

class NativeAdvancedSavingThrow extends StatefulWidget {
  const NativeAdvancedSavingThrow({
    super.key,
    required this.plan,
    required this.command,
    this.view = const {},
    this.busy = false,
    this.onSaved,
  });

  final Json plan, view;
  final SettleSpell command;
  final bool busy;
  final VoidCallback? onSaved;

  @override
  State<NativeAdvancedSavingThrow> createState() => _AdvancedSaveState();
}

class _AdvancedSaveState extends State<NativeAdvancedSavingThrow> {
  final draft = _SaveDraft('dex');
  String adjustment = '', reason = '';
  bool pending = false, failed = false;

  @override
  void didUpdateWidget(NativeAdvancedSavingThrow oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (integer(widget.plan['restoreBalance']) <= 0) draft.balance = false;
  }

  Future<void> _roll(Json selection) async {
    if (pending || widget.busy) return;
    setState(() {
      pending = true;
      failed = false;
    });
    final saved = await widget.command('roll-saving-throw', selection);
    if (!mounted) return;
    setState(() {
      pending = false;
      failed = !saved;
      if (saved) draft.balance = false;
    });
    if (saved) widget.onSaved?.call();
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l;
    final plan = widget.plan;
    final options = savingThrowOptions(plan);
    if (options.isEmpty)
      return note(l('暂无可用豁免。', 'No saving throws are available.'));
    final abilityOptions = _labels(options, context.language);
    if (!abilityOptions.containsKey(draft.save))
      draft.select(abilityOptions.keys.first);
    final option = jsonMap(options[draft.save]);
    final effective = draft.effective(option);
    final limit = integer(plan['modifierLimit'], 100);
    final other = _otherModifier(adjustment, limit);
    final balanceUses = integer(plan['restoreBalance']);
    final balanceAvailable = balanceUses > 0 && effective != 'normal';
    final balance = draft.balance && balanceAvailable;
    final canSubmit =
        !pending &&
        !widget.busy &&
        other != null &&
        canRollSavingThrow(plan, draft.save);
    final latest = jsonMap(plan['latest']);
    final result =
        records(
          widget.view['history'],
        ).where((row) => row['id'] == latest['id']).firstOrNull ??
        latest;
    void refresh() => setState(() => failed = false);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        selector(
          l('豁免属性', 'Saving throw ability'),
          draft.save,
          abilityOptions,
          (value) {
            if (value != null) draft.select(value);
            refresh();
          },
        ),
        ...draft.controls(context.language, plan, refresh),
        if (balanceAvailable)
          settlementCheck(
            l(
              '恢复平衡 · 能看见自己 · 消耗反应与 1 次（剩余 $balanceUses 次）',
              'Restore Balance · You can see yourself · Spend your reaction and 1 use ($balanceUses remaining)',
            ),
            balance,
            (value) {
              draft.balance = value;
              refresh();
            },
          ),
        settlementInput(
          l('其他调整', 'Other modifier'),
          (value) {
            adjustment = value;
            refresh();
          },
          numeric: true,
          signed: true,
          limit: 5,
        ),
        settlementInput(
          l('豁免缘由（选填）', 'Reason for saving throw (optional)'),
          (value) => reason = value.trim(),
          limit: 200,
        ),
        if (other == null)
          note(
            l(
              '请输入 −$limit 到 +$limit 的整数。',
              'Enter an integer from −$limit to +$limit.',
            ),
            color: danger,
          ),
        if (option['autoFail'] == true)
          note(
            l(
              '当前状态使此豁免自动失败。',
              'Your current condition causes this save to fail automatically.',
            ),
            color: danger,
          )
        else if (other != null)
          note(
            l('本次投掷', 'This roll') +
                ' · ' +
                _diceFormula(
                  context.language,
                  balance ? 'normal' : effective,
                  integer(option['total']) + other,
                  integer(plan['minimum'], 1),
                ),
            color: arcane,
          ),
        if (plan['tidesArmed'] == true)
          note(
            l(
              '混沌之潮已准备，将参与本次豁免。',
              'Tides of Chaos is ready and applies to this save.',
            ),
          ),
        if (failed)
          note(
            l(
              '豁免未保存，请检查角色状态后重试。',
              'The save could not be recorded. Check the character’s state and try again.',
            ),
            color: danger,
          ),
        actionButton(
          l('掷骰', 'Roll'),
          canSubmit
              ? () => _roll({
                  ...draft.context,
                  'otherModifier': other,
                  'context': reason,
                  if (balance) 'restoreBalance': {'visible': true},
                })
              : null,
          primary: true,
        ),
        if (widget.onSaved == null && result.isNotEmpty) ...[
          const Divider(),
          Semantics(
            liveRegion: true,
            child: NativeSavingThrowResult(
              save: result,
              view: widget.view,
              command: widget.command,
              busy: widget.busy || pending,
              showDice: true,
            ),
          ),
        ],
      ],
    );
  }
}

class NativeSavingThrowResult extends StatelessWidget {
  const NativeSavingThrowResult({
    super.key,
    required this.save,
    required this.view,
    required this.command,
    required this.busy,
    this.showDice = false,
  });

  final Json save, view;
  final SettleSpell command;
  final bool busy, showDice;

  @override
  Widget build(BuildContext context) {
    final name = ruleName(save, language: context.language);
    final formula = save['formula'];
    final l = context.l;
    final geniusPlan = jsonMap(jsonMap(view['classActions'])['genius']);
    final dice = jsonList(records(save['rows']).firstOrNull?['dice']);
    final faces = dice.whereType<int>();
    final face = faces.isEmpty
        ? null
        : faces.reduce(
            (a, b) => save['mode'] == 'disadvantage'
                ? (a < b ? a : b)
                : (a > b ? a : b),
          );
    final naturalSuccess = save['tableNaturalSave'] == true && face == 20;
    final naturalFailure =
        save['tableNaturalSave'] == true &&
        face == 1 &&
        integer(save['d20Minimum'], 1) == 1;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (naturalSuccess)
          note(
            l('天然 20 · 豁免大成功', 'Natural 20 · Critical save success'),
            color: gold,
          ),
        if (naturalFailure)
          note(
            l('天然 1 · 豁免大失败', 'Natural 1 · Critical save failure'),
            color: danger,
          ),
        note(
          '$name · ${formula == null ? save['total'] : '$formula = ${save['total']}'}',
          color: showDice ? arcane : muted,
        ),
        if (showDice && dice.isNotEmpty)
          note(l('骰面 ${dice.join(' / ')}', 'Dice ${dice.join(' / ')}')),
        if (save['restoreBalanceId'] != null)
          note(
            l(
              '恢复平衡已应用，沿用同一次豁免加值。',
              'Restore Balance applied with the original saving throw modifier.',
            ),
          ),
        if (save['psychicDefense'] != null)
          note(
            save['psychicDefense'] == 'charmed'
                ? l(
                    '心灵防御 · 抵抗魅惑的优势已计入。',
                    'Psychic Defenses applied advantage against charm.',
                  )
                : l(
                    '心灵防御 · 抵抗恐慌的优势已计入。',
                    'Psychic Defenses applied advantage against fear.',
                  ),
          ),
        if (save['genius'] != null)
          note(
            l('灵光一闪', 'Flash of Genius') +
                ' · ' +
                signed(integer(jsonMap(save['genius'])['bonus'])),
          ),
        if (records(geniusPlan['saves']).any((row) => row['id'] == save['id']))
          actionButton(
            l('灵光一闪 · 追加豁免加值', 'Flash of Genius · Add to save'),
            busy || geniusPlan['canUse'] != true
                ? null
                : () => applyGeniusAfter(
                    context,
                    command,
                    {'kind': 'save', 'rollId': save['id']},
                    integer(save['total']),
                    integer(geniusPlan['bonus']),
                  ),
          ),
        NativeFavoredUse(
          id: save['id'],
          view: view,
          command: command,
          busy: busy,
          saving: true,
        ),
      ],
    );
  }
}

Future<Json?> openSavingThrowReroll(
  BuildContext context, {
  required Json plan,
  required String title,
  required String spend,
  String? initialSave,
  String? initialRollId,
}) {
  final language = context.language;
  final l = language.text;
  final options = savingThrowOptions(plan);
  final sources = records(plan['rerolls']);
  final draft = _SaveDraft(
    initialSave ?? (sources.firstOrNull?['save'] as String?) ?? 'str',
  );
  String? sourceId =
      initialRollId ??
      sources.where((row) => row['save'] == draft.save).firstOrNull?['id']
          as String?;
  var die = 0, confirmed = false;
  Json? original() => sources
      .where((row) => row['id'] == sourceId && row['save'] == draft.save)
      .firstOrNull;
  return settlementDialog(
    context,
    title: title,
    submit: spend,
    fields: (refresh) {
      final option = jsonMap(options[draft.save]);
      final selected = original();
      final dice = jsonList(selected?['dice']);
      final effective = selected?['mode'] ?? draft.effective(option);
      final formula = _diceFormula(
        language,
        '$effective',
        integer(selected?['bonus']),
        integer(selected?['minimum'], 1),
      );
      return [
        selector(
          l('豁免属性', 'Saving throw ability'),
          draft.save,
          _labels(options, language),
          (value) {
            if (value != null) draft.select(value);
            sourceId = null;
            die = 0;
            confirmed = false;
            refresh();
          },
        ),
        selector(
          l('重掷来源', 'Original roll'),
          sourceId ?? '',
          {
            '': l('外部普通豁免', 'External normal saving throw'),
            for (final row in sources)
              if (row['save'] == draft.save)
                '${row['id']}':
                    '${ruleName(row, language: language)} · ${row['total']}',
          },
          (value) {
            sourceId = value == '' ? null : value;
            die = 0;
            confirmed = false;
            refresh();
          },
        ),
        if (selected == null)
          ...draft.controls(language, plan, refresh)
        else ...[
          note(
            l(
              '原豁免 · d20 ${dice.join(' / ')} · 合计 ${selected['total']}',
              'Original save · d20 ${dice.join(' / ')} · Total ${selected['total']}',
            ),
          ),
          note(
            l(
              '沿用原加值与掷骰方式 · $formula',
              'Keeps the original modifier and roll mode · $formula',
            ),
          ),
          if (selected['restoreBalance'] == true)
            note(
              l('沿用原豁免的恢复平衡结果。', 'Keeps the original Restore Balance effect.'),
            ),
          if (dice.length > 1)
            selector(
              l('选择重掷的原骰', 'Die to reroll'),
              die,
              {
                for (final (index, value) in dice.indexed)
                  index: l(
                    '第 ${index + 1} 颗 · $value',
                    'Die ${index + 1} · $value',
                  ),
              },
              (value) {
                die = value ?? 0;
                confirmed = false;
                refresh();
              },
            ),
        ],
        if (option['autoFail'] == true)
          note(
            l(
              '当前状态使此豁免自动失败。',
              'Your current condition causes this save to fail automatically.',
            ),
            color: danger,
          )
        else if (selected == null && effective != 'normal')
          note(
            l(
              '请选择应用内的原豁免，以便保留另一颗骰。',
              'Select the original in-app save to keep the other die.',
            ),
            color: danger,
          ),
        settlementCheck(
          l(
            '确认本次豁免已失败，并采用重掷结果',
            'Confirm the save failed and use the new result',
          ),
          confirmed,
          (value) {
            confirmed = value;
            refresh();
          },
        ),
      ];
    },
    selection: () {
      final selected = original();
      if (!confirmed || !canRollSavingThrow(plan, draft.save)) return null;
      if (selected != null)
        return {
          'save': draft.save,
          'failedSave': true,
          'sourceRollId': selected['id'],
          'dieIndex': die,
        };
      return draft.effective(jsonMap(options[draft.save])) == 'normal'
          ? {...draft.context, 'failedSave': true}
          : null;
    },
  );
}
