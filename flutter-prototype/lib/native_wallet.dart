import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

const _coins = {
  'gold': (100, '金币', 'Gold', 'GP'),
  'silver': (10, '银币', 'Silver', 'SP'),
  'copper': (1, '铜币', 'Copper', 'CP'),
};

class NativeWallet extends StatefulWidget {
  const NativeWallet({
    super.key,
    required this.character,
    required this.action,
    required this.busy,
  });

  final Json character;
  final Future<bool> Function(Json) action;
  final bool busy;

  @override
  State<NativeWallet> createState() => _NativeWalletState();
}

class _NativeWalletState extends State<NativeWallet> {
  final delta = {
    for (final kind in _coins.keys) kind: TextEditingController(text: '0'),
  };
  Map<String, String>? correction;
  String direction = 'income';
  String? receipt;
  bool pending = false;
  bool get locked => widget.busy || pending;

  int get balance => _coins.entries.fold(
    0,
    (value, item) =>
        value + integer(widget.character[item.key]) * item.value.$1,
  );

  @override
  void dispose() {
    for (final controller in delta.values) {
      controller.dispose();
    }
    super.dispose();
  }

  Future<void> _save(Json action, String message, {VoidCallback? reset}) async {
    if (locked) return;
    setState(() => pending = true);
    final saved = await widget.action(action);
    if (!mounted) return;
    setState(() {
      pending = false;
      if (saved) {
        receipt = message;
        reset?.call();
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l;
    final amounts = {
      for (final row in delta.entries) row.key: int.tryParse(row.value.text),
    };
    final amount = _coins.entries.fold(
      0,
      (value, item) => value + (amounts[item.key] ?? 0) * item.value.$1,
    );
    final affordable = direction == 'income' || amount <= balance;
    final valid =
        amount > 0 &&
        affordable &&
        amounts.values.every((value) => value != null && value >= 0);
    final correctionValues =
        correction ??
        {
          for (final key in _coins.keys)
            key: '${integer(widget.character[key])}',
        };
    final corrected = correctionValues.map(
      (key, value) => MapEntry(key, int.tryParse(value)),
    );
    return V4Panel(
      padding: const EdgeInsets.all(15),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Wrap(
            alignment: WrapAlignment.spaceBetween,
            crossAxisAlignment: WrapCrossAlignment.center,
            spacing: 12,
            runSpacing: 6,
            children: [
              IntrinsicWidth(
                child: PanelTitle(
                  Icons.monetization_on_outlined,
                  l('货币', 'Currency'),
                  color: brass,
                ),
              ),
              V4Text(
                _coins.entries
                    .map(
                      (entry) =>
                          "${integer(widget.character[entry.key])} ${entry.value.$4.toLowerCase()}",
                    )
                    .join(' · '),
                color: muted,
                style: v4NumericStyle(12),
              ),
            ],
          ),
          const SizedBox(height: 8),
          LayoutBuilder(
            builder: (context, box) {
              const gap = 8.0;
              final width = box.maxWidth >= 468
                  ? (box.maxWidth - gap * 2) / 3
                  : box.maxWidth;
              return Wrap(
                spacing: gap,
                runSpacing: gap,
                children: [
                  for (final entry in _coins.entries)
                    SizedBox(
                      width: width,
                      child: _coin(context, entry.key, entry.value),
                    ),
                ],
              );
            },
          ),
          if (receipt case final text?)
            Semantics(liveRegion: true, child: note(text, color: success)),
          const Divider(height: 20),
          LayoutBuilder(
            builder: (context, bounds) {
              const gap = 14.0;
              final width = bounds.maxWidth >= 462
                  ? (bounds.maxWidth - gap) / 2
                  : bounds.maxWidth;
              return Wrap(
                spacing: gap,
                children: [
                  for (final tile in [
                    ExpansionTile(
                      tilePadding: EdgeInsets.zero,
                      visualDensity: VisualDensity.compact,
                      maintainState: true,
                      expandedCrossAxisAlignment: CrossAxisAlignment.start,
                      title: Text(l('记录大额收支', 'Record transaction')),
                      children: [
                        Wrap(
                          spacing: 6,
                          runSpacing: 5,
                          crossAxisAlignment: WrapCrossAlignment.center,
                          children: [
                            SizedBox(
                              width: 108,
                              child: selector<String>(
                                l('收支方向', 'Direction'),
                                direction,
                                {
                                  'income': l('获得', 'Income'),
                                  'expense': l('花费', 'Expense'),
                                },
                                locked
                                    ? null
                                    : (value) {
                                        if (value != null) {
                                          setState(() => direction = value);
                                        }
                                      },
                              ),
                            ),
                            for (final entry in _coins.entries)
                              SizedBox(
                                width: 78,
                                child: TextField(
                                  controller: delta[entry.key],
                                  keyboardType: TextInputType.number,
                                  inputFormatters: [
                                    FilteringTextInputFormatter.digitsOnly,
                                  ],
                                  enabled: !locked,
                                  maxLength: 12,
                                  decoration: InputDecoration(
                                    labelText: l(
                                      entry.value.$2,
                                      entry.value.$3,
                                    ),
                                    counterText: '',
                                  ),
                                  onChanged: (_) => setState(() {}),
                                ),
                              ),
                          ],
                        ),
                        if (!affordable)
                          note(
                            l('余额不足。', 'Insufficient funds.'),
                            color: danger,
                          ),
                        actionButton(
                          l('记账', 'Apply'),
                          locked || !valid
                              ? null
                              : () => _save(
                                  {
                                    'type': 'adjustCurrency',
                                    'direction': direction,
                                    ...amounts,
                                  },
                                  l('货币收支已记录', 'Transaction recorded'),
                                  reset: () {
                                    for (final field in delta.values) {
                                      field.text = '0';
                                    }
                                  },
                                ),
                          primary: true,
                        ),
                      ],
                    ),
                    ExpansionTile(
                      tilePadding: EdgeInsets.zero,
                      visualDensity: VisualDensity.compact,
                      expandedCrossAxisAlignment: CrossAxisAlignment.start,
                      title: Text(l('直接校正总额', 'Set exact totals')),
                      children: [
                        Wrap(
                          spacing: 6,
                          runSpacing: 5,
                          children: [
                            for (final entry in _coins.entries)
                              SizedBox(
                                width: 78,
                                child: settlementInput(
                                  l(entry.value.$2, entry.value.$3),
                                  (value) => setState(
                                    () => correction = {
                                      ...correctionValues,
                                      entry.key: value,
                                    },
                                  ),
                                  key: ValueKey((
                                    entry.key,
                                    widget.character['revision'],
                                  )),
                                  initial: correctionValues[entry.key]!,
                                  enabled: !locked,
                                  numeric: true,
                                  limit: 12,
                                ),
                              ),
                          ],
                        ),
                        actionButton(
                          l('保存货币', 'Save Currency'),
                          locked ||
                                  corrected.values.any(
                                    (value) => value == null || value < 0,
                                  )
                              ? null
                              : () => _save(
                                  {'type': 'setCurrency', ...corrected},
                                  l('货币总额已更新', 'Currency totals saved'),
                                  reset: () => correction = null,
                                ),
                        ),
                      ],
                    ),
                  ])
                    SizedBox(width: width, child: tile),
                ],
              );
            },
          ),
        ],
      ),
    );
  }

  Widget _coin(
    BuildContext context,
    String id,
    (int, String, String, String) coin,
  ) {
    final l = context.l;
    final (shine, shade, engraving) = switch (id) {
      'gold' => (
        const Color(0xfff1cf7a),
        const Color(0xffb27e28),
        const Color(0xff261905),
      ),
      'silver' => (
        const Color(0xffdce3ec),
        const Color(0xff7e8b9b),
        const Color(0xff161b22),
      ),
      _ => (
        const Color(0xffe09e75),
        const Color(0xff8e4c2a),
        const Color(0xff240f05),
      ),
    };
    void adjust(bool income) => _save({
      'type': 'adjustCurrency',
      'direction': income ? 'income' : 'expense',
      for (final key in _coins.keys) key: key == id ? 1 : 0,
    }, '${income ? '+' : '−'}1 ${coin.$4}');
    final quickButton = IconButton.styleFrom(
      minimumSize: const Size.square(28),
      padding: EdgeInsets.zero,
      tapTargetSize: MaterialTapTargetSize.shrinkWrap,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(5)),
      side: BorderSide(color: context.v4Color(hairline)),
    );
    return Container(
      key: ValueKey('wallet-coin-$id'),
      padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 6),
      decoration: BoxDecoration(
        color: context.v4Color(recess),
        border: Border.all(color: context.v4Color(hairline)),
        borderRadius: BorderRadius.circular(8),
      ),
      child: Row(
        children: [
          Container(
            width: 30,
            height: 30,
            alignment: Alignment.center,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              gradient: LinearGradient(
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
                colors: [shine, shade],
              ),
            ),
            child: Text(
              coin.$4,
              style: v4NumericStyle(
                10,
                weight: FontWeight.w800,
              ).copyWith(color: engraving),
            ),
          ),
          const SizedBox(width: 6),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                V4Text(
                  l(coin.$2, coin.$3),
                  color: muted,
                  style: const TextStyle(fontSize: 10),
                ),
                Text(
                  '${integer(widget.character[id])}',
                  style: v4NumericStyle(16, weight: FontWeight.w700),
                  overflow: TextOverflow.ellipsis,
                ),
              ],
            ),
          ),
          IconButton(
            style: quickButton,
            tooltip: l('支出 1 ${coin.$2}', 'Spend 1 ${coin.$4}'),
            onPressed: locked || balance < coin.$1 ? null : () => adjust(false),
            icon: const Icon(Icons.remove, size: 14),
          ),
          const SizedBox(width: 4),
          IconButton(
            style: quickButton,
            tooltip: l('收入 1 ${coin.$2}', 'Add 1 ${coin.$4}'),
            onPressed: locked ? null : () => adjust(true),
            icon: const Icon(Icons.add, size: 14),
          ),
        ],
      ),
    );
  }
}
