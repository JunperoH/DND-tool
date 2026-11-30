import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_ability_check.dart';
import 'native_cleric_domains.dart';
import 'native_ranger_choices.dart';
import 'native_sorcery_spell_effects.dart';
import 'native_spell_settlement.dart';
import 'native_spell_hit_dice.dart';
import 'native_spell_effects.dart';
import 'native_spell_glyph.dart';
import 'native_spell_summon.dart';
import 'native_spell_ward.dart';
import 'native_spell_faithful_hound.dart';
import 'native_spell_weapon.dart';
import 'native_spell_receipts.dart';
import 'native_spell_result_actions.dart';
import 'native_spell_save_damage.dart';
import 'native_spell_save_targets.dart';
import 'native_spell_void_escape.dart';
import 'native_spell_reality_break.dart';
import 'native_spell_nathair.dart';
import 'native_target_save.dart';
import 'native_target_mark.dart';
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
    this.openHunterCheck,
    this.showHeading = true,
    this.compact = false,
    this.language = DesktopLanguage.chinese,
  });
  final Json cast;
  final SettleSpell command;
  final bool busy, showHeading, compact;
  final ValueChanged<String>? onOpenCast;
  final Json checks, checkGenius;
  final AbilityCheckPreview? checkPreview;
  final VoidCallback? openHunterCheck;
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
    final empowered = jsonMap(rolls['empowered']);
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
    final rules =
        (language.isEnglish ? profile['rulesEn'] : null) ?? profile['rules'];
    final cost = (language.isEnglish ? cast['costEn'] : null) ?? cast['cost'];
    final stages = records(cast['stages']);
    final instances = records(rolls['instances']);
    final saveTargets = records(saves['targets']);
    final lateSave = jsonMap(cast['lateSaveProfile']);
    final missileCount = integer(cast['missileCount']);
    final affinityUsed = jsonMap(rolls['affinityUsed']);
    final damage = <SpellSaveDamageSource>[
      for (final (index, instance) in instances.indexed)
        if (instance['damage'] case final Json roll)
          if (roll['id'] is String) (index: index, roll: roll),
    ];

    return V4Panel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (showHeading) ...[
            heading(name(cast), subtitle: '${cost ?? ''}'),
            const Divider(),
          ] else if (compact)
            Semantics(
              liveRegion: true,
              child: Tag(
                [
                  l('已施放', 'Cast'),
                  if (cost is String && cost.isNotEmpty) cost,
                ].join(' · '),
                color: success,
              ),
            )
          else if (cost is String && cost.isNotEmpty)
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
          if (!compact && rules is String && rules.isNotEmpty) note(rules),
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
            if (saves['nathair'] is Map)
              NativeNathairArea(
                flow: jsonMap(saves['nathair']),
                command: _send,
                busy: busy,
                language: language,
              ),
            if (saves['nathair'] == null ||
                saveTargets.any(
                  (target) =>
                      target['issue'] != 'nathair-pulse-needed' ||
                      records(target['saves']).isNotEmpty,
                ))
              PanelTitle(
                Icons.shield_outlined,
                l('目标豁免', 'Target saving throws'),
                color: arcane,
              ),
            for (final (index, target) in saveTargets.indexed)
              if (saves['nathair'] == null ||
                  target['issue'] != 'nathair-pulse-needed' ||
                  records(target['saves']).isNotEmpty)
                _targetSave(
                  jsonMap(saves['profile']),
                  target,
                  index,
                  damage,
                  cast['prismaticSpray'] == true ||
                      cast['spellId'] == 'reality-break' ||
                      cast['symbol'] != null ||
                      stages.isNotEmpty ||
                      (profile.isNotEmpty && profile['kind'] != 'manual'),
                ),
            if (saves['canAddTarget'] == true)
              NativeAdditionalSpellSaveTarget(
                key: const ValueKey('spell-save-add-target'),
                existing: saveTargets.map((target) => '${target['name']}'),
                busy: busy,
                command: _send,
                language: language,
              ),
            const Divider(),
          ],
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
            if (empowered.isNotEmpty)
              note(
                l(
                  '本次强效已支付 1 术法点，已重掷 ${empowered['used']}/${empowered['limit']} 颗。',
                  'Empowered Spell paid 1 sorcery point for this cast. Rerolled ${empowered['used']}/${empowered['limit']} dice.',
                ),
                color: arcane,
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
          if (lateSave.isNotEmpty && saves.isEmpty)
            NativeSpellRollTargets(
              cast: cast,
              profile: lateSave,
              busy: busy,
              command: _send,
              language: language,
              compact: compact,
            ),
          if (healing.isNotEmpty) _healing(healing),
          if (twin.isNotEmpty) _twin(context, twin),
          if (cast['canResumeDamage'] == true)
            actionButton(
              l('补建已施放的伤害结算', 'Restore damage tracking for this cast'),
              busy ? null : () => _send('resume-spell-rolls'),
            ),
          if (mark.isNotEmpty ||
              cast['canBindMark'] == true ||
              records(cast['markChecks']).isNotEmpty)
            NativeTargetMark(
              cast: cast,
              busy: busy,
              command: command,
              language: language,
              checks: checks,
              checkPreview: checkPreview,
              checkGenius: checkGenius,
              openHunterCheck: openHunterCheck,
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

  Widget _targetSave(
    Json profile,
    Json target,
    int index,
    List<SpellSaveDamageSource> damage,
    bool inAppDamage,
  ) {
    final saves = records(target['saves']);
    final latest = saves.lastOrNull;
    final earlier = saves.length > 1
        ? saves.sublist(0, saves.length - 1)
        : const <Json>[];
    final completed = earlier.where((save) => save['applied'] == true);
    final next = integer(target['nextNumber'], integer(latest?['number']) + 1);
    final canSave =
        target['issue'] == null &&
        saves.every((save) => save['applied'] == true);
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
          if (issue != null) note(issue),
          if (target['realityBreakFlow'] is Map)
            NativeRealityBreakTurn(
              flow: jsonMap(target['realityBreakFlow']),
              language: language,
              busy: busy,
              command: (ability, fields) =>
                  _send(ability, {'index': index, ...fields}),
            ),
          for (final save in earlier.where((save) => save['applied'] != true))
            _saveReceipt(save, index, damage, inAppDamage),
          if (latest != null) _saveReceipt(latest, index, damage, inAppDamage),
          if (canSave)
            NativeTargetSave(
              key: ValueKey((cast['id'], index, target['name'], next)),
              target: target,
              profile: profile,
              number: next,
              compact: compact,
              symbol: cast['symbol'] != null,
              surgeDisadvantage: cast['surgeSaveId'] != null,
              busy: busy,
              language: language,
              onResolve: (fields) => _send('spell-target-save', {
                'index': index,
                ...fields,
                if (target['nathairPulseNumber'] != null)
                  'areaPulse': target['nathairPulseNumber'],
              }),
            ),
          if (cast['spellId'] == 'ravenous-void')
            NativeSpellVoidEscape(
              target: target,
              dc: integer(profile['dc']),
              busy: busy,
              language: language,
              onRoll: (fields) =>
                  _send('spell-void-escape', {'index': index, ...fields}),
            ),
          if (completed.isNotEmpty)
            ExpansionTile(
              key: ValueKey((cast['id'], index, 'prior-saves')),
              tilePadding: EdgeInsets.zero,
              expandedCrossAxisAlignment: CrossAxisAlignment.start,
              title: Text(l('先前豁免记录', 'Earlier saves')),
              children: [
                for (final save in completed)
                  _saveReceipt(save, index, damage, inAppDamage),
              ],
            ),
        ],
      ),
    );
  }

  Widget _saveReceipt(
    Json save,
    int index,
    List<SpellSaveDamageSource> damage,
    bool inAppDamage,
  ) {
    final rule = jsonMap(save['damageRule']);
    final finalOnly =
        rule['requiresFinal'] == true ||
        save['result'] == 'passed' && rule['success'] == 'other';
    final avoidsDamage =
        save['result'] == 'passed' && rule['success'] == 'none' && !finalOnly;
    final fields = {'index': index, 'saveId': save['id']};
    final sourceIds = jsonList(save['damageSources']);
    final sources = damage
        .where((source) => sourceIds.contains(source.roll['id']))
        .toList();
    final receipt = jsonMap(save['damage']);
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
    final direction = jsonMap(trigger['direction']);
    final count = jsonMap(trigger['count']);
    final rays = jsonMap(trigger['rays']);
    final rayDamagePending = rays['hasDamage'] == true && pendingDamage;
    final symbolDamagePending = save['symbolEvent'] != null && pendingDamage;
    final runeDamagePending = cast['glyphRuneType'] != null && pendingDamage;
    final riftDamagePending = save['trigger'] == 'break-rift' && pendingDamage;
    final requiresSource =
        save['damageSourceRequired'] == true ||
        rayDamagePending ||
        symbolDamagePending ||
        runeDamagePending ||
        riftDamagePending;
    final manualAllowed =
        !requiresSource && (!inAppDamage || finalOnly || sources.isNotEmpty);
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
        if (pairedRuleText(direction['label'], language)
            case final String label)
          note(
            '${l('随机移动', 'Random movement')} · d8 = ${direction['face']} · $label',
            color: arcane,
          ),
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
        if (jsonList(save['dice']).isNotEmpty)
          note(
            l(
              "d20 ${jsonList(save['dice']).join(', ')} · 加值 ${signed(integer(save['bonus']))} · ${settlementModeLabels(language)[save['mode']] ?? ''}",
              "d20 ${jsonList(save['dice']).join(', ')} · Modifier ${signed(integer(save['bonus']))} · ${settlementModeLabels(language)[save['mode']] ?? ''}",
            ),
          ),
        if (receipt.isNotEmpty) ...[
          Tag(
            l('${receipt['total']} 伤害', '${receipt['total']} damage'),
            color: danger,
          ),
          for (final group in records(receipt['groups']))
            note(
              "${damageName(group['type'], language)} · ${group['amount']} → ${group['total']}",
            ),
        ],
        if (save['note'] case final String text)
          if (text.isNotEmpty) note(text),
        if (avoidsDamage && save['damage'] == null)
          note(
            l('本次豁免成功，目标免受伤害。', 'The target succeeded and takes no damage.'),
          ),
        if (pendingDamage)
          NativeSpellSaveDamage(
            key: ValueKey((cast['id'], index, save['id'], 'damage')),
            save: save,
            sources: sources,
            manualAllowed: manualAllowed,
            finalOnly: finalOnly,
            autoSelect:
                jsonMap(jsonMap(cast['rolls'])['profile'])['kind'] == 'save',
            conversion: jsonMap(cast['damageConversion']),
            busy: busy,
            language: language,
            onRecord: (choice) =>
                _send('spell-save-damage', {...fields, ...choice}),
          ),
        if (save['applied'] == true)
          note(l('已在目标卡处理。', 'Applied on the target sheet.'), color: success)
        else
          NativeSpellSaveApplied(
            key: ValueKey((cast['id'], index, save['id'], 'applied')),
            blocked:
                rayDamagePending ||
                symbolDamagePending ||
                runeDamagePending ||
                riftDamagePending,
            busy: busy,
            language: language,
            onApply: (text) => _send('spell-save-applied', {
              ...fields,
              if (text.isNotEmpty) 'note': text,
            }),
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
              if (hit.isNotEmpty && outcome != 'miss' && graves.isNotEmpty)
                NativeSpellGrave(
                  key: ValueKey((cast['id'], index, hit['id'])),
                  instance: index,
                  attack: hit,
                  damage: const {},
                  curses: graves,
                  command: _send,
                  busy: busy,
                  language: language,
                ),
            ] else if (stages.isNotEmpty)
              _stageButtons(context, stages, index, hasRecordedTargets)
            else if (cast['spellId'] == 'reality-break')
              note(
                l(
                  '在目标回合开始掷 d10，完成分支要求后可掷伤害。',
                  'Roll the d10 at the start of the target’s turn, then complete its effect before rolling damage.',
                ),
              )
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
        (stage['chaos'] != true ||
            index == records(jsonMap(cast['rolls'])['instances']).length - 1);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Tag(
          '${damage['total']} · ${_stageName(stage)}',
          color: temporaryHp ? success : danger,
        ),
        NativeSpellDamageDice(
          key: ValueKey((cast['id'], index, damage['id'], damage['revision'])),
          damage: damage,
          remaining: canEmpower ? integer(cast['empowerLimit']) : 0,
          paid: jsonMap(cast['rolls'])['empowered'] != null,
          typePending: pending.isNotEmpty,
          busy: busy,
          language: language,
          onEmpower: (dice) =>
              _send('spell-empower', {...fields, 'dice': dice}),
        ),
        if (damage['applied'] == true)
          note(
            l('已在目标卡落实伤害。', 'Damage applied on the target sheet.'),
            color: success,
          )
        else if (damage['locked'] == true)
          note(
            l(
              '已用于目标伤害，重掷窗口已关闭。',
              'Used for target damage. Rerolls are closed.',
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
          note(
            l(
              '已合并同类型伤害并处理目标抗性、免疫和易伤。',
              'Same-type damage and the target’s resistance, immunity and vulnerability are included.',
            ),
          ),
          for (final group in records(graveResult['groups']))
            note(
              '${damageName(group['type'], language)} · ${group['base']} → ${group['total']}',
            ),
        ],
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
          if (damage['locked'] != true && graves.isNotEmpty)
            NativeSpellGrave(
              key: ValueKey((cast['id'], index, hit['id'], damage['id'])),
              instance: index,
              attack: hit,
              damage: damage,
              curses: graves,
              command: _send,
              busy: busy,
              language: language,
            ),
          if (stage['prismatic'] != true &&
              stage['symbolEvent'] == null &&
              jsonMap(stage['save'])['trigger'] != 'break-rift' &&
              (!boundGrave || graveResult.isNotEmpty))
            actionButton(
              l('已应用伤害', 'Mark damage applied'),
              busy ? null : () => _send('spell-roll-applied', fields),
            ),
        ],
      ],
    );
  }

  Widget _healing(Json healing) {
    final targets = records(healing['targets']);
    final canEmpower = jsonList(cast['healingEmpower']);
    final usesHitDice =
        cast['spellId'] == 'wither-and-bloom' && healing['sides'] == null;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Divider(),
        PanelTitle(
          Icons.favorite_border,
          l('法术治疗', 'Spell healing'),
          color: success,
        ),
        if (usesHitDice)
          note(
            l(
              '一名范围内的生物可消耗至多 ${healing['count']} 枚生命骰，治疗总值加一次法术调整 ${healing['bonus']}。',
              'One creature in the area can spend up to ${healing['count']} Hit Dice. Add the spellcasting modifier ${healing['bonus']} once.',
            ),
          )
        else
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
          NativeSpellHealingTargets(
            key: ValueKey((cast['id'], 'healing-targets')),
            maxTargets: integer(healing['maxTargets']),
            busy: busy,
            language: language,
            onSubmit: (fields) => _send('choose-healing-targets', fields),
          ),
        for (final (index, row) in targets.indexed) ...[
          if (usesHitDice && row['roll'] == null)
            NativeSpellHitDice(
              key: ValueKey((cast['id'], 'hit-dice-healing')),
              limit: integer(healing['count']),
              pools: records(cast['healingHitDicePools']),
              busy: busy,
              language: language,
              onRoll: (fields) => _send('roll-wither-and-bloom-healing', {
                'index': index,
                ...fields,
              }),
            )
          else if (row['roll'] == null &&
              (healing['sharedDice'] != true || index == 0))
            NativeSpellHealingTargets(
              key: ValueKey((cast['id'], 'healing-roll', index, row['name'])),
              initialTarget: '${row['name'] ?? ''}',
              busy: busy,
              language: language,
              onSubmit: (fields) =>
                  _send('roll-spell-healing', {'index': index, ...fields}),
            )
          else if (row['roll'] == null)
            note(
              l(
                '${row['name']} · 等待共享治疗骰',
                '${row['name']} · Waiting for the shared healing roll',
              ),
            ),
          if (row['roll'] != null)
            _healingReceipt(
              row,
              index,
              integer(healing['bonus']),
              canEmpower.elementAtOrNull(index) == true,
            ),
        ],
      ],
    );
  }

  Widget _healingReceipt(Json target, int index, int bonus, bool canEmpower) {
    final roll = jsonMap(target['roll']);
    final values = jsonList(roll['values']);
    final hitDice = jsonMap(roll['hitDice']);
    final sides = jsonList(hitDice['sides']);
    final self = hitDice['self'] == true;
    final alliedHitDice = hitDice['self'] == false;
    String dieLabel(int i, Object? value) {
      final size = sides.elementAtOrNull(i);
      return size == null ? '$value' : 'd$size $value';
    }

    final applied = target['applied'] == true || roll['applied'] == true;
    return V4Panel(
      padding: const EdgeInsets.all(9),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        spacing: 7,
        children: [
          note(
            '${target['name']} · [${[for (final (i, value) in values.indexed) dieLabel(i, value)].join(', ')}] ${bonus < 0 ? '−' : '+'} ${bonus.abs()} = ${roll['total']}',
            color: success,
          ),
          if (roll['empowered'] == true)
            note(
              l(
                '强效治疗原骰 · ${jsonList(roll['original']).join(' / ')}',
                'Empowered Healing original dice · ${jsonList(roll['original']).join(' / ')}',
              ),
            ),
          if (canEmpower &&
              !applied &&
              roll['empowered'] != true &&
              values.isNotEmpty)
            NativeHealingReroll<int>(
              key: ValueKey((cast['id'], index, roll['id'])),
              dice: {
                for (final (i, die) in values.indexed)
                  i: l(
                    '第 ${i + 1} 骰 · ${dieLabel(i, die)}',
                    'Die ${i + 1} · ${dieLabel(i, die)}',
                  ),
              },
              description: l(
                '强效治疗 · 选择本次治疗骰，消耗 1 术法点，每回合一次。使用重掷后的结果。',
                'Empowered Healing · Choose dice from this healing roll for 1 sorcery point, once per turn. Use the new results.',
              ),
              confirmation: alliedHitDice
                  ? l(
                      '掷骰的是 5 尺内的盟友，本次治疗还未应用',
                      'An ally within 5 feet is rolling and the healing has not been applied',
                    )
                  : l(
                      '治疗仍在结算，尚未应用到目标卡',
                      'Still resolving these healing dice. Healing has not been applied.',
                    ),
              action: l('消耗 1 术法点并重掷', 'Use Empowered Healing'),
              busy: busy,
              language: language,
              onReroll: (dice) => _send('empower-spell-healing', {
                'index': index,
                'rollId': roll['id'],
                'stillResolving': true,
                'dice': dice,
                if (alliedHitDice) 'allyWithinFiveFeet': true,
              }),
            ),
          if (applied)
            note(
              self
                  ? l(
                      '已恢复 ${hitDice['restored']} 点生命。',
                      'Restored ${hitDice['restored']} hit points.',
                    )
                  : l('已在目标卡恢复生命。', 'Healing applied on the target sheet.'),
              color: success,
            )
          else
            actionButton(
              self
                  ? l('恢复自己的生命', 'Restore my hit points')
                  : l('应用治疗', 'Confirm healing on the target sheet'),
              busy
                  ? null
                  : () => _send('apply-spell-healing', {
                      'index': index,
                      'rollId': roll['id'],
                      'appliedOnTarget': true,
                    }),
            ),
        ],
      ),
    );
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
