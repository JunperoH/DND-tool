import 'package:flutter/material.dart';

import 'character.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

const _drainReasons = {
  'self': '已花 5 尺移动脱离',
  'creature-action': '已由生物用动作移除',
  'target-dead': '目标已死亡',
  'form-ended': '形态结束，附着解除',
};

class NativeShapeTraitResults extends StatelessWidget {
  const NativeShapeTraitResults({
    super.key,
    required this.traits,
    required this.busy,
    required this.command,
  });

  final Json traits;
  final bool busy;
  final SettleSpell command;

  @override
  Widget build(BuildContext context) {
    final clouds = records(traits['inkClouds']);
    final drains = records(traits['bloodDrains']);
    final waterDamage = jsonMap(traits['waterDamage']);
    if (clouds.isEmpty && drains.isEmpty && waterDamage.isEmpty) {
      return const SizedBox.shrink();
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const PanelTitle(Icons.grain, '形态区域与失血'),
        for (final cloud in clouds) _cloud(context, cloud),
        for (final drain in drains) _drain(context, drain),
        if (waterDamage.isNotEmpty)
          note('最近一次遇水伤害 · ${waterDamage['total']} 点寒冷伤害'),
      ],
    );
  }

  Widget _cloud(BuildContext context, Json cloud) {
    final active = cloud['active'] == true;
    final applied = cloud['applied'] == true;
    final id = cloud['id'];
    return Padding(
      key: ValueKey(id),
      padding: const EdgeInsets.only(bottom: 8),
      child: V4Panel(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            PanelTitle(Icons.blur_on, '${cloud['location']} · 墨云'),
            note(
              active
                  ? '半径 ${cloud['radius']} 尺 · 重度遮蔽 · 剩余 ${cloud['remainingSeconds']} 秒'
                  : cloud['reason'] == 'current'
                  ? '强水流已驱散'
                  : '一分钟时限已到',
              color: arcane,
            ),
            if (active) note('区域固定在释放位置。按生物的位置和感官判断视线。'),
            Wrap(
              spacing: 8,
              runSpacing: 7,
              children: [
                if (cloud['dashReady'] == true || cloud['dashUsed'] == true)
                  actionButton(
                    cloud['dashUsed'] == true ? '附赠疾走已用' : '墨云后附赠疾走',
                    busy || cloud['dashReady'] != true
                        ? null
                        : () => command('wild-shape-ink-dash', {'id': id}),
                  ),
                if (active) ...[
                  actionButton(
                    '推进墨云时间',
                    busy ? null : () => _advanceInk(context),
                  ),
                  actionButton(
                    '记录水流驱散',
                    busy ? null : () => _disperseInk(context, cloud),
                  ),
                ],
                _apply(cloud, 'ink', '区域记录'),
                if (!active) _close(cloud, 'ink', '关闭墨云记录', eligible: applied),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _drain(BuildContext context, Json drain) {
    final attached = drain['attached'] == true;
    final applied = drain['applied'] == true;
    final turns = jsonList(drain['pendingTurns']);
    final result = jsonMap(drain['result']);
    return Padding(
      key: ValueKey(drain['id']),
      padding: const EdgeInsets.only(bottom: 8),
      child: V4Panel(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            PanelTitle(Icons.water_drop_outlined, '${drain['target']} · 吸血'),
            note(
              attached ? '已附着，期间无法攻击' : _drainReasons[drain['reason']] ?? '已脱离',
              color: arcane,
            ),
            note('累计后续失血 ${drain['drained']} 点。达到 10 点或目标死亡时，按规则花 5 尺移动脱离。'),
            note('后续失血为 1d4+3 点直接生命流失，跳过临时生命、伤害抗性和重击倍率。'),
            if (result.isNotEmpty)
              note(
                '最近一次失血 · ${result['die']} + 3 = ${result['total']} 点 · ${result['applied'] == true ? '已落实' : '待落实'}',
                color: success,
              ),
            if (turns.isNotEmpty) note('有 ${turns.length} 次回合开始失血待结算。'),
            Wrap(
              spacing: 8,
              runSpacing: 7,
              children: [
                if (turns.isNotEmpty)
                  actionButton(
                    '掷回合开始失血',
                    busy || !applied
                        ? null
                        : () => command('wild-shape-drain-tick', {
                            'id': drain['id'],
                            'triggerTurn': turns.first,
                          }),
                    primary: true,
                  ),
                _apply(drain, 'drain', '目标记录'),
                if (attached)
                  actionButton(
                    '记录脱离',
                    busy ? null : () => _detach(context, drain),
                  )
                else
                  _close(
                    drain,
                    'drain',
                    '关闭吸血记录',
                    eligible: applied && turns.isEmpty,
                  ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _apply(Json effect, String kind, String label) {
    final applied = effect['applied'] == true;
    return actionButton(
      applied ? '${label}已同步' : '同步$label',
      busy || applied
          ? null
          : () => command('wild-shape-trait-apply', {
              'id': effect['id'],
              'kind': kind,
            }),
    );
  }

  Widget _close(
    Json effect,
    String kind,
    String label, {
    required bool eligible,
  }) => actionButton(
    label,
    busy || !eligible
        ? null
        : () => command('close-wild-shape-trait', {
            'id': effect['id'],
            'kind': kind,
          }),
  );

  Future<void> _advanceInk(BuildContext context) async {
    final amount = await settleElapsedTime(
      context,
      '墨云 · 游戏时间',
      maximum: 86400,
    );
    if (context.mounted && amount != null) {
      await command('wild-shape-ink-time', {'seconds': amount['seconds']});
    }
  }

  Future<void> _disperseInk(BuildContext context, Json cloud) async {
    final actual = await confirm(
      context,
      '记录水流驱散',
      '${cloud['location']}的墨云已被强水流驱散。',
      action: '确认驱散',
    );
    if (context.mounted && actual) {
      await command('wild-shape-ink-dispersed', {
        'id': cloud['id'],
        'currentConfirmed': true,
      });
    }
  }

  Future<void> _detach(BuildContext context, Json drain) async {
    final self = drain['selfReady'] == true;
    var method = self ? 'self' : 'creature-action', confirmed = false;
    final fields = await settlementDialog(
      context,
      title: '${drain['target']} · 吸血脱离',
      submit: '确认脱离',
      fields: (refresh) => [
        selector(
          '脱离方式',
          method,
          {
            if (self) 'self': '自身花费 5 尺移动',
            'creature-action': '生物使用动作移除',
            'target-dead': '目标已死亡',
          },
          (value) {
            method = value ?? method;
            confirmed = false;
            refresh();
          },
        ),
        settlementCheck(
          switch (method) {
            'self' => '确认脱离，应用会扣除 5 尺移动',
            'creature-action' => '已确认生物用动作移除吸血者',
            _ => '已确认目标死亡',
          },
          confirmed,
          (value) {
            confirmed = value;
            refresh();
          },
        ),
      ],
      selection: () => confirmed
          ? {'id': drain['id'], 'method': method, 'confirmed': true}
          : null,
    );
    if (context.mounted && fields != null)
      await command('wild-shape-drain-detach', fields);
  }
}
