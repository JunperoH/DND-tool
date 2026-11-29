import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_ability_check.dart';
import 'native_cleric_domains.dart';
import 'native_mark_checks.dart';
import 'native_ranger_choices.dart';
import 'native_sorcery_spell_effects.dart';
import 'native_spell_settlement.dart';
import 'native_spell_effects.dart';
import 'native_spell_glyph.dart';
import 'native_spell_summon.dart';
import 'native_spell_ward.dart';
import 'native_spell_faithful_hound.dart';
import 'native_spell_weapon.dart';
import 'native_spell_receipts.dart';
import 'native_ui.dart';
import 'theme.dart';

class NativeCastSettlement extends StatelessWidget {
  const NativeCastSettlement({
    super.key,
    required this.cast,
    required this.command,
    required this.busy,
    this.onOpenCast,
    this.checks = const {},
    this.checkPreview,
    this.checkGenius = const {},
    this.showHeading = true,
    this.language = DesktopLanguage.chinese,
  });
  final Json cast;
  final SettleSpell command;
  final bool busy, showHeading;
  final ValueChanged<String>? onOpenCast;
  final Json checks, checkGenius;
  final AbilityCheckPreview? checkPreview;
  final DesktopLanguage language;

  String l(String zh, String en) => language.text(zh, en);
  String name(Json row) => ruleName(row, language: language);

  String _symbolName(Json effect) =>
      pairedRuleText(effect['label'], language) ?? l('徽记术', 'Symbol');

  String _stageName(Json stage) =>
      stage['name'] == null && stage['nameEn'] == null
      ? l('伤害', 'Damage')
      : name(stage);

  Future<void> _settle(
    BuildContext context,
    String ability,
    Json fields,
    Future<Json?> choice,
  ) async {
    final payload = await choice;
    if (payload == null || !context.mounted) return;
    await command(ability, {'castId': cast['id'], ...fields, ...payload});
  }

  Future<bool> _send(String ability, [Json fields = const {}]) =>
      command(ability, {'castId': cast['id'], ...fields});

  Future<void> _close(BuildContext context, String ability) async {
    if (await confirm(
          context,
          l('关闭结算记录', 'Close cast record'),
          l(
            '请确认本次结果已经处理或不再需要结算。',
            'Confirm that this cast has been resolved or cancelled.',
          ),
          action: l('关闭', 'Close'),
        ) &&
        context.mounted) {
      await _send(ability, {'resolvedOrCancelled': true});
    }
  }

  @override
  Widget build(BuildContext context) {
    final rolls = jsonMap(cast['rolls']);
    final glyph = jsonMap(cast['glyph']);
    final glyphRelease = jsonMap(cast['glyphRelease']);
    final summon = jsonMap(cast['summon']);
    final ward = jsonMap(cast['ward']);
    final faithfulHound = jsonMap(cast['faithfulHound']);
    final weapon = jsonMap(cast['weapon']);
    final weaponAttacks = jsonList(cast['weaponAttacks']);
    final saves = jsonMap(cast['saves']);
    final healing = jsonMap(cast['healing']);
    final twin = jsonMap(cast['twin']);
    final mark = jsonMap(cast['mark']);
    final temporaryHp = jsonMap(cast['temporaryHp']);
    final profile = jsonMap(rolls['profile']);
    final stages = records(cast['stages']);
    final instances = records(rolls['instances']);
    final saveTargets = records(saves['targets']);
    final lateSave = jsonMap(cast['lateSaveProfile']);
    final missileCount = integer(cast['missileCount']);
    final affinityUsed = jsonMap(rolls['affinityUsed']);
    final damage = [
      for (final instance in instances)
        if (instance['damage'] != null) jsonMap(instance['damage']),
    ];

    return V4Panel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (showHeading) ...[
            heading(
              name(cast),
              subtitle:
                  '${(language.isEnglish ? cast['costEn'] : null) ?? cast['cost'] ?? ''}',
            ),
            const Divider(),
          ] else if ((language.isEnglish ? cast['costEn'] : cast['cost'])
              case final String cost when cost.isNotEmpty)
            note(cost),
          if (glyph.isNotEmpty)
            NativeSpellGlyph(
              record: glyph,
              command: command,
              busy: busy,
              onOpenCast: onOpenCast,
            ),
          if (glyphRelease.isNotEmpty)
            note(
              l(
                '守卫刻纹释放 · ${glyphRelease['target']}${glyphRelease['targeting'] == 'area' ? '为区域中心' : ''}',
                'Glyph of Warding released · ${glyphRelease['target']}${glyphRelease['targeting'] == 'area' ? ' is the area’s center' : ''}',
              ),
            ),
          if (glyphRelease['placement'] != null)
            glyphReleasePlacement(glyphRelease, language),
          if (glyphRelease.isNotEmpty &&
              jsonMap(cast['original'])['concentration'] == true)
            note(
              l(
                '刻纹让此法术持续完整时长。',
                'The glyph makes this spell last its full duration.',
              ),
            ),
          if (summon.isNotEmpty)
            NativeSpellSummon(summon: summon, command: command, busy: busy),
          if (ward.isNotEmpty)
            NativeSpellWard(
              ward: ward,
              casterName: cast['casterName'] as String?,
              castId: '${cast['id']}',
              command: command,
              busy: busy,
            ),
          if (faithfulHound.isNotEmpty)
            NativeSpellFaithfulHound(
              hound: faithfulHound,
              castId: '${cast['id']}',
              command: command,
              busy: busy,
            ),
          if (weapon.isNotEmpty)
            NativeSpellWeapon(
              weapon: weapon,
              castId: '${cast['id']}',
              command: command,
              busy: busy,
            ),
          if (profile['rules'] case final String rules when rules.isNotEmpty)
            note(rules),
          if (affinityUsed.isNotEmpty)
            Tag(
              l(
                '元素亲和 · 第 ${integer(affinityUsed['index']) + 1} 组 · ${damageNames[affinityUsed['type']]} ${signed(integer(affinityUsed['bonus']))}${affinityUsed['resistance'] == true ? ' · 已获得抗性' : ''}',
                'Elemental Affinity · Group ${integer(affinityUsed['index']) + 1} · ${damageName(affinityUsed['type'], language)} ${signed(integer(affinityUsed['bonus']))}${affinityUsed['resistance'] == true ? ' · Resistance gained' : ''}',
              ),
              color: arcane,
            ),
          if (temporaryHp.isNotEmpty) _temporaryHp(context, temporaryHp),
          NativeSorcerySpellEffects(cast: cast, command: command, busy: busy),
          NativeSpellEffects(cast: cast, command: command, busy: busy),
          if (saves['symbolArea'] != null)
            _symbolArea(context, jsonMap(saves['symbolArea'])),
          if (saves.isNotEmpty) ...[
            PanelTitle(
              Icons.shield_outlined,
              l('目标豁免', 'Target saving throws'),
              color: arcane,
            ),
            for (final (index, target) in saveTargets.indexed)
              _targetSave(
                context,
                jsonMap(saves['profile']),
                target,
                index,
                damage,
                cast['prismaticSpray'] == true ||
                    cast['symbol'] != null ||
                    stages.isNotEmpty ||
                    (profile.isNotEmpty && profile['kind'] != 'manual'),
              ),
            if (saves['canAddTarget'] == true)
              actionButton(
                l('添加目标', 'Add target'),
                busy
                    ? null
                    : () => _settle(
                        context,
                        'spell-save-add-target',
                        {},
                        addSpellSaveTarget(
                          context,
                          saveTargets.map((target) => '${target['name']}'),
                        ),
                      ),
              ),
            const Divider(),
          ],
          if (lateSave.isNotEmpty && saves.isEmpty)
            actionButton(
              l('补录豁免目标', 'Add missing saving throw targets'),
              busy
                  ? null
                  : () => _settle(
                      context,
                      'spell-roll-targets',
                      {},
                      spellRollTargets(context, cast, lateSave),
                    ),
            ),
          if (missileCount > 0)
            MissileSettlement(
              cast: cast,
              count: missileCount,
              command: command,
              busy: busy,
            )
          else if (rolls.isNotEmpty) ...[
            if (weapon.isEmpty ||
                instances.any((row) => row['attack'] != null) ||
                weaponAttacks.any((row) => row != null))
              PanelTitle(
                Icons.flash_on_outlined,
                weapon.isEmpty
                    ? l('伤害结算', 'Damage resolution')
                    : l('浮空武器 · 攻击结算', 'Spiritual Weapon · Resolve attacks'),
                color: arcane,
              ),
            for (final (index, row) in instances.indexed)
              if (weapon.isEmpty ||
                  row['attack'] != null ||
                  weaponAttacks[index] != null)
                _damageInstance(
                  context,
                  profile,
                  row,
                  index,
                  stages,
                  saveTargets.isNotEmpty,
                  weapon: weapon,
                  weaponAttack: weapon.isEmpty
                      ? const {}
                      : jsonMap(weaponAttacks[index]),
                ),
            for (final next in records(cast['nextDamage']))
              actionButton(
                next['twinTarget'] == null
                    ? l('下一次触发', 'Next trigger')
                    : l(
                        '${next['name']} · 下一次触发',
                        '${name(next)} · Next trigger',
                      ),
                busy
                    ? null
                    : () => _send('spell-manual-next', {
                        'expectedCount': instances.length,
                        if (next['twinTarget'] != null)
                          'twinTarget': next['twinTarget'],
                      }),
              ),
          ],
          if (healing.isNotEmpty) _healing(context, healing),
          if (twin.isNotEmpty) _twin(context, twin),
          if (cast['canResumeDamage'] == true)
            actionButton(
              l('补建已施放的伤害结算', 'Restore damage tracking for this cast'),
              busy ? null : () => _send('resume-spell-rolls'),
            ),
          if (mark.isNotEmpty || cast['canBindMark'] == true)
            _mark(context, mark),
          if (mark.isNotEmpty || records(cast['markChecks']).isNotEmpty)
            NativeMarkChecks(
              cast: cast,
              mark: mark,
              busy: busy,
              command: command,
              checks: checks,
              checkPreview: checkPreview,
              geniusPlan: checkGenius,
            ),
          if (rolls.isEmpty &&
              glyph.isEmpty &&
              faithfulHound.isEmpty &&
              saves.isEmpty &&
              healing.isEmpty &&
              twin.isEmpty &&
              mark.isEmpty &&
              cast['canBindMark'] != true &&
              temporaryHp.isEmpty)
            note(l('该法术的施放结果已记录。', 'This casting has been recorded.')),
          if (rolls.isNotEmpty ||
              saves.isNotEmpty ||
              healing.isNotEmpty ||
              twin.isNotEmpty) ...[
            const Divider(),
            Wrap(
              spacing: 7,
              runSpacing: 7,
              children: [
                if (rolls.isNotEmpty)
                  actionButton(
                    l('关闭掷骰记录', 'Close roll record'),
                    busy ||
                            saves['canCloseDamage'] == false ||
                            weapon['canClose'] == false
                        ? null
                        : () => _close(context, 'close-spell-rolls'),
                  ),
                if (saves.isNotEmpty)
                  actionButton(
                    l('关闭豁免记录', 'Close saving throw record'),
                    busy || saves['canClose'] == false
                        ? null
                        : () => _close(context, 'close-spell-saves'),
                  ),
                if (healing.isNotEmpty)
                  actionButton(
                    l('关闭治疗记录', 'Close healing record'),
                    busy ? null : () => _close(context, 'close-spell-healing'),
                  ),
                if (twin.isNotEmpty)
                  actionButton(
                    l('关闭孪生目标记录', 'Close Twinned Spell target record'),
                    busy ? null : () => _close(context, 'close-spell-twin'),
                  ),
              ],
            ),
          ],
        ],
      ),
    );
  }

  Widget _symbolArea(BuildContext context, Json area) {
    final inscription = jsonMap(cast['symbol']);
    final effect = jsonMap(cast['symbolEffect']);
    final phase = area['phase'];
    final remaining = integer(area['seconds']);
    final time =
        '${remaining ~/ 60}:${(remaining % 60).toString().padLeft(2, '0')}';
    final condition = '${inscription['trigger']}';
    Future<void> end(String reason, String detail) async {
      if (await confirm(
            context,
            l('结束徽记', 'End Symbol'),
            detail,
            action: l('确认结束', 'Confirm end'),
          ) &&
          context.mounted) {
        await _send('spell-symbol-end', {'reason': reason, 'confirmed': true});
      }
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        PanelTitle(
          Icons.auto_fix_high_outlined,
          _symbolName(effect),
          color: arcane,
        ),
        note(
          l(
            '${inscription['medium'] == 'object' ? '可闭合物件' : '表面'} · ${inscription['location']}',
            '${inscription['medium'] == 'object' ? 'Closable object' : 'Surface'} · ${inscription['location']}',
          ),
        ),
        note(l('触发条件 · $condition', 'Trigger condition · $condition')),
        Tag(switch (phase) {
          'active' => l(
            '持续中 · $time · 60 尺半径',
            'Active · $time · 60-foot radius',
          ),
          'ended' => l('徽记已结束', 'Symbol has ended'),
          _ => l('等待触发', 'Waiting for trigger'),
        }, color: brass),
        Wrap(
          spacing: 7,
          runSpacing: 7,
          children: [
            if (phase == 'inscribed')
              actionButton(
                l('触发徽记', 'Trigger Symbol'),
                busy
                    ? null
                    : () async {
                        if (await confirm(
                              context,
                              l('触发徽记', 'Trigger Symbol'),
                              l(
                                '确认以下条件已实际发生\n$condition',
                                'Confirm this condition occurred\n$condition',
                              ),
                              action: l('触发', 'Trigger'),
                            ) &&
                            context.mounted) {
                          await _send('spell-symbol-activate', {
                            'triggerOccurred': true,
                          });
                        }
                      },
                primary: true,
              ),
            if (phase == 'inscribed' && inscription['medium'] == 'object')
              actionButton(
                l('物件已移动超过 10 尺', 'Object moved more than 10 feet'),
                busy
                    ? null
                    : () => end(
                        'moved',
                        l(
                          '确认物件已离开原刻画位置超过 10 尺。',
                          'Confirm the object moved more than 10 feet from where the symbol was inscribed.',
                        ),
                      ),
              ),
            if (phase == 'active')
              actionButton(
                l('10 分钟已过', '10 minutes have passed'),
                busy
                    ? null
                    : () => end(
                        'elapsed',
                        l(
                          '确认从徽记触发起已经过了 10 分钟。',
                          'Confirm that 10 minutes have passed since the symbol was triggered.',
                        ),
                      ),
              ),
            if (phase != 'ended')
              actionButton(
                l('徽记已被解除', 'Symbol dispelled'),
                busy
                    ? null
                    : () => end(
                        'dispelled',
                        l(
                          '确认该徽记已经被解除。',
                          'Confirm that the symbol has been dispelled.',
                        ),
                      ),
              ),
          ],
        ),
      ],
    );
  }

  Widget _temporaryHp(BuildContext context, Json record) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      PanelTitle(
        Icons.favorite_border,
        l('临时生命效果', 'Temporary HP effect'),
        color: arcane,
      ),
      note(
        l(
          '${record['formula']} · ${record['amount']} 点临时生命',
          '${record['formula']} · ${record['amount']} temporary HP',
        ),
      ),
      note(switch (record['status']) {
        'ended' => l('效果已结束。', 'The effect has ended.'),
        'waiting' => l(
          '在本人回合开始时获得。',
          'Gain the temporary HP at the start of your turn.',
        ),
        'choose' => l(
          '当前临时生命 ${record['current']} 点，选择保留或替换。',
          'You have ${record['current']} temporary HP. Keep them or replace them.',
        ),
        'kept' => l('已保留当前的临时生命。', 'You kept your current temporary HP.'),
        'external' =>
          record['recurring'] == true
              ? l(
                  '在目标回合开始时，在目标卡落实本次效果。',
                  'Apply the effect on the target’s sheet at the start of their turn.',
                )
              : l(
                  '在目标卡落实这次临时生命。',
                  'Apply these temporary HP on the target’s sheet.',
                ),
        _ =>
          record['ownsCurrent'] == true
              ? l(
                  '此法术提供的临时生命剩余 ${record['current']} 点。',
                  '${record['current']} temporary HP from this spell remain.',
                )
              : l(
                  '此法术提供的临时生命已用尽或被替换。',
                  'The temporary HP from this spell were depleted or replaced.',
                ),
      }),
      if (jsonList(record['dice']).isNotEmpty)
        note(
          l(
            '掷骰结果 · ${jsonList(record['dice']).join('、')}',
            'Roll · ${jsonList(record['dice']).join(', ')}',
          ),
        ),
      if (record['ownsCurrent'] == true &&
          record['spellId'] == 'armor-of-agathys')
        note(
          l(
            '保留这组临时生命时，被近战命中可结算反伤。',
            'Resolve retaliation when a melee attack hits you while you have these temporary HP.',
          ),
        ),
      if (record['status'] != 'ended' && record['seconds'] is num)
        note(
          l(
            '剩余 ${record['seconds']} 游戏秒',
            '${record['seconds']} in-game seconds remaining',
          ),
        ),
      Wrap(
        spacing: 7,
        runSpacing: 7,
        children: [
          if (record['status'] == 'choose') ...[
            actionButton(
              l('保留当前值', 'Keep current HP'),
              busy
                  ? null
                  : () => _send('spell-temp-hp-choice', {'choice': 'keep'}),
            ),
            actionButton(
              l('用本次效果替换', 'Replace with this effect'),
              busy
                  ? null
                  : () => _send('spell-temp-hp-choice', {'choice': 'replace'}),
            ),
          ],
          if (record['canStartTurn'] == true)
            actionButton(
              l('本人回合开始', 'Start my turn'),
              busy
                  ? null
                  : () => _send('spell-temp-hp-turn', {'turnStarted': true}),
            ),
          if (record['canAdvanceTime'] == true)
            actionButton(
              l('推进临时生命时间', 'Advance temporary HP timer'),
              busy
                  ? null
                  : () => _settle(
                      context,
                      'spell-temp-hp-time',
                      {},
                      settleElapsedTime(
                        context,
                        l('临时生命 · 游戏时间', 'Temporary HP · In-game time'),
                        maximum: 86400,
                      ).then(
                        (choice) => choice == null
                            ? null
                            : {'seconds': choice['seconds']},
                      ),
                    ),
            ),
        ],
      ),
      const Divider(),
    ],
  );

  Widget _mark(BuildContext context, Json mark) {
    final hex = cast['spellId'] == 'hex';
    final name = mark['target'];
    final bound = mark.isNotEmpty;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Divider(),
        PanelTitle(
          Icons.my_location,
          hex ? l('妖术标记', 'Hex') : l('猎人印记', 'Hunter’s Mark'),
          color: arcane,
        ),
        if (bound)
          note(
            l(
              '$name · ${{'active': '标记中', 'down': '目标已倒下', 'ended': '标记结束'}[mark['state']]}',
              '$name · ${{'active': 'Marked', 'down': 'Target is down', 'ended': 'Mark ended'}[mark['state']]}',
            ),
          ),
        if (bound && hex)
          note(
            l(
              '${abilities[mark['hexAbility']]}检定具有劣势。',
              'The target has disadvantage on ${abilityName('${mark['hexAbility']}', language)} checks.',
            ),
          ),
        Wrap(
          spacing: 7,
          runSpacing: 7,
          children: [
            if (cast['canBindMark'] == true || cast['canTransferMark'] == true)
              actionButton(
                bound ? l('转移标记', 'Move mark') : l('标记目标', 'Mark target'),
                busy
                    ? null
                    : () => _settle(
                        context,
                        bound ? 'transfer-target-mark' : 'bind-target-mark',
                        {},
                        _markTarget(context, mark, hex),
                      ),
                primary: true,
              ),
            if (mark['state'] == 'active')
              actionButton(
                l('目标降至 0 生命', 'Target dropped to 0 HP'),
                busy
                    ? null
                    : () async {
                        if (await confirm(
                              context,
                              l('标记目标', 'Marked target'),
                              l(
                                '确认 $name 已实际降至 0 生命。',
                                'Confirm $name dropped to 0 HP.',
                              ),
                              action: l('记录', 'Record'),
                            ) &&
                            context.mounted) {
                          await _send('mark-target-down', {
                            'target': name,
                            'actualZeroHp': true,
                          });
                        }
                      },
              ),
            if (bound && mark['state'] != 'ended')
              actionButton(
                l('结束标记与专注', 'End mark and concentration'),
                busy
                    ? null
                    : () async {
                        if (await confirm(
                              context,
                              l('结束标记', 'End mark'),
                              l(
                                '确认结束本次法术的专注。',
                                'Confirm that concentration on this spell has ended.',
                              ),
                              action: l('结束', 'End'),
                            ) &&
                            context.mounted) {
                          await _send('end-target-mark', {
                            'reason': 'voluntary',
                          });
                        }
                      },
              ),
          ],
        ),
      ],
    );
  }

  Future<Json?> _markTarget(BuildContext context, Json mark, bool hex) {
    var target = '',
        ability = '${mark['hexAbility'] ?? 'str'}',
        eligible = false,
        charmer = false;
    return settlementDialog(
      context,
      title: mark.isEmpty ? l('设定标记', 'Set mark') : l('转移标记', 'Move mark'),
      submit: l('确认标记', 'Confirm mark'),
      fields: (refresh) => [
        if (mark.isNotEmpty)
          note(
            l(
              '在当前回合消耗附赠动作转移标记。',
              'Moving the mark spends a bonus action on your current turn.',
            ),
          ),
        settlementInput(l('新的标记目标', 'New marked target'), (value) {
          target = value.trim();
          eligible = false;
          refresh();
        }),
        if (hex && mark.isEmpty)
          selector(
            l('目标具有检定劣势的属性', 'Ability checks made with disadvantage'),
            ability,
            {for (final id in abilities.keys) id: abilityName(id, language)},
            (value) {
              ability = value ?? 'str';
              refresh();
            },
          ),
        if (hex && mark.isNotEmpty)
          note(
            l(
              '沿用 ${abilities[ability]} 检定劣势。',
              'The target keeps disadvantage on ${abilityName(ability, language)} checks.',
            ),
          ),
        settlementCheck(
          l('目标是范围内符合条件的生物', 'This is an eligible creature within range'),
          eligible,
          (value) {
            eligible = value;
            refresh();
          },
        ),
        if (cast['charmed'] == true)
          settlementCheck(
            l(
              '目标不是魅惑来源',
              'The target is not the source of your Charmed condition',
            ),
            charmer,
            (value) {
              charmer = value;
              refresh();
            },
          ),
      ],
      selection: () =>
          target.isNotEmpty &&
              target != mark['target'] &&
              eligible &&
              (cast['charmed'] != true || charmer)
          ? {
              'choice': {
                'target': target,
                'eligibleCreature': true,
                'respectsCharmed': charmer,
                if (hex) 'hexAbility': ability,
              },
            }
          : null,
    );
  }

  Widget _targetSave(
    BuildContext context,
    Json profile,
    Json target,
    int index,
    List<Json> damage,
    bool inAppDamage,
  ) {
    final saves = records(target['saves']);
    final specialised =
        records(target['triggers']).isNotEmpty ||
        saves.any((save) => save['trigger'] != null);
    final issue = switch (target['issue']) {
      'waiting-for-hit' => l(
        '请先结算该目标的法术攻击命中。',
        'Resolve the spell attack against this target first.',
      ),
      'self-turn-save' => l(
        '登记自己的困惑回合结束后，可再次进行感知豁免。',
        'Record the end of your turn under Confusion to make another Wisdom save.',
      ),
      'grease-trigger-needed' || 'grease-position-needed' => l(
        '请登记当前位置或实际进入油腻区域。若仍在区域内，则在自己的回合结束时触发豁免。',
        'Record the target’s position or entry into the grease. A target still in the area saves at the end of its turn.',
      ),
      'single-save' => l(
        '同一次施法对这个目标只结算一次豁免。',
        'This target makes only one saving throw per cast.',
      ),
      'target-ended' => l(
        '该目标当前没有需要继续豁免的效果。',
        'This target has no active effects that require another save.',
      ),
      'area-ended' => l('区域效果已结束。', 'The area effect has ended.'),
      'previous-pending' => l(
        '先处理上一次豁免的伤害或效果。',
        'Resolve the previous save’s damage or effect first.',
      ),
      _ => null,
    };
    return Padding(
      key: ValueKey('save-target-$index'),
      padding: const EdgeInsets.symmetric(vertical: 7),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          V4Text(
            '${target['name']} · ${specialised ? '' : '${abilityName('${profile['ability']}', language)} '}DC ${profile['dc']}',
            color: arcane,
            style: const TextStyle(fontWeight: FontWeight.bold),
          ),
          if (target['issue'] == null) ...[
            if (target['majestyDisadvantage'] == true)
              note(
                l(
                  '绝对统御 · 本回合对你的法术豁免具有劣势。',
                  'Unbreakable Majesty · This target has disadvantage on saves against your spells this turn.',
                ),
              ),
            if (jsonList(target['houndIds']).isNotEmpty)
              note(
                l(
                  '凶兆猎犬 · 该目标对你的法术豁免具有劣势。',
                  'Hound of Ill Omen · This target has disadvantage on saves against your spells.',
                ),
              ),
            actionButton(
              saves.isEmpty
                  ? l('结算目标豁免', 'Resolve target save')
                  : l('再次结算目标豁免', 'Resolve another save'),
              busy
                  ? null
                  : () => _settle(context, 'spell-target-save', {
                      'index': index,
                    }, spellSaveChoice(context, target, profile)),
            ),
          ],
          if (issue != null) note(issue),
          for (final save in saves)
            _saveReceipt(context, save, index, damage, inAppDamage),
        ],
      ),
    );
  }

  Widget _saveReceipt(
    BuildContext context,
    Json save,
    int index,
    List<Json> damage,
    bool inAppDamage,
  ) {
    final rule = jsonMap(save['damageRule']);
    final finalOnly =
        rule['requiresFinal'] == true || rule['success'] == 'other';
    final avoidsDamage =
        save['result'] == 'passed' && rule['success'] == 'none' && !finalOnly;
    final fields = {'index': index, 'saveId': save['id']};
    final sources = jsonList(save['damageSources']);
    final pendingDamage =
        rule.isNotEmpty &&
        !avoidsDamage &&
        save['damage'] == null &&
        save['applied'] != true &&
        save['result'] != 'immune';
    final result = {
      'failed': l('失败', 'Failed'),
      'immune': l('免疫', 'Immune'),
      'passed': l('成功', 'Passed'),
    }[save['result']];
    final trigger = jsonMap(save['triggerReceipt']);
    final count = jsonMap(trigger['count']);
    final rays = jsonMap(trigger['rays']);
    final rayDamagePending = rays['hasDamage'] == true && pendingDamage;
    final symbolDamagePending = save['symbolEvent'] != null && pendingDamage;
    final runeDamagePending = cast['glyphRuneType'] != null && pendingDamage;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        note(
          l(
            '第 ${save['number']} 次 · ${abilities[save['ability']]} · $result${save['total'] == null ? '' : ' · ${save['total']}'}',
            'Save ${save['number']} · ${abilityName('${save['ability']}', language)} · $result${save['total'] == null ? '' : ' · ${save['total']}'}',
          ),
        ),
        if (pairedRuleText(trigger['label'], language) case final String label)
          note(label),
        if (pairedRuleText(trigger['event'], language) case final String event)
          note(event, color: arcane),
        if (count.isNotEmpty)
          note(
            l(
              '成功 ${count['passed']}/3 · 失败 ${count['failed']}/3',
              '${count['passed']}/3 successes · ${count['failed']}/3 failures',
            ),
            color: arcane,
          ),
        if (pairedRuleText(trigger['effect'], language)
            case final String effect)
          note(effect, color: brass),
        if (rays.isNotEmpty) ...[
          Tag(
            'd8 · ${jsonList(rays['dice']).join(' → ')} · ${jsonList(rays['colors']).map((color) => pairedRuleText(color, language)).join(' + ')}',
            color: arcane,
          ),
          for (final effect in jsonList(rays['effects']))
            if (pairedRuleText(effect, language) case final String text)
              note(text, color: brass),
        ],
        if (jsonList(save['houndIds']).isNotEmpty)
          note(
            l(
              '本次豁免已计入凶兆猎犬的劣势。',
              'Hound of Ill Omen imposed disadvantage on this save.',
            ),
          ),
        if (save['greaseTrigger'] case final String trigger)
          note(
            l(
              '本次触发 · ${const {'appeared': '区域出现', 'entered': '进入区域', 'turn-end': '自身回合结束'}[trigger] ?? trigger}',
              'Triggered by · ${const {'appeared': 'Area appeared', 'entered': 'Entered area', 'turn-end': 'End of own turn'}[trigger] ?? trigger}',
            ),
          ),
        if (save['selfConsequence'] == 'prone')
          note(
            l(
              '角色卡已记录倒地，可从移动面板起身。',
              'Prone has been recorded. You can stand up in the movement panel.',
            ),
          ),
        if (save['selfConsequence'] == 'already-prone')
          note(l('角色已倒地。', 'The character is already Prone.')),
        if (save['selfConsequence'] == 'prone-immune')
          note(l('当前形态免疫倒地。', 'The current form is immune to Prone.')),
        if (save['damage'] != null)
          Tag(
            l(
              '${jsonMap(save['damage'])['total']} 伤害',
              '${jsonMap(save['damage'])['total']} damage',
            ),
            color: danger,
          ),
        if (avoidsDamage && save['damage'] == null)
          note(
            l('本次豁免成功，目标免受伤害。', 'The target succeeded and takes no damage.'),
          ),
        if (pendingDamage)
          Wrap(
            spacing: 6,
            runSpacing: 6,
            children: [
              if (!finalOnly)
                for (final roll in damage.where(
                  (roll) => sources.contains(roll['id']),
                ))
                  actionButton(
                    l(
                      '登记 ${roll['total']} 伤害',
                      'Record ${roll['total']} damage',
                    ),
                    busy
                        ? null
                        : () => _settle(
                            context,
                            'spell-save-damage',
                            fields,
                            spellSaveDamageAmounts(context, save, roll),
                          ),
                  ),
              if (rays.isEmpty &&
                  !symbolDamagePending &&
                  (!inAppDamage || finalOnly))
                actionButton(
                  l('登记实际伤害', 'Record actual damage'),
                  busy
                      ? null
                      : () => _settle(
                          context,
                          'spell-save-damage',
                          fields,
                          spellDamageAmounts(context, afterSave: true),
                        ),
                ),
            ],
          ),
        if (rayDamagePending && sources.isEmpty)
          note(l('请先掷出该目标的光束伤害。', 'Roll this target’s ray damage first.'))
        else if (pendingDamage && inAppDamage && !finalOnly && sources.isEmpty)
          note(l('请先掷出与这次豁免对应的伤害。', 'Roll the damage for this save first.')),
        if (save['applied'] != true)
          actionButton(
            l('效果已应用', 'Mark effect applied'),
            busy || rayDamagePending || symbolDamagePending || runeDamagePending
                ? null
                : () => _send('spell-save-applied', fields),
          ),
      ],
    );
  }

  Widget _damageInstance(
    BuildContext context,
    Json profile,
    Json row,
    int index,
    List<Json> stages,
    bool hasRecordedTargets, {
    Json weapon = const {},
    Json weaponAttack = const {},
  }) {
    final fields = {'index': index};
    final hit = jsonMap(row['attack']);
    final damage = jsonMap(row['damage']);
    final outcome = row['outcome'];
    final kind = profile['kind'];
    final name = '${row['target'] ?? ''}';
    final graveOptions = jsonList(cast['graveTargets']);
    final graves = index < graveOptions.length
        ? records(graveOptions[index])
        : const <Json>[];
    final adjustments = jsonList(cast['attackAdjustments']);
    final attackOptions = jsonMap(cast['attackOptions']);
    final weaponGlyph = weapon.isNotEmpty && cast['glyphRelease'] != null;
    final favor = jsonMap(hit['favoredByGods']);
    final rangerInstances = jsonList(cast['ranger']);
    final ranger = index < rangerInstances.length
        ? jsonMap(rangerInstances[index])
        : const <String, dynamic>{};
    final foeMark = jsonMap(row['favoredFoe']);
    final priorTwinDamage = cast['twinTargets'] == null
        ? const <String, dynamic>{}
        : jsonMap(
            records(
              jsonMap(cast['rolls'])['instances'],
            ).where((item) => item['damage'] != null).firstOrNull?['damage'],
          );
    final adjustment = index < adjustments.length
        ? integer(adjustments[index])
        : 0;
    void roll() => _settle(
      context,
      'spell-roll-damage',
      fields,
      automaticSpellDamage(
        context,
        profile,
        wrathUses: integer(cast['destructiveWrathUses']),
        preset: records(jsonMap(cast['preset'])['parts']),
        critical: outcome == 'critical',
        affinity: jsonMap(cast['affinity']),
        ranger: ranger,
        target: name,
        lockedType:
            records(priorTwinDamage['parts']).firstOrNull?['type'] as String?,
      ),
    );
    return Padding(
      key: ValueKey('damage-instance-$index'),
      padding: const EdgeInsets.only(top: 9),
      child: V4Panel(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              l(
                '第 ${index + 1} 组${name.isEmpty ? '' : ' · $name'}',
                'Group ${index + 1}${name.isEmpty ? '' : ' · $name'}',
              ),
              style: const TextStyle(fontWeight: FontWeight.bold),
            ),
            if (hit.isNotEmpty)
              note(
                l(
                  'd20 ${jsonList(hit['dice']).join(' / ')} · 总计 ${integer(hit['total']) + adjustment}${adjustment > 0 ? '（领域加值 +$adjustment）' : ''}',
                  'd20 ${jsonList(hit['dice']).join(' / ')} · Total ${integer(hit['total']) + adjustment}${adjustment > 0 ? ' (domain bonus +$adjustment)' : ''}',
                ),
                color: arcane,
              ),
            NativeGuidedStrike(
              attackId: hit['id'],
              readyAttackId: attackOptions['guidedStrikeAttackId'],
              receipt: jsonMap(
                jsonList(cast['guidedStrikeReceipts']).elementAtOrNull(index),
              ),
              command: command,
              busy: busy,
            ),
            if (hit['restoreBalanceId'] != null)
              note(
                l(
                  '恢复平衡已应用 · 本次攻击和追踪重掷使用 1d20。',
                  'Restore Balance applied · Roll 1d20 for this attack and any Seeking Spell reroll.',
                ),
                color: arcane,
              ),
            if (favor.isNotEmpty)
              note(
                l(
                  '众神眷恩 · 2d4［${jsonList(favor['dice']).join('、')}］+${favor['bonus']}',
                  'Favored by the Gods · 2d4 [${jsonList(favor['dice']).join(', ')}] +${favor['bonus']}',
                ),
                color: brass,
              ),
            for (final (key, label) in [
              (hit, l('命中', 'attack')),
              (damage, l('伤害', 'damage')),
            ])
              if (key['foeSlayer'] case final Json evidence)
                note(
                  l(
                    '屠灭众敌 · $label ${signed(integer(evidence['bonus']))}',
                    'Foe Slayer · $label ${signed(integer(evidence['bonus']))}',
                  ),
                  color: brass,
                ),
            if (foeMark.isNotEmpty)
              note(
                l(
                  '宿怨 · ${foeMark['target']}${foeMark['damage'] == true ? ' · 本次已追加 1d${foeMark['die']}' : ' · 已标记'}',
                  'Favored Foe · ${foeMark['target']}${foeMark['damage'] == true ? ' · Added 1d${foeMark['die']}' : ' · Marked'}',
                ),
              ),
            for (final window in records(ranger['windows']))
              actionButton(
                l(
                  '屠灭众敌 · 调整${window['kind'] == 'attack' ? '命中' : '伤害'}',
                  'Foe Slayer · Adjust ${window['kind'] == 'attack' ? 'attack' : 'damage'}',
                ),
                busy ? null : () => _slayerAfter(context, name, window),
              ),
            if (damage.isNotEmpty)
              _damageReceipt(context, damage, index, hit, graves)
            else if (kind == 'attack') ...[
              if (hit.isEmpty &&
                  weapon.isNotEmpty &&
                  weaponAttack['ready'] != true)
                note(
                  l(
                    '等待前一击结算，或本次攻击机会已结束。',
                    'Resolve the previous strike first, or this attack opportunity has ended.',
                  ),
                ),
              if (hit.isEmpty &&
                  (weapon.isEmpty || weaponAttack['ready'] == true))
                actionButton(
                  l('掷攻击骰', 'Roll attack'),
                  busy ||
                          jsonMap(cast['rolls'])['glyphEffectEnded'] == true ||
                          (!weaponGlyph &&
                              (attackOptions['glimmerPending'] == true ||
                                  attackOptions['cannotAct'] == true))
                      ? null
                      : () => _settle(
                          context,
                          'spell-roll-attack',
                          fields,
                          spellAttackChoice(
                            context,
                            row,
                            profile,
                            fixedTarget:
                                cast['twinTargets'] != null ||
                                cast['glyphAttackTarget'] != null ||
                                weaponAttack.isNotEmpty,
                            confirmedCreature: weaponAttack.isEmpty
                                ? null
                                : jsonMap(weaponAttack['target'])['kind'] ==
                                      'creature',
                            castOptions: weaponGlyph ? null : attackOptions,
                          ),
                        ),
                  primary: true,
                ),
              if (hit.isEmpty &&
                  jsonMap(cast['rolls'])['glyphEffectEnded'] == true)
                note(
                  l('储存法术持续时间已结束', 'The stored spell’s duration has ended.'),
                ),
              if (hit.isEmpty && attackOptions['glimmerPending'] == true)
                note(
                  l(
                    '请先登记闪电发射器目标受到的实际闪电伤害。',
                    'Record the Lightning Launcher target’s actual lightning damage first.',
                  ),
                ),
              if (hit.isNotEmpty && outcome == 'pending')
                Wrap(
                  spacing: 7,
                  runSpacing: 7,
                  children: [
                    for (final option in {
                      'hit': l('命中', 'Hit'),
                      'critical': l('重击', 'Critical hit'),
                      'miss': l('未命中', 'Miss'),
                    }.entries)
                      actionButton(
                        option.value,
                        busy
                            ? null
                            : () => _send('spell-roll-outcome', {
                                ...fields,
                                'attackId': hit['id'],
                                'outcome': option.key,
                              }),
                      ),
                  ],
                ),
              if (outcome == 'miss') ...[
                note(l('未命中。', 'Missed.')),
                if (favor.isEmpty && attackOptions['favoredRemaining'] != null)
                  actionButton(
                    l('众神眷恩 · 追加 2d4', 'Favored by the Gods · Add 2d4'),
                    busy || integer(attackOptions['favoredRemaining']) == 0
                        ? null
                        : () async {
                            if (await confirm(
                                  context,
                                  l('众神眷恩', 'Favored by the Gods'),
                                  l(
                                    '确认仍在结算本次未命中攻击。追加 2d4，与豁免共用次数，短休或长休恢复。',
                                    'Confirm this missed attack is still being resolved. Add 2d4 and spend one use, shared with saves and restored on a short or long rest.',
                                  ),
                                  action: l('追加 2d4', 'Add 2d4'),
                                ) &&
                                context.mounted) {
                              await _send('favored-by-gods-spell-attack', {
                                ...fields,
                                'attackId': hit['id'],
                                'stillResolving': true,
                              });
                            }
                          },
                  ),
                if (cast['canSeek'] == true)
                  for (final (dieIndex, face) in jsonList(hit['dice']).indexed)
                    actionButton(
                      l('追踪法术 · 重掷 $face', 'Seeking Spell · Reroll $face'),
                      busy
                          ? null
                          : () => _send('spell-seek', {
                              'index': index,
                              'attackId': hit['id'],
                              'dieIndex': dieIndex,
                            }),
                    ),
              ],
              if (outcome == 'hit' || outcome == 'critical')
                actionButton(
                  l('掷伤害', 'Roll damage'),
                  busy ? null : roll,
                  primary: true,
                ),
              if (hit.isNotEmpty && outcome != 'miss')
                for (final grave in graves.where(
                  (row) => row['status'] == 'active',
                ))
                  actionButton(
                    l('往墓之途 · 确认首次命中', 'Path to the Grave · Confirm first hit'),
                    busy
                        ? null
                        : () async {
                            if (await confirm(
                                  context,
                                  l('绑定往墓之途', 'Apply Path to the Grave'),
                                  l(
                                    '确认这是诅咒后对 ${grave['target']} 的首次攻击命中。',
                                    'Confirm this is the first attack to hit ${grave['target']} after the curse.',
                                  ),
                                  action: l('绑定命中', 'Confirm hit'),
                                ) &&
                                context.mounted) {
                              await _send('spell-grave-hit', {
                                ...fields,
                                'attackId': hit['id'],
                                'graveId': grave['id'],
                                'firstHit': true,
                              });
                            }
                          },
                  ),
            ] else if (stages.isNotEmpty)
              _stageButtons(context, stages, index, hasRecordedTargets)
            else if (cast['prismaticSpray'] == true)
              note(
                l(
                  '完成目标的敏捷豁免后，若掷出伤害光束，可在这里掷伤害。',
                  'Resolve the target’s Dexterity save first. Damage rays can then roll damage here.',
                ),
              )
            else if (cast['symbol'] != null)
              note(
                l(
                  '结算光球内目标的体质豁免后，可掷死亡徽记的伤害。',
                  'After resolving Constitution saves for targets in the sphere, roll Symbol of Death damage here.',
                ),
              )
            else if (kind == 'manual')
              actionButton(
                l('登记桌上伤害', 'Record tabletop damage'),
                busy
                    ? null
                    : () => _settle(
                        context,
                        'spell-manual-damage',
                        fields,
                        spellDamageAmounts(
                          context,
                          afterSave: false,
                          maximized: cast['surgeDamageId'] != null,
                          preset: records(jsonMap(cast['preset'])['parts']),
                          convertedFrom:
                              jsonMap(cast['damageConversion'])['from']
                                  as String?,
                          affinity: jsonMap(cast['affinity']),
                        ),
                      ),
              )
            else
              actionButton(
                l('掷伤害', 'Roll damage'),
                busy ? null : roll,
                primary: true,
              ),
          ],
        ),
      ),
    );
  }

  Future<void> _slayerAfter(
    BuildContext context,
    String target,
    Json window,
  ) async {
    final draft = FoeSlayerDraft(window, required: true, language: language);
    final kind = window['kind'] == 'attack'
        ? l('命中', 'attack')
        : l('伤害', 'damage');
    final choice = await settlementDialog(
      context,
      title: l('屠灭众敌 · 调整$kind', 'Foe Slayer · Adjust $kind'),
      submit: l('应用感知调整', 'Apply Wisdom modifier'),
      fields: (refresh) => [
        note(
          l(
            '$target · 当前$kind ${window['total']}',
            '$target · Current $kind total ${window['total']}',
          ),
        ),
        ...draft.fields(target, refresh, bonusKind: kind),
      ],
      selection: () => draft.choice(target, false),
    );
    if (context.mounted && choice != null) {
      await command('foe-slayer-after', {
        'rollId': window['rollId'],
        'choice': choice,
      });
    }
  }

  Widget _stageButtons(
    BuildContext context,
    List<Json> stages,
    int index,
    bool hasRecordedTargets,
  ) {
    final buttons = <Widget>[];
    for (final stage in stages) {
      final instances = jsonList(stage['instances']);
      final targets = index < instances.length
          ? jsonList(instances[index]).whereType<String>()
          : const <String>[];
      if (targets.isEmpty) continue;
      final label =
          pairedRuleText(stage['label'], language) ?? '${stage['id']}';
      buttons.add(
        actionButton(
          label,
          busy
              ? null
              : () => _settle(
                  context,
                  'spell-stage-damage',
                  {'index': index},
                  spellDamageStage(
                    context,
                    cast,
                    stage,
                    targets,
                    hasRecordedTargets: hasRecordedTargets,
                  ),
                ),
          primary: true,
        ),
      );
    }
    return buttons.isEmpty
        ? note(
            l(
              '当前目标和已登记的豁免没有可结算的阶段。',
              'No phase is available for this target and its recorded saves.',
            ),
          )
        : Wrap(spacing: 7, runSpacing: 7, children: buttons);
  }

  Widget _damageReceipt(
    BuildContext context,
    Json damage,
    int index,
    Json hit,
    List<Json> graves,
  ) {
    final stage = jsonMap(damage['stage']);
    final temporaryHp = stage['result'] == 'temporary-hp';
    final graveResult = jsonMap(damage['grave']);
    final boundGrave = graves.any((row) => row['status'] == 'hit');
    final choices = jsonList(cast['chaosChoices']);
    final pending = index < choices.length
        ? jsonList(choices[index])
        : const [];
    final fields = {
      'index': index,
      'damageId': damage['id'],
      'expectedDamageRevision': damage['revision'],
    };
    final choicesForBombardment = jsonList(cast['bombardment']);
    final bombardment = index < choicesForBombardment.length
        ? records(choicesForBombardment[index])
        : const <Json>[];
    final canEmpower =
        !temporaryHp &&
        damage['locked'] != true &&
        damage['applied'] != true &&
        damage['empowered'] != true &&
        integer(cast['empowerLimit']) > 0 &&
        (stage['chaos'] != true ||
            index == records(jsonMap(cast['rolls'])['instances']).length - 1) &&
        records(damage['parts']).any(
          (row) =>
              RegExp(r'^spell-base(?::\d+)?$').hasMatch('${row['id']}') &&
              row['maximized'] != true &&
              records(row['dice']).any((die) => die['rerolled'] != true),
        );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Tag(
          '${damage['total']} · ${_stageName(stage)}',
          color: temporaryHp ? success : danger,
        ),
        for (final part in records(damage['parts']))
          note(
            l(
              '${pending.isNotEmpty ? '待选类型' : damageNames[part['type']] ?? part['type']} · ${records(part['dice']).map((entry) => entry['value']).join('+')} = ${part['total']}',
              '${pending.isNotEmpty ? 'Choose a type' : damageName(part['type'], language)} · ${records(part['dice']).map((entry) => entry['value']).join('+')} = ${part['total']}',
            ),
          ),
        NativeSpellDamageExtras(
          cast: cast,
          damage: damage,
          index: index,
          busy: busy,
          damageTypePending: pending.isNotEmpty,
          command: command,
        ),
        if (damage['destructiveWrath'] == true)
          note(
            l(
              '毁灭狂怒 · 雷鸣／闪电骰已取最大值 · 已消耗 1 次引导神力',
              'Destructive Wrath · Lightning and thunder dice used their maximum values · 1 Channel Divinity spent',
            ),
            color: brass,
          ),
        if (graveResult.isNotEmpty) ...[
          Tag(
            l(
              '往墓之途 · ${graveResult['target']} 最终 ${graveResult['total']} 点',
              'Path to the Grave · ${graveResult['target']} takes ${graveResult['total']} damage after vulnerability',
            ),
            color: danger,
          ),
          for (final group in records(graveResult['groups']))
            note(
              '${damageNames[group['type']] ?? group['type']} · ${group['base']} → ${group['total']}',
            ),
        ],
        if (canEmpower)
          actionButton(
            l('强效法术 · 选择重掷骰', 'Empowered Spell · Choose dice to reroll'),
            busy
                ? null
                : () => _settle(
                    context,
                    'spell-empower',
                    fields,
                    _empower(context, damage),
                  ),
          ),
        for (final choice in bombardment)
          actionButton(
            l(
              '法术轰击 · 追加 1d${choice['sides']}',
              'Spell Bombardment · Add 1d${choice['sides']}',
            ),
            busy
                ? null
                : () => _send('spell-bombardment', {
                    ...fields,
                    'part': choice['part'],
                    'die': choice['die'],
                  }),
          ),
        if (pending.isNotEmpty) ...[
          note(
            l(
              '选择前两颗基础 d8 点数对应的伤害类型。',
              'Choose a damage type from the first two base d8 results.',
            ),
          ),
          Wrap(
            spacing: 7,
            children: [
              for (final type in pending)
                actionButton(
                  damageNames[type] ?? '$type',
                  busy
                      ? null
                      : () => _send('spell-stage-chaos-type', {
                          ...fields,
                          'damageType': type,
                        }),
                  primary: true,
                ),
            ],
          ),
        ] else if (!temporaryHp &&
            damage['applied'] != true &&
            records(damage['parts']).isNotEmpty) ...[
          if (damage['locked'] != true)
            for (final grave in graves)
              actionButton(
                l(
                  '往墓之途 · 结算 ${grave['target']} 的易伤',
                  'Path to the Grave · Resolve vulnerability for ${grave['target']}',
                ),
                busy
                    ? null
                    : () => _settle(
                        context,
                        'spell-grave-damage',
                        fields,
                        _graveDamage(context, damage, hit, grave),
                      ),
              ),
          if (stage['prismatic'] != true &&
              stage['symbolEvent'] == null &&
              (!boundGrave || graveResult.isNotEmpty))
            actionButton(
              l('已应用伤害', 'Mark damage applied'),
              busy ? null : () => _send('spell-roll-applied', fields),
            ),
        ],
      ],
    );
  }

  Future<Json?> _graveDamage(
    BuildContext context,
    Json damage,
    Json hit,
    Json grave,
  ) {
    final defenses = <String, String>{};
    final types = records(
      damage['parts'],
    ).map((part) => '${part['type']}').toSet();
    final needsHit = grave['status'] == 'active';
    var firstHit = false;
    return settlementDialog(
      context,
      title: l(
        '${grave['target']} · 往墓之途',
        '${grave['target']} · Path to the Grave',
      ),
      submit: l('结算易伤', 'Resolve vulnerability'),
      fields: (refresh) => [
        if (needsHit)
          settlementCheck(
            l(
              '这是诅咒后对目标的首次攻击命中',
              'This is the first attack to hit the target after the curse',
            ),
            firstHit,
            (value) {
              firstHit = value;
              refresh();
            },
          ),
        for (final type in types)
          graveDefense(type, defenses[type], (value) {
            defenses[type] = value ?? 'normal';
            refresh();
          }),
      ],
      selection: () => !needsHit || firstHit
          ? {
              'choice': {
                'graveId': grave['id'],
                'attackId': hit['id'],
                'firstHit': firstHit,
                'modifiers': graveModifiers(defenses),
              },
            }
          : null,
    );
  }

  Future<Json?> _empower(BuildContext context, Json damage) {
    final limit = integer(cast['empowerLimit']);
    final parts = records(damage['parts']);
    final selected = <(int, int)>{};
    return settlementDialog(
      context,
      title: l('强效法术', 'Empowered Spell'),
      submit: l('重掷所选的骰', 'Reroll selected dice'),
      fields: (refresh) => [
        note(
          l(
            '可重掷 ${selected.length} / $limit 颗，使用新的结果。',
            'Selected ${selected.length} / $limit dice. You must use the new results.',
          ),
        ),
        for (final (index, part) in parts.indexed)
          if (RegExp(r'^spell-base(?::\d+)?$').hasMatch('${part['id']}') &&
              part['maximized'] != true)
            Wrap(
              spacing: 8,
              runSpacing: 8,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                Text(
                  '${damageNames[part['type']] ?? part['type']} · d${part['sides']}',
                ),
                for (final (dieIndex, die) in records(part['dice']).indexed)
                  FilterChip(
                    label: Text('${die['value']}'),
                    selected: selected.contains((index, dieIndex)),
                    onSelected:
                        die['rerolled'] == true ||
                            selected.length >= limit &&
                                !selected.contains((index, dieIndex))
                        ? null
                        : (value) {
                            if (value) {
                              selected.add((index, dieIndex));
                            } else {
                              selected.remove((index, dieIndex));
                            }
                            refresh();
                          },
                  ),
              ],
            ),
      ],
      selection: () => selected.isEmpty
          ? null
          : {
              'dice': [
                for (final (part, die) in selected) {'part': part, 'die': die},
              ],
            },
    );
  }

  Widget _healing(BuildContext context, Json healing) {
    final targets = records(healing['targets']);
    final canEmpower = jsonList(cast['healingEmpower']);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Divider(),
        PanelTitle(
          Icons.favorite_border,
          l('法术治疗', 'Spell healing'),
          color: success,
        ),
        note(
          l(
            '${healing['count']}d${healing['sides']} · 法术调整 ${healing['bonus']}',
            '${healing['count']}d${healing['sides']} · Spellcasting modifier ${healing['bonus']}',
          ),
        ),
        if (healing['sharedDice'] == true)
          note(
            l(
              '目标共用第一组治疗骰。应用任一目标的治疗后，整组骰点锁定。',
              'The targets share the first healing roll. Applying it to any target locks those dice.',
            ),
          ),
        if (integer(healing['maxTargets']) > 1 && targets.isEmpty)
          actionButton(
            l('选择治疗目标', 'Choose healing target'),
            busy
                ? null
                : () => _settle(
                    context,
                    'choose-healing-targets',
                    {},
                    healingTargets(context, healing),
                  ),
          ),
        for (final (index, row) in targets.indexed) ...[
          if (row['roll'] == null &&
              (healing['sharedDice'] != true || index == 0))
            actionButton(
              row['name'] == ''
                  ? l('掷治疗骰', 'Roll healing')
                  : l('${row['name']} · 掷治疗骰', '${row['name']} · Roll healing'),
              busy
                  ? null
                  : () => _settle(context, 'roll-spell-healing', {
                      'index': index,
                    }, healingRollTarget(context, row)),
            ),
          if (row['roll'] != null)
            _healingReceipt(
              context,
              row,
              index,
              canEmpower.elementAtOrNull(index) == true,
            ),
        ],
      ],
    );
  }

  Widget _healingReceipt(
    BuildContext context,
    Json target,
    int index,
    bool canEmpower,
  ) {
    final roll = jsonMap(target['roll']);
    final values = jsonList(roll['values']);
    return Wrap(
      crossAxisAlignment: WrapCrossAlignment.center,
      spacing: 8,
      runSpacing: 8,
      children: [
        note(
          l(
            '${target['name']} · ${roll['total']} 治疗${values.isEmpty ? '' : ' · 骰点 ${values.join(' / ')}'}',
            '${target['name']} · ${roll['total']} healing${values.isEmpty ? '' : ' · Dice ${values.join(' / ')}'}',
          ),
          color: success,
        ),
        if (roll['empowered'] == true)
          note(
            l(
              '强效治疗原骰 · ${jsonList(roll['original']).join(' / ')}',
              'Empowered Healing original dice · ${jsonList(roll['original']).join(' / ')}',
            ),
          ),
        if (canEmpower)
          actionButton(
            l('强效治疗 · 重掷选定骰', 'Empowered Healing · Reroll selected dice'),
            busy ? null : () => _empowerHealing(context, target, index),
            primary: true,
          ),
        if (target['applied'] == true || roll['applied'] == true)
          const V4Icon(Icons.check, color: success)
        else
          actionButton(
            l('应用治疗', 'Apply healing'),
            busy
                ? null
                : () => _send('apply-spell-healing', {
                    'index': index,
                    'rollId': roll['id'],
                    'appliedOnTarget': true,
                  }),
          ),
      ],
    );
  }

  Future<void> _empowerHealing(
    BuildContext context,
    Json target,
    int index,
  ) async {
    final roll = jsonMap(target['roll']);
    final dice = jsonList(roll['values']);
    final picked = <int>{};
    var stillResolving = false;
    final fields = await settlementDialog(
      context,
      title: l(
        '${target['name']} · 强效治疗',
        '${target['name']} · Empowered Healing',
      ),
      submit: l('消耗 1 术法点并重掷', 'Spend 1 sorcery point and reroll'),
      fields: (refresh) => [
        note(
          l(
            '每回合可使用一次，选择的骰使用新结果。',
            'Once per turn. Selected dice use the new results.',
          ),
        ),
        for (final (index, die) in dice.indexed)
          settlementCheck(
            l('第 ${index + 1} 骰 · $die', 'Die ${index + 1} · $die'),
            picked.contains(index),
            (value) {
              value ? picked.add(index) : picked.remove(index);
              refresh();
            },
          ),
        settlementCheck(
          l(
            '治疗仍在结算，尚未应用到目标卡',
            'This healing roll is still being resolved and has not been applied',
          ),
          stillResolving,
          (value) {
            stillResolving = value;
            refresh();
          },
        ),
      ],
      selection: () => stillResolving && picked.isNotEmpty
          ? {
              'index': index,
              'rollId': roll['id'],
              'stillResolving': true,
              'dice': picked.toList()..sort(),
            }
          : null,
    );
    if (context.mounted && fields != null)
      await _send('empower-spell-healing', fields);
  }

  Widget _twin(BuildContext context, Json twin) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      const Divider(),
      PanelTitle(
        Icons.group_outlined,
        l('孪生法术目标', 'Twinned Spell targets'),
        color: arcane,
      ),
      for (final (index, target) in records(twin['targets']).indexed)
        ListTile(
          contentPadding: EdgeInsets.zero,
          title: Text('${target['name']}'),
          subtitle: Text('${target['note'] ?? ''}'),
          trailing: target['applied'] == true
              ? const V4Icon(Icons.check, color: success)
              : actionButton(
                  l('记录目标效果', 'Record target effect'),
                  busy
                      ? null
                      : () => _settle(context, 'spell-twin-effect', {
                          'index': index,
                        }, twinEffect(context, target)),
                ),
        ),
    ],
  );
}
