import 'package:flutter/material.dart';

import 'character.dart';
import 'native_sorcery_spell_options.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

class NativeEyesOfTheDark extends StatelessWidget {
  const NativeEyesOfTheDark({
    super.key,
    required this.view,
    required this.command,
    required this.busy,
  });

  final Json view;
  final SettleSpell command;
  final bool busy;

  @override
  Widget build(BuildContext context) {
    if (view.isEmpty) return const SizedBox.shrink();
    final active = jsonMap(view['active']);
    final last = jsonMap(view['last']);
    return Padding(
      padding: const EdgeInsets.only(top: 10),
      child: V4Panel(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const PanelTitle(Icons.visibility_outlined, '幽暗之瞳'),
            note('赠送的黑暗术独立于已知法术额度。选择幽暗之瞳施法时，可看穿本次法术的黑暗。'),
            if (last.isNotEmpty)
              note(
                '最近以幽暗之瞳施放 · ${circle(last['level'])} · 共消耗 ${last['points']} 术法点',
              ),
            if (active.isEmpty)
              note('当前无有效的幽暗之瞳黑暗术。')
            else ...[
              note(
                '可看穿本次黑暗术 · 剩余 ${active['remainingSeconds']} 游戏秒 · 需要专注',
                color: arcane,
              ),
              Align(
                alignment: Alignment.centerLeft,
                child: actionButton(
                  '推进黑暗术计时',
                  busy
                      ? null
                      : () async {
                          final data = await settleElapsedTime(
                            context,
                            '幽暗之瞳 · 游戏时间',
                            initial: 60,
                          );
                          if (context.mounted && data != null)
                            await command('shadow-darkness-time', data);
                        },
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class NativeSorcerySpellEffects extends StatelessWidget {
  const NativeSorcerySpellEffects({
    super.key,
    required this.cast,
    required this.command,
    required this.busy,
  });

  final Json cast;
  final SettleSpell command;
  final bool busy;

  @override
  Widget build(BuildContext context) {
    final flight = jsonMap(cast['tempestuous']);
    final heart = jsonMap(cast['heartStorm']);
    final materials = records(cast['psionicMaterials']);
    final canFly = cast['canTempestuousAfterCast'] == true;
    if (flight.isEmpty && heart.isEmpty && materials.isEmpty && !canFly)
      return const SizedBox.shrink();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (canFly) ...[
          const PanelTitle(Icons.air_outlined, '暴风魔法'),
          actionButton(
            '现在使用 · 施法后飞行',
            busy
                ? null
                : () async {
                    final choice = await tempestuousAfterCast(context);
                    if (context.mounted && choice != null)
                      await command('tempestuous-after-cast', {
                        'castId': cast['id'],
                        ...choice,
                      });
                  },
          ),
        ],
        if (flight.isNotEmpty)
          note(
            '暴风魔法 · 紧接施法${flight['timing'] == 'before' ? '前' : '后'}飞行 ${flight['feet']} 尺 · ${flight['route']} · 无借机攻击',
            color: arcane,
          ),
        if (heart.isNotEmpty) ...[
          const PanelTitle(Icons.electric_bolt_outlined, '风暴之心'),
          note(
            '${damageNames[heart['triggerType']]}法术触发 · 爆发造成 ${damageNames[heart['damageType']]}伤害 · 基础 ${heart['baseDamage']} 点',
            color: brass,
          ),
          Wrap(
            spacing: 6,
            runSpacing: 6,
            children: [
              for (final target in records(heart['targets']))
                Tag('${ruleName(target)} · ${target['damage']} 点'),
            ],
          ),
        ],
        if (materials.isNotEmpty)
          note(
            '灵能术法消耗材料 · ${materials.map((item) => '${ruleName(item)} × ${item['quantity']}').join('、')}',
          ),
      ],
    );
  }
}
