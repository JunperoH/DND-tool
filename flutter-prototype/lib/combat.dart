import 'dart:math';

import 'character.dart';

class Spell {
  Spell(this.row, this.details);
  final Json row, details;

  String get id => row['spell_id'] as String;
  String get name => details['name'] as String? ?? id;
  String get english => details['english'] as String? ?? '';
  int? get level => details['level'] as int?;
  String get range => details['range'] as String? ?? '—';
  String get description => details['description'] as String? ?? '';
  String get higher => details['higher'] as String? ?? '';
  String get levelLabel => switch (level) {
    0 => '戏法',
    final int n => '$n环',
    _ => '—',
  };
  bool get prepared =>
      level == 0 || row['is_prepared'] == 1 || row['is_always_prepared'] == 1;
  bool get supported => supportedSpells.containsKey(id);
}

const supportedSpells = {
  'eldritch-blast': '每束单独判定命中，命中后立即掷这束的伤害。',
  'fire-bolt': '一次远程法术攻击，伤害随角色等级提高。',
  'arms-of-hadar': '力量豁免失败承受全部黯蚀伤害，成功减半。',
  'fireball': '敏捷豁免失败承受全部火焰伤害，成功减半。',
  'scorching-ray': '每道射线单独攻击和结算伤害，升环增加射线。',
  'hunger-of-hadar': '目标回合开始掷寒冷伤害，目标回合结束先做敏捷豁免再结算强酸伤害。',
  'armor-of-agathys': '施法时获得临时生命，保有这份临时生命时受到近战命中会反伤。',
  'magic-missile': '飞弹自动命中，共用一组 1d4+1，按枚数计算总伤害。',
};

class Slot {
  const Slot(this.level, this.remaining, this.total, {this.pact = false});
  final int level, remaining, total;
  final bool pact;
  String get name => '${pact ? '契约' : '普通'} · $level环';
  String get label => '$name · $remaining/$total';
}

class Damage {
  const Damage(
    this.count,
    this.sides,
    this.type, {
    this.bonus = 0,
    this.repeat = 1,
  });
  final int count, sides, bonus, repeat;
  final String type;

  String formula({bool critical = false}) {
    final dice = count * (critical ? 2 : 1);
    final base = dice == 0
        ? '$bonus'
        : '${dice}d$sides${bonus == 0 ? '' : signed(bonus)}';
    return repeat == 1 ? base : '($base) × $repeat';
  }
}

enum StepKind { attack, save, damage, done }

class CastResolution {
  CastResolution(
    this.spell,
    this.slot,
    this.attackBonus,
    this.dc,
    this.damage, {
    required this.step,
    this.strikes = 1,
    this.saveAbility,
    this.halfOnSave = false,
  });

  final Spell spell;
  final Slot? slot;
  final int attackBonus, dc, strikes;
  final Damage damage;
  final String? saveAbility;
  final bool halfOnSave;
  StepKind step;
  int strike = 1;
  int? naturalAttack;
  bool half = false;
  bool concentrating = false;
  bool ownsTempHp = false;
  String? phase;

  bool get critical => naturalAttack == 20;
  bool get hazard => spell.id == 'hunger-of-hadar';
  String get attackName => strikes == 1
      ? '法术攻击'
      : '第 $strike / $strikes 道${spell.id == 'eldritch-blast' ? '光束' : '射线'}';

  void advance() {
    half = false;
    naturalAttack = null;
    if (strike < strikes) {
      strike++;
      step = StepKind.attack;
    } else {
      step = StepKind.done;
    }
  }
}

class CombatLog {
  const CombatLog(this.title, this.summary, this.kind);
  final String title, summary, kind;
}

class Combat {
  Combat(this.character, this.catalog, {int Function(int)? rollDie})
    : _roll = rollDie ?? ((sides) => Random.secure().nextInt(sides) + 1);
  final Character character;
  final RulesCatalog catalog;
  final int Function(int) _roll;
  final casts = <CastResolution>[];
  final log = <CombatLog>[];

  late final spells =
      character.spellRows
          .where((row) => row['spell_id'] is String)
          .map(
            (row) => Spell(
              row,
              catalog.spell(character.edition, row['spell_id'] as String),
            ),
          )
          .toList()
        ..sort((a, b) => (a.level ?? 10).compareTo(b.level ?? 10));

  List<Slot> get resources => [
    for (int i = 0; i < character.slots.length; i++)
      if (character.slots[i] > 0)
        Slot(
          i + 1,
          max(0, character.slots[i] - character.usedSlots[i]),
          character.slots[i],
        ),
    if (character.pactTotal > 0 && character.pactLevel > 0)
      Slot(
        character.pactLevel,
        max(0, character.pactTotal - character.pactUsed),
        character.pactTotal,
        pact: true,
      ),
  ];

  List<Slot> available(Spell spell) => resources
      .where(
        (slot) =>
            spell.level != null &&
            spell.level! > 0 &&
            slot.level >= spell.level! &&
            slot.remaining > 0,
      )
      .toList();

  CastResolution? get concentration =>
      casts.where((cast) => cast.concentrating).firstOrNull;
  int attackBonus(Spell spell) =>
      character.proficiency +
      character.modifier(character.spellAbility(spell.row));
  int saveDc(Spell spell) => 8 + attackBonus(spell);

  CastResolution cast(Spell spell, Slot? choice) {
    if (!spells.contains(spell) ||
        !spell.supported ||
        !spell.prepared ||
        !character.legacyRules ||
        spell.level == null ||
        character.hp <= 0) {
      throw StateError('这个法术目前无法施放。');
    }
    Slot? slot;
    if (spell.level! > 0) {
      slot = available(spell)
          .where((it) => it.level == choice?.level && it.pact == choice?.pact)
          .firstOrNull;
      if (slot == null) throw StateError('所选法术位已经用完。');
    }
    final tier =
        1 + [5, 11, 17].where((level) => character.level >= level).length;
    final level = slot?.level ?? 0;
    final attack = attackBonus(spell);
    final dc = saveDc(spell);
    final cast = switch (spell.id) {
      'eldritch-blast' => CastResolution(
        spell,
        slot,
        attack,
        dc,
        Damage(
          1,
          10,
          '力场',
          bonus: character.agonizingBlast ? character.modifier('cha') : 0,
        ),
        step: StepKind.attack,
        strikes: tier,
      ),
      'fire-bolt' => CastResolution(
        spell,
        slot,
        attack,
        dc,
        Damage(tier, 10, '火焰'),
        step: StepKind.attack,
      ),
      'scorching-ray' => CastResolution(
        spell,
        slot,
        attack,
        dc,
        const Damage(2, 6, '火焰'),
        step: StepKind.attack,
        strikes: level + 1,
      ),
      'arms-of-hadar' => CastResolution(
        spell,
        slot,
        attack,
        dc,
        Damage(level + 1, 6, '黯蚀'),
        step: StepKind.save,
        saveAbility: '力量',
        halfOnSave: true,
      ),
      'fireball' => CastResolution(
        spell,
        slot,
        attack,
        dc,
        Damage(level + 5, 6, '火焰'),
        step: StepKind.save,
        saveAbility: '敏捷',
        halfOnSave: true,
      ),
      'hunger-of-hadar' => CastResolution(
        spell,
        slot,
        attack,
        dc,
        const Damage(2, 6, '强酸'),
        step: StepKind.done,
        saveAbility: '敏捷',
      ),
      'armor-of-agathys' => CastResolution(
        spell,
        slot,
        attack,
        dc,
        Damage(0, 0, '寒冷', bonus: level * 5),
        step: StepKind.done,
      ),
      'magic-missile' => CastResolution(
        spell,
        slot,
        attack,
        dc,
        Damage(1, 4, '力场', bonus: 1, repeat: level + 2),
        step: StepKind.damage,
      ),
      _ => throw StateError('这个法术尚未接入结算。'),
    };
    if (slot != null) {
      if (slot.pact) {
        character.pactUsed++;
      } else {
        character.usedSlots[slot.level - 1]++;
      }
    }
    casts.add(cast);
    _record(spell.name, slot?.name ?? '戏法 · 无消耗', 'cast');
    if (cast.hazard) {
      final previous = concentration;
      if (previous != null) endConcentration(previous);
      cast.concentrating = true;
    }
    if (spell.id == 'armor-of-agathys') {
      final amount = level * 5;
      if (amount >= character.tempHp) {
        for (final prior in casts) {
          prior.ownsTempHp = false;
        }
        cast.ownsTempHp = true;
        character.tempHp = amount;
        _record(spell.name, '获得 $amount 点临时生命', 'effect');
      } else {
        _record(spell.name, '保留较高的 ${character.tempHp} 点临时生命', 'effect');
      }
    }
    return cast;
  }

  void rollAttack(CastResolution cast) {
    if (cast.step != StepKind.attack || cast.naturalAttack != null) return;
    final die = _roll(20);
    cast.naturalAttack = die;
    _record(
      cast.spell.name,
      '${cast.attackName} · d20 $die ${signed(cast.attackBonus)} = ${die + cast.attackBonus}',
      'attack',
    );
    if (die == 1 || die == 20) markAttack(cast, hit: die == 20);
  }

  void markAttack(CastResolution cast, {required bool hit}) {
    if (cast.step != StepKind.attack || cast.naturalAttack == null) return;
    _record(
      cast.spell.name,
      '${cast.attackName} · ${cast.critical
          ? '重击'
          : hit
          ? '命中'
          : '未命中'}',
      'attack',
    );
    if (hit) {
      cast.step = StepKind.damage;
    } else {
      cast.advance();
    }
  }

  void markSave(CastResolution cast, {required bool success}) {
    if (cast.step != StepKind.save) return;
    _record(
      cast.spell.name,
      '${cast.phase ?? '目标'} · ${cast.saveAbility}豁免${success ? '成功' : '失败'}',
      'save',
    );
    cast.half = success && cast.halfOnSave;
    if (success && !cast.halfOnSave) {
      cast.phase = null;
      cast.advance();
    } else {
      cast.step = StepKind.damage;
    }
  }

  int rollDamage(CastResolution cast) {
    if (cast.step != StepKind.damage) return 0;
    final total = _damage(
      cast,
      cast.damage,
      critical: cast.critical,
      half: cast.half,
      label: cast.phase,
    );
    cast.phase = null;
    cast.advance();
    return total;
  }

  void hazardStart(CastResolution cast) {
    if (cast.hazard && cast.concentrating && cast.step == StepKind.done) {
      _damage(cast, const Damage(2, 6, '寒冷'), label: '目标回合开始');
    }
  }

  void hazardEnd(CastResolution cast) {
    if (cast.hazard && cast.concentrating && cast.step == StepKind.done) {
      cast.phase = '目标回合结束';
      cast.step = StepKind.save;
    }
  }

  void endConcentration(CastResolution cast) {
    if (!cast.concentrating) return;
    cast.concentrating = false;
    cast.phase = null;
    cast.step = StepKind.done;
    _record(cast.spell.name, '专注结束', 'effect');
  }

  void retaliate(CastResolution cast) {
    if (cast.ownsTempHp && character.tempHp > 0) {
      _damage(cast, cast.damage, label: '受到近战命中');
    }
  }

  void changeHp(int amount) {
    if (amount == 0) return;
    if (amount < 0) {
      final absorbed = min(-amount, character.tempHp);
      character.tempHp -= absorbed;
      character.hp = max(0, character.hp + amount + absorbed);
      _record(
        '受到伤害',
        '${-amount} 点${absorbed > 0 ? '，临时生命吸收 $absorbed 点' : ''}',
        'damage',
      );
      final active = concentration;
      if (character.hp == 0 && active != null) endConcentration(active);
    } else {
      final before = character.hp;
      character.hp = min(character.maxHp, character.hp + amount);
      _record('恢复生命', '${character.hp - before} 点', 'effect');
    }
  }

  int _damage(
    CastResolution cast,
    Damage damage, {
    bool critical = false,
    bool half = false,
    String? label,
  }) {
    final dice = List.generate(
      damage.count * (critical ? 2 : 1),
      (_) => _roll(damage.sides),
    );
    final subtotal = max(
      0,
      (dice.fold(0, (sum, die) => sum + die) + damage.bonus) * damage.repeat,
    );
    final total = half ? subtotal ~/ 2 : subtotal;
    _record(
      cast.spell.name,
      '${label == null ? '' : '$label · '}${damage.formula(critical: critical)}'
          '${dice.isEmpty ? '' : ' [${dice.join('、')}]'}${half ? ' ÷ 2' : ''} = $total ${damage.type}伤害',
      'damage',
    );
    return total;
  }

  void _record(String title, String summary, String kind) {
    log.insert(0, CombatLog(title, summary, kind));
  }
}
