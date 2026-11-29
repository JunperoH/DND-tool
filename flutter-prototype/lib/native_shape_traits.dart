import 'package:flutter/material.dart';

import 'character.dart';
import 'native_shape_attack.dart';
import 'native_shape_special_actions.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

class NativeShapeTraits extends StatelessWidget {
  const NativeShapeTraits({
    super.key,
    required this.shapeId,
    required this.controls,
    required this.busy,
    required this.command,
  });

  final Object? shapeId;
  final Json controls;
  final bool busy;
  final SettleSpell command;

  @override
  Widget build(BuildContext context) {
    final traits = jsonMap(controls['traits']);
    final ink = jsonMap(traits['ink']), rampage = jsonMap(traits['rampage']);
    final sources = {
      for (final source in jsonList(
        controls['formActionSources'],
      ).whereType<String>())
        if (formActionSources.containsKey(source))
          source: formActionSources[source]!,
    };
    final threshold = integer(traits['relentless']);
    final paidRampage = jsonMap(rampage['paid']);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (ink.isNotEmpty)
          V4Panel(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const PanelTitle(Icons.blur_on, '墨云'),
                note('水下形成半径 ${ink['radius']} 尺的重度遮蔽区域，持续 1 分钟。本回合可用附赠动作疾走。'),
                actionButton(
                  ink['spent'] == true ? '已用 · 短休或长休恢复' : '释放墨云',
                  busy || ink['spent'] == true || sources.isEmpty
                      ? null
                      : () => _releaseInk(context, sources),
                  primary: true,
                ),
              ],
            ),
          ),
        if (traits['waterFreeze'] == true)
          V4Panel(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const PanelTitle(Icons.ac_unit, '受冷冻结'),
                note(
                  traits['frozen'] == true
                      ? '部分冻结 · 各移动速度降低 20 尺，持续至自身下回合结束。'
                      : '在受伤结算中选择寒冷伤害。受到实际寒冷伤害后，移动速度自动更新。',
                ),
              ],
            ),
          ),
        if (traits['waterSusceptibility'] == true)
          V4Panel(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const PanelTitle(Icons.water_drop_outlined, '遇水受伤'),
                note('在水中每移动 5 尺或每被泼 1 加仑水，受到 1 点寒冷伤害。'),
                actionButton('结算遇水伤害', busy ? null : () => _water(context)),
              ],
            ),
          ),
        if (threshold > 0)
          note(
            '坚韧 · ${traits['relentlessUsed'] == true ? '已用，短休或长休恢复' : '可用'}。单次实际伤害至多 $threshold 点且会使形态归零时，自动保留 1 点形态生命。',
          ),
        if (traits['siege'] == true) note('攻城 · 对物件或建筑的伤害翻倍，包括固定加值。'),
        if (rampage.isNotEmpty)
          V4Panel(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const PanelTitle(Icons.bolt_outlined, '狂暴冲杀'),
                note('本回合近战攻击使生物降至 0 生命后，可用附赠动作移动最多半速并啮咬一次。'),
                if (paidRampage.isNotEmpty)
                  note(
                    '已移动 ${paidRampage['movement']}/${paidRampage['limit']} 尺 · ${paidRampage['used'] == true ? '啮咬已掷出，可结算伤害' : '在啮咬动作中选择狂暴冲杀'}',
                    color: arcane,
                  ),
                if (rampage['canStart'] == true)
                  actionButton(
                    '发动狂暴冲杀',
                    busy ? null : () => _rampage(context, rampage),
                    primary: true,
                  ),
              ],
            ),
          ),
        if (traits['attached'] == true)
          note('当前已附着，先在吸血记录中处理失血或脱离。', color: arcane),
      ],
    );
  }

  Future<void> _releaseInk(
    BuildContext context,
    Map<String, String> sources,
  ) async {
    var source = sources.keys.first, location = '';
    var underwater = false;
    final fields = await settlementDialog(
      context,
      title: '释放墨云',
      submit: '形成墨云',
      fields: (refresh) => [
        settlementInput('墨云位置', (value) {
          location = value;
          refresh();
        }),
        settlementCheck('当前在水下', underwater, (value) {
          underwater = value;
          refresh();
        }),
        if (sources.length > 1)
          selector('墨云动作来源', source, sources, (value) {
            source = value ?? source;
            refresh();
          })
        else
          note(sources.values.single),
      ],
      selection: () => location.trim().isEmpty || !underwater
          ? null
          : {
              'shapeId': shapeId,
              'location': location.trim(),
              'underwater': true,
              'source': source,
            },
    );
    if (context.mounted && fields != null)
      await command('wild-shape-ink', fields);
  }

  Future<void> _water(BuildContext context) async {
    var cause = 'moved', confirmed = false;
    int? units = 1;
    final flags = FormDamageFlags();
    final fields = await settlementDialog(
      context,
      title: '遇水受伤 · 寒冷',
      submit: '扣除生命',
      fields: (refresh) => [
        selector('遇水原因', cause, const {'moved': '在水中移动', 'splashed': '被泼水'}, (
          value,
        ) {
          cause = value ?? cause;
          units = 1;
          confirmed = false;
          refresh();
        }),
        settlementInput(
          cause == 'moved' ? '移动份数（每份 5 尺）' : '被泼水的加仑数',
          (value) {
            units = int.tryParse(value);
            confirmed = false;
            refresh();
          },
          key: ValueKey(cause),
          initial: '1',
          numeric: true,
          limit: 5,
        ),
        if (cause == 'moved' && units != null && units! > 0)
          note('在水中移动 ${units! * 5} 尺，逐份结算 1 点寒冷伤害。'),
        flags.fields(refresh, label: '寒冷'),
        settlementCheck('这次遇水已发生，生命值尚未扣除', confirmed, (value) {
          confirmed = value;
          refresh();
        }),
      ],
      selection: () =>
          !confirmed || units == null || units! < 1 || units! > 10000
          ? null
          : {
              'shapeId': shapeId,
              'cause': cause,
              'units': units,
              'confirmed': true,
              ...flags.choice,
            },
    );
    if (context.mounted && fields != null)
      await command('wild-shape-water', fields);
  }

  Future<void> _rampage(BuildContext context, Json rampage) async {
    final hits = records(rampage['hits']);
    final limit = integer(rampage['limit']);
    final hitLabels = {
      for (final (i, hit) in hits.indexed)
        '${hit['id']}': '${hit['target']} · 第 ${i + 1} 次命中',
    };
    var hitId = hitLabels.keys.last, confirmed = false;
    int? distance = 0;
    final fields = await settlementDialog(
      context,
      title: '狂暴冲杀 · 附赠动作',
      submit: '支付附赠动作',
      fields: (refresh) => [
        selector('哪次近战命中触发了狂暴冲杀', hitId, hitLabels, (value) {
          hitId = value ?? hitId;
          confirmed = false;
          refresh();
        }),
        settlementCheck('已落实此次伤害，目标生命降至 0', confirmed, (value) {
          confirmed = value;
          refresh();
        }),
        settlementInput(
          '实际移动距离（尺）',
          (value) {
            distance = int.tryParse(value);
            refresh();
          },
          initial: '0',
          numeric: true,
          limit: 4,
        ),
        note('最多移动 $limit 尺。支付后可啮咬一次。'),
      ],
      selection: () =>
          !confirmed || distance == null || distance! < 0 || distance! > limit
          ? null
          : {'hitId': hitId, 'reducedToZero': true, 'movement': distance},
    );
    if (context.mounted && fields != null)
      await command('wild-shape-rampage', fields);
  }
}
