import 'package:flutter/material.dart';

import 'character.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'native_wild_surge_choices.dart';
import 'native_wild_surge_forms.dart';
import 'native_wild_surge_scene.dart';
import 'native_wild_surge_targets.dart';
import 'theme.dart';

class NativeWildMagic extends StatelessWidget {
  const NativeWildMagic({
    super.key,
    required this.ability,
    required this.view,
    required this.command,
    required this.busy,
  });
  static const supported = {'wild-magic-surge', 'tides-of-chaos'};
  final String ability;
  final Json view;
  final SettleSpell command;
  final bool busy;

  @override
  Widget build(BuildContext context) {
    final state = jsonMap(view['classActions']);
    final sorcerer = jsonMap(state['sorcerer']);
    final tides = jsonMap(sorcerer['tides']);
    final surge = jsonMap(sorcerer['surge']);
    final window = jsonMap(surge['window']);
    final recordsForSurge = records(surge['records']);
    const tideKinds = {'attack': '攻击检定', 'check': '属性检定', 'save': '豁免'};
    if (ability == 'tides-of-chaos') {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          note(
            tides['used'] == true ? '混乱之潮已使用，可在主持人要求直接浪涌后恢复。' : '选择下一次获得优势的掷骰。',
          ),
          if (tides['used'] != true)
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                for (final row in tideKinds.entries)
                  actionButton(
                    '${row.value}${tides['armed'] == row.key ? ' · 已准备' : ''}',
                    busy ? null : () => command(ability, {'kind': row.key}),
                    primary: tides['armed'] == row.key,
                  ),
                if (tides['armed'] != null)
                  actionButton(
                    '取消预备',
                    busy ? null : () => command(ability, {'kind': null}),
                  ),
              ],
            ),
        ],
      );
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        PanelTitle(
          Icons.auto_awesome_outlined,
          ability == 'existing' ? '既有狂野魔法浪涌' : '狂野魔法浪涌',
          color: arcane,
        ),
        if (window.isNotEmpty) ...[
          note('${window['name']} · 可由主持人触发浪涌。'),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              actionButton(
                '检查浪涌 · d20',
                busy || surge['checkedTurn'] == state['turn']
                    ? null
                    : () => _trigger(context, window, false),
                primary: true,
              ),
              if (window['tidesId'] != null &&
                  window['direct'] != true &&
                  tides['used'] == true)
                actionButton(
                  '直接触发并恢复混乱之潮',
                  busy ? null : () => _trigger(context, window, true),
                ),
            ],
          ),
        ],
        for (final record in recordsForSurge) _receipt(context, record, surge),
        NativeWildSurgeTargets(
          surge: surge,
          defenses: jsonMap(surge['defenses']),
          dead: surge['dead'] == true,
          command: command,
          busy: busy,
        ),
        NativeWildSurgeScene(
          surge: surge,
          ownTurn: state['ownTurn'] == true,
          command: command,
          busy: busy,
        ),
        NativeWildSurgeForms(
          surge: surge,
          turn: integer(state['turn']),
          command: command,
          busy: busy,
        ),
      ],
    );
  }

  Future<void> _trigger(BuildContext context, Json window, bool direct) async {
    if (await confirm(
          context,
          '浪涌触发',
          direct ? '确认主持人要求直接在浪涌表投掷。' : '确认主持人要求先掷 d20 检查触发。',
          action: '确认',
        ) &&
        context.mounted) {
      await command('wild-magic-surge', {
        'castId': window['castId'],
        'reason': direct ? 'tides' : 'check',
        'dmRequires': true,
      });
    }
  }

  Future<void> _chooseEffect(
    BuildContext context,
    int face,
    Json record,
    Json surge,
  ) async {
    final choice = await chooseSurgeEffect(context, face, record, surge);
    if (choice != null && context.mounted) {
      await command('wild-surge-effect', {'id': record['id'], ...choice});
    }
  }

  Widget _receipt(BuildContext context, Json record, Json surge) {
    final faces = jsonList(record['rolls']);
    final selection = integer(record['choice'], -1);
    final chosen = selection >= 0 && selection < faces.length
        ? integer(faces[selection])
        : 0;
    final band = surgeBand(chosen);
    return Padding(
      padding: const EdgeInsets.only(top: 9),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          note(
            '${record['name']}${record['d20'] == null ? '' : ' · d20 ${record['d20']}'}${faces.isEmpty ? '' : ' · d100 ${faces.join(' / ')}'}',
            color: arcane,
          ),
          if (record['note'] case final String summary when summary.isNotEmpty)
            note(summary),
          if (record['applied'] != true)
            if (faces.isEmpty)
              actionButton(
                record['controlled'] == true ? '掷两次浪涌表' : '掷浪涌表',
                busy
                    ? null
                    : () => command('wild-surge-roll', {'id': record['id']}),
                primary: true,
              )
            else if (chosen == 0)
              Wrap(
                spacing: 8,
                children: [
                  for (final (index, value) in faces.indexed)
                    actionButton(
                      '采用 $value',
                      busy
                          ? null
                          : () => command('wild-surge-choose', {
                              'id': record['id'],
                              'index': index,
                            }),
                    ),
                ],
              )
            else if (surgeAutomaticEffects[band] case final String label)
              actionButton(
                label,
                busy
                    ? null
                    : () => command('wild-surge-effect', {'id': record['id']}),
                primary: true,
              )
            else if (band == 37 && record['flumphCount'] == null)
              actionButton(
                '掷 1d6 决定气孢数量',
                busy
                    ? null
                    : () => command('wild-surge-flumph-count', {
                        'id': record['id'],
                      }),
                primary: true,
              )
            else if (surgeSpecialEffects[band] case final String label)
              actionButton(
                label,
                busy || (band == 29 && surge['canSee'] == false)
                    ? null
                    : () => _chooseEffect(context, chosen, record, surge),
                primary: true,
              ),
          if (record['applied'] != true &&
              band == 29 &&
              surge['canSee'] == false)
            note('当前无法看见落点。'),
          if (record['applied'] != true && chosen > 0)
            actionButton(
              '记录桌上已处理的浪涌',
              busy ? null : () => _recordTableResult(context, record, chosen),
            ),
        ],
      ),
    );
  }

  Future<void> _recordTableResult(
    BuildContext context,
    Json record,
    int chosen,
  ) async {
    var detail = '';
    final choice = await settlementDialog(
      context,
      title: '浪涌 $chosen · 桌上结算',
      submit: '保存浪涌结果',
      fields: (refresh) => [
        note('如果这个结果已经在桌上完整结算，记下它实际产生的效果。'),
        settlementInput(
          '已落实的效果',
          (value) {
            detail = value.trim();
            refresh();
          },
          limit: 1000,
          lines: 3,
        ),
      ],
      selection: () => detail.isEmpty
          ? null
          : {'id': record['id'], 'note': detail, 'resolvedAtTable': true},
    );
    if (context.mounted && choice != null)
      await command('wild-surge-applied', choice);
  }
}
