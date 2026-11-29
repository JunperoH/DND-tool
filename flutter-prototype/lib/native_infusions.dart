import 'package:flutter/material.dart';

import 'character.dart';
import 'native_infusion_attunement.dart';
import 'native_mind_sharpener.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

class NativeInfusions extends StatelessWidget {
  const NativeInfusions({
    super.key,
    required this.view,
    required this.command,
    required this.busy,
    this.openRest,
  });
  final Json view;
  final SettleSpell command;
  final bool busy;
  final VoidCallback? openRest;

  @override
  Widget build(BuildContext context) {
    final data = infusionPlan(view);
    final state = jsonMap(data['state']);
    final bindings = records(data['bindings']);
    final names = jsonMap(data['names']);
    final deathSeconds = integer(state['deathSeconds']);
    final base = integer(data['baseCapacity']);
    final capacity = integer(data['capacity']);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Tag('注法物品 ${bindings.length} / $capacity', color: arcane),
        if (capacity > base)
          note(
            '普通物品最多 $base 件，额外 ${capacity - base} 个名额用于当前奥术护甲的组件。胸甲、靴子、头盔和专属武器各占一个位置。',
          ),
        for (final binding in bindings)
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: V4Panel(
              padding: const EdgeInsets.all(12),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    '${jsonList(names[binding['kind']]).firstOrNull ?? binding['kind']} · ${ruleName(binding)}',
                    style: const TextStyle(fontWeight: FontWeight.w700),
                  ),
                  if (binding['armorSlot'] == true) note('占用奥术护甲组件名额。'),
                  if (binding['charges'] != null)
                    note('${binding['charges']} / 4 充能'),
                  note(
                    binding['carried'] != true
                        ? '物品不在当前背包，仍占用注法名额。'
                        : binding['equipped'] == true
                        ? '已穿戴，注法与这件物品绑定。'
                        : '注法与这件物品绑定，卸下装备仍占用名额。',
                  ),
                  NativeInfusionAttunement(
                    plan: data,
                    item: binding,
                    command: command,
                    busy: busy,
                    openRest: openRest,
                  ),
                ],
              ),
            ),
          ),
        if (deathSeconds > 0) ...[
          note('创造者死亡后的注法 · 下一件将在 $deathSeconds 秒后消退。', color: brass),
          actionButton(
            '登记游戏内经过 1 天',
            busy ? null : () => _recordExpiryTime(context),
          ),
        ],
        NativeInfusionDawn(
          plan: jsonMap(view['mindSharpener']),
          command: command,
          busy: busy,
        ),
        const Divider(height: 20),
        if (data['canInfuse'] != true) ...[
          note(
            data['originalForm'] != true
                ? '请恢复原形后再为物品注法。'
                : data['canAct'] != true
                ? '当前状态无法为物品注法。'
                : '完成长休后，可以为接触到的非魔法物品注法。',
          ),
          if (data['originalForm'] == true &&
              data['canAct'] == true &&
              openRest != null)
            actionButton('前往长休', busy ? null : openRest),
        ],
        if (records(data['known']).isEmpty)
          note('在角色向导中选择可结算的已知注法。')
        else
          _InfusionChoice(
            key: ValueKey(state['restId']),
            plan: data,
            command: command,
            busy: busy,
          ),
      ],
    );
  }

  Future<void> _recordExpiryTime(BuildContext context) async {
    if (await confirm(
          context,
          '推进注法消退时间',
          '确认游戏内已经过 1 天，同时推进其他有时限的战斗效果。',
          action: '推进 1 天',
        ) &&
        context.mounted) {
      await command('advance-infusion-time', {
        'seconds': 86400,
        'elapsedInGame': true,
      });
    }
  }
}

class _InfusionChoice extends StatefulWidget {
  const _InfusionChoice({
    super.key,
    required this.plan,
    required this.command,
    required this.busy,
  });
  final Json plan;
  final SettleSpell command;
  final bool busy;

  @override
  State<_InfusionChoice> createState() => _InfusionChoiceState();
}

class _InfusionChoiceState extends State<_InfusionChoice> {
  String? selectedKind, selectedTarget, otherItems;
  bool touched = false, identified = false, immediate = false, saving = false;

  @override
  Widget build(BuildContext context) {
    final plan = widget.plan;
    final state = jsonMap(plan['state']);
    final known = records(plan['known']);
    final kind =
        known.where((row) => row['id'] == selectedKind).firstOrNull ??
        known.first;
    final id = '${kind['id']}';
    final targets = records(kind['items']);
    final target = targets
        .where((row) => row['key'] == selectedTarget)
        .firstOrNull;
    final ended = jsonList(target?['endedIds']);
    final originalNames = jsonList(
      jsonMap(state['attunement'])['otherItems'],
    ).join('\n');
    final names = declaredAttunements(otherItems ?? originalNames);
    final capacity = integer(plan['attunementCapacity']);
    final boots = id == 'boots-of-the-winding-path';
    final helmet = id == 'helm-of-awareness';
    final needsIdentification = boots || helmet;
    final hasRoom =
        validOtherAttunements(names) &&
        integer(target?['trackedAttunements']) + names.length < capacity;
    final disabled = widget.busy || saving;
    final ready =
        !disabled &&
        target?['allowed'] == true &&
        touched &&
        (!needsIdentification || identified) &&
        (!immediate || hasRoom);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const PanelTitle(Icons.auto_fix_high, '物品注法', color: arcane),
        const SizedBox(height: 8),
        selector(
          '已知注法',
          id,
          {for (final row in known) '${row['id']}': ruleName(row)},
          (value) {
            if (disabled) return;
            setState(() {
              selectedKind = value;
              selectedTarget = null;
              touched = false;
              identified = false;
              immediate = false;
            });
          },
        ),
        const SizedBox(height: 8),
        selector(
          '目标物品',
          target?['key'] as String?,
          {
            for (final row in targets)
              '${row['key']}': '${ruleName(row)} ×${row['quantity']}',
          },
          (value) {
            if (disabled) return;
            setState(() {
              selectedTarget = value;
              touched = false;
              identified = false;
            });
          },
        ),
        if (targets.isEmpty) note('背包中暂无符合这项注法的物品。'),
        if (target?['tinkered'] == true)
          note('此物品已施加魔法小物件效果，结束该效果后才能注法。', color: danger),
        if (integer(target?['quantity']) > 1) note('本次从堆叠拆出一件物品，其他物品仍保留。'),
        if (ended.isNotEmpty)
          note(
            '本次将结束 ${records(plan['bindings']).where((row) => ended.contains(row['id'])).map(ruleName).join('、')} 的原注法。',
            color: brass,
          ),
        if (needsIdentification)
          settlementCheck(
            boots ? '确认物品是一双靴子或奥术护甲的靴子组件' : '确认物品是头盔或奥术护甲的头盔组件',
            identified,
            (value) {
              if (!disabled) setState(() => identified = value);
            },
          ),
        if (kind['requiresAttunement'] == true) ...[
          settlementCheck('施加注法时立即调谐', immediate, (value) {
            if (!disabled) setState(() => immediate = value);
          }),
          note('调谐上限 $capacity 件。也可以完成一次专注于物品的短休后调谐。'),
          if (immediate) ...[
            settlementInput(
              '其他已调谐物品（每行一件）',
              (value) {
                if (!disabled) setState(() => otherItems = value);
              },
              initial: otherItems ?? originalNames,
              limit: 606,
              lines: 3,
            ),
            if (!hasRoom) note('调谐名额已满，或物品名称过长。', color: danger),
          ],
        ],
        settlementCheck('确认在本次长休结束时接触这件非魔法物品，并确认列出的替换', touched, (value) {
          if (!disabled) setState(() => touched = value);
        }),
        actionButton(
          '为物品注法',
          ready
              ? () => _apply({
                  'kind': id,
                  'itemKey': target!['itemKey'],
                  'restId': state['restId'],
                  'nonmagical': true,
                  'touched': true,
                  'endedIds': ended,
                  'attuneNow': immediate,
                  if (target['component'] != null)
                    'component': target['component'],
                  if (boots) 'bootsConfirmed': true,
                  if (helmet) 'helmetConfirmed': true,
                  if (immediate) 'otherAttunedItems': names,
                })
              : null,
          primary: true,
        ),
      ],
    );
  }

  Future<void> _apply(Json selection) async {
    if (saving) return;
    setState(() => saving = true);
    try {
      final ok = await widget.command('infuse-item', selection);
      if (ok && mounted)
        setState(() {
          selectedTarget = null;
          touched = false;
          identified = false;
          immediate = false;
          otherItems = null;
        });
    } finally {
      if (mounted) setState(() => saving = false);
    }
  }
}
