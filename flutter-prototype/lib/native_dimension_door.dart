import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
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
  bool _pending = false;
  List<Json>? _candidates;
  Json? _companion;
  Json? _review;
  String? _legacyId;
  String? _companionError, _reviewError;
  String _plane = '';
  bool _companionConfirmed = false;
  bool _original = false, _unresolved = false;
  late SpellDamageDefenseDraft _defense;

  bool get _locked => _pending || widget.busy;
  String l(String zh, String en) => context.l(zh, en);

  @override
  void didUpdateWidget(NativeDimensionDoor oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.character['id'] == widget.character['id'] &&
        oldWidget.character['revision'] == widget.character['revision']) {
      return;
    }
    _candidates = null;
    _companion = null;
    _review = null;
  }

  Future<void> _run({
    required bool migration,
    required Future<bool> Function() action,
  }) async {
    if (_locked) return;
    final id = widget.character['id'];
    setState(() {
      _pending = true;
      if (migration) {
        _reviewError = null;
      } else {
        _companionError = null;
      }
    });
    var success = false;
    try {
      success = await action();
    } catch (_) {
      // Show the same refresh path for an unavailable or stale receipt.
    } finally {
      if (mounted) {
        setState(() {
          _pending = false;
          if (!success && id == widget.character['id']) {
            if (migration) {
              _reviewError = l(
                '迁移未完成。请重新核对角色与回执副本。',
                'Migration could not complete. Review the character and receipt copies again.',
              );
            } else {
              _companionError = l(
                '结算未完成。请刷新原始回执并核对本卡状态。',
                'Resolution could not complete. Refresh the original receipts and check this character.',
              );
            }
          }
        });
      }
    }
  }

  bool _isCurrent(Json reply, Object? id) =>
      mounted &&
      id == widget.character['id'] &&
      reply['revision'] == widget.character['revision'];

  void _selectCompanion(Json? row) {
    _companion = row;
    _plane = '${row?['plane'] ?? ''}';
    _companionConfirmed = false;
    _defense = SpellDamageDefenseDraft(
      jsonMap(jsonMap(widget.view['dimensionDoor'])['defense']),
    );
  }

  Future<void> _findCompanions() => _run(
    migration: false,
    action: () async {
      final id = widget.character['id'];
      setState(() {
        _candidates = null;
        _selectCompanion(null);
      });
      final reply = await widget.readCandidates();
      if (!_isCurrent(reply, id)) return false;
      final rows = records(reply['candidates']);
      setState(() {
        _candidates = rows;
        _selectCompanion(rows.length == 1 ? rows.single : null);
      });
      return true;
    },
  );

  Future<void> _settleCompanion(Json row) => _run(
    migration: false,
    action: () async {
      final ok = await widget.command('dimension-door-companion', {
        'casterId': row['casterId'],
        'casterRevision': row['casterRevision'],
        'castId': row['castId'],
        'plane': _plane,
        'confirmed': true,
        if (_defense.defense case final Json defense) 'defense': defense,
      });
      if (ok && mounted) {
        setState(() {
          _candidates = null;
          _selectCompanion(null);
        });
      }
      return ok;
    },
  );

  Future<void> _readCopies(String castId) => _run(
    migration: true,
    action: () async {
      final id = widget.character['id'];
      setState(() {
        _review = null;
        _original = _unresolved = false;
      });
      final reply = await widget.readReview(castId);
      if (!_isCurrent(reply, id) || reply['castId'] != castId) return false;
      setState(() => _review = reply);
      return true;
    },
  );

  Future<void> _bindOriginal(Json review) => _run(
    migration: true,
    action: () async {
      final ok = await widget.command('dimension-door-migrate', {
        'castId': review['castId'],
        'copies': [
          for (final row in records(review['copies']))
            {'characterId': row['characterId'], 'revision': row['revision']},
        ],
        'originalConfirmed': true,
        'unresolvedConfirmed': true,
      });
      if (ok && mounted) setState(() => _review = null);
      return ok;
    },
  );

  @override
  Widget build(BuildContext context) {
    final door = jsonMap(widget.view['dimensionDoor']);
    final casts = records(widget.view['casts']);
    final legacy = {
      for (final cast in casts)
        if (jsonMap(cast['dimensionDoor']) case final receipt
            when receipt['companionPending'] == true &&
                receipt['casterCharacterId'] == null)
          '${cast['id']}': receipt,
    };
    final bound = casts
        .map((cast) => jsonMap(cast['dimensionDoor']))
        .where((receipt) => receipt['legacyBinding'] != null)
        .firstOrNull;
    return V4Panel(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 5),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (_pending) const LinearProgressIndicator(),
          ExpansionTile(
            key: const ValueKey('dimension-door-companion'),
            title: Text(l('接受任意门同行传送', 'Resolve accompanying Dimension Door')),
            tilePadding: EdgeInsets.zero,
            expandedCrossAxisAlignment: CrossAxisAlignment.stretch,
            children: [_companionForm(records(door['arrivals']))],
          ),
          if (legacy.isNotEmpty || bound != null)
            ExpansionTile(
              key: const ValueKey('dimension-door-migration'),
              title: Text(
                l(
                  '恢复旧任意门同伴回执',
                  'Restore legacy Dimension Door companion receipts',
                ),
              ),
              tilePadding: EdgeInsets.zero,
              expandedCrossAxisAlignment: CrossAxisAlignment.stretch,
              children: [_migrationForm(legacy, bound)],
            ),
        ],
      ),
    );
  }

  Widget _companionForm(List<Json> arrivals) {
    final candidates = _candidates;
    final chosen = _companion;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      spacing: 8,
      children: [
        note(
          l(
            '读取施法者的原始回执，结算本卡的位置或失败伤害。',
            'Read the caster’s original receipt to resolve this character’s arrival or failure damage.',
          ),
        ),
        actionButton(
          candidates == null
              ? l('查找同行施法', 'Find caster')
              : l('刷新原始回执', 'Refresh original receipts'),
          _locked ? null : _findCompanions,
        ),
        if (candidates != null && candidates.isEmpty)
          note(
            l(
              '目前没有以 ${widget.character['name']} 登记的待结算回执。',
              'No pending receipts name ${widget.character['name']}.',
            ),
          ),
        if (candidates != null && candidates.isNotEmpty)
          selector<String>(
            l('原始施法回执', 'Original cast receipt'),
            chosen?['castId'] as String?,
            {
              for (final row in candidates)
                '${row['castId']}':
                    '${row['casterName']} · #${row['casterId']} · ${row['to']}',
            },
            _locked
                ? null
                : (value) => setState(() {
                    _selectCompanion(
                      candidates
                          .where((row) => row['castId'] == value)
                          .firstOrNull,
                    );
                  }),
          ),
        if (chosen != null) ...[
          note(
            chosen['failed'] == true
                ? l(
                    '落点 ${chosen['to']} 被占据 · 基础力场伤害 ${chosen['forceDamage']}',
                    'Destination ${chosen['to']} is occupied · Base force damage ${chosen['forceDamage']}',
                  )
                : l('抵达 ${chosen['to']}', 'Arrive at ${chosen['to']}'),
          ),
          if (chosen['issue'] != null)
            note(
              l(
                '当前角色的体型、负重或位面与原回执不符。请核对角色状态。',
                'The character’s size, carrying capacity or plane does not match the receipt. Check the character’s state.',
              ),
              color: danger,
            ),
          if (chosen['plane'] != null)
            note(l('位面 · $_plane', 'Plane · $_plane'))
          else
            settlementInput(
              l('本次施法所在位面', 'Plane of this cast'),
              (value) => setState(() {
                _plane = value.trim();
                _companionConfirmed = false;
              }),
              key: ValueKey(chosen['castId']),
              initial: _plane,
              limit: 160,
              enabled: !_locked,
            ),
          if (chosen['failed'] == true)
            KeyedSubtree(
              key: ValueKey((chosen['castId'], 'defense')),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                spacing: 6,
                children: _defense.fields(
                  () => setState(() => _companionConfirmed = false),
                  language: context.language,
                  enabled: !_locked,
                ),
              ),
            ),
          settlementCheck(
            l(
              '确认本卡是施法时在 5 尺内且自愿同行的同伴，尚未结算此结果',
              'Confirm this is the named willing companion within 5 ft at casting and the result has yet to be applied.',
            ),
            _companionConfirmed,
            _locked || chosen['issue'] != null
                ? null
                : (value) => setState(() => _companionConfirmed = value),
          ),
          actionButton(
            l('结算并更新双方回执', 'Resolve and update both receipts'),
            _locked ||
                    chosen['issue'] != null ||
                    !_companionConfirmed ||
                    _plane.isEmpty ||
                    !_defense.valid
                ? null
                : () => _settleCompanion(chosen),
            primary: true,
          ),
        ],
        for (final arrival in arrivals.take(4))
          note(
            arrival['failed'] == true
                ? l(
                    '传送失败 · 实际承受 ${jsonMap(arrival['resolution'])['damage']} 点力场伤害',
                    'Teleport failed · Took ${jsonMap(arrival['resolution'])['damage']} force damage',
                  )
                : l(
                    '抵达 ${jsonMap(arrival['resolution'])['plane']} · ${arrival['to']}',
                    'Arrived on ${jsonMap(arrival['resolution'])['plane']} · ${arrival['to']}',
                  ),
          ),
        if (_companionError case final error?) note(error, color: danger),
      ],
    );
  }

  Widget _migrationForm(Map<String, Json> legacy, Json? bound) {
    final choice = legacy.containsKey(_legacyId) ? _legacyId : null;
    final review = _review;
    final eligible =
        review?['eligible'] == true && review?['claimedBy'] == null;
    final binding = jsonMap(bound?['legacyBinding']);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      spacing: 8,
      children: [
        if (legacy.isNotEmpty) ...[
          note(
            l(
              '旧回执没有记录原施法者。先核对现存副本，再登记原施法者。',
              'Review existing copies of this cast before identifying the original caster.',
            ),
          ),
          selector<String>(
            l('选择旧回执', 'Choose legacy receipt'),
            choice,
            legacy.map((id, receipt) {
              final companion = jsonMap(receipt['companion'])['name'];
              return MapEntry(
                id,
                [companion, receipt['to']].whereType<String>().join(' · '),
              );
            }),
            _locked
                ? null
                : (value) => setState(() {
                    _legacyId = value;
                    _review = null;
                    _original = _unresolved = false;
                  }),
          ),
          actionButton(
            l('核对全部现存副本', 'Review all existing copies'),
            _locked || choice == null ? null : () => _readCopies(choice),
          ),
        ],
        if (review != null) ...[
          for (final row in records(review['copies']))
            note(
              '#${row['characterId']} · ${row['name']} · ${row['companion']} · ${row['to']} · ${row['failed'] == true ? l('传送失败', 'Teleport failed') : l('成功传送', 'Teleported')}',
            ),
          if (review['claimedBy'] != null)
            note(
              l(
                '这次施法的原施法者已登记为角色 #${review['claimedBy']}。',
                'The original caster is already registered as character #${review['claimedBy']}.',
              ),
            )
          else if (!eligible)
            note(
              l(
                '存在已结算或不一致的副本，请核对原始场景记录。',
                'A copy is already resolved or inconsistent. Check the original scene record.',
              ),
              color: danger,
            )
          else ...[
            settlementCheck(
              l(
                '已核对全部副本，本卡是此次施法的原施法者',
                'I reviewed all copies and this character was the original caster.',
              ),
              _original,
              _locked ? null : (value) => setState(() => _original = value),
            ),
            settlementCheck(
              l(
                '同伴的位置及失败伤害尚未在任何角色卡或场景中结算',
                'Companion arrival or failure damage has yet to be applied on any character sheet or in the scene.',
              ),
              _unresolved,
              _locked ? null : (value) => setState(() => _unresolved = value),
            ),
            actionButton(
              l('登记原施法者', 'Register original caster'),
              _locked || !_original || !_unresolved
                  ? null
                  : () => _bindOriginal(review),
              primary: true,
            ),
          ],
        ],
        if (bound != null)
          note(
            l(
              '已迁移 · 原施法者 #${bound['casterCharacterId']} · 已核对 ${jsonList(binding['copyIds']).length} 份回执',
              'Migrated · Original caster #${bound['casterCharacterId']} · ${jsonList(binding['copyIds']).length} receipts reviewed',
            ),
          ),
        if (_reviewError case final error?) note(error, color: danger),
      ],
    );
  }
}
