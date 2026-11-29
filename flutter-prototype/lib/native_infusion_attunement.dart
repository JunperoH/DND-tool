import 'package:flutter/material.dart';

import 'character.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

Json infusionPlan(Json view) =>
    jsonMap(jsonMap(view['classActions'])['infusions']);

List<String> declaredAttunements(String text) => text
    .split('\n')
    .map((line) => line.trim())
    .where((line) => line.isNotEmpty)
    .toList();

bool validOtherAttunements(List<String> names) =>
    names.length <= 6 && names.every((name) => name.length <= 100);

class NativeInfusionAttunement extends StatelessWidget {
  const NativeInfusionAttunement({
    super.key,
    required this.plan,
    required this.item,
    required this.command,
    required this.busy,
    this.openRest,
  });

  final Json plan, item;
  final SettleSpell command;
  final bool busy;
  final VoidCallback? openRest;

  @override
  Widget build(BuildContext context) {
    if (item['canAttune'] != true) return const SizedBox.shrink();
    final attuned = item['attuned'] == true;
    final restId = item['restId'];
    final attunement = jsonMap(jsonMap(plan['state'])['attunement']);
    final others = jsonList(attunement['otherItems']);
    final occupied = integer(plan['trackedAttunements']) + others.length;
    final capacity = integer(plan['attunementCapacity']);
    final event = records(
      attunement['events'],
    ).where((row) => row['infusionId'] == item['id']).firstOrNull;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Wrap(
          spacing: 8,
          runSpacing: 6,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            Tag(attuned ? '已调谐' : '尚未调谐', color: attuned ? success : brass),
            note('调谐名额 $occupied / $capacity'),
          ],
        ),
        if (others.isNotEmpty) note('其他已调谐物品 · ${others.join('、')}'),
        if (event != null)
          note(
            '最近记录 · ${switch (event['reason']) {
              'infused' => '施加注法时调谐',
              'short-rest' => '短休后调谐',
              'released' => '短休主动解除',
              'distance' => '距离超限后解除',
              'other-creature' => '他人完成调谐',
              'death' => '死亡后解除',
              _ => '注法结束后解除',
            }}',
          ),
        if (item['accessible'] != true) note('当前无法接触此物品。'),
        if (restId == null && item['accessible'] == true)
          note(attuned ? '主动解除需另行完成一次专注于此物品的短休。' : '完成一次专注于此物品的短休后，可以调谐。'),
        Wrap(
          spacing: 8,
          runSpacing: 6,
          children: [
            if (restId == null &&
                item['accessible'] == true &&
                openRest != null)
              actionButton('前往短休', busy ? null : openRest),
            if (attuned)
              actionButton('解除调谐', busy ? null : () => _end(context))
            else
              actionButton(
                '完成短休调谐',
                busy || restId == null
                    ? null
                    : () => _attune(context, others, capacity),
              ),
          ],
        ),
      ],
    );
  }

  Future<void> _attune(
    BuildContext context,
    List<dynamic> others,
    int capacity,
  ) async {
    var list = others.join('\n'), confirmed = false;
    bool fits() {
      final names = declaredAttunements(list);
      return validOtherAttunements(names) &&
          integer(plan['trackedAttunements']) + names.length < capacity;
    }

    final result = await settlementDialog(
      context,
      title: '调谐 ${ruleName(item)}',
      submit: '完成调谐',
      fields: (refresh) => [
        note('调谐上限 $capacity 件。'),
        settlementInput(
          '其他已调谐物品（每行一件）',
          (value) {
            list = value;
            refresh();
          },
          initial: list,
          limit: 606,
          lines: 3,
        ),
        if (!fits()) note('调谐名额已满，或物品名称过长。', color: danger),
        settlementCheck('本次完整短休专注并接触此物品', confirmed, (value) {
          confirmed = value;
          refresh();
        }),
      ],
      selection: () => confirmed && fits()
          ? {
              'infusionId': item['id'],
              'restId': item['restId'],
              'focusedOnItem': true,
              'otherAttunedItems': declaredAttunements(list),
            }
          : null,
    );
    if (result != null && context.mounted)
      await command('attune-infusion', result);
  }

  Future<void> _end(BuildContext context) async {
    final restId = item['restId'];
    var reason = 'released', confirmed = false;
    final result = await settlementDialog(
      context,
      title: '解除调谐 · ${ruleName(item)}',
      submit: '记录解除调谐',
      fields: (refresh) => [
        selector(
          '解除调谐原因',
          reason,
          const {
            'released': '短休主动解除',
            'distance': '距离超限至少 24 小时',
            'other-creature': '他人已调谐',
          },
          (value) {
            reason = value ?? 'released';
            confirmed = false;
            refresh();
          },
        ),
        note(switch (reason) {
          'distance' => '这件物品与你相距超过 100 尺，且持续至少 24 小时。',
          'other-creature' => '另一生物已经完成对这件物品的调谐。',
          _ => '已另行完成一次完整短休，并专注于这件物品以解除调谐。',
        }),
        if (reason == 'released' && restId == null)
          note('需要本次物品专属的短休记录。', color: danger),
        settlementCheck('确认上述情况已实际发生', confirmed, (value) {
          confirmed = value;
          refresh();
        }),
      ],
      selection: () => confirmed && (reason != 'released' || restId != null)
          ? {
              'infusionId': item['id'],
              'reason': reason,
              'confirmed': true,
              if (reason == 'released') 'restId': restId,
            }
          : null,
    );
    if (result != null && context.mounted)
      await command('end-infusion-attunement', result);
  }
}

class NativeInfusionAttunementFor extends StatelessWidget {
  const NativeInfusionAttunementFor({
    super.key,
    required this.view,
    required this.kind,
    required this.command,
    required this.busy,
    this.openRest,
  });

  final Json view;
  final String kind;
  final SettleSpell command;
  final bool busy;
  final VoidCallback? openRest;

  @override
  Widget build(BuildContext context) {
    final plan = infusionPlan(view);
    final item = records(
      plan['bindings'],
    ).where((binding) => binding['kind'] == kind).firstOrNull;
    if (item == null) return const SizedBox.shrink();
    return V4Panel(
      padding: const EdgeInsets.all(12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            ruleName(item),
            style: const TextStyle(fontWeight: FontWeight.w700),
          ),
          NativeInfusionAttunement(
            plan: plan,
            item: item,
            command: command,
            busy: busy,
            openRest: openRest,
          ),
        ],
      ),
    );
  }
}
