import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_ability_check.dart';
import 'native_mark_checks.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

class MarkTargetDraft {
  String target = '', ability = 'str';
  bool eligible = false, respectsCharmed = false;

  Json? choice({
    required bool hex,
    required bool charmed,
    String? fixedAbility,
  }) {
    if (target.isEmpty || !eligible || (charmed && !respectsCharmed))
      return null;
    return {
      'target': target,
      'eligibleCreature': true,
      'respectsCharmed': respectsCharmed,
      if (hex) 'hexAbility': fixedAbility ?? ability,
    };
  }

  List<Widget> fields(
    DesktopLanguage language,
    VoidCallback refresh, {
    required bool hex,
    required bool charmed,
    bool transfer = false,
    bool enabled = true,
  }) {
    final l = language.text;
    return [
      settlementInput(
        transfer ? l('新标记目标', 'New marked target') : l('标记目标', 'Marked target'),
        (value) {
          target = value.trim();
          eligible = respectsCharmed = false;
          refresh();
        },
        initial: target,
        enabled: enabled,
      ),
      if (hex && !transfer)
        selector<String>(
          l('诅咒属性检定', 'Hex ability checks'),
          ability,
          {for (final id in abilities.keys) id: abilityName(id, language)},
          enabled
              ? (value) {
                  ability = value ?? 'str';
                  refresh();
                }
              : null,
        ),
      settlementCheck(
        l(
          '目标是可见且在本次射程内的生物',
          'Target is a visible creature within this spell’s range',
        ),
        eligible,
        enabled
            ? (value) {
                eligible = value;
                refresh();
              }
            : null,
      ),
      if (charmed)
        settlementCheck(
          l('目标不是任何魅惑我的生物', 'Target is not any creature charming me'),
          respectsCharmed,
          enabled
              ? (value) {
                  respectsCharmed = value;
                  refresh();
                }
              : null,
        ),
    ];
  }
}

class NativeTargetMark extends StatefulWidget {
  const NativeTargetMark({
    super.key,
    required this.cast,
    required this.command,
    required this.busy,
    required this.language,
    this.checks = const {},
    this.checkPreview,
    this.checkGenius = const {},
    this.openHunterCheck,
  });

  final Json cast, checks, checkGenius;
  final SettleSpell command;
  final bool busy;
  final DesktopLanguage language;
  final AbilityCheckPreview? checkPreview;
  final VoidCallback? openHunterCheck;

  @override
  State<NativeTargetMark> createState() => _NativeTargetMarkState();
}

class _NativeTargetMarkState extends State<NativeTargetMark> {
  MarkTargetDraft draft = MarkTargetDraft();
  int draftRevision = 0;
  bool zero = false, submitting = false, failed = false;
  String reason = 'voluntary';

  (Object?, Object?, Object?) _identity(Json cast) {
    final mark = jsonMap(cast['mark']);
    return (cast['id'], mark['target'], mark['state']);
  }

  @override
  void didUpdateWidget(NativeTargetMark oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (_identity(oldWidget.cast) == _identity(widget.cast)) return;
    draft = MarkTargetDraft();
    draftRevision++;
    zero = failed = false;
    reason = 'voluntary';
  }

  Future<void> _send(String ability, Json fields) async {
    if (submitting || widget.busy) return;
    final identity = _identity(widget.cast);
    setState(() {
      submitting = true;
      failed = false;
    });
    var saved = false;
    try {
      saved = await widget.command(ability, {
        'castId': widget.cast['id'],
        ...fields,
      });
    } finally {
      if (mounted) {
        setState(() {
          submitting = false;
          if (_identity(widget.cast) == identity) {
            failed = !saved;
            if (saved) {
              draft = MarkTargetDraft();
              draftRevision++;
              zero = false;
            }
          }
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = widget.language.text;
    final cast = widget.cast;
    final mark = jsonMap(cast['mark']);
    final phase = mark['state'];
    final target = mark['target'];
    final active =
        cast['markActive'] as bool? ?? (mark.isNotEmpty && phase != 'ended');
    final bind = cast['canBindMark'] == true;
    final transfer = active && phase == 'down';
    final busy = widget.busy || submitting;
    final blocked = busy || cast['markActionBlocked'] == true;
    final hex = cast['spellId'] == 'hex';
    final charmed = cast['charmed'] == true;
    final ability = mark['hexAbility'] as String?;
    final choice = draft.choice(
      hex: hex,
      charmed: charmed,
      fixedAbility: transfer ? ability : null,
    );
    final minutes = (integer(mark['remainingSeconds']) / 60).ceil();
    final label = ability == null ? '' : abilityName(ability, widget.language);
    final canTransfer =
        cast['canTransferMark'] == true && (!hex || ability != null);
    return V4Panel(
      borderColor: active ? success : hairline,
      padding: const EdgeInsets.all(12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: 8,
        children: [
          if (mark.isNotEmpty) ...[
            PanelTitle(
              Icons.my_location,
              l('标记目标 · $target', 'Marked target · $target'),
              color: arcane,
            ),
            if (!active)
              note(l('此标记已结束。', 'This mark has ended.'))
            else if (mark['remainingSeconds'] != null)
              note(
                l(
                  '专注剩余 $minutes 分钟',
                  '$minutes minutes of concentration remaining',
                ),
              ),
            if (phase == 'down')
              note(l('目标已降至 0 生命。', 'The target dropped to 0 HP.')),
            if (ability != null)
              note(
                l(
                  '${label}检定具有劣势。攻击和豁免照常结算。',
                  'Disadvantage on $label checks. Resolve attacks and saving throws as usual.',
                ),
              )
            else if (!hex)
              note(
                l(
                  '寻找该目标的感知（察觉／求生）检定具有优势。',
                  'Advantage on Wisdom (Perception/Survival) checks to find this target.',
                ),
              ),
          ],
          if (mark.isNotEmpty || records(cast['markChecks']).isNotEmpty)
            NativeMarkChecks(
              key: ValueKey((cast['id'], target)),
              cast: cast,
              mark: mark,
              busy: busy,
              command: widget.command,
              language: widget.language,
              checks: widget.checks,
              checkPreview: widget.checkPreview,
              geniusPlan: widget.checkGenius,
              openHunterCheck: widget.openHunterCheck,
            ),
          if (active && phase == 'active') ...[
            settlementCheck(
              l(
                '确认此目标实际降至 0 生命',
                'Confirm this target actually dropped to 0 HP',
              ),
              zero,
              blocked ? null : (value) => setState(() => zero = value),
            ),
            Align(
              alignment: Alignment.centerLeft,
              child: actionButton(
                l('记录目标归零', 'Record target at zero'),
                blocked || !zero
                    ? null
                    : () => _send('mark-target-down', {
                        'target': target,
                        'actualZeroHp': true,
                      }),
              ),
            ),
          ],
          if (bind || transfer) ...[
            if (bind)
              note(
                l(
                  '本次施法已支付，补填目标不再扣位。',
                  'This casting is paid. Attaching a target spends no additional slot.',
                ),
              ),
            KeyedSubtree(
              key: ValueKey(draftRevision),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                spacing: 8,
                children: draft.fields(
                  widget.language,
                  () => setState(() {}),
                  hex: hex,
                  charmed: charmed,
                  transfer: transfer,
                  enabled: !blocked,
                ),
              ),
            ),
            if (transfer)
              note(
                l(
                  '在后续自己的回合用附赠动作转移，持续时间和消耗的法术位保持原值。',
                  'Transfer with a bonus action on a subsequent turn of yours. Keep the original duration and slot cost.',
                ),
              ),
            Align(
              alignment: Alignment.centerLeft,
              child: actionButton(
                transfer
                    ? l('转移标记', 'Transfer mark')
                    : l('补填本次目标', 'Attach target to this cast'),
                blocked ||
                        choice == null ||
                        (transfer &&
                            (!canTransfer || choice['target'] == target))
                    ? null
                    : () => _send(
                        transfer ? 'transfer-target-mark' : 'bind-target-mark',
                        {'choice': choice},
                      ),
                primary: transfer,
              ),
            ),
          ],
          if (active)
            Row(
              spacing: 8,
              children: [
                Expanded(
                  child: selector<String>(
                    l('标记结束原因', 'Reason for ending mark'),
                    reason,
                    {
                      'voluntary': l('主动结束', 'End voluntarily'),
                      'dispelled': l('效果被解除', 'Effect dispelled'),
                      'concentration-failed': l('专注失败', 'Concentration failed'),
                    },
                    busy
                        ? null
                        : (value) =>
                              setState(() => reason = value ?? 'voluntary'),
                  ),
                ),
                actionButton(
                  l('结束标记', 'End mark'),
                  busy
                      ? null
                      : () => _send('end-target-mark', {'reason': reason}),
                ),
              ],
            ),
          if (failed)
            Semantics(
              liveRegion: true,
              child: note(
                l(
                  '标记状态已变化，请核对专注、目标及附赠动作。',
                  'Mark state changed. Check concentration, target and bonus action.',
                ),
                color: danger,
              ),
            ),
        ],
      ),
    );
  }
}
