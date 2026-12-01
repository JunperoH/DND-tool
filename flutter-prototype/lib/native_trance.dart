import 'package:flutter/material.dart';

import 'character.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

const _sourceNames = {
  'external': '场景与攻击者',
  'blinded': '目盲',
  'paralyzed': '麻痹',
  'petrified': '石化',
  'restrained': '束缚',
  'stunned': '震慑',
  'unconscious': '昏迷',
  'reckless': '鲁莽攻击',
  'prone': '倒地',
  'invisible': '隐形',
  'dodge': '闪避',
  'glimmer': '完美装甲微光',
};

class NativeTrance extends StatelessWidget {
  const NativeTrance({
    super.key,
    required this.view,
    required this.preview,
    required this.command,
    required this.busy,
  });
  final Json view;
  final Future<Json> Function(Json) preview;
  final SettleSpell command;
  final bool busy;

  @override
  Widget build(BuildContext context) {
    final sorcerer = jsonMap(jsonMap(view['classActions'])['sorcerer']);
    final data = jsonMap(sorcerer['trance']);
    final trance = jsonMap(data['state']);
    final sp = jsonMap(jsonMap(sorcerer['features'])['points']);
    final remaining = integer(trance['remaining']);
    final used = trance['used'] == true;
    final points = integer(sp['max']) - integer(sp['used']);
    final last = jsonMap(data['lastIncoming']);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const PanelTitle(Icons.timer_outlined, '秩序恍惚', color: arcane),
        note('持续 1 分钟。攻击者对你的优势不生效。可将自身攻击、检定及豁免中不高于 9 的 d20 按 10 处理。'),
        Tag(
          used ? '剩余 $remaining 秒 · 再使用消耗 5 术法点（剩余 $points）' : '长休次数可用',
          color: arcane,
        ),
        if (remaining > 0)
          note(
            trance['applyMinimum'] == true ? '自身低骰按 10 处理。' : '自身低骰按实际结果处理。',
          ),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            actionButton(
              used ? '附赠动作 · 支付 5 术法点' : '附赠动作 · 进入恍惚',
              busy || data['canEnter'] != true || used && points < 5
                  ? null
                  : () => _minimum(
                      context,
                      start: true,
                      current: trance['applyMinimum'] != false,
                    ),
              primary: true,
            ),
            if (remaining > 0)
              actionButton(
                '修改低骰处理',
                busy
                    ? null
                    : () => _minimum(
                        context,
                        start: false,
                        current: trance['applyMinimum'] == true,
                      ),
              ),
            if (trance.isNotEmpty)
              actionButton('推进游戏时间', busy ? null : () => _time(context)),
          ],
        ),
        const Divider(),
        actionButton(
          '掷对本人的攻击',
          busy || jsonMap(view['vitals'])['life'] == 'dead'
              ? null
              : () => _incoming(context),
        ),
        if (last.isNotEmpty) _incomingResult(last),
      ],
    );
  }

  Widget _incomingResult(Json roll) {
    final data = jsonMap(roll['incomingAttack']);
    final dice = jsonList(
      records(roll['rows']).firstOrNull?['dice'],
    ).whereType<int>();
    final low = roll['mode'] == 'disadvantage';
    final d20 = dice.isEmpty
        ? null
        : dice.reduce((a, b) => low ? (a < b ? a : b) : (a > b ? a : b));
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        note(
          '${data['attacker']} · d20 [${dice.join(', ')}] · ${roll['formula']} = ${roll['total']}',
          color: arcane,
        ),
        note(switch (d20) {
          1 => '自然 1，未命中。',
          20 => '自然 20，重击。请在受伤入口结算。',
          _ =>
            data['criticalOnHit'] == true
                ? '确认命中后按重击结算，并在受伤入口录入伤害。'
                : '确认命中后，请在受伤入口录入伤害。',
        }),
      ],
    );
  }

  Future<void> _minimum(
    BuildContext context, {
    required bool start,
    required bool current,
  }) async {
    var minimum = current;
    final fields = await settlementDialog(
      context,
      title: start ? '进入秩序恍惚' : '秩序恍惚 · 低骰处理',
      submit: start ? '开始恍惚' : '保存处理方式',
      fields: (refresh) => [
        settlementCheck('自身 d20 低于 10 时按 10 处理', minimum, (value) {
          minimum = value;
          refresh();
        }),
        note('此选项影响接下来的攻击、检定和豁免，原始骰点仍会保留。'),
      ],
      selection: () => {'applyMinimum': minimum},
    );
    if (context.mounted && fields != null)
      await command(start ? 'trance-of-order' : 'trance-minimum', fields);
  }

  Future<void> _time(BuildContext context) async {
    int? seconds = 60;
    final fields = await settlementDialog(
      context,
      title: '秩序恍惚 · 游戏时间',
      submit: '推进游戏时间',
      fields: (refresh) => [
        note('经过的游戏时间同时计入其他持续效果。'),
        settlementInput(
          '经过秒数',
          (value) {
            seconds = int.tryParse(value);
            refresh();
          },
          initial: '60',
          numeric: true,
          limit: 7,
        ),
      ],
      selection: () {
        final elapsed = seconds;
        return elapsed != null && elapsed > 0 && elapsed <= 2592000
            ? {'seconds': elapsed, 'elapsedInGame': true}
            : null;
      },
    );
    if (context.mounted && fields != null) await command('trance-time', fields);
  }

  Future<void> _incoming(BuildContext context) async {
    var attacker = '', mode = 'normal', visible = false, ignore = false;
    int? modifier = 0;
    double? distance = 5;
    Future<Json>? plan;
    Json? selection() {
      final feet = distance, bonus = modifier;
      if (attacker.isEmpty ||
          feet == null ||
          !feet.isFinite ||
          feet < 0 ||
          feet > 100000 ||
          bonus == null ||
          bonus.abs() > 1000)
        return null;
      return {
        'attacker': attacker,
        'modifier': bonus,
        'distance': feet,
        'otherMode': mode,
        'visibleAttacker': visible,
        'ignoreInvisibility': ignore,
      };
    }

    void refreshPlan(VoidCallback refresh) {
      final fields = selection();
      plan = fields == null ? null : preview(fields);
      refresh();
    }

    final result = await settlementDialog(
      context,
      title: '对本人的攻击',
      submit: '掷命中骰',
      fields: (refresh) => [
        settlementInput('攻击者', (value) {
          attacker = value.trim();
          visible = false;
          refreshPlan(refresh);
        }),
        settlementInput(
          '攻击者命中调整值',
          (value) {
            modifier = value.trim().isEmpty ? 0 : int.tryParse(value);
            refreshPlan(refresh);
          },
          initial: '0',
          numeric: true,
          signed: true,
          limit: 5,
        ),
        settlementInput(
          '攻击者距离（尺）',
          (value) {
            distance = double.tryParse(value);
            refreshPlan(refresh);
          },
          initial: '5',
          numeric: true,
          decimal: true,
          limit: 10,
        ),
        selector(
          '攻击者与场景的其他优势或劣势',
          mode,
          const {
            'normal': '无',
            'advantage': '优势',
            'disadvantage': '劣势',
            'both': '两者都有',
          },
          (value) {
            mode = value ?? 'normal';
            refreshPlan(refresh);
          },
        ),
        settlementCheck('我可以看见攻击者（用于闪避）', visible, (value) {
          visible = value;
          refreshPlan(refresh);
        }),
        settlementCheck('本次忽略我的隐形收益', ignore, (value) {
          ignore = value;
          refreshPlan(refresh);
        }),
        if (plan != null)
          FutureBuilder(
            future: plan,
            builder: (context, snapshot) {
              if (snapshot.connectionState != ConnectionState.done)
                return const LinearProgressIndicator();
              if (!snapshot.hasData) return note('未能预览本次攻击。掷骰时会按当前状态结算。');
              return _plan(snapshot.data!);
            },
          ),
      ],
      selection: selection,
    );
    if (context.mounted && result != null)
      await command('trance-incoming', result);
  }

  Widget _plan(Json plan) {
    String sources(String field) {
      final ids = jsonList(plan[field]);
      return ids.isEmpty
          ? '无'
          : ids.map((id) => _sourceNames[id] ?? '$id').join('、');
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        note('优势来源 · ${sources('advantageSources')}'),
        note('劣势来源 · ${sources('disadvantageSources')}'),
        if (plan['tranceId'] != null) note('秩序恍惚使攻击者的优势失效，劣势仍然生效。'),
        Tag(switch (plan['mode']) {
          'advantage' => '2d20 · 取高',
          'disadvantage' => '2d20 · 取低',
          _ => '1d20',
        }, color: arcane),
      ],
    );
  }
}
