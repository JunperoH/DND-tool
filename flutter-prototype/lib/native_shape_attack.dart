import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_ui.dart';

class NaturalAttackDraft {
  final target = TextEditingController();
  final reason = TextEditingController();
  final confirmations = <String>{'creature', 'within5'};
  final chargedActions = <Object?>{};
  String? source;
  String mode = 'normal';

  bool has(String key) => confirmations.contains(key);

  void set(String key, bool enabled) {
    if (enabled) {
      confirmations.add(key);
    } else {
      confirmations.remove(key);
    }
    if (key == 'creature' && !enabled) {
      confirmations.removeAll({'targetProne', 'packTactics', 'bloodFrenzy'});
    }
  }

  void changeTarget() {
    confirmations.removeAll({
      'packTactics',
      'bloodFrenzy',
      'flammable',
      'targetProne',
      'grappleImmune',
      'restrainedImmune',
      'targetNotCharmer',
      'opportunityConfirmed',
    });
    chargedActions.clear();
  }

  void reset() {
    target.clear();
    reason.clear();
    confirmations
      ..clear()
      ..addAll({'creature', 'within5'});
    chargedActions.clear();
    source = null;
    mode = 'normal';
  }

  void dispose() {
    target.dispose();
    reason.dispose();
  }

  String? targetIssue(Json profile, Json druid, Object? shapeId) {
    final hit = jsonMap(profile['hit']);
    final victim = target.text.trim().toLowerCase();
    if (!has('creature') &&
        (profile['creatureOnly'] == true || hit['creatureOnly'] == true)) {
      return 'creature';
    }
    if (hit['requiresProne'] == true && !has('targetProne')) return 'prone';
    final grapples = records(druid['targets']).where(
      (row) =>
          row['shapeId'] == shapeId &&
          row['kind'] == 'grapple' &&
          row['status'] == 'active',
    );
    bool sameTarget(Json row) =>
        '${row['target']}'.trim().toLowerCase() == victim;
    if (hit['excludesGrappled'] == true && grapples.any(sameTarget)) {
      return 'held';
    }
    final grip = jsonMap(hit['grapple']);
    if (grip.isNotEmpty) {
      final fromThisAction = grapples.where(
        (row) => row['actionId'] == profile['id'],
      );
      if (fromThisAction.length >= integer(grip['capacity']) &&
          !fromThisAction.any(sameTarget))
        return 'capacity';
    }
    return null;
  }

  Json? selection(
    Json profile,
    Json controls,
    Json druid,
    Object? shapeId, {
    String? attackSource,
    Json paid = const {},
  }) {
    final victim = target.text.trim();
    if (victim.isEmpty ||
        victim.length > 100 ||
        targetIssue(profile, druid, shapeId) != null ||
        (controls['charmed'] == true && !has('targetNotCharmer')))
      return null;
    final creature = has('creature');
    if (attackSource == 'reaction' &&
        (!creature ||
            profile['melee'] != true ||
            !has('opportunityConfirmed'))) {
      return null;
    }
    final additional = attackSource == 'haste' || attackSource == 'other';
    final reasonText = paid.isEmpty
        ? reason.text.trim()
        : '${paid['reason'] ?? ''}';
    if (additional &&
        paid.isEmpty &&
        (!has('actionAvailable') ||
            (attackSource == 'other' &&
                (reasonText.isEmpty || reasonText.length > 100)))) {
      return null;
    }
    final hit = jsonMap(profile['hit']);
    final charge = jsonMap(hit['charge']);
    return {
      'target': victim,
      'mode': mode,
      'creature': creature,
      'targetProne': creature && has('targetProne'),
      'within5': has('within5'),
      'charge':
          charge.isNotEmpty &&
          (creature || charge['bonusAction'] == null) &&
          chargedActions.contains(profile['id']),
      if (creature && controls['packTactics'] == true && has('packTactics'))
        'packTactics': true,
      if (creature &&
          controls['bloodFrenzy'] == true &&
          profile['melee'] == true &&
          has('bloodFrenzy'))
        'bloodFrenzy': true,
      if (creature && hit['grapple'] != null && has('grappleImmune'))
        'grappleImmune': true,
      if (creature && hit['grapple'] != null && has('restrainedImmune'))
        'restrainedImmune': true,
      if (!creature && profile['ignites'] == true && has('flammable'))
        'flammable': true,
      if (controls['charmed'] == true && has('targetNotCharmer'))
        'targetNotCharmer': true,
      if (controls['frightened'] == true && has('fearSourceVisible'))
        'fearSourceVisible': true,
      if (attackSource != null) 'source': attackSource,
      if (additional && paid.isEmpty) 'actionAvailable': true,
      if (attackSource == 'other') 'reason': reasonText,
      if (attackSource == 'reaction') 'opportunityConfirmed': true,
    };
  }
}

Map<String, String> naturalSourceLabels(DesktopLanguage language) =>
    language.isEnglish
    ? const {
        'normal': 'Attack action',
        'surge': 'Action Surge',
        'haste': 'Haste action · one attack',
        'other': 'Other additional action',
        'reaction': 'Opportunity attack · reaction',
        'rampage': 'Rampage · paid Bite',
      }
    : const {
        'normal': '攻击动作',
        'surge': '动作如潮',
        'haste': '加速术额外动作 · 一击',
        'other': '其他额外动作',
        'reaction': '机会攻击 · 反应',
        'rampage': '狂暴冲杀 · 已付费啮咬',
      };
