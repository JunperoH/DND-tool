import 'package:flutter/material.dart';

import 'character.dart';
import 'native_damage_defense.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

class NativeDimensionDoor extends StatefulWidget {
  const NativeDimensionDoor({
    super.key,
    required this.character,
    required this.view,
    required this.readCandidates,
    required this.readReview,
    required this.command,
    required this.busy,
  });

  final Json character, view;
  final Future<Json> Function() readCandidates;
  final Future<Json> Function(String castId) readReview;
  final SettleSpell command;
  final bool busy;

  @override
  State<NativeDimensionDoor> createState() => _NativeDimensionDoorState();
}

class _NativeDimensionDoorState extends State<NativeDimensionDoor> {
  bool loading = false;
  String? error;

  Future<void> _read(
    Future<Json> Function() fetch,
    Future<void> Function(Json) show,
  ) async {
    if (loading || widget.busy) return;
    setState(() {
      loading = true;
      error = null;
    });
    try {
      final value = await fetch();
      if (!mounted) return;
      if (value['revision'] != widget.character['revision'])
        throw StateError('角色已更新，请重新获取回执。');
      setState(() => loading = false);
      await show(value);
    } catch (failure) {
      if (mounted) {
        setState(() {
          error = '$failure';
          loading = false;
        });
      }
    }
  }

  Future<void> _companion(Json response) async {
    final candidates = records(response['candidates']);
    Json? chosen = candidates.length == 1 ? candidates.single : null;
    String plane = '${chosen?['plane'] ?? ''}';
    bool confirmed = false;
    final options = jsonMap(jsonMap(widget.view['dimensionDoor'])['defense']);
    var draft = SpellDamageDefenseDraft(options);
    final result = await settlementDialog(
      context,
      title: '接受任意门同行传送',
      submit: '结算并更新双方回执',
      fields: (refresh) => [
        if (candidates.isEmpty)
          note('目前没有以 ${widget.character['name']} 登记的待结算回执。'),
        if (candidates.isNotEmpty)
          selector(
            '原始施法回执',
            chosen?['castId'] as String?,
            {
              for (final row in candidates)
                '${row['castId']}':
                    '${row['casterName']} · #${row['casterId']} · ${row['to']}',
            },
            (value) {
              chosen = candidates
                  .where((row) => row['castId'] == value)
                  .firstOrNull;
              plane = '${chosen?['plane'] ?? ''}';
              confirmed = false;
              draft = SpellDamageDefenseDraft(options);
              refresh();
            },
          ),
        if (chosen case final Json row) ...[
          note(
            row['failed'] == true
                ? '落点 ${row['to']} 被占据 · 基础力场伤害 ${row['forceDamage']}'
                : '抵达 ${row['to']}',
          ),
          if (row['issue'] != null)
            note('当前角色的体型、负重或位面与原回执不符。请核对角色状态。', color: danger),
          if (row['plane'] != null)
            note('位面 · $plane')
          else
            settlementInput(
              '本次施法所在位面',
              (value) {
                plane = value.trim();
                confirmed = false;
                refresh();
              },
              key: ValueKey(row['castId']),
              initial: plane,
              limit: 160,
            ),
          if (row['failed'] == true)
            KeyedSubtree(
              key: ValueKey((row['castId'], 'defense')),
              child: Column(children: draft.fields(refresh)),
            ),
          settlementCheck('确认本卡是施法时在 5 尺内且自愿同行的同伴，尚未结算此结果', confirmed, (value) {
            confirmed = value;
            refresh();
          }),
        ],
      ],
      selection: () {
        final row = chosen;
        if (row == null ||
            row['issue'] != null ||
            !confirmed ||
            plane.isEmpty ||
            !draft.valid ||
            response['revision'] != widget.character['revision'])
          return null;
        return {
          'casterId': row['casterId'],
          'casterRevision': row['casterRevision'],
          'castId': row['castId'],
          'plane': plane,
          'confirmed': true,
          if (draft.defense case final Json defense) 'defense': defense,
        };
      },
    );
    if (result != null && mounted)
      await widget.command('dimension-door-companion', result);
  }

  Future<void> _migrate(Json review) async {
    var original = false, unresolved = false;
    final copies = records(review['copies']);
    final result = await settlementDialog(
      context,
      title: '核对旧任意门回执',
      submit: '登记原施法者',
      fields: (refresh) => [
        for (final row in copies)
          note(
            '#${row['characterId']} · ${row['name']} · ${row['companion']} · ${row['to']} · ${row['failed'] == true ? '传送失败' : '成功传送'}',
          ),
        if (review['claimedBy'] != null)
          note('这次施法的原施法者已登记为角色 #${review['claimedBy']}。')
        else if (review['eligible'] != true)
          note('存在已结算或不一致的副本，请核对原始场景记录。', color: danger)
        else ...[
          settlementCheck('已核对全部副本，本卡是此次施法的原施法者', original, (value) {
            original = value;
            refresh();
          }),
          settlementCheck('同伴的位置及失败伤害尚未在任何角色卡或场景中结算', unresolved, (value) {
            unresolved = value;
            refresh();
          }),
        ],
      ],
      selection: () =>
          review['eligible'] == true &&
              original &&
              unresolved &&
              review['revision'] == widget.character['revision']
          ? {
              'castId': review['castId'],
              'copies': [
                for (final row in copies)
                  {
                    'characterId': row['characterId'],
                    'revision': row['revision'],
                  },
              ],
              'originalConfirmed': true,
              'unresolvedConfirmed': true,
            }
          : null,
    );
    if (result != null && mounted)
      await widget.command('dimension-door-migrate', result);
  }

  @override
  Widget build(BuildContext context) {
    final arrivals = records(jsonMap(widget.view['dimensionDoor'])['arrivals']);
    final casts = records(widget.view['casts']);
    final legacy = casts.where((cast) {
      final door = jsonMap(cast['dimensionDoor']);
      return door['companionPending'] == true &&
          door['casterCharacterId'] == null;
    });
    return V4Panel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const PanelTitle(Icons.explore_outlined, '任意门同行回执', color: arcane),
          actionButton(
            '查找同行施法',
            widget.busy || loading
                ? null
                : () => _read(widget.readCandidates, _companion),
          ),
          if (loading) const LinearProgressIndicator(),
          if (error != null) note(error!, color: danger),
          for (final arrival in arrivals.take(4))
            note(
              arrival['failed'] == true
                  ? '传送失败 · 实际承受 ${jsonMap(arrival['resolution'])['damage']} 点力场伤害'
                  : '抵达 ${jsonMap(arrival['resolution'])['plane']} · ${arrival['to']}',
            ),
          for (final cast in legacy)
            actionButton(
              '核对旧回执 · ${jsonMap(cast['dimensionDoor'])['to']}',
              widget.busy || loading
                  ? null
                  : () => _read(
                      () => widget.readReview('${cast['id']}'),
                      _migrate,
                    ),
            ),
        ],
      ),
    );
  }
}
