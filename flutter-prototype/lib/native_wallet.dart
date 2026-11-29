import 'package:flutter/material.dart';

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
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          PanelTitle(
            Icons.account_balance_wallet_outlined,
            l('货币', 'Currency'),
          ),
          const SizedBox(height: 8),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              for (final entry in _coins.entries)
                _coin(context, entry.key, entry.value),
            ],
          ),
          if (receipt case final text?)
            Semantics(liveRegion: true, child: note(text, color: success)),
          const SizedBox(height: 8),
          ExpansionTile(
            tilePadding: EdgeInsets.zero,
            maintainState: true,
            expandedCrossAxisAlignment: CrossAxisAlignment.start,
            title: Text(l('登记收支', 'Record a transaction')),
            children: [
              Wrap(
                spacing: 6,
                children: [
                  for (final entry in {
                    'income': l('收入', 'Income'),
                    'expense': l('支出', 'Expense'),
                  }.entries)
                    ChoiceChip(
                      label: Text(entry.value),
                      selected: direction == entry.key,
                      onSelected: locked
                          ? null
                          : (_) => setState(() => direction = entry.key),
                    ),
                ],
              ),
              const SizedBox(height: 6),
              Wrap(
                spacing: 8,
                runSpacing: 5,
                children: [
                  for (final entry in _coins.entries)
                    SizedBox(
                      width: 115,
                      child: TextField(
                        controller: delta[entry.key],
                        keyboardType: TextInputType.number,
                        enabled: !locked,
                        maxLength: 12,
                        decoration: InputDecoration(
                          labelText: l(entry.value.$2, entry.value.$3),
                          counterText: '',
                        ),
                        onChanged: (_) => setState(() {}),
                      ),
                    ),
                ],
              ),
              if (!affordable)
                note(l('余额不足。', 'Insufficient funds.'), color: danger),
              actionButton(
                l('应用收支', 'Apply transaction'),
                locked || !valid
                    ? null
                    : () => _save(
                        {
                          'type': 'adjustCurrency',
                          'direction': direction,
                          ...amounts,
                        },
                        l('收支已登记。', 'Transaction recorded.'),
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
            expandedCrossAxisAlignment: CrossAxisAlignment.start,
            title: Text(l('校正余额', 'Correct balances')),
            children: [
              Wrap(
                spacing: 8,
                runSpacing: 5,
                children: [
                  for (final entry in _coins.entries)
                    SizedBox(
                      width: 115,
                      child: settlementInput(
                        l(
                          '当前${entry.value.$2}',
                          'Current ${entry.value.$3.toLowerCase()}',
                        ),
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
                        numeric: true,
                        limit: 12,
                      ),
                    ),
                ],
              ),
              actionButton(
                l('保存余额', 'Save balances'),
                locked ||
                        corrected.values.any(
                          (value) => value == null || value < 0,
                        )
                    ? null
                    : () => _save(
                        {'type': 'setCurrency', ...corrected},
                        l('余额已更新。', 'Balances updated.'),
                        reset: () => correction = null,
                      ),
              ),
            ],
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
    final color = switch (id) {
      'gold' => gold,
      'silver' => muted,
      _ => brass,
    };
    void adjust(bool income) => _save({
      'type': 'adjustCurrency',
      'direction': income ? 'income' : 'expense',
      for (final key in _coins.keys) key: key == id ? 1 : 0,
    }, '${income ? '+' : '−'}1 ${coin.$4}');
    return Container(
      padding: const EdgeInsets.fromLTRB(8, 4, 4, 4),
      decoration: BoxDecoration(
        color: context.v4Color(recess),
        border: Border.all(color: context.v4Color(hairline)),
        borderRadius: BorderRadius.circular(8),
      ),
      child: Wrap(
        crossAxisAlignment: WrapCrossAlignment.center,
        children: [
          Tag(coin.$4, color: color),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 6),
            child: V4Text('${integer(widget.character[id])}', color: ink),
          ),
          IconButton(
            tooltip: l('支出 1 ${coin.$2}', 'Spend 1 ${coin.$4}'),
            onPressed: locked || balance < coin.$1 ? null : () => adjust(false),
            icon: const Icon(Icons.remove, size: 17),
          ),
          IconButton(
            tooltip: l('收入 1 ${coin.$2}', 'Add 1 ${coin.$4}'),
            onPressed: locked ? null : () => adjust(true),
            icon: const Icon(Icons.add, size: 17),
          ),
        ],
      ),
    );
  }
}
