import 'package:flutter/material.dart';

import 'character.dart';
import 'native_genius.dart';
import 'native_infusion_attunement.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

const _otherModes = {
  'normal': '无',
  'advantage': '优势',
  'disadvantage': '劣势',
  'both': '两者都有',
};
const _surprise = {
  'none': '未受突袭',
  'prevented': '已免于突袭',
  'active': '正受突袭',
  'ended': '突袭限制已结束',
};

class NativeInitiative extends StatefulWidget {
  const NativeInitiative({
    super.key,
    required this.view,
    required this.command,
    required this.turnMode,
    required this.busy,
    this.quick = false,
    this.openRest,
  });

  final Json view;
  final SettleSpell command;
  final Future<bool> Function(String mode) turnMode;
  final bool busy, quick;
  final VoidCallback? openRest;

  @override
  State<NativeInitiative> createState() => _NativeInitiativeState();
}

class _NativeInitiativeState extends State<NativeInitiative> {
  String otherMode = 'normal';
  Json get data => jsonMap(widget.view['initiative']);
  bool get manual => widget.view['turnMode'] != 'tracked';
  bool get ready => !widget.busy && data['canRoll'] == true;

  String _formula(String picked, {bool fear = false, int extra = 0}) {
    final mode = records(data['modes'])
        .where((row) => row['id'] == picked)
        .firstOrNull?[fear ? 'visibleFear' : 'normally'];
    final dice = switch (mode) {
      'advantage' => '2d20kh1',
      'disadvantage' => '2d20kl1',
      _ => '1d20',
    };
    return '$dice ${signed(integer(data['bonus']) + extra)}';
  }

  @override
  Widget build(BuildContext context) {
    if (data.isEmpty) return const SizedBox.shrink();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (widget.quick && manual) ...[
          selector(
            '额外优势或劣势',
            otherMode,
            _otherModes,
            (value) => setState(() => otherMode = value ?? 'normal'),
          ),
          note(_formula(otherMode), color: arcane),
          actionButton(
            '掷先攻',
            ready
                ? () => widget.command('roll-initiative', {
                    'newCombat': true,
                    'tabletopOnly': true,
                    'surprised': false,
                    'otherMode': otherMode,
                  })
                : null,
            primary: true,
          ),
          if (jsonMap(data['latest']) case final latest when latest.isNotEmpty)
            _result(
              jsonMap(latest['result']),
              integer(latest['bonus']),
              integer(latest['floor'], 1),
            ),
          ExpansionTile(
            tilePadding: EdgeInsets.zero,
            title: const Text('突袭与场景选项'),
            children: [_encounter(context)],
          ),
        ] else
          _encounter(context),
      ],
    );
  }

  Widget _result(Json result, int bonus, int floor) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      Tag(
        '先攻 ${result['total']} · ${jsonList(result['dice']).join(' / ')} ${signed(bonus)}',
        color: success,
      ),
      if (floor > 1) note('保留原始 d20。低于 $floor 的结果按 $floor 计算。'),
    ],
  );

  Widget _encounter(BuildContext context) {
    final encounter = jsonMap(data['encounter']);
    final helm = jsonMap(data['helm']);
    final genius = jsonMap(data['genius']);
    final active = encounter['surprise'] == 'active';
    final savedHelm = jsonMap(encounter['helm']);
    final result = jsonMap(encounter['result']);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const PanelTitle(Icons.bolt_outlined, '先攻与突袭', color: arcane),
        if (encounter.isEmpty) ...[
          if (helm.isNotEmpty)
            note('警觉头盔 · 先攻优势${helm['protects'] == true ? ' · 免于突袭' : ''}'),
          if (data['tides'] == true) note('本次先攻已选用混乱之潮，掷骰时消耗。'),
          if (integer(data['floor'], 1) > 1)
            note('秩序恍惚 · d20 最低按 ${data['floor']} 计算。'),
          actionButton(
            '开始战斗并记录突袭',
            ready ? () => _roll(context) : null,
            primary: true,
          ),
        ] else ...[
          _result(
            result,
            integer(result['bonus']),
            integer(result['d20Minimum'], 1),
          ),
          if (encounter['tidesOfChaos'] == true) note('本次先攻已使用混乱之潮。'),
          Tag(
            _surprise[encounter['surprise']] ?? '已登记战斗',
            color: active ? danger : arcane,
          ),
          if (savedHelm.isNotEmpty) note('掷骰时已穿戴并调谐 ${ruleName(savedHelm)}。'),
          if ('${encounter['otherProtection'] ?? ''}'.isNotEmpty)
            note('防突袭依据 · ${encounter['otherProtection']}'),
          if (active) ...[
            note('第一回合结束前无法移动、采取动作、附赠动作或反应。'),
            if (manual)
              actionButton(
                '启用回合追踪',
                widget.busy ? null : () => widget.turnMode('tracked'),
              )
            else if (encounter['firstTurnStarted'] == true)
              actionButton(
                '结束我的第一回合',
                widget.busy ? null : () => widget.command('next-turn', {}),
              )
            else
              actionButton(
                '我的第一回合开始',
                widget.busy ? null : () => widget.command('start-own-turn', {}),
              ),
          ],
          if (genius.isNotEmpty)
            actionButton(
              '反应 · 灵光一闪 ${signed(integer(genius['bonus']))}',
              widget.busy || genius['usable'] != true
                  ? null
                  : () => applyGeniusAfter(
                      context,
                      widget.command,
                      {
                        'kind': 'check',
                        'checkId': genius['checkId'],
                        'resultId': genius['resultId'],
                      },
                      integer(result['total']),
                      integer(genius['bonus']),
                    ),
            ),
          actionButton(
            '结束战斗记录',
            widget.busy
                ? null
                : () async {
                    if (await confirm(
                          context,
                          '结束战斗记录',
                          '确认本次战斗已经结束。',
                          action: '结束',
                        ) &&
                        context.mounted)
                      await widget.command('close-initiative-encounter', {
                        'encounterId': encounter['id'],
                        'combatEnded': true,
                      });
                  },
          ),
        ],
        NativeInfusionAttunementFor(
          view: widget.view,
          kind: 'helm-of-awareness',
          command: widget.command,
          busy: widget.busy,
          openRest: widget.openRest,
        ),
      ],
    );
  }

  Future<void> _roll(BuildContext context) async {
    var confirmed = false, surprised = false, fear = false;
    var mode = 'normal', protection = '', reason = '';
    int? extra = 0;
    final selection = await settlementDialog(
      context,
      title: '开始战斗 · 先攻与突袭',
      submit: '掷先攻并记录突袭',
      fields: (refresh) => [
        settlementCheck('正在开始一场新战斗', confirmed, (value) {
          confirmed = value;
          refresh();
        }),
        settlementCheck('由 DM 判定我将受到突袭', surprised, (value) {
          surprised = value;
          refresh();
        }),
        if (surprised)
          settlementInput(
            '其他防突袭依据（选填）',
            (value) => protection = value.trim(),
            limit: 200,
          ),
        selector('其他优势或劣势来源', mode, _otherModes, (value) {
          mode = value ?? 'normal';
          refresh();
        }),
        settlementCheck('恐惧来源在视线内', fear, (value) {
          fear = value;
          refresh();
        }),
        settlementInput(
          '额外加值',
          (value) {
            extra = value.trim().isEmpty ? 0 : int.tryParse(value.trim());
            refresh();
          },
          initial: '0',
          limit: 5,
          numeric: true,
          signed: true,
        ),
        if (extra != null && extra != 0)
          settlementInput('额外加值依据', (value) {
            reason = value.trim();
            refresh();
          }, limit: 200),
        note(
          _formula(mode, fear: fear, extra: extra ?? 0),
          color: arcane,
        ),
      ],
      selection: () {
        final bonus = extra;
        if (!confirmed ||
            bonus == null ||
            bonus.abs() > 1000 ||
            bonus != 0 && reason.isEmpty)
          return null;
        return {
          'newCombat': true,
          'surprised': surprised,
          'otherMode': mode,
          'fearSourceVisible': fear,
          'otherProtection': surprised ? protection : '',
          'extraBonus': bonus,
          'extraReason': bonus == 0 ? '' : reason,
        };
      },
    );
    if (context.mounted && selection != null)
      await widget.command('roll-initiative', selection);
  }
}
