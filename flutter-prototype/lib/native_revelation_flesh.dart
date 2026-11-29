import 'package:flutter/material.dart';

import 'character.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

const _benefitNames = {
  'sight': '识破隐形',
  'flight': '飞行',
  'swim': '水下适应',
  'pliable': '柔软身躯',
};
const _benefitDetails = {
  'sight': '看见 60 尺内未被全身掩护遮挡的隐形生物',
  'flight': '获得等于步行速度的飞行速度，可以悬浮',
  'swim': '获得步行速度两倍的游泳速度，可以在水下呼吸',
  'pliable': '携带装备穿过至少 1 英寸的缝隙，可消耗 5 尺移动脱离擒抱或非魔法束缚',
};

class NativeRevelationFlesh extends StatelessWidget {
  const NativeRevelationFlesh({
    super.key,
    required this.view,
    required this.command,
    required this.busy,
  });
  final Json view;
  final SettleSpell command;
  final bool busy;

  Json get combat => jsonMap(view['classActions']);
  Json get sorcerer => jsonMap(combat['sorcerer']);
  Json get data => jsonMap(sorcerer['flesh']);

  @override
  Widget build(BuildContext context) {
    final points = integer(sorcerer['availablePoints']);
    final active = records(
      data['forms'],
    ).where((row) => integer(row['remaining']) > 0).toList();
    final escapes = records(
      data['escapes'],
    ).where((row) => integer(row['remaining']) >= 5).toList();
    final canPass = records(
      data['passage'],
    ).any((row) => (row['remaining'] as num? ?? 0) > 0);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const PanelTitle(
          Icons.auto_awesome_mosaic_outlined,
          '血肉启示',
          color: arcane,
        ),
        note('使用附赠动作选择变形效果，每项消耗 1 术法点，持续 10 分钟。'),
        Tag('术法点剩余 $points', color: arcane),
        actionButton(
          '选择血肉启示效果',
          busy || points <= 0 || data['bonusReady'] != true
              ? null
              : () => _transform(context, points),
          primary: true,
        ),
        for (final row in active)
          note(
            '${jsonList(row['benefits']).map((id) => _benefitNames[id]).nonNulls.join('、')} · 剩余 ${row['remaining']} 秒',
          ),
        if (data['flight'] != null)
          Tag('飞行 ${data['flight']} 尺 · 可悬浮', color: arcane),
        if (data['swim'] != null)
          Tag('游泳 ${data['swim']} 尺 · 水下呼吸', color: arcane),
        if (data['sight'] == true)
          note(
            data['blinded'] == true ? '目盲期间无法看到生物。' : '识破隐形 · 60 尺，仍受全身掩护遮挡。',
          ),
        if (data['pliable'] == true)
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              actionButton(
                '脱离擒抱或束缚 · 5 尺移动',
                busy || data['canEscape'] != true || escapes.isEmpty
                    ? null
                    : () => _escape(context, escapes),
              ),
              actionButton(
                '穿过狭缝',
                busy || data['canMove'] != true || !canPass
                    ? null
                    : () => _passage(context),
              ),
            ],
          ),
        if (active.isNotEmpty)
          actionButton('推进游戏时间', busy ? null : () => _time(context)),
        if (records(
              combat['events'],
            ).where((row) => row['nameEn'] == 'Revelation in Flesh').firstOrNull
            case final last?)
          note('${last['summary']}', color: success),
      ],
    );
  }

  Future<void> _transform(BuildContext context, int points) async {
    final picked = <String>{};
    final fields = await settlementDialog(
      context,
      title: '血肉启示 · 变形效果',
      submit: '支付术法点并变形',
      fields: (refresh) => [
        for (final benefit in _benefitNames.entries)
          settlementCheck(
            '${benefit.value} · ${_benefitDetails[benefit.key]}',
            picked.contains(benefit.key),
            (add) {
              add ? picked.add(benefit.key) : picked.remove(benefit.key);
              refresh();
            },
          ),
        note(
          '消耗 ${picked.length} / $points 术法点 · 持续 10 分钟',
          color: picked.length > points ? danger : arcane,
        ),
      ],
      selection: () => picked.isNotEmpty && picked.length <= points
          ? {
              'benefits': [
                for (final id in _benefitNames.keys)
                  if (picked.contains(id)) id,
              ],
            }
          : null,
    );
    if (context.mounted && fields != null)
      await command('revelation-in-flesh', fields);
  }

  Future<void> _escape(BuildContext context, List<Json> escapes) async {
    String key(Json row) => '${row['id']}|${row['condition']}';
    var value = key(escapes.first);
    var confirmed = false, nonmagical = false;
    Json effect() => escapes.firstWhere((row) => key(row) == value);
    final fields = await settlementDialog(
      context,
      title: '柔软身躯 · 脱离',
      submit: '消耗 5 尺移动并脱离',
      fields: (refresh) => [
        selector(
          '状态来源',
          value,
          {
            for (final row in escapes)
              key(
                row,
              ): '${row['name']} · ${row['condition'] == 'grappled' ? '擒抱' : '束缚'}',
          },
          (picked) {
            if (picked != null) value = picked;
            confirmed = false;
            nonmagical = false;
            refresh();
          },
        ),
        if (effect()['condition'] == 'restrained')
          settlementCheck('这项束缚由非魔法效果造成', nonmagical, (set) {
            nonmagical = set;
            refresh();
          }),
        note('脱离所选来源后可用移动额度 · ${effect()['remaining']} 尺'),
        settlementCheck('本回合有足够的剩余移动', confirmed, (set) {
          confirmed = set;
          refresh();
        }),
      ],
      selection: () {
        final chosen = effect();
        if (!confirmed || chosen['condition'] == 'restrained' && !nonmagical)
          return null;
        return {
          'effectId': chosen['id'],
          'condition': chosen['condition'],
          'nonmagical': nonmagical,
          'movementAvailable': true,
        };
      },
    );
    if (context.mounted && fields != null)
      await command('flesh-escape', fields);
  }

  Future<void> _passage(BuildContext context) async {
    final lifted = data['levitating'] == true;
    final options = records(data['passage']);
    var route = '';
    double? feet = 5, inches = 1;
    var support = false, walking = false, confirmed = false;
    Json pace() =>
        options.where((row) => row['walking'] == walking).firstOrNull ??
        const {};
    final fields = await settlementDialog(
      context,
      title: '柔软身躯 · 穿过狭缝',
      submit: '记录穿过狭缝',
      fields: (refresh) => [
        settlementInput('穿越路径', (value) {
          route = value.trim();
          confirmed = false;
          refresh();
        }, limit: 160),
        settlementInput(
          '移动距离（尺）',
          (value) {
            feet = double.tryParse(value);
            confirmed = false;
            refresh();
          },
          initial: '5',
          numeric: true,
          decimal: true,
          limit: 10,
        ),
        settlementInput(
          '缝隙宽度（英寸）',
          (value) {
            inches = double.tryParse(value);
            refresh();
          },
          initial: '1',
          numeric: true,
          decimal: true,
          limit: 10,
        ),
        if (lifted) ...[
          settlementCheck('用步行速度攀行', walking, (value) {
            walking = value;
            confirmed = false;
            refresh();
          }),
          settlementCheck('可触及固定表面并借力推拉', support, (value) {
            support = value;
            refresh();
          }),
        ],
        note(
          '本次消耗 ${(feet ?? 0) * integer(pace()['costPerFoot'])} 尺移动 · 剩余 ${pace()['remaining'] ?? '未知'} 尺',
          color: arcane,
        ),
        settlementCheck('本回合有足够的剩余移动', confirmed, (value) {
          confirmed = value;
          refresh();
        }),
      ],
      selection: () {
        final distance = feet, width = inches;
        final allowance = pace()['remaining'];
        if (!confirmed ||
            lifted && !support ||
            route.isEmpty ||
            width == null ||
            !width.isFinite ||
            width < 1 ||
            distance == null ||
            !distance.isFinite ||
            distance <= 0 ||
            distance > 10000 ||
            allowance is! num ||
            distance * integer(pace()['costPerFoot']) > allowance)
          return null;
        return {
          'feet': distance,
          'spaceInches': width,
          'route': route,
          'movementAvailable': true,
          if (lifted) ...{'fixedSupport': support, 'walkingSpeed': walking},
        };
      },
    );
    if (context.mounted && fields != null) await command('flesh-move', fields);
  }

  Future<void> _time(BuildContext context) async {
    final fields = await settleElapsedTime(context, '血肉启示 · 游戏时间', initial: 60);
    if (context.mounted && fields != null) await command('flesh-time', fields);
  }
}
