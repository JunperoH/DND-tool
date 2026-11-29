import 'package:flutter/material.dart';

import 'character.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

Future<Json?> weaponHitFeatures(
  BuildContext context,
  Json view,
  Json row,
  Json attack, {
  required bool critical,
  required String delivery,
  required bool returnedMissile,
}) async {
  final marked = jsonMap(attack['markAttack']);
  if (marked['creature'] == false) return const {};
  final target = '${attack['target'] ?? marked['target'] ?? ''}';
  final hitFeatures = jsonMap(
    jsonMap(view['classActions'])['weaponHitFeatures'],
  );
  final sneak = jsonMap(hitFeatures['sneak']);
  final stunning = jsonMap(hitFeatures['stunning']);
  final weapon = jsonMap(row['weapon']);
  final rangedWeapon = RegExp(
    'ranged',
    caseSensitive: false,
  ).hasMatch('${weapon['subcategory'] ?? ''}');
  final finesse = jsonList(weapon['properties_json']).contains('finesse');
  final mode =
      '${jsonMap(marked['weaponRoll'])['mode'] ?? attack['mode'] ?? 'normal'}';
  final melee = delivery == 'melee' && !returnedMissile;
  final hasSneak = sneak.isNotEmpty && (rangedWeapon || finesse);
  final hasSmite =
      hitFeatures['smite'] == true &&
      melee &&
      row['sourceId'] != 'unarmed-strike';
  final hasStun = stunning.isNotEmpty && melee && target.isNotEmpty;
  if (!hasSneak && !hasSmite && !hasStun) return const {};
  final sneakReady =
      hasSneak && sneak['used'] != true && mode != 'disadvantage';
  final slots = records(
    view['resources'],
  ).where((slot) => integer(slot['remaining']) > 0).toList();
  final stunReady = hasStun && integer(stunning['remaining']) > 0;
  final preset = jsonMap(jsonMap(row['preset'])['weaponOptions']);
  final presetSmite = jsonMap(preset['smite']);
  final presetSlotId = switch (presetSmite['pool']) {
    'pact' => 'pact',
    final String pool => '$pool:${presetSmite['level']}',
    _ => null,
  };
  var useSneak = sneakReady && mode == 'advantage' && preset['sneak'] == true;
  var useSmite = hasSmite && slots.any((entry) => entry['id'] == presetSlotId);
  var useStun = stunReady && preset['stunning'] == true;
  var ally = false, undead = false;
  String? slotId = useSmite
      ? presetSlotId
      : slots.length == 1
      ? slots.first['id'] as String
      : null;
  Json? selectedSlot() =>
      slots.where((entry) => entry['id'] == slotId).firstOrNull;
  final multiple = critical ? 2 : 1;
  return settlementDialog(
    context,
    title: '${critical ? '重击' : '命中'}特性${target.isEmpty ? '' : ' · $target'}',
    submit: '继续结算本击',
    fields: (refresh) => [
      if (hasSneak) ...[
        const PanelTitle(Icons.gps_fixed, '偷袭', color: arcane),
        if (sneakReady)
          settlementCheck(
            '追加 ${integer(sneak['dice']) * multiple}d6 武器伤害',
            useSneak,
            (value) {
              useSneak = value;
              refresh();
            },
          )
        else
          note(sneak['used'] == true ? '本回合已使用偷袭。' : '本击以劣势命中，无法触发偷袭。'),
        if (useSneak && mode != 'advantage')
          settlementCheck('目标 5 尺内有另一个未失能的敌人', ally, (value) {
            ally = value;
            refresh();
          }),
      ],
      if (hasSmite) ...[
        const PanelTitle(Icons.wb_sunny_outlined, '至圣斩', color: brass),
        if (slots.isEmpty)
          note('法术位已用尽。')
        else
          settlementCheck('使用 1 个法术位追加光耀伤害', useSmite, (value) {
            useSmite = value;
            refresh();
          }),
        if (useSmite) ...[
          selector(
            '至圣斩法术位',
            slotId,
            {
              for (final slot in slots)
                '${slot['id']}':
                    '${slot['label']} · ${circle(slot['level'])} · ${slot['remaining']}/${slot['total']}',
            },
            (value) {
              slotId = value;
              refresh();
            },
          ),
          settlementCheck('命中的是不死生物或邪魔', undead, (value) {
            undead = value;
            refresh();
          }),
          if (selectedSlot() case final Json slot)
            note(
              '${(((integer(slot['level']) + 1).clamp(2, 5)) + (undead ? 1 : 0)) * multiple}d8 光耀伤害',
              color: brass,
            ),
        ],
      ],
      if (hasStun) ...[
        const PanelTitle(Icons.pan_tool_alt_outlined, '震慑拳', color: arcane),
        if (stunReady)
          settlementCheck('消耗 1 气 · 体质豁免 DC ${stunning['dc']}', useStun, (
            value,
          ) {
            useStun = value;
            refresh();
          })
        else
          note('当前无可用气点。'),
        if (useStun) note('结算本击后为 $target 进行豁免。失败则震慑至你的下一回合结束。'),
      ],
    ],
    selection: () {
      final slot = selectedSlot();
      if (useSneak && mode != 'advantage' && !ally || useSmite && slot == null)
        return null;
      return {
        'options': {
          if (useSneak) 'sneak': true,
          if (useSneak && ally) 'allyNearby': true,
          if (useSmite && slot != null)
            'smite': {
              'pool': slot['pact'] == true
                  ? 'pact'
                  : slot['created'] == true
                  ? 'created'
                  : 'regular',
              'level': slot['level'],
              'undeadOrFiend': undead,
            },
          if (useStun) 'stunning': true,
        },
        if (useStun) 'stunTarget': target,
      };
    },
  );
}
