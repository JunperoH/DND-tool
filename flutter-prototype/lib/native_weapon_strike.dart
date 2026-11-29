import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_bard_weapon_riders.dart' show bardWeaponDamage;
import 'native_cleric_domains.dart';
import 'native_favored_use.dart';
import 'native_glimmer.dart';
import 'native_ranger_choices.dart';
import 'native_ranger_widgets.dart';
import 'native_spell_settlement.dart';
import 'native_weapon_hit_features.dart';
import 'native_ui.dart';
import 'theme.dart';

class WeaponSequenceStrike {
  const WeaponSequenceStrike(this.id, this.source, this.index, this.strike);
  final String id, source;
  final int index;
  final Json strike;

  Json get reference => {'sequenceId': id, 'source': source, 'index': index};
}

class NativeWeaponStrike extends StatelessWidget {
  const NativeWeaponStrike({
    super.key,
    required this.row,
    required this.view,
    required this.command,
    required this.busy,
    this.sequence,
    this.bardAbility,
    this.guardian,
    this.missile,
  });
  final Json row, view;
  final SettleSpell command;
  final bool busy;
  final WeaponSequenceStrike? sequence;
  final String? bardAbility;
  final Json? guardian, missile;

  Json get combat => jsonMap(view['classActions']);
  Json get ranger => jsonMap(combat['ranger']);
  Json get preset => jsonMap(row['preset']);
  Json get strike => sequence?.strike ?? guardian ?? missile ?? const {};
  bool get bound => sequence != null || guardian != null || missile != null;
  bool get launcher => row['sourceId'] == 'armorer:lightning-launcher';
  bool get glimmerPending => glimmerRecords(
    view,
  ).any((row) => row['closed'] != true && row['actualLightning'] == null);
  bool get charmed => jsonMap(view['spellCasting'])['charmed'] == true;
  bool get canAct => !busy && combat['cannotAct'] != true;
  Json get _druid => jsonMap(combat['druid']);
  Json get _formControls => jsonMap(combat['druidControls']);
  Json get _formTraits => jsonMap(_formControls['traits']);
  bool get _formWeapon =>
      _formControls['active'] == true &&
      (_formControls['packTactics'] == true ||
          _formControls['bloodFrenzy'] == true ||
          _formTraits['siege'] == true ||
          _formTraits['rampage'] != null);

  Json _formHit() {
    if (!_formWeapon) return const {};
    final shapeId = jsonMap(_druid['shape'])['id'];
    return records(_druid['weaponHits'])
            .where(
              (hit) =>
                  hit['shapeId'] == shapeId &&
                  hit['turn'] == combat['turn'] &&
                  hit['weaponId'] == row['sourceId'] &&
                  hit['completed'] != true &&
                  (bound
                      ? hit['id'] == strike['attackId']
                      : hit['scope'] == null),
            )
            .firstOrNull ??
        const {};
  }

  Json _pending(List<Json> history, Json formHit) {
    if (formHit.isNotEmpty) {
      final original = history
          .where((entry) => entry['id'] == formHit['id'])
          .firstOrNull;
      return {
        ...?original,
        'id': formHit['id'],
        'target': jsonMap(formHit['target'])['target'],
        'mode': formHit['mode'],
        'markAttack': formHit['markAttack'] ?? original?['markAttack'],
      };
    }
    if (_formWeapon && !bound) return const {};
    if (bound) {
      final id = strike['attackId'];
      if (id == null || strike['damageId'] != null) return const {};
      final raw =
          history.where((row) => row['id'] == id).firstOrNull ??
          const <String, dynamic>{};
      final mark = jsonMap(strike['markAttack']);
      return {
        'id': id,
        if (guardian != null) 'target': guardian!['target'],
        if (mark['target'] != null) 'target': mark['target'],
        'markAttack': mark,
        ...raw,
      };
    }
    final sourceIds = jsonMap(combat['attackActions'])['standaloneAttackIds'];
    // Follow the most recent ordinary attack. A finished hit cannot reopen older misses.
    final last = history
        .where(
          (entry) =>
              entry['kind'] == 'attack' &&
              entry['sourceActionId'] == row['id'] &&
              entry['adjustmentOf'] == null &&
              entry['weaponSequence'] == null &&
              (sourceIds is! List || sourceIds.contains(entry['id'])),
        )
        .firstOrNull;
    if (last == null ||
        history.any((entry) => entry['weaponDamageOf'] == last['id']))
      return const {};
    return last;
  }

  int? _natural(Json attack) {
    if (sequence != null) return strike['natural'] as int?;
    if (bound && strike['outcome'] == 'critical') return 20;
    if (bound && strike['outcome'] == 'miss') return 1;
    final dice = jsonList(
      records(attack['rows']).firstOrNull?['dice'],
    ).whereType<int>();
    if (dice.isEmpty) return null;
    final disadvantage = attack['mode'] == 'disadvantage';
    final kept = dice.reduce(
      (a, b) => disadvantage ? (a < b ? a : b) : (a > b ? a : b),
    );
    final minimum = integer(attack['d20Minimum'], 1);
    return kept < minimum ? minimum : kept;
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l;
    final formHit = _formHit();
    final attack = _pending(records(view['history']), formHit);
    final favored = favoredReceipt(view, attack['id']);
    final windows = records(ranger['slayer']).where(
      (window) =>
          window['spell'] == null &&
          window['weaponId'] == row['sourceId'] &&
          (!bound ||
              strike['attackId'] != null &&
                  (window['rollId'] == strike['attackId'] ||
                      window['attackId'] == strike['attackId'])),
    );
    final adjustedAttack = windows
        .where(
          (window) => attack['id'] != null && window['rollId'] == attack['id'],
        )
        .firstOrNull?['adjustment'];
    final natural = formHit.isEmpty
        ? _natural(attack)
        : formHit['natural'] as int?;
    final adjustment =
        records(
          clericDomains(view)['war'],
        ).where((entry) => entry['sourceId'] == attack['id']).length *
        10;
    final total =
        favored?['total'] ??
        (integer(jsonMap(adjustedAttack)['total'], integer(attack['total'])) +
            adjustment);
    final domainNote = favored == null && adjustment > 0
        ? l('（领域加值 +$adjustment）', ' (domain bonus +$adjustment)')
        : '';
    return Wrap(
      spacing: 8,
      runSpacing: 8,
      crossAxisAlignment: WrapCrossAlignment.center,
      children: [
        if (formHit.isEmpty && (!bound || attack.isEmpty))
          actionButton(
            l('掷武器攻击', 'Roll weapon attack'),
            canAct && !glimmerPending ? () => _attack(context) : null,
            primary: true,
          ),
        if (attack.isNotEmpty) ...[
          if (attack['total'] != null)
            Tag(
              '${attack['target'] ?? ''} · ${l('命中', 'Attack')} $total$domainNote',
              color: arcane,
            )
          else if ('${attack['target'] ?? ''}'.isNotEmpty)
            Tag('${l('本击目标', 'Target')} · ${attack['target']}', color: arcane),
          NativeGuidedStrike.attack(
            attackId: attack['id'],
            view: view,
            command: command,
            busy: busy,
          ),
          NativeFavoredUse(
            id: attack['id'],
            view: view,
            command: command,
            busy: busy,
          ),
          if (natural != 1 && natural != 20)
            actionButton(
              l('命中伤害', 'Hit damage'),
              canAct ? () => _damage(context, attack, 'hit') : null,
              primary: true,
            ),
          if (natural != 1)
            actionButton(
              l('重击伤害', 'Critical damage'),
              canAct ? () => _damage(context, attack, 'critical') : null,
              primary: natural == 20,
            ),
          if (natural == 1) note(l('自然 1 · 未命中', 'Natural 1 · Miss')),
          if ((bound || formHit.isNotEmpty) && natural != 20)
            actionButton(
              l('登记未命中', 'Record miss'),
              canAct ? () => _damage(context, attack, 'miss') : null,
            ),
        ],
        for (final window in windows)
          NativeFoeSlayerWindow(
            key: ValueKey(window['rollId']),
            window: window,
            command: command,
            busy: busy,
          ),
        if (launcher)
          for (final receipt in glimmerRecords(view))
            if (receipt['closed'] != true && receipt['actualLightning'] == null)
              GlimmerDamageReceipt(row: receipt, command: command, busy: busy),
      ],
    );
  }

  Json get _baseOptions {
    final options = {...jsonMap(preset['weaponOptions'])};
    for (final key in const [
      'divineStrike',
      'flourish',
      'psychic',
      'sneak',
      'allyNearby',
      'smite',
      'stunning',
    ]) {
      options.remove(key);
    }
    return options;
  }

  Future<void> _attack(BuildContext context) async {
    final language = context.language, l = language.text;
    var target = '${guardian?['target'] ?? ''}';
    final slayer = FoeSlayerDraft(
      jsonMap(ranger['attack']),
      language: language,
    );
    var mode = '${_baseOptions['mode'] ?? 'normal'}';
    double? distance;
    var creature = true, notCharmer = false, handFree = false, bonus = false;
    var pack = false, blood = false;
    final form = _formWeapon;
    final weapon = jsonMap(row['weapon']);
    final properties = jsonList(weapon['properties_json']);
    final ranged = RegExp(
      'ranged',
      caseSensitive: false,
    ).hasMatch('${weapon['subcategory'] ?? ''}');
    final canThrow =
        !ranged &&
        properties.contains('thrown') &&
        missile == null &&
        guardian == null;
    final canChangeGrip = properties.contains('versatile') && missile == null;
    final canChangeAbility = properties.contains('finesse') && missile == null;
    var delivery =
        '${_baseOptions['delivery'] ?? (ranged || missile != null ? 'ranged' : 'melee')}';
    var grip = '${_baseOptions['grip'] ?? 'one'}';
    var ability = '${_baseOptions['ability'] ?? ''}';
    final gauntlets = row['sourceId'] == 'armorer:thunder-gauntlets';
    final magic = sequence?.source == 'magic';
    final data = await settlementDialog(
      context,
      title: '${ruleName(row, language: language)} · ${l('攻击', 'Attack')}',
      submit: l('掷攻击骰', 'Roll attack'),
      fields: (refresh) => [
        if (guardian != null)
          note(l('本击目标 · $target', 'Target · $target'))
        else ...[
          settlementInput(l('攻击目标', 'Attack target'), (value) {
            target = value.trim();
            slayer.clear();
            notCharmer = false;
            pack = false;
            blood = false;
            refresh();
          }),
          settlementCheck(l('目标是生物', 'The target is a creature'), creature, (
            value,
          ) {
            creature = value;
            slayer.clear();
            refresh();
          }),
        ],
        selector(
          l('攻击投掷方式', 'Attack roll mode'),
          mode,
          settlementModeLabels(language),
          (value) {
            mode = value ?? 'normal';
            refresh();
          },
        ),
        if (canThrow)
          selector(
            l('攻击距离类型', 'Attack delivery'),
            delivery,
            {'melee': l('近战', 'Melee'), 'ranged': l('投掷', 'Thrown')},
            (value) {
              if (value != null) delivery = value;
              blood = false;
              refresh();
            },
          ),
        if (canChangeGrip)
          selector(
            l('持握方式', 'Grip'),
            grip,
            {'one': l('单手', 'One-handed'), 'two': l('双手', 'Two-handed')},
            (value) {
              if (value != null) grip = value;
              refresh();
            },
          ),
        if (canChangeAbility)
          selector(
            l('武器属性', 'Weapon ability'),
            ability,
            {
              '': l('自动选择较高值', 'Use higher modifier'),
              'str': abilityName('str', language),
              'dex': abilityName('dex', language),
            },
            (value) {
              if (value != null) ability = value;
              refresh();
            },
          ),
        if (form && creature && _formControls['packTactics'] == true)
          settlementCheck(
            l(
              '集群战术 · 能行动的盟友在目标 5 尺内',
              'Pack Tactics · An ally that can act is within 5 feet of the target',
            ),
            pack,
            (value) {
              pack = value;
              refresh();
            },
          ),
        if (form &&
            creature &&
            delivery == 'melee' &&
            _formControls['bloodFrenzy'] == true)
          settlementCheck(
            l(
              '血腥狂热 · 近战目标已损失生命值',
              'Blood Frenzy · The melee target has lost HP',
            ),
            blood,
            (value) {
              blood = value;
              refresh();
            },
          ),
        if (form && !creature && _formTraits['siege'] == true)
          note(
            l(
              '攻城怪兽 · 对物件和建筑造成双倍伤害。',
              'Siege Monster · Double damage to objects and structures.',
            ),
          ),
        if (missile != null) ...[
          settlementInput(
            l('目标距离（尺）', 'Target distance (feet)'),
            (value) {
              distance = double.tryParse(value.trim());
              refresh();
            },
            numeric: true,
            decimal: true,
            limit: 6,
          ),
          note(
            l(
              '回掷射程 20／60 尺。${(distance ?? 0) > 20 ? '这次攻击会计入长射程劣势。' : ''}',
              'Return range 20/60 feet.${(distance ?? 0) > 20 ? ' This attack has long-range disadvantage.' : ''}',
            ),
          ),
        ],
        if (gauntlets)
          settlementCheck(
            l('攻击所用手部没有持物', 'The hand used for this attack holds nothing'),
            handFree,
            (value) {
              handFree = value;
              refresh();
            },
          ),
        if (magic)
          settlementCheck(
            l('本次可以使用附赠动作', 'A bonus action is available'),
            bonus,
            (value) {
              bonus = value;
              refresh();
            },
          ),
        if (charmed)
          settlementCheck(
            l('此目标不是魅惑我的生物', 'The target did not charm me'),
            notCharmer,
            (value) {
              notCharmer = value;
              refresh();
            },
          ),
        if (creature) ...slayer.fields(target, refresh),
      ],
      selection: () =>
          target.isNotEmpty &&
              slayer.ready(target, false) &&
              (!charmed || notCharmer) &&
              (!magic || bonus) &&
              (!gauntlets || handFree) &&
              (missile == null ||
                  (distance != null &&
                      distance!.isFinite &&
                      distance! >= 0 &&
                      distance! <= 60))
          ? {
              if (slayer.choice(target, false) case final Json choice)
                'foeSlayer': choice,
              'context': {
                if (form)
                  'formTarget': {
                    'target': target,
                    'creature': creature,
                    'packTactics': creature && pack,
                    'bloodFrenzy': creature && delivery == 'melee' && blood,
                  }
                else
                  'attackTarget': {'target': target, 'creature': creature},
                'targetNotCharmer': notCharmer,
              },
              'options': {
                ..._baseOptions,
                if (canThrow) 'delivery': delivery,
                if (canChangeGrip) 'grip': grip,
                if (canChangeAbility)
                  'ability': ability.isEmpty ? null : ability,
                'mode': mode,
                'critical': false,
              }..removeWhere((key, value) => value == null),
              if (magic) 'bonusAvailable': true,
              if (gauntlets) 'armorWeapon': {'handFree': true},
              if (missile != null) 'distanceFeet': distance,
            }
          : null,
    );
    if (context.mounted && data != null) await _send('attack', data);
  }

  Future<void> _damage(
    BuildContext context,
    Json attack,
    String outcome,
  ) async {
    final l = context.l;
    final miss = outcome == 'miss';
    if (miss &&
        !await confirm(
          context,
          l('登记未命中', 'Record miss'),
          l('确认该击未命中并结束本击。', 'Confirm this attack missed.'),
          action: l('登记结果', 'Record outcome'),
        ))
      return;
    if (!context.mounted) return;
    final formHit = _formHit();
    if (miss && !bound && formHit['id'] == attack['id'] && formHit.isNotEmpty) {
      await command('wild-shape-weapon-miss', {'hitId': formHit['id']});
      return;
    }
    final target =
        '${attack['target'] ?? jsonMap(attack['markAttack'])['target'] ?? ''}';
    if (charmed &&
        !await confirm(
          context,
          l('核对攻击目标', 'Check attack target'),
          l('确认本击目标不是魅惑你的生物。', 'Confirm the target did not charm you.'),
        ))
      return;
    if (!context.mounted) return;
    final snapshot = jsonMap(attack['markAttack']);
    final rangerChoices = miss
        ? const <String, dynamic>{}
        : await chooseRangerDamage(
            context,
            ranger,
            attackId: attack['id'],
            target: target,
          );
    if (!context.mounted || rangerChoices == null) return;
    final originalWeapon = jsonMap(snapshot['weaponRoll']);
    final delivery =
        formHit['delivery'] ??
        strike['delivery'] ??
        originalWeapon['delivery'] ??
        _baseOptions['delivery'] ??
        (RegExp(
              'ranged',
              caseSensitive: false,
            ).hasMatch('${jsonMap(row['weapon'])['subcategory'] ?? ''}')
            ? 'ranged'
            : 'melee');
    final armor = jsonMap(snapshot['armorWeapon']);
    var extraLightning = false;
    if (!miss &&
        launcher &&
        snapshot['creature'] != false &&
        combat['ownTurn'] == true &&
        armor['ownTurn'] == true &&
        armor['turn'] == combat['turn'] &&
        !jsonList(combat['usedThisTurn']).contains('armorer:launcher-extra')) {
      final choice = await settlementDialog(
        context,
        title: l('闪电发射器 · 本击附伤', 'Lightning Launcher · extra damage'),
        submit: l('继续结算', 'Continue'),
        fields: (refresh) => [
          settlementCheck(
            l(
              '追加 1d6 闪电伤害 · 自己回合一次',
              'Add 1d6 lightning damage · once on your turn',
            ),
            extraLightning,
            (value) {
              extraLightning = value;
              refresh();
            },
          ),
          if (outcome == 'critical')
            note(
              l('重击时附伤骰加倍。', 'Double the extra damage dice on a critical hit.'),
            ),
        ],
        selection: () => {'extraLightning': extraLightning},
      );
      if (!context.mounted || choice == null) return;
    }
    final hitFeatures = miss
        ? const <String, dynamic>{}
        : await weaponHitFeatures(
            context,
            view,
            row,
            attack,
            critical: outcome == 'critical',
            delivery: '$delivery',
            returnedMissile: missile != null,
          );
    if (!context.mounted || hitFeatures == null) return;
    final bard = miss
        ? const <String, dynamic>{}
        : await bardWeaponDamage(
            context,
            view,
            row,
            attack,
            allowFlourish: !bound || sequence?.source == 'action',
            attackAction: sequence?.source == 'action',
            preferred: bardAbility,
          );
    if (!context.mounted || bard == null) return;
    final cleric = miss
        ? const <String, dynamic>{}
        : await clericAttackDamage(context, view, row, attack);
    if (!context.mounted || cleric == null) return;
    await _send(miss ? 'miss' : 'damage', {
      ...rangerChoices,
      if (!bound) 'attackId': attack['id'],
      if (extraLightning) 'armorWeapon': {'extraLightning': true},
      if (hitFeatures['stunTarget'] != null)
        'stunTarget': hitFeatures['stunTarget'],
      'hit': !miss,
      'context': {
        if (formHit.isNotEmpty)
          'formAttackId': formHit['id']
        else if (target.isNotEmpty)
          'attackTarget': {
            'target': target,
            'creature': jsonMap(attack['markAttack'])['creature'] != false,
          },
        'targetNotCharmer': charmed,
      },
      'options': {
        ..._baseOptions,
        if ((originalWeapon['mode'] ?? attack['mode']) case final String mode)
          'mode': mode,
        if ((formHit['ability'] ??
                strike['attackAbility'] ??
                originalWeapon['ability'])
            case final String ability)
          'ability': ability,
        if ((formHit['delivery'] ??
                strike['delivery'] ??
                originalWeapon['delivery'])
            case final String savedDelivery)
          'delivery': savedDelivery,
        if ((formHit['grip'] ?? strike['grip'] ?? originalWeapon['grip'])
            case final String grip)
          'grip': grip,
        ...jsonMap(bard['options']),
        ...jsonMap(hitFeatures['options']),
        if (cleric['divineStrike'] != null)
          'divineStrike': cleric['divineStrike'],
        'critical': outcome == 'critical',
      },
      if (bard['bard'] != null) 'bard': bard['bard'],
      if (cleric['cleric'] != null) 'cleric': cleric['cleric'],
      if (cleric['divineStrikeCreature'] == true) 'divineStrikeCreature': true,
    });
  }

  Future<bool> _send(String kind, Json fields) {
    final weapon = {
      'weaponId': row['sourceId'],
      if (preset['id'] != null) 'presetId': preset['id'],
      if (preset['enabledParts'] != null)
        'enabledParts': preset['enabledParts'],
      ...fields,
    };
    if (missile != null) {
      return command('return-missile', {
        'missileId': missile!['id'],
        'kind': kind,
        ...weapon,
      });
    }
    if (guardian != null) {
      return command('guardian-strike', {
        'pullId': guardian!['id'],
        'kind': kind,
        'weapon': {
          'ability': 'weapon-roll',
          'kind': kind == 'miss' ? 'damage' : kind,
          ...weapon,
        },
      });
    }
    return command(sequence == null ? 'weapon-roll' : 'sequence-strike', {
      'kind': kind,
      if (sequence != null) ...sequence!.reference,
      ...weapon,
    });
  }
}
