import 'package:flutter/material.dart';

import 'character.dart';
import 'native_spell_cast.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'native_stunning_save.dart';
import 'native_weapon_strike.dart';
import 'native_ranger_widgets.dart';
import 'theme.dart';

const _outcomes = {
  'hit': '命中',
  'critical': '重击',
  'miss': '未命中',
  'spell': '已替换为戏法',
  'maneuver': '特殊攻击已结算',
  'skipped': '已放弃',
};

class NativeAttackActions extends StatefulWidget {
  const NativeAttackActions({
    super.key,
    required this.view,
    required this.character,
    required this.command,
    required this.busy,
    this.castId,
  });
  final Json view, character;
  final SettleSpell command;
  final bool busy;
  final Object? castId;

  @override
  State<NativeAttackActions> createState() => _NativeAttackActionsState();
}

class _NativeAttackActionsState extends State<NativeAttackActions> {
  int? index;
  String? preferredWeapon;
  Json get view => widget.view;
  Json get combat => jsonMap(view['classActions']);
  Json get actions => jsonMap(combat['attackActions']);
  Json get state => jsonMap(actions['state']);
  Json get action => jsonMap(state['action']);
  Json get casting => jsonMap(view['spellCasting']);
  List<Json> get rangerWindows => records(jsonMap(combat['ranger'])['slayer']);
  List<Json> get weapons => records(actions['weapons']);
  bool get charmed => casting['charmed'] == true;

  @override
  void didUpdateWidget(NativeAttackActions oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (index case final int selected) {
      final oldAction = jsonMap(
        jsonMap(
          jsonMap(
            jsonMap(oldWidget.view['classActions'])['attackActions'],
          )['state'],
        )['action'],
      );
      final old = records(oldAction['strikes']).elementAtOrNull(selected);
      final current = records(action['strikes']).elementAtOrNull(selected);
      if (oldAction['id'] != action['id'] ||
          current == null ||
          old?['damageId'] == null && current['damageId'] != null)
        index = null;
    }
  }

  @override
  Widget build(BuildContext context) {
    if (actions.isEmpty) return const SizedBox.shrink();
    final magic = jsonMap(state['magic']);
    final visibleMagic =
        magic.isNotEmpty &&
        (widget.castId == null || widget.castId == magic['id']);
    if (widget.castId != null && !visibleMagic) return const SizedBox.shrink();
    final strikes = records(action['strikes']);
    final pending =
        action['expired'] != true &&
        strikes.any((strike) => strike['damageId'] == null);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (widget.castId == null)
          V4Panel(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                PanelTitle(
                  Icons.gpp_good_outlined,
                  '攻击动作 · 通常 ${jsonMap(actions['profile'])['count']} 击',
                  color: arcane,
                ),
                if (actions['polymorphed'] == true)
                  note('当前形态无法开始新的武器攻击。')
                else if (actions['formPending'] == true)
                  note('先在形态行动里结算当前天然攻击。'),
                actionButton(
                  '开始攻击动作',
                  widget.busy ||
                          pending ||
                          actions['canStart'] != true ||
                          records(actions['actionSources']).isEmpty
                      ? null
                      : () => _start(context),
                  primary: true,
                ),
                if (strikes.isNotEmpty) _sequence(context, strikes),
              ],
            ),
          ),
        if (visibleMagic)
          V4Panel(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                PanelTitle(
                  Icons.auto_awesome_outlined,
                  '${'${magic['featureId']}'.contains('battle-magic') ? '战斗魔法' : '战争魔法'} · 附赠攻击',
                  color: arcane,
                ),
                note('本次施放 ${magic['spellName']} 后，可用附赠动作进行一次武器攻击。'),
                if (magic['expired'] == true)
                  note('本次附赠攻击已到期。')
                else
                  _attackRow(
                    context,
                    magic,
                    jsonMap(magic['strike']),
                    0,
                    source: 'magic',
                    blocked: actions['magicReady'] != true,
                  ),
              ],
            ),
          ),
      ],
    );
  }

  Widget _sequence(BuildContext context, List<Json> strikes) {
    final next = strikes.indexWhere((strike) => strike['damageId'] == null);
    final selected = index ?? (next < 0 ? strikes.length - 1 : next);
    final done = strikes.where((strike) => strike['damageId'] != null).length;
    final blocked = action['expired'] == true || actions['canContinue'] != true;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Divider(),
        note('本次攻击动作 · 已结算 $done / ${strikes.length} 击', color: arcane),
        if (action['expired'] == true) note('这次攻击动作已到期。'),
        if (action['pactOnly'] != null) note('本次攻击限用选定的契约武器。'),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            for (final (offset, strike) in strikes.indexed)
              ChoiceChip(
                label: Text(
                  '第 ${offset + 1} 击${strike['damageId'] == null ? '' : ' ✓'}',
                ),
                selected: selected == offset,
                onSelected: (_) => setState(() => index = offset),
              ),
          ],
        ),
        _attackRow(
          context,
          action,
          strikes[selected],
          selected,
          source: 'action',
          blocked: blocked,
        ),
        for (final window in rangerWindows)
          if (window['rollId'] != strikes[selected]['damageId'] &&
              strikes.any((strike) => strike['damageId'] == window['rollId']))
            NativeFoeSlayerWindow(
              key: ValueKey(window['rollId']),
              window: window,
              command: widget.command,
              busy: widget.busy,
            ),
        for (final stun in records(jsonMap(combat['monk'])['stuns']))
          if (stun['id'] != strikes[selected]['damageId'] &&
              strikes.any((strike) => strike['damageId'] == stun['id']))
            NativeStunningSave(
              stun: stun,
              command: widget.command,
              busy: widget.busy,
            ),
        if (next >= 0)
          actionButton(
            '结束攻击动作',
            widget.busy || blocked
                ? null
                : () async {
                    if (await confirm(
                          context,
                          '结束攻击动作',
                          '确认放弃剩余 ${strikes.length - done} 击。',
                          action: '结束',
                        ) &&
                        context.mounted) {
                      await widget.command('finish-attack-action', {
                        'sequenceId': action['id'],
                      });
                    }
                  },
          ),
      ],
    );
  }

  Widget _attackRow(
    BuildContext context,
    Json sequence,
    Json strike,
    int offset, {
    required String source,
    required bool blocked,
  }) {
    if (strike['damageId'] != null) {
      final damage = records(view['history'])
          .where(
            (row) => row['id'] == strike['damageId'] && row['kind'] == 'damage',
          )
          .firstOrNull;
      final stun = records(
        jsonMap(combat['monk'])['stuns'],
      ).where((row) => row['id'] == strike['damageId']).firstOrNull;
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          note(
            '${_outcomes[strike['outcome']] ?? '已结算'}${damage == null ? '' : ' · ${damage['total']} 点伤害'}',
            color: success,
          ),
          for (final window in rangerWindows)
            if (window['rollId'] == strike['damageId'])
              NativeFoeSlayerWindow(
                key: ValueKey(window['rollId']),
                window: window,
                command: widget.command,
                busy: widget.busy,
              ),
          if (stun != null)
            NativeStunningSave(
              stun: stun,
              command: widget.command,
              busy: widget.busy,
            ),
        ],
      );
    }
    if (strike['formSource'] != null) return note('本击使用天然武器，请在形态行动中继续结算。');
    final rolled = strike['attackId'] != null;
    final choices = weapons
        .where(
          (row) =>
              (sequence['pactOnly'] == null ||
                  row['sourceId'] == sequence['pactOnly']) &&
              (source != 'magic' ||
                  jsonMap(
                        jsonMap(row['preset'])['weaponOptions'],
                      )['flourish'] ==
                      null),
        )
        .toList();
    final selected = rolled
        ? choices
              .where(
                (row) =>
                    row['sourceId'] == strike['weaponId'] &&
                    jsonMap(row['preset'])['id'] == strike['presetId'],
              )
              .firstOrNull
        : choices.where((row) => row['id'] == preferredWeapon).firstOrNull ??
              choices
                  .where(
                    (row) => row['equipped'] == true && row['preset'] == null,
                  )
                  .firstOrNull ??
              choices.firstOrNull;
    final inactive = widget.busy || blocked;
    final alternative =
        !rolled &&
        source == 'action' &&
        sequence['source'] != 'haste' &&
        sequence['pactOnly'] == null;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (source == 'action' &&
            !rolled &&
            jsonMap(jsonMap(combat['druid'])['shape']).isNotEmpty)
          note('天然武器可以在形态行动中占用这次攻击动作的一击。'),
        if (selected == null)
          note(rolled ? '本击的原武器或预设暂不可用。' : '没有可用武器。')
        else ...[
          if (rolled)
            note('本击武器 · ${ruleName(selected)}')
          else
            selector(
              '本击武器或预设',
              '${selected['id']}',
              {for (final row in choices) '${row['id']}': ruleName(row)},
              (value) => setState(() => preferredWeapon = value),
            ),
          NativeWeaponStrike(
            key: ValueKey((sequence['id'], offset, selected['id'])),
            row: selected,
            view: view,
            command: widget.command,
            busy: inactive,
            sequence: WeaponSequenceStrike(
              '${sequence['id']}',
              source,
              offset,
              strike,
            ),
          ),
        ],
        if (alternative)
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              actionButton(
                '擒抱或推撞',
                inactive ? null : () => _maneuver(context, sequence, offset),
              ),
              if (sequence['cantripUsed'] != true &&
                  combat['raging'] != true &&
                  records(actions['cantrips']).isNotEmpty)
                actionButton(
                  '替换为单动作戏法',
                  inactive ? null : () => _cantrip(context, sequence, offset),
                ),
            ],
          ),
      ],
    );
  }

  Future<void> _start(BuildContext context) async {
    final sources = records(actions['actionSources']);
    final profile = jsonMap(actions['profile']);
    String? choice = sources.firstOrNull?['id'] as String?;
    var reason = '', pact = '';
    var ready = view['turnMode'] != 'tracked';
    Json source() => sources.firstWhere(
      (row) => row['id'] == choice,
      orElse: () => const {},
    );
    bool usePact() =>
        profile['thirsting'] == true &&
        integer(profile['count']) < 2 &&
        source()['source'] != 'haste';
    final data = await settlementDialog(
      context,
      title: '开始攻击动作',
      submit: '开始逐击结算',
      fields: (refresh) => [
        selector(
          '攻击动作来源',
          choice,
          {for (final row in sources) '${row['id']}': ruleName(row)},
          (value) {
            choice = value;
            ready = view['turnMode'] != 'tracked';
            refresh();
          },
        ),
        if (choice == 'other')
          settlementInput('额外动作的规则来源或桌上判定', (value) {
            reason = value.trim();
            refresh();
          }),
        if (usePact())
          selector(
            '渴血之刃 · 本次契约武器',
            pact,
            {
              '': '普通攻击',
              for (final weapon in records(actions['pactWeapons']))
                '${weapon['id']}': ruleName(weapon),
            },
            (value) {
              pact = value ?? '';
              refresh();
            },
          ),
        note(
          '本次分别结算 ${source()['source'] == 'haste'
              ? 1
              : usePact() && pact.isNotEmpty
              ? 2
              : integer(profile['count'], 1)} 击。',
        ),
        if (view['turnMode'] == 'tracked')
          settlementCheck('确认所选动作在本回合可用', ready, (value) {
            ready = value;
            refresh();
          }),
      ],
      selection: () {
        final selected = source();
        if (!ready || selected.isEmpty || choice == 'other' && reason.isEmpty)
          return null;
        return {
          'source': selected['source'],
          'actionAvailable': true,
          'reason': choice == 'other' ? reason : '${selected['reason'] ?? ''}',
          if (selected['wildActionId'] != null)
            'wildActionId': selected['wildActionId'],
          if (usePact() && pact.isNotEmpty) 'pactWeaponId': pact,
        };
      },
    );
    if (context.mounted && data != null)
      await widget.command('start-attack-action', data);
  }

  Future<void> _maneuver(
    BuildContext context,
    Json sequence,
    int offset,
  ) async {
    final sizes = {
      for (final entry in records(actions['allowedSizes']))
        '${entry['id']}': ruleName(entry),
    };
    var maneuver = 'grapple', outcome = 'success', target = '';
    String? size;
    var ready = false, notCharmer = false;
    final data = await settlementDialog(
      context,
      title: '第 ${offset + 1} 击 · 擒抱或推撞',
      submit: '登记对抗结果',
      fields: (refresh) => [
        selector('特殊攻击', maneuver, const {'grapple': '擒抱', 'shove': '推撞'}, (
          value,
        ) {
          maneuver = value ?? 'grapple';
          refresh();
        }),
        settlementInput('特殊攻击目标', (value) {
          target = value.trim();
          ready = false;
          notCharmer = false;
          refresh();
        }),
        if (actions['size'] != null) note('按当前体型筛选可擒抱或推撞的目标。'),
        selector('目标体型', size, sizes, (value) {
          size = value;
          ready = false;
          refresh();
        }),
        selector('桌上对抗结果', outcome, const {'success': '成功', 'failure': '失败'}, (
          value,
        ) {
          outcome = value ?? 'success';
          refresh();
        }),
        settlementCheck('已核对目标体型、触及范围、空手要求与对抗结果', ready, (value) {
          ready = value;
          refresh();
        }),
        if (charmed)
          settlementCheck('目标不是魅惑我的生物', notCharmer, (value) {
            notCharmer = value;
            refresh();
          }),
      ],
      selection: () =>
          ready &&
              target.isNotEmpty &&
              (actions['size'] == null || size != null) &&
              (!charmed || notCharmer)
          ? {
              'sequenceId': sequence['id'],
              'index': offset,
              'maneuver': maneuver,
              'target': target,
              if (size != null) 'targetSize': size,
              'outcome': outcome,
              'resolvedAtTable': true,
              'targetNotCharmer': notCharmer,
            }
          : null,
    );
    if (context.mounted && data != null)
      await widget.command('sequence-maneuver', data);
  }

  Future<void> _cantrip(BuildContext context, Json sequence, int offset) async {
    final list = records(actions['cantrips']);
    final classNames = {
      for (final row in records(widget.character['classes']))
        row['class_id']:
            '${row['class_name_zh'] ?? row['class_name_en'] ?? row['class_id']}',
    };
    String? spellId, castingClass;
    Json spell() =>
        list.firstWhere((row) => row['id'] == spellId, orElse: () => const {});
    final answer = await settlementDialog(
      context,
      title: '剑咏 · 以戏法替换第 ${offset + 1} 击',
      submit: '选择戏法',
      fields: (refresh) => [
        selector(
          '替换戏法',
          spellId,
          {for (final row in list) '${row['id']}': ruleName(row)},
          (value) {
            spellId = value;
            final sources = jsonList(spell()['sources']);
            castingClass = sources.length == 1 ? '${sources.single}' : null;
            refresh();
          },
        ),
        if (jsonList(spell()['sources']).length > 1)
          selector(
            '施法职业',
            castingClass,
            {
              for (final source in jsonList(spell()['sources']))
                '$source': classNames[source] ?? '$source',
            },
            (value) {
              castingClass = value;
              refresh();
            },
          ),
      ],
      selection: () =>
          spell().isNotEmpty &&
              (jsonList(spell()['sources']).length < 2 || castingClass != null)
          ? spell()
          : null,
    );
    if (!context.mounted || answer == null) return;
    final preset = jsonMap(answer['preset']);
    final targets = jsonMap(answer['defaultTargets']);
    final fields = {
      'spellId': answer['spellId'],
      'attackReplacement': {'sequenceId': sequence['id'], 'index': offset},
      if (castingClass != null) 'castingClass': castingClass,
      if (preset['id'] != null) 'presetId': preset['id'],
      if (targets.isNotEmpty) 'targets': targets,
    };
    final selection = needsCastOptions(answer, fields, casting)
        ? await castSpellOptions(
            context,
            answer,
            casting,
            fields,
            null,
            '${widget.character['name']}',
          )
        : fields;
    if (context.mounted && selection != null)
      await widget.command('cast-spell', selection);
  }
}
