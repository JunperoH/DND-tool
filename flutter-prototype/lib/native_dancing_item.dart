import 'package:flutter/material.dart';

import 'character.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

const _orders = {'dodge': '闪避', 'slam': '力场猛击', 'other': '其他动作'};
const _conditions = {
  'blinded': '目盲',
  'charmed': '魅惑',
  'deafened': '耳聋',
  'frightened': '恐慌',
  'grappled': '擒抱',
  'incapacitated': '失能',
  'invisible': '隐形',
  'paralyzed': '麻痹',
  'petrified': '石化',
  'poisoned': '中毒',
  'prone': '倒地',
  'restrained': '束缚',
  'stunned': '震慑',
  'unconscious': '昏迷',
  'exhaustion': '力竭',
  'form-change': '形态变化',
};

class DancingOrderDraft {
  String action = 'slam', detail = '';
  Json? get payload => action == 'other' && detail.isEmpty
      ? null
      : {'action': action, 'detail': action == 'other' ? detail : ''};

  List<Widget> fields(VoidCallback refresh) => [
    selector('物品命令', action, _orders, (value) {
      action = value ?? 'slam';
      refresh();
    }),
    if (action == 'other')
      settlementInput('要执行的动作', (value) {
        detail = value.trim();
        refresh();
      }, initial: detail),
  ];
}

class NativeDancingItem extends StatelessWidget {
  const NativeDancingItem({
    super.key,
    required this.view,
    required this.character,
    required this.item,
    required this.dance,
    required this.command,
    required this.busy,
  });
  final Json view, character, item;
  final List<Json> dance;
  final SettleSpell command;
  final bool busy;
  Json get combat => jsonMap(view['classActions']);
  Json get college => jsonMap(combat['bardColleges']);
  Json get stats => jsonMap(combat['dancingItem']);
  Json get order => jsonMap(item['order']);
  Json get attack => jsonMap(item['attack']);
  bool get own => combat['ownTurn'] == true;
  bool get independent => combat['cannotAct'] == true;
  bool get manual => view['turnMode'] == 'manual';
  bool get active => item['phase'] == 'active';
  bool get canAct => !busy && stats['incapacitated'] != true;
  bool get pending => attack.isNotEmpty && attack['damageDone'] != true;
  bool get canAttack => canAct && !pending && (canSlam || canOpportunity);
  bool get canSlam =>
      active &&
      item['actionUsed'] != true &&
      (independent || order['action'] == 'slam');
  bool get canOpportunity => item['reactionUsed'] != true;

  @override
  Widget build(BuildContext context) {
    final walkingAdjustment = dance
        .where((entry) => entry['item'] == true)
        .fold<int>(0, (sum, entry) => sum + integer(entry['delta']));
    final fly = stats['cannotMove'] == true ? 0 : 30;
    final walk = stats['cannotMove'] == true
        ? 0
        : (30 + walkingAdjustment).clamp(0, 100);
    final conditions = jsonList(item['conditions']);
    final status = {
      'waiting': '等待诗人回合结束',
      'available': '可以开始物品回合',
      'active': '物品回合进行中',
      'done': '物品回合已结束',
    }[item['phase']];
    return Padding(
      padding: const EdgeInsets.only(top: 8),
      child: V4Panel(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            PanelTitle(
              Icons.auto_fix_high_outlined,
              '${item['name']} · 舞空物品',
              color: arcane,
            ),
            _buttons([
              Tag('生命 ${item['hp']} / ${item['maxHp']}', color: success),
              const Tag('AC 16'),
              Tag('步行 $walk 尺 · 飞行 $fly 尺（盘旋）'),
              Tag('剩余 ${item['secondsLeft']} 秒'),
            ]),
            note(
              '力量 +4 · 敏捷 +2 · 体质 +3 · 智力 −3 · 感知 +0 · 魅力 −2 · 黑暗视觉 60 尺 · 被动察觉 10',
            ),
            if (conditions.isNotEmpty)
              note(
                conditions
                    .map((condition) => _conditions[condition] ?? condition)
                    .join('、'),
              ),
            if (item['dodging'] == true)
              note('正在闪避，至物品下回合开始。失能或无法移动时提前结束。', color: brass),
            const Divider(),
            note(
              '${status ?? ''} · ${order['action'] == 'other' ? order['detail'] : _orders[order['action']] ?? '闪避'}',
            ),
            if (independent) note('诗人失能，物品可自行选择动作。'),
            _buttons([
              if (own)
                actionButton(
                  '用附赠动作下令',
                  !busy && !independent && combat['bonusUsed'] != true
                      ? () => _order(context)
                      : null,
                ),
              if (!active && (manual || item['phase'] == 'available'))
                actionButton(
                  '开始物品回合',
                  busy ? null : () => _turn(context, start: true),
                  primary: true,
                ),
              if (active) ...[
                actionButton(
                  '物品闪避',
                  canAct &&
                          item['actionUsed'] != true &&
                          (independent || order['action'] == 'dodge')
                      ? () => command('dancing-action', {'action': 'dodge'})
                      : null,
                ),
                if (independent || order['action'] == 'other')
                  actionButton(
                    '执行其他动作',
                    canAct && item['actionUsed'] != true
                        ? () => _otherAction(context)
                        : null,
                  ),
                actionButton(
                  '结束物品回合',
                  busy ? null : () => _turn(context, start: false),
                ),
              ],
            ]),
            const Divider(),
            note(
              '力场猛击 · 命中 ${signed(integer(college['dancingBonus']))} · 伤害 1d10 + ${college['proficiency'] ?? 0}',
            ),
            if (attack.isNotEmpty) ...[
              note('${attack['target']} · 命中合计 ${attack['total']}'),
              if (pending)
                _buttons([
                  for (final entry in const {
                    'hit': '命中 · 掷伤害',
                    'critical': '重击 · 掷伤害',
                    'miss': '登记未命中',
                  }.entries)
                    if (attack['outcome'] == 'pending' ||
                        attack['outcome'] == entry.key)
                      actionButton(
                        entry.value,
                        busy
                            ? null
                            : () => command('dancing-damage', {
                                'attackId': attack['id'],
                                'outcome': entry.key,
                              }),
                        primary: entry.key != 'miss',
                      ),
                ])
              else
                note(
                  {
                        'hit': '伤害已掷出',
                        'critical': '重击伤害已掷出',
                        'miss': '本次未命中',
                      }[attack['outcome']] ??
                      '',
                ),
            ],
            if (!pending)
              _buttons([
                actionButton(
                  '掷力场猛击',
                  canAttack && canSlam
                      ? () => _attack(context, reaction: false)
                      : null,
                  primary: true,
                ),
                actionButton(
                  '掷借机攻击',
                  canAttack && canOpportunity
                      ? () => _attack(context, reaction: true)
                      : null,
                ),
              ]),
            const Divider(),
            _buttons([
              actionButton('更改物品生命', busy ? null : () => _hp(context)),
              actionButton('更改物品状态', busy ? null : () => _condition(context)),
              actionButton(
                '不息之舞 · 调整步行速度',
                canAct ? () => _speed(context) : null,
              ),
            ]),
            for (final entry in dance)
              note(
                '${entry['target']} · 步行 ${signed(integer(entry['delta']))} 尺 · 至本回合结束',
              ),
          ],
        ),
      ),
    );
  }

  Future<void> _order(BuildContext context) async {
    final draft = DancingOrderDraft();
    await _send(
      context,
      'command-dancing-item',
      settlementDialog(
        context,
        title: '向舞空物品下令',
        submit: '使用附赠动作',
        fields: draft.fields,
        selection: () =>
            draft.payload == null ? null : {'order': draft.payload},
      ),
    );
  }

  Future<void> _turn(BuildContext context, {required bool start}) async {
    if (pending &&
        !await confirm(
          context,
          start ? '开始物品回合' : '结束物品回合',
          '当前有一击尚未结算。确认关闭本击并切换回合。',
        ))
      return;
    if (context.mounted)
      await command('dancing-turn', {'phase': start ? 'start' : 'end'});
  }

  Future<void> _otherAction(BuildContext context) async {
    if (!independent) {
      await command('dancing-action', {
        'action': 'other',
        'detail': order['detail'],
      });
      return;
    }
    var detail = '';
    await _send(
      context,
      'dancing-action',
      settlementDialog(
        context,
        title: '物品自行选择动作',
        submit: '登记动作',
        fields: (refresh) => [
          settlementInput('物品执行的动作', (value) {
            detail = value.trim();
            refresh();
          }),
        ],
        selection: () =>
            detail.isEmpty ? null : {'action': 'other', 'detail': detail},
      ),
    );
  }

  Future<void> _attack(BuildContext context, {required bool reaction}) async {
    var target = '', mode = 'normal';
    var ready = false;
    await _send(
      context,
      'dancing-attack',
      settlementDialog(
        context,
        title: reaction ? '舞空物品 · 借机攻击' : '舞空物品 · 力场猛击',
        submit: '掷物品攻击骰',
        fields: (refresh) => [
          settlementInput('猛击目标', (value) {
            target = value.trim();
            ready = false;
            refresh();
          }),
          selector('掷骰方式', mode, settlementModes, (value) {
            mode = value ?? 'normal';
            refresh();
          }),
          settlementCheck(
            reaction ? '目标在 5 尺触及内，诗人可见且借机攻击已触发' : '目标在 5 尺触及内，诗人能看见它',
            ready,
            (value) {
              ready = value;
              refresh();
            },
          ),
        ],
        selection: () => ready && target.isNotEmpty
            ? {
                'target': target,
                'visibleWithin5': true,
                'reaction': reaction,
                'opportunityConfirmed': reaction,
                'mode': mode,
              }
            : null,
      ),
    );
  }

  Future<void> _hp(BuildContext context) async {
    var change = 'damage', type = 'settled';
    int? amount;
    await _send(
      context,
      'dancing-hp',
      settlementDialog(
        context,
        title: '${item['name']} · 生命',
        submit: '应用生命变化',
        fields: (refresh) => [
          selector('变化', change, const {'damage': '受伤', 'heal': '治疗'}, (value) {
            change = value ?? 'damage';
            refresh();
          }),
          if (change == 'damage')
            selector(
              '伤害类别',
              type,
              const {
                'settled': '已结算伤害',
                'poison': '毒素',
                'psychic': '心灵',
                'other': '其他伤害',
              },
              (value) {
                type = value ?? 'settled';
                refresh();
              },
            ),
          if (change == 'damage' && (type == 'poison' || type == 'psychic'))
            note('舞空物品免疫此类伤害。', color: brass),
          settlementInput(
            '数值',
            (value) {
              amount = int.tryParse(value);
              refresh();
            },
            numeric: true,
            limit: 6,
          ),
        ],
        selection: () => amount != null && amount! > 0 && amount! <= 100000
            ? {
                'change': change,
                'amount': amount,
                'damageType': change == 'heal' ? 'settled' : type,
              }
            : null,
      ),
    );
  }

  Future<void> _condition(BuildContext context) async {
    var condition = 'stunned', operation = 'on';
    await _send(
      context,
      'dancing-condition',
      settlementDialog(
        context,
        title: '${item['name']} · 状态',
        submit: '应用状态变化',
        fields: (refresh) => [
          selector('物品状态', condition, _conditions, (value) {
            condition = value ?? 'stunned';
            refresh();
          }),
          if (const {
            'charmed',
            'frightened',
            'poisoned',
            'petrified',
            'exhaustion',
            'form-change',
          }.contains(condition))
            note('舞空物品免疫此效果。', color: brass),
          selector('变化', operation, const {'on': '记录状态', 'off': '解除状态'}, (
            value,
          ) {
            operation = value ?? 'on';
            refresh();
          }),
        ],
        selection: () => {'condition': condition, 'active': operation == 'on'},
      ),
    );
  }

  Future<void> _speed(BuildContext context) async {
    final actor = '${college['name'] ?? character['name'] ?? ''}';
    final used = {
      for (final entry in dance) '${entry['target']}'.trim().toLowerCase(),
    };
    var other = '', who = 'other', delta = '10';
    var ready = false;
    String targetName() => who == 'self'
        ? actor
        : who == 'item'
        ? '${item['name']}'
        : other;
    await _send(
      context,
      'dancing-speed',
      settlementDialog(
        context,
        title: '不息之舞 · 本回合步行速度',
        submit: '记录速度变化',
        fields: (refresh) => [
          selector(
            '回合所属生物',
            who,
            {
              'other': '其他生物',
              if (own) 'self': '诗人自己',
              if (active) 'item': '舞空物品',
            },
            (value) {
              who = value ?? 'other';
              ready = false;
              refresh();
            },
          ),
          if (who == 'other')
            settlementInput('生物名称', (value) {
              other = value.trim();
              ready = false;
              refresh();
            }, initial: other),
          selector('步行速度', delta, const {'10': '+10 尺', '-10': '−10 尺'}, (
            value,
          ) {
            delta = value ?? '10';
            refresh();
          }),
          settlementCheck('该生物正在舞空物品 10 尺内开始回合', ready, (value) {
            ready = value;
            refresh();
          }),
        ],
        selection: () {
          final name = targetName();
          if (!ready ||
              name.isEmpty ||
              used.contains(name.toLowerCase()) ||
              (who == 'other' && name.toLowerCase() == actor.toLowerCase()))
            return null;
          return {
            'target': name,
            'self': who == 'self',
            'item': who == 'item',
            'delta': int.parse(delta),
            'startsTurnWithin10': true,
          };
        },
      ),
    );
  }

  Future<void> _send(
    BuildContext context,
    String ability,
    Future<Json?> dialog,
  ) async {
    final data = await dialog;
    if (context.mounted && data != null) await command(ability, data);
  }
}

Widget _buttons(List<Widget> children) =>
    Wrap(spacing: 7, runSpacing: 7, children: children);
