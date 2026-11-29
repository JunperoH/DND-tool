import 'package:flutter/material.dart';

import 'character.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

class NativeSorcererUtility extends StatelessWidget {
  const NativeSorcererUtility({
    super.key,
    required this.ability,
    required this.view,
    required this.busy,
    required this.command,
  });
  static const supported = {'telepathic-speech', 'restore-balance'};
  final String ability;
  final Json view;
  final bool busy;
  final SettleSpell command;

  Json get combat => jsonMap(view['classActions']);
  Json get sorcerer => jsonMap(jsonMap(combat['sorcerer'])['features']);
  bool get canSee => sorcerer['canSee'] == true;
  bool get canAct =>
      !busy &&
      combat['cannotAct'] != true &&
      integer(jsonMap(view['vitals'])['hp']) > 0;

  @override
  Widget build(BuildContext context) =>
      ability == 'telepathic-speech' ? _speech(context) : _balance(context);

  Widget _speech(BuildContext context) {
    final link = jsonMap(sorcerer['speech']);
    final miles = integer(sorcerer['speechMiles']);
    final active = sorcerer['speechAvailable'] == true;
    final communication =
        link['mutualLanguage'] == true &&
        (link['distanceMiles'] as num? ?? 0) <= miles;
    final canConnect =
        canAct &&
        canSee &&
        combat['ownTurn'] == true &&
        combat['bonusUsed'] != true;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const PanelTitle(Icons.forum_outlined, '传心谈话', color: arcane),
        note('建立连接时须看见 30 尺内的目标。连接后可在 $miles 英里内以双方理解的语言交流。'),
        if (link.isNotEmpty)
          note(
            '${link['target']} · ${active ? '剩余 ${link['remaining']} 秒' : '连接已结束'}',
          ),
        if (active && link['checked'] == true)
          note(
            communication
                ? '可通话 · ${link['language']}'
                : '目前距离或语言条件未满足，连接仍在持续。',
          ),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            actionButton(
              active ? '更换传心对象' : '建立传心连接',
              canConnect ? () => _connect(context) : null,
              primary: true,
            ),
            if (active) ...[
              actionButton(
                '核对交流条件',
                busy ? null : () => _checkSpeech(context, link),
              ),
              actionButton('推进连接时间', busy ? null : () => _speechTime(context)),
            ],
          ],
        ),
      ],
    );
  }

  Future<void> _connect(BuildContext context) async {
    String target = '';
    double? distance = 30;
    bool visible = false;
    final choice = await settlementDialog(
      context,
      title: '建立传心谈话',
      submit: '消耗附赠动作并连接',
      fields: (refresh) => [
        settlementInput('目标生物', (value) {
          target = value.trim();
          visible = false;
          refresh();
        }),
        settlementInput(
          '距离（0–30 尺）',
          (value) {
            distance = double.tryParse(value.trim());
            visible = false;
            refresh();
          },
          initial: '30',
          limit: 8,
        ),
        settlementCheck('确认当前能看见此生物', visible, (value) {
          visible = value;
          refresh();
        }),
      ],
      selection: () =>
          visible &&
              target.isNotEmpty &&
              distance != null &&
              distance!.isFinite &&
              distance! >= 0 &&
              distance! <= 30
          ? {'target': target, 'feet': distance, 'visibleCreature': true}
          : null,
    );
    if (choice != null && context.mounted)
      await command('telepathic-speech', choice);
  }

  Future<void> _checkSpeech(BuildContext context, Json link) async {
    double? distance = (link['distanceMiles'] as num?)?.toDouble();
    bool confirmed = false, mutual = link['mutualLanguage'] == true;
    String language = '${link['language'] ?? ''}';
    final choice = await settlementDialog(
      context,
      title: '${link['target']} · 确认能否通话',
      submit: '保存距离和语言',
      fields: (refresh) => [
        settlementInput(
          '当前距离（英里）',
          (value) {
            distance = double.tryParse(value.trim());
            confirmed = false;
            refresh();
          },
          initial: distance?.toString() ?? '',
          limit: 22,
        ),
        settlementCheck('距离已经核对', confirmed, (value) {
          confirmed = value;
          refresh();
        }),
        settlementCheck('双方都可以使用对方理解的语言', mutual, (value) {
          mutual = value;
          refresh();
        }),
        if (mutual)
          settlementInput('双方使用的语言', (value) {
            language = value.trim();
            refresh();
          }, initial: language),
      ],
      selection: () =>
          confirmed &&
              distance != null &&
              distance!.isFinite &&
              distance! >= 0 &&
              distance! <= 1000000 &&
              (!mutual || language.isNotEmpty)
          ? {
              'distanceMiles': distance,
              'distanceConfirmed': true,
              'mutualLanguage': mutual,
              'language': mutual ? language : '',
            }
          : null,
    );
    if (choice != null && context.mounted)
      await command('telepathic-speech-check', choice);
  }

  Future<void> _speechTime(BuildContext context) async {
    int? seconds = 60;
    bool elapsed = false;
    final choice = await settlementDialog(
      context,
      title: '推进传心谈话时间',
      submit: '登记时间',
      fields: (refresh) => [
        settlementInput(
          '场景中经过的秒数',
          (value) {
            seconds = int.tryParse(value);
            elapsed = false;
            refresh();
          },
          initial: '60',
          numeric: true,
          limit: 7,
        ),
        settlementCheck('场景中已经过这段时间', elapsed, (value) {
          elapsed = value;
          refresh();
        }),
      ],
      selection: () =>
          elapsed && seconds != null && seconds! > 0 && seconds! <= 2592000
          ? {'seconds': seconds, 'elapsedInGame': true}
          : null,
    );
    if (choice != null && context.mounted)
      await command('telepathic-speech-time', choice);
  }

  Widget _balance(BuildContext context) {
    final state = jsonMap(sorcerer['balance']);
    final remaining = integer(sorcerer['balanceUses']);
    final receipts = records(state['records']);
    final visible = [
      ...receipts.where((row) => row['applied'] != true),
      ...receipts.where((row) => row['applied'] == true).take(2),
    ];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const PanelTitle(Icons.balance_outlined, '恢复平衡', color: arcane),
        note('反应 · 60 尺内可见生物即将带优势或劣势掷 d20 时使用 · 剩余 $remaining 次'),
        actionButton(
          '选择要恢复平衡的检定',
          canAct && canSee && combat['reactionUsed'] != true && remaining > 0
              ? () => _cancelMode(context)
              : null,
          primary: true,
        ),
        for (final row in visible) ...[
          note(
            '${row['target']} · ${row['context']}${row['roll'] == null ? '' : ' · 1d20 = ${row['roll']}'}',
          ),
          if (row['applied'] != true)
            if (row['roll'] == null)
              actionButton(
                '为该检定掷一颗 d20',
                busy ? null : () => command('balance-roll', {'id': row['id']}),
              )
            else
              actionButton(
                '确认原检定已使用这颗骰',
                busy ? null : () => _applyBalance(context, row),
              ),
        ],
      ],
    );
  }

  Future<void> _cancelMode(BuildContext context) async {
    String target = '', details = '', kind = 'attack', mode = 'advantage';
    double? feet = 60;
    bool visible = false, notCharmer = false;
    bool mustExcludeCharmer() =>
        mode == 'advantage' && jsonMap(view['spellCasting'])['charmed'] == true;
    final choice = await settlementDialog(
      context,
      title: '恢复平衡 · 消除优势或劣势',
      submit: '消耗反应及一次恢复平衡',
      fields: (refresh) => [
        settlementInput('准备掷骰的生物', (value) {
          target = value.trim();
          visible = false;
          refresh();
        }),
        settlementInput('本次检定的场景记录', (value) {
          details = value.trim();
          visible = false;
          refresh();
        }, limit: 200),
        selector(
          '检定类型',
          kind,
          const {
            'attack': '攻击',
            'check': '属性检定',
            'save': '豁免',
            'other': '其他 d20',
          },
          (value) {
            kind = value ?? 'attack';
            visible = false;
            refresh();
          },
        ),
        selector(
          '原本的掷骰方式',
          mode,
          const {'advantage': '优势', 'disadvantage': '劣势'},
          (value) {
            mode = value ?? 'advantage';
            visible = false;
            refresh();
          },
        ),
        settlementInput(
          '与该生物的距离（尺）',
          (value) {
            feet = double.tryParse(value.trim());
            visible = false;
            refresh();
          },
          initial: '60',
          limit: 8,
        ),
        settlementCheck('能看见该生物，并且该次检定尚未掷骰', visible, (value) {
          visible = value;
          refresh();
        }),
        if (mustExcludeCharmer())
          settlementCheck('该生物并非魅惑我的来源', notCharmer, (value) {
            notCharmer = value;
            refresh();
          }),
      ],
      selection: () =>
          visible &&
              target.isNotEmpty &&
              details.isNotEmpty &&
              feet != null &&
              feet!.isFinite &&
              feet! >= 0 &&
              feet! <= 60 &&
              (!mustExcludeCharmer() || notCharmer)
          ? {
              'target': target,
              'context': details,
              'kind': kind,
              'feet': feet,
              'visible': true,
              'beforeRoll': true,
              'originalMode': mode,
              'targetNotCharmer': notCharmer,
            }
          : null,
    );
    if (choice != null && context.mounted)
      await command('restore-balance', choice);
  }

  Future<void> _applyBalance(BuildContext context, Json receipt) async {
    if (await confirm(
          context,
          '登记恢复平衡结果',
          '确认 ${receipt['target']} 的原检定采用原始骰面 ${receipt['roll']}，并照常计算加值。',
          action: '确认',
        ) &&
        context.mounted) {
      await command('balance-applied', {
        'id': receipt['id'],
        'appliedToRoll': true,
      });
    }
  }
}
