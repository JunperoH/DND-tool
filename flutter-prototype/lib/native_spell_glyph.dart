import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_spell_settlement.dart';
import 'native_spell_devil.dart';
import 'native_spell_summon.dart';
import 'native_ui.dart';
import 'theme.dart';

const _placementNames = {
  'summon': ['召唤生物', 'Summon'],
  'trap': ['陷阱', 'Trap'],
  'guardian': ['守卫', 'Guardian'],
  'weapon': ['法术武器', 'Spell weapon'],
  'hazard': ['危险造物', 'Hazard'],
};

String _formationLabel(Json formation, DesktopLanguage language) {
  final l = language.text;
  final challenge = (formation['challenge'] as num?) ?? 1;
  final cr = challenge < 1
      ? '1/${(1 / challenge).round()}'
      : '${challenge.toInt()}';
  final roll = formation['die'];
  return l(
    '${roll == null ? '' : '1d6 = $roll · '}召唤 ${formation['count']} 个 · CR ≤ $cr',
    '${roll == null ? '' : '1d6 = $roll · '}Summon ${formation['count']} · CR ≤ $cr',
  );
}

Widget glyphReleasePlacement(Json release, DesktopLanguage language) {
  final l = language.text;
  final place = jsonMap(release['placement']);
  final formation = jsonMap(place['formation']);
  final summoned = place['summoned'];
  return note(
    [
      '${pairedRuleText(_placementNames[place['kind']], language) ?? place['kind']} · ${place['location']}',
      if (summoned != null)
        l(
          '$summoned · 攻击目标 ${release['target']}',
          '$summoned · Attack target ${release['target']}',
        ),
      if (formation.isNotEmpty) _formationLabel(formation, language),
    ].join(' · '),
  );
}

class GlyphInscriptionDraft {
  GlyphInscriptionDraft(this.entry, this.slot, this.language);

  Json entry;
  Json? slot;
  DesktopLanguage language;
  String kind = 'runes', medium = 'surface', location = '', trigger = '';
  String houndPassword = '';
  String? damageType, spellId, source, storedSlotId, targeting;

  void updateCasting(Json spell, Json? castingSlot, DesktopLanguage locale) {
    entry = spell;
    slot = castingSlot;
    language = locale;
  }

  List<Json> slots(Json spell) => records(spell['slots'])
      .where(
        (value) =>
            integer(value['level']) <= integer(slot?['level']) &&
            integer(value['remaining']) > (value['id'] == slot?['id'] ? 1 : 0),
      )
      .toList();

  List<Json> get options => records(
    entry['glyphOptions'],
  ).where((value) => slots(value).isNotEmpty).toList();
  Json? get spell =>
      options.where((value) => value['spellId'] == spellId).firstOrNull;
  String? get castingClass {
    final available = jsonList(spell?['sources']).whereType<String>().toList();
    return available.contains(source)
        ? source
        : available.length == 1
        ? available.first
        : null;
  }

  Json? get storedSlot {
    final available = slots(spell ?? const {});
    return available
            .where((value) => value['id'] == storedSlotId)
            .firstOrNull ??
        (available.length == 1 ? available.first : null);
  }

  String? get targetMode {
    final available = jsonList(
      spell?['targeting'],
    ).whereType<String>().toList();
    return available.contains(targeting)
        ? targeting
        : available.length == 1
        ? available.first
        : null;
  }

  Json? get choice {
    if (location.isEmpty || trigger.isEmpty) return null;
    final base = {
      'kind': kind,
      'medium': medium,
      'location': location,
      'trigger': trigger,
    };
    if (kind == 'runes')
      return damageType == null ? null : {...base, 'damageType': damageType};
    final additionalSlot = storedSlot;
    if (spellId == 'faithful-hound' && houndPassword.isEmpty) return null;
    if (spell == null ||
        additionalSlot == null ||
        castingClass == null ||
        targetMode == null)
      return null;
    return {
      ...base,
      'spell': {
        'spellId': spellId,
        'castingClass': castingClass,
        'slotLevel': additionalSlot['level'],
        'pool': additionalSlot['pact'] == true
            ? 'pact'
            : additionalSlot['created'] == true
            ? 'created'
            : 'regular',
        'targeting': targetMode,
        'eligibleTargeting': true,
        if (spellId == 'faithful-hound') 'faithfulHoundPassword': houndPassword,
      },
    };
  }

  List<Widget> fields(VoidCallback refresh) {
    final l = language.text;
    return [
      PanelTitle(
        Icons.auto_fix_high_outlined,
        l('刻画守卫刻文', 'Inscribe Glyph of Warding'),
        color: arcane,
      ),
      selector(
        l('刻纹效果', 'Glyph effect'),
        kind,
        {
          'runes': l('爆炸符文', 'Explosive Runes'),
          'stored': l('储存法术', 'Spell Glyph'),
        },
        (value) {
          if (value != null) kind = value;
          refresh();
        },
      ),
      selector(
        l('刻画介质', 'Inscription surface'),
        medium,
        {
          'surface': l('表面', 'Surface'),
          'object': l('可闭合物件', 'Closable object'),
        },
        (value) {
          if (value != null) medium = value;
          refresh();
        },
      ),
      settlementInput(l('刻画位置', 'Inscription location'), (value) {
        location = value.trim();
        refresh();
      }, limit: 120),
      settlementInput(
        l('触发条件与例外', 'Trigger conditions and exceptions'),
        (value) {
          trigger = value.trim();
          refresh();
        },
        limit: 240,
        lines: 2,
      ),
      if (kind == 'runes')
        selector(
          l('爆炸伤害类型', 'Explosion damage type'),
          damageType,
          {
            for (final type in const [
              'acid',
              'cold',
              'fire',
              'lightning',
              'thunder',
            ])
              type: damageName(type, language),
          },
          (value) {
            damageType = value;
            refresh();
          },
        )
      else ...[
        selector(
          l('储存的已备法术', 'Prepared spell to store'),
          spell?['spellId'] as String?,
          {
            for (final option in options)
              '${option['spellId']}':
                  '${ruleName(option, language: language)} · ${circle(option['level'], language: language)}',
          },
          (value) {
            spellId = value;
            source = storedSlotId = targeting = null;
            houndPassword = '';
            refresh();
          },
        ),
        if (spellId == 'faithful-hound')
          settlementInput(l('忠犬警戒口令', 'Faithful Hound watchword'), (value) {
            houndPassword = value.trim();
            refresh();
          }, limit: 100),
        if (options.isEmpty)
          note(
            l(
              '当前环位下没有可储存的已备法术或额外法术位。',
              'No prepared spells with another eligible slot at this level.',
            ),
          ),
        if (spell case final Json selected) ...[
          selector(
            l('储存法术的施法职业', 'Stored spell’s casting class'),
            castingClass,
            {
              for (final value in jsonList(selected['sources']))
                '$value': '$value',
            },
            (value) {
              source = value;
              refresh();
            },
          ),
          selector(
            l('储存法术消耗的法术位', 'Slot spent on the stored spell'),
            storedSlot?['id'] as String?,
            {
              for (final value in slots(selected))
                '${value['id']}':
                    '${(language.isEnglish ? value['labelEn'] : null) ?? value['label']} · ${circle(value['level'], language: language)} · ${integer(value['remaining']) - (value['id'] == slot?['id'] ? 1 : 0)}/${value['total']}',
            },
            (value) {
              storedSlotId = value;
              refresh();
            },
          ),
          selector(
            l('触发时的法术目标', 'Spell targets when triggered'),
            targetMode,
            {
              for (final value in jsonList(selected['targeting']))
                '$value': switch (value) {
                  'placement' => l(
                    '最靠近触发者的合法位置',
                    'Nearest legal location to the triggering creature',
                  ),
                  'area' => l(
                    '以触发者为中心的区域',
                    'Area centered on the triggering creature',
                  ),
                  _ => l('触发刻纹的单个生物', 'The creature that triggered the glyph'),
                },
            },
            (value) {
              targeting = value;
              refresh();
            },
          ),
        ],
      ],
    ];
  }
}

class NativeSpellGlyph extends StatelessWidget {
  const NativeSpellGlyph({
    super.key,
    required this.record,
    required this.command,
    required this.busy,
    this.onOpenCast,
  });

  final Json record;
  final SettleSpell command;
  final bool busy;
  final ValueChanged<String>? onOpenCast;

  @override
  Widget build(BuildContext context) {
    final language = context.language;
    final l = language.text;
    final cast = jsonMap(record['cast']);
    final inscription = jsonMap(record['inscription']);
    final spell = jsonMap(record['savedSpell']);
    final state = jsonMap(record['state']);
    final runes = inscription['kind'] == 'runes';
    final phase = state['phase'];
    final placement = record['placementKind'] != null;
    final remaining = state['remainingSeconds'] as int?;
    final condition = '${inscription['trigger']}';
    Future<void> send(String ability, Json fields) async {
      await command(ability, {'castId': cast['id'], ...fields});
    }

    Future<void> end(String reason, String detail) async {
      if (await confirm(
            context,
            l('结束守卫刻文', 'End Glyph of Warding'),
            detail,
            action: l('结束', 'End'),
          ) &&
          context.mounted) {
        await send('spell-glyph-end', {'reason': reason, 'confirmed': true});
      }
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        PanelTitle(
          Icons.auto_fix_high_outlined,
          runes
              ? l(
                  '爆炸符文 · ${damageNames[inscription['damageType']]}',
                  'Explosive Runes · ${damageName(inscription['damageType'], language)}',
                )
              : l(
                  '储存法术 · ${ruleName(spell)} · ${circle(spell['slotLevel'])}',
                  'Spell Glyph · ${ruleName(spell, language: language)} · ${circle(spell['slotLevel'], language: language)}',
                ),
          color: arcane,
        ),
        note(
          l(
            '${inscription['medium'] == 'object' ? '可闭合物件' : '表面'} · ${inscription['location']}',
            '${inscription['medium'] == 'object' ? 'Closable object' : 'Surface'} · ${inscription['location']}',
          ),
        ),
        note(l('触发条件 · $condition', 'Trigger condition · $condition')),
        if (spell.isNotEmpty)
          note(
            l(
              '储存时另消耗 ${circle(spell['slotLevel'])}法术位',
              'Storing the spell spent a separate ${circle(spell['slotLevel'], language: language)} slot.',
            ),
          ),
        Tag(switch (phase) {
          'triggered' => l(
            '已触发 · ${state['target']}',
            'Triggered · ${state['target']}',
          ),
          'awaiting-placement' => l(
            '已触发 · 等待放置',
            'Triggered · Waiting for placement',
          ),
          'ended' => l('刻纹已结束', 'Glyph ended'),
          _ => l('等待触发', 'Waiting for trigger'),
        }, color: brass),
        if (remaining != null)
          note(
            remaining == 0
                ? l('储存法术持续时间已结束', 'The stored spell’s duration has ended')
                : l(
                    '储存法术还剩 $remaining 秒',
                    '$remaining seconds remain on the stored spell',
                  ),
          ),
        if (phase == 'awaiting-placement') ...[
          note(
            l(
              '触发生物 · ${state['target']}',
              'Triggering creature · ${state['target']}',
            ),
          ),
          if (jsonMap(state['formation']) case final Json formation
              when formation.isNotEmpty)
            note(_formationLabel(formation, language), color: brass),
        ],
        Wrap(
          spacing: 7,
          runSpacing: 7,
          children: [
            if (phase == 'inscribed') ...[
              actionButton(
                l('触发刻纹', 'Trigger glyph'),
                busy
                    ? null
                    : () async {
                        final choice = await _triggerGlyph(
                          context,
                          condition,
                          runes,
                          spell['targeting'] == 'area',
                          placement,
                          anonymousSaves:
                              runes || record['storedAreaSave'] != false,
                        );
                        if (choice != null && context.mounted)
                          await send('spell-glyph-trigger', choice);
                      },
                primary: true,
              ),
              if (inscription['medium'] == 'object')
                actionButton(
                  l('物件已移动超过 10 尺', 'Object moved more than 10 feet'),
                  busy
                      ? null
                      : () => end(
                          'moved',
                          l(
                            '确认物件已移动超过 10 尺。',
                            'Confirm the object moved more than 10 feet.',
                          ),
                        ),
                ),
              actionButton(
                l('刻纹已被解除', 'Glyph dispelled'),
                busy
                    ? null
                    : () => end(
                        'dispelled',
                        l(
                          '确认刻纹已经被解除。',
                          'Confirm that the glyph has been dispelled.',
                        ),
                      ),
              ),
            ] else if (phase == 'awaiting-placement') ...[
              actionButton(
                l('放置刻纹效果', 'Place glyph effect'),
                busy
                    ? null
                    : () async {
                        final choice = await _placeGlyph(
                          context,
                          state,
                          isDemonSummonSpell(spell['spellId']),
                          spell['spellId'] == 'infernal-calling',
                        );
                        if (choice != null && context.mounted)
                          await send('spell-glyph-place', {
                            'placement': choice,
                          });
                      },
                primary: true,
              ),
            ] else ...[
              if (jsonMap(state['released'])['id'] case final String id
                  when onOpenCast != null)
                actionButton(
                  l('打开储存法术结算', 'Open stored spell resolution'),
                  busy ? null : () => onOpenCast!(id),
                  primary: true,
                ),
              if (remaining != null && remaining > 0)
                actionButton(
                  l('剩余时间已过', 'Remaining duration elapsed'),
                  busy
                      ? null
                      : () async {
                          if (await confirm(
                                context,
                                l('推进游戏时间', 'Advance in-game time'),
                                l(
                                  '确认已过去 $remaining 秒游戏时间。',
                                  'Confirm that $remaining seconds have passed in the game.',
                                ),
                                action: l('确认', 'Confirm'),
                              ) &&
                              context.mounted) {
                            await send('spell-glyph-time', {
                              'seconds': remaining,
                              'elapsedConfirmed': true,
                            });
                          }
                        },
                ),
              actionButton(
                l('关闭刻纹记录', 'Close glyph record'),
                busy || (remaining ?? 0) > 0
                    ? null
                    : () => send('spell-glyph-close', {
                        'resolvedOrCancelled': true,
                      }),
              ),
            ],
          ],
        ),
      ],
    );
  }
}

Future<Json?> _triggerGlyph(
  BuildContext context,
  String condition,
  bool runes,
  bool storedArea,
  bool placement, {
  required bool anonymousSaves,
}) {
  final language = context.language;
  final l = language.text;
  final area = !placement && (runes || storedArea);
  final countOnly = area && anonymousSaves;
  var target = '', inside = true;
  var count = '1';
  final others = <String>[];
  return settlementDialog(
    context,
    title: l('触发守卫刻文', 'Trigger Glyph of Warding'),
    submit: l('触发刻纹', 'Trigger glyph'),
    fields: (refresh) => [
      note(
        l('触发条件 · $condition', 'Trigger condition · $condition'),
        color: brass,
      ),
      if (countOnly)
        settlementInput(
          l('受影响生物数量', 'Number of affected creatures'),
          (value) {
            count = value.trim();
            refresh();
          },
          initial: count,
          numeric: true,
          limit: 2,
        )
      else
        settlementInput(
          l('触发生物名称（选填）', 'Triggering creature name (optional)'),
          (value) {
            target = value.trim();
            refresh();
          },
        ),
      if (placement)
        note(
          l(
            '触发后登记效果最靠近触发者的合法位置。',
            'After triggering, record the nearest legal location to the triggering creature.',
          ),
        ),
      if (area && !countOnly) ...[
        note(
          runes
              ? l(
                  '登记刻纹周围 20 尺半径内的受影响生物。',
                  'Record the affected creatures within 20 feet of the glyph.',
                )
              : l(
                  '区域以触发生物为中心，登记实际受到法术影响的生物。',
                  'Center the area on the triggering creature and record the creatures affected by the spell.',
                ),
        ),
        settlementCheck(
          l('触发生物也受到影响', 'The triggering creature is also affected'),
          inside,
          (value) {
            inside = value;
            refresh();
          },
        ),
        for (final (index, name) in others.indexed)
          settlementInput(
            l(
              '其他目标 ${index + 1} 名称（选填）',
              'Other target ${index + 1} name (optional)',
            ),
            (value) {
              others[index] = value.trim();
              refresh();
            },
            key: ValueKey(index),
            initial: name,
          ),
        actionButton(
          l('添加受影响生物', 'Add affected creature'),
          others.length >= 39
              ? null
              : () {
                  others.add('');
                  refresh();
                },
        ),
      ],
    ],
    selection: () {
      if (countOnly) {
        final total = int.tryParse(count);
        if (total == null || total < 0 || total > 40) return null;
        return {
          'target': l('触发生物', 'Triggering creature'),
          'affected': [
            for (var index = 1; index <= total; index++)
              tableTargetName('', language, number: index),
          ],
          'triggerOccurred': true,
        };
      }
      final trigger = tableTargetName(target, language, number: 1);
      final affected = [
        if (!placement && (!area || inside)) trigger,
        for (final (index, name) in others.indexed)
          tableTargetName(name, language, number: index + 2),
      ];
      if (affected.length !=
          affected.map((name) => name.toLowerCase()).toSet().length)
        return null;
      return {'target': trigger, 'affected': affected, 'triggerOccurred': true};
    },
  );
}

Future<Json?> _placeGlyph(
  BuildContext context,
  Json state,
  bool demon,
  bool devil,
) {
  final language = context.language;
  final l = language.text;
  final summon = state['kind'] == 'summon';
  final formation = jsonMap(state['formation']);
  var location = '', summoned = '';
  var nearest = false;
  final ward = DemonWardDraft();
  final devilDraft = DevilPositionDraft(integer(formation['challenge']));
  return settlementDialog(
    context,
    title: l('放置刻纹效果', 'Place glyph effect'),
    submit: l('确认放置', 'Confirm placement'),
    fields: (refresh) => [
      note(
        l(
          '触发生物 · ${state['target']}',
          'Triggering creature · ${state['target']}',
        ),
        color: brass,
      ),
      if (formation.isNotEmpty) note(_formationLabel(formation, language)),
      if (summon)
        settlementInput(
          l('主持人确认的生物或群组', 'Creature or group confirmed by the GM'),
          (value) {
            summoned = value.trim();
            refresh();
          },
        ),
      settlementInput(l('放置位置', 'Placement location'), (value) {
        location = value.trim();
        nearest = false;
        refresh();
      }, limit: 120),
      settlementCheck(
        l(
          '确认这是最靠近触发者的合法位置',
          'This is the nearest legal location to the triggering creature',
        ),
        nearest,
        (value) {
          nearest = value;
          refresh();
        },
      ),
      if (demon) ...ward.fields(language, refresh),
      if (devil) ...devilDraft.fields(language, refresh),
    ],
    selection: () =>
        location.isEmpty ||
            !nearest ||
            !ward.ready ||
            (summon && summoned.isEmpty) ||
            (devil && devilDraft.selection == null)
        ? null
        : {
            'location': location,
            'nearestConfirmed': true,
            if (summon) 'summoned': summoned,
            if (ward.selection != null) 'ward': ward.selection,
            if (devil) 'devil': devilDraft.selection,
          },
  );
}
