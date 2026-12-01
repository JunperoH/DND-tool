import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

const _auraModes = {'awe': '敬畏 · 魅惑', 'fear': '恐惧 · 恐慌'};

class NativeDraconicPresence extends StatefulWidget {
  const NativeDraconicPresence({
    super.key,
    required this.view,
    required this.command,
    required this.busy,
  });
  final Json view;
  final SettleSpell command;
  final bool busy;

  @override
  State<NativeDraconicPresence> createState() => _NativeDraconicPresenceState();
}

class _NativeDraconicPresenceState extends State<NativeDraconicPresence> {
  String? targetId;
  Json get combat => jsonMap(widget.view['classActions']);
  Json get sorcerer => jsonMap(combat['sorcerer']);
  Json get presence => jsonMap(sorcerer['presence']);

  @override
  Widget build(BuildContext context) {
    final aura = jsonMap(presence['aura']);
    final targets = records(presence['targets']);
    final target =
        targets.where((row) => row['id'] == targetId).firstOrNull ??
        targets.firstOrNull;
    final active = presence['active'] == true;
    final sources = records(sorcerer['actionSources']);
    final points = integer(sorcerer['availablePoints']);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const PanelTitle(Icons.flare_outlined, '龙族存在', color: arcane),
        note('消耗 5 术法点，专注维持至多 1 分钟。敌对生物在 60 尺内开始回合时掷感知豁免。'),
        Tag(
          '术法点剩余 $points · 感知 DC ${aura['dc'] ?? presence['dc'] ?? '—'}',
          color: arcane,
        ),
        actionButton(
          '开启龙族灵光',
          widget.busy ||
                  points < 5 ||
                  sources.isEmpty ||
                  combat['raging'] == true
              ? null
              : () => _start(context, sources),
          primary: true,
        ),
        if (aura.isNotEmpty) ...[
          const Divider(),
          Tag(
            '${_auraModes[aura['mode']] ?? '龙族灵光'} · ${active ? '剩余 ${aura['remaining']} 秒' : '已结束'}',
            color: active ? arcane : muted,
          ),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              if (active) ...[
                actionButton(
                  '登记敌对目标',
                  widget.busy || targets.length >= 100
                      ? null
                      : () => _target(context, targets),
                ),
                actionButton(
                  '结束灵光专注',
                  widget.busy ? null : () => _end(context),
                ),
              ],
              actionButton('推进游戏时间', widget.busy ? null : () => _time(context)),
            ],
          ),
        ],
        if (target != null) ...[
          selector('灵光目标', '${target['id']}', {
            for (final row in targets) '${row['id']}': '${row['name']}',
          }, (value) => setState(() => targetId = value)),
          _targetState(context, aura, target, active),
        ],
      ],
    );
  }

  Widget _targetState(
    BuildContext context,
    Json aura,
    Json target,
    bool active,
  ) {
    final immunity = integer(target['immuneSeconds']);
    final saves = records(target['saves']);
    final affected = active && target['affectedBy'] == aura['id'];
    final state = immunity > 0
        ? '灵光免疫 · 剩余 $immunity 秒'
        : affected
        ? (aura['mode'] == 'awe' ? '被你的灵光魅惑' : '因你的灵光恐慌')
        : '未受灵光状态影响';
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        note(state, color: affected ? danger : arcane),
        if (active && immunity == 0 && saves.length < 200)
          actionButton(
            '登记回合开始的感知豁免',
            widget.busy
                ? null
                : () => _save(context, aura, target, saves.length + 1),
            primary: true,
          ),
        if (saves.isNotEmpty) ...[
          const Divider(),
          for (final (offset, save) in saves.reversed.take(5).indexed)
            _receipt(save, saves.length - offset),
        ],
      ],
    );
  }

  Widget _receipt(Json save, int number) {
    final roll = jsonMap(save['roll']);
    return note(
      [
        '第 $number 次 · ${save['total']} / DC ${save['dc']}',
        if (save['success'] == true)
          '成功并获得 24 小时免疫'
        else if (save['conditionImmune'] == true)
          '豁免失败，但免疫该状态'
        else
          save['auraMode'] == 'awe' ? '失败 · 魅惑' : '失败 · 恐慌',
        if (roll.isNotEmpty)
          'd20 [${jsonList(roll['dice']).join(' / ')}] ${signed(integer(roll['bonus']))}',
        if ('${roll['note'] ?? ''}'.isNotEmpty) '${roll['note']}',
      ].join(' · '),
    );
  }

  Future<void> _start(BuildContext context, List<Json> sources) async {
    var mode = 'awe', source = '${sources.first['id']}';
    final concentration = '${widget.view['concentration'] ?? ''}';
    var replace = false;
    final fields = await settlementDialog(
      context,
      title: '龙族存在 · 开启灵光',
      submit: '消耗 5 术法点',
      fields: (refresh) => [
        selector('灵光类型', mode, _auraModes, (value) {
          mode = value ?? 'awe';
          refresh();
        }),
        selector(
          '动作来源',
          source,
          {for (final row in sources) '${row['id']}': ruleName(row)},
          (value) {
            if (value != null) source = value;
            refresh();
          },
        ),
        if (concentration.isNotEmpty)
          settlementCheck('结束当前专注并替换为龙族灵光', replace, (value) {
            replace = value;
            refresh();
          }),
      ],
      selection: () {
        if (concentration.isNotEmpty && !replace) return null;
        final chosen = sources.firstWhere((row) => row['id'] == source);
        return {
          'mode': mode,
          'source': chosen['source'],
          'actionAvailable': true,
          'replaceConcentration': replace,
          if (chosen['wildActionId'] != null)
            'wildActionId': chosen['wildActionId'],
        };
      },
    );
    if (context.mounted && fields != null)
      await widget.command('draconic-presence', fields);
  }

  Future<void> _target(BuildContext context, List<Json> targets) async {
    var name = '';
    final fields = await settlementDialog(
      context,
      title: '龙族灵光 · 敌对目标',
      submit: '登记目标',
      fields: (refresh) => [
        settlementInput('敌对生物名称（选填）', (value) {
          name = value.trim();
          refresh();
        }),
        if (targets.any(
          (row) => '${row['name']}'.toLowerCase() == name.toLowerCase(),
        ))
          note('该生物已有记录，请选择原目标。', color: danger),
      ],
      selection: () =>
          targets.every(
            (row) => '${row['name']}'.toLowerCase() != name.toLowerCase(),
          )
          ? {
              'name': tableTargetName(
                name,
                context.language,
                number: 1,
                existing: targets.map((row) => '${row['name']}'),
              ),
            }
          : null,
    );
    if (context.mounted && fields != null)
      await widget.command('presence-target', fields);
  }

  Future<void> _save(
    BuildContext context,
    Json aura,
    Json target,
    int number,
  ) async {
    var format = 'roll', mode = 'normal', reason = '';
    var confirmed = false, immune = false;
    int? bonus = 0, total;
    final fields = await settlementDialog(
      context,
      title: '${target['name']} · 龙族灵光',
      submit: '结算感知豁免',
      fields: (refresh) => [
        note(
          '第 $number 次感知豁免 · DC ${aura['dc']} · ${_auraModes[aura['mode']]}',
        ),
        selector('豁免来源', format, const {'roll': '应用内掷骰', 'total': '桌上结算总值'}, (
          value,
        ) {
          format = value ?? 'roll';
          refresh();
        }),
        if (format == 'roll') ...[
          selector('目标投掷方式', mode, settlementModes, (value) {
            mode = value ?? 'normal';
            refresh();
          }),
          settlementInput(
            '感知豁免调整值',
            (value) {
              bonus = value.trim().isEmpty ? 0 : int.tryParse(value);
              refresh();
            },
            initial: '${bonus ?? ''}',
            numeric: true,
            signed: true,
            limit: 4,
          ),
          settlementInput(
            '调整依据（选填）',
            (value) {
              reason = value.trim();
              refresh();
            },
            limit: 300,
            initial: reason,
          ),
        ] else
          settlementInput(
            '感知豁免最终总值',
            (value) {
              total = int.tryParse(value);
              refresh();
            },
            initial: '${total ?? ''}',
            numeric: true,
            signed: true,
            limit: 4,
          ),
        settlementCheck('该敌对生物正在 60 尺内开始回合', confirmed, (value) {
          confirmed = value;
          refresh();
        }),
        settlementCheck(
          '目标免疫${aura['mode'] == 'awe' ? '魅惑' : '恐慌'}状态',
          immune,
          (value) {
            immune = value;
            refresh();
          },
        ),
      ],
      selection: () {
        final value = format == 'roll' ? bonus : total;
        if (!confirmed || value == null || value.abs() > 100) return null;
        return {
          'targetId': target['id'],
          'auraId': aura['id'],
          'number': number,
          'hostileTurnStartsWithin60': true,
          'conditionImmune': immune,
          if (format == 'roll') ...{
            'advantage': mode == 'advantage',
            'disadvantage': mode == 'disadvantage',
            'bonus': value,
            'note': reason,
          } else
            'total': value,
        };
      },
    );
    if (context.mounted && fields != null)
      await widget.command(
        format == 'roll' ? 'presence-roll-save' : 'presence-save',
        fields,
      );
  }

  Future<void> _end(BuildContext context) async {
    if (await confirm(
          context,
          '结束龙族灵光',
          '结束专注并解除灵光施加的状态。已登记的豁免免疫继续计时。',
          action: '结束',
        ) &&
        context.mounted)
      await widget.command('presence-end', {});
  }

  Future<void> _time(BuildContext context) async {
    final fields = await settleElapsedTime(context, '龙族灵光 · 游戏时间');
    if (context.mounted && fields != null)
      await widget.command('presence-time', fields);
  }
}
