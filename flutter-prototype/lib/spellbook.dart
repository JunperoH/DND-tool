import 'package:flutter/material.dart';

import 'combat.dart';
import 'character.dart';
import 'theme.dart';

class Spellbook extends StatefulWidget {
  const Spellbook({super.key, required this.combat, required this.onCast});
  final Combat combat;
  final void Function(Spell, Slot?) onCast;

  @override
  State<Spellbook> createState() => _SpellbookState();
}

class _SpellbookState extends State<Spellbook> {
  Spell? selected;
  String? selectedSlot;
  String query = '';
  bool preparedOnly = false;

  @override
  Widget build(BuildContext context) {
    final spells = widget.combat.spells
        .where(
          (spell) =>
              (!preparedOnly || spell.prepared) &&
              '${spell.name} ${spell.english}'.toLowerCase().contains(query),
        )
        .toList();
    final spell = spells.contains(selected) ? selected : spells.firstOrNull;
    return TwoColumns(
      left: V4Panel(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const PanelTitle(Icons.auto_stories_outlined, '法术列表'),
            const SizedBox(height: 13),
            TextField(
              onChanged: (value) => setState(() {
                query = value.trim().toLowerCase();
                selectedSlot = null;
              }),
              decoration: const InputDecoration(
                prefixIcon: Icon(Icons.search, size: 19),
                hintText: '搜索法术',
              ),
            ),
            const SizedBox(height: 9),
            FilterChip(
              label: const Text('仅已准备'),
              selected: preparedOnly,
              onSelected: (value) => setState(() {
                preparedOnly = value;
                selectedSlot = null;
              }),
            ),
            const SizedBox(height: 8),
            if (spells.isEmpty)
              const Text('没有符合条件的法术。', style: TextStyle(color: muted)),
            for (int i = 0; i < spells.length; i++) ...[
              if (i == 0 || spells[i - 1].level != spells[i].level)
                Padding(
                  padding: const EdgeInsets.fromLTRB(0, 9, 0, 6),
                  child: Text(
                    spells[i].levelLabel,
                    style: const TextStyle(
                      color: muted,
                      fontSize: 12,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
              Padding(
                padding: const EdgeInsets.only(bottom: 5),
                child: _SpellRow(
                  spell: spells[i],
                  selected: identical(spell, spells[i]),
                  onTap: () => setState(() {
                    selected = spells[i];
                    selectedSlot = null;
                  }),
                ),
              ),
            ],
          ],
        ),
      ),
      right: spell == null
          ? const V4Panel(
              child: Text('请选择法术。', style: TextStyle(color: muted)),
            )
          : _details(spell),
    );
  }

  Widget _details(Spell spell) {
    final combat = widget.combat;
    final options = combat.available(spell);
    final slot =
        options.where((it) => it.name == selectedSlot).firstOrNull ??
        options.firstOrNull;
    final unavailable = !combat.character.legacyRules
        ? '施法原型支持 2014 版规则。'
        : !spell.supported || spell.level == null
        ? '此法术已读取，结算流程尚未接入原型。'
        : !spell.prepared
        ? '此法术尚未准备。'
        : combat.character.hp <= 0
        ? '角色当前生命值为 0，无法施法。'
        : spell.level! > 0 && options.isEmpty
        ? '没有可用的法术位。'
        : null;
    return V4Panel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Icon(Icons.auto_awesome, color: arcane, size: 23),
              const SizedBox(width: 10),
              Flexible(
                child: Text(
                  spell.name,
                  style: const TextStyle(
                    fontSize: 23,
                    fontWeight: FontWeight.w800,
                  ),
                ),
              ),
            ],
          ),
          if (spell.english.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(top: 4),
              child: Text(spell.english, style: const TextStyle(color: muted)),
            ),
          const SizedBox(height: 12),
          Wrap(
            spacing: 8,
            runSpacing: 5,
            children: [
              Tag(spell.levelLabel, color: arcane),
              if (spell.range != '—') Tag(spell.range),
              if (spell.prepared) const Tag('已准备', color: success),
            ],
          ),
          const Divider(),
          if (spell.description.isNotEmpty)
            Text(
              spell.description,
              style: const TextStyle(color: ink, height: 1.6, fontSize: 14),
            ),
          if (spell.higher.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(top: 9),
              child: Text(
                spell.higher,
                style: const TextStyle(color: muted, height: 1.5),
              ),
            ),
          if (spell.description.isNotEmpty) const Divider(),
          if (supportedSpells[spell.id] case final String flow) ...[
            Text(flow, style: const TextStyle(color: arcane, height: 1.5)),
            const SizedBox(height: 12),
          ],
          if (unavailable != null)
            Text(unavailable, style: const TextStyle(color: muted))
          else
            Wrap(
              spacing: 10,
              runSpacing: 9,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                if (spell.level! > 0)
                  SizedBox(
                    width: 215,
                    child: DropdownButtonFormField<String>(
                      key: ValueKey('${spell.id}-${slot?.name}'),
                      initialValue: slot?.name,
                      isExpanded: true,
                      decoration: const InputDecoration(labelText: '法术位'),
                      items: [
                        for (final item in options)
                          DropdownMenuItem(
                            value: item.name,
                            child: Text(item.label),
                          ),
                      ],
                      onChanged: (value) =>
                          setState(() => selectedSlot = value),
                    ),
                  ),
                if (spell.level == 0) const Tag('不消耗法术位'),
                FilledButton.icon(
                  onPressed: () => widget.onCast(spell, slot),
                  icon: const Icon(Icons.bolt, size: 18),
                  label: const Text('施放'),
                ),
              ],
            ),
        ],
      ),
    );
  }
}

class _SpellRow extends StatelessWidget {
  const _SpellRow({
    required this.spell,
    required this.selected,
    required this.onTap,
  });
  final Spell spell;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Material(
    color: selected ? const Color(0xff302719) : recess,
    shape: RoundedRectangleBorder(
      borderRadius: BorderRadius.circular(7),
      side: BorderSide(color: selected ? brass : hairline),
    ),
    child: InkWell(
      borderRadius: BorderRadius.circular(7),
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 10),
        child: Row(
          children: [
            Icon(
              Icons.auto_awesome,
              size: 16,
              color: spell.supported ? arcane : muted,
            ),
            const SizedBox(width: 8),
            Expanded(
              child: Text(
                spell.name,
                style: TextStyle(
                  color: selected ? gold : ink,
                  fontWeight: FontWeight.w700,
                ),
              ),
            ),
            if (spell.prepared)
              const Icon(Icons.check_circle_outline, size: 15, color: success),
            if (selected)
              const Icon(Icons.chevron_right, size: 18, color: brass),
          ],
        ),
      ),
    ),
  );
}

class Battle extends StatelessWidget {
  const Battle({
    super.key,
    required this.combat,
    required this.selected,
    required this.selectCast,
    required this.update,
    required this.openSpells,
  });
  final Combat combat;
  final CastResolution? selected;
  final ValueChanged<CastResolution> selectCast;
  final void Function(VoidCallback) update;
  final VoidCallback openSpells;

  @override
  Widget build(BuildContext context) => TwoColumns(
    narrowRatio: 5,
    wideRatio: 3,
    left: Column(
      children: [
        V4Panel(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const PanelTitle(Icons.flash_on_outlined, '施法结算', color: arcane),
              const SizedBox(height: 12),
              if (selected == null) ...[
                const Text('从法术簿选择法术，开始本次结算。', style: TextStyle(color: muted)),
                const SizedBox(height: 12),
                FilledButton.icon(
                  onPressed: openSpells,
                  icon: const Icon(Icons.auto_stories_outlined, size: 18),
                  label: const Text('打开法术簿'),
                ),
              ] else ...[
                if (combat.casts.length > 1)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 12),
                    child: DropdownButtonFormField<CastResolution>(
                      key: ValueKey(selected),
                      initialValue: selected,
                      isExpanded: true,
                      decoration: const InputDecoration(labelText: '施法记录'),
                      items: [
                        for (int i = combat.casts.length - 1; i >= 0; i--)
                          DropdownMenuItem(
                            value: combat.casts[i],
                            child: Text(
                              '${combat.casts[i].spell.name} · 第 ${i + 1} 次施法',
                            ),
                          ),
                      ],
                      onChanged: (value) {
                        if (value != null) selectCast(value);
                      },
                    ),
                  ),
                _resolution(selected!),
              ],
            ],
          ),
        ),
        const SizedBox(height: 14),
        _Health(
          character: combat.character,
          apply: (amount) => update(() => combat.changeHp(amount)),
        ),
      ],
    ),
    right: Column(
      children: [
        V4Panel(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const PanelTitle(Icons.account_balance_wallet_outlined, '资源'),
              if (combat.resources.isEmpty)
                const Padding(
                  padding: EdgeInsets.only(top: 9),
                  child: Text('没有法术位。', style: TextStyle(color: muted)),
                ),
              for (final slot in combat.resources)
                Padding(
                  padding: const EdgeInsets.only(top: 10),
                  child: Row(
                    children: [
                      Expanded(flex: 4, child: Text(slot.name)),
                      Expanded(
                        flex: 2,
                        child: LinearProgressIndicator(
                          value: slot.remaining / slot.total,
                          color: arcane,
                          backgroundColor: hairline,
                          borderRadius: BorderRadius.circular(3),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Text(
                        '${slot.remaining} / ${slot.total}',
                        style: TextStyle(
                          color: slot.remaining == 0 ? danger : ink,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ],
                  ),
                ),
              if (combat.concentration case final active?) ...[
                const Divider(),
                Tag('专注 · ${active.spell.name}', color: arcane),
              ],
            ],
          ),
        ),
        const SizedBox(height: 14),
        V4Panel(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const PanelTitle(Icons.history, '结算记录'),
              const SizedBox(height: 10),
              if (combat.log.isEmpty)
                const Text('本次会话暂无记录。', style: TextStyle(color: muted)),
              for (final row in combat.log)
                Padding(
                  padding: const EdgeInsets.only(bottom: 7),
                  child: DecoratedBox(
                    decoration: BoxDecoration(
                      color: recess,
                      border: Border.all(color: hairline),
                      borderRadius: BorderRadius.circular(6),
                    ),
                    child: SizedBox(
                      width: double.infinity,
                      child: Padding(
                        padding: const EdgeInsets.all(8),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              row.title,
                              style: const TextStyle(
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                            Text(
                              row.summary,
                              style: TextStyle(
                                color: switch (row.kind) {
                                  'damage' => danger,
                                  'effect' => success,
                                  _ => muted,
                                },
                                height: 1.5,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
            ],
          ),
        ),
      ],
    ),
  );

  Widget _resolution(CastResolution cast) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      Wrap(
        spacing: 8,
        runSpacing: 6,
        crossAxisAlignment: WrapCrossAlignment.center,
        children: [
          Text(
            cast.spell.name,
            style: const TextStyle(fontSize: 21, fontWeight: FontWeight.w800),
          ),
          Tag(cast.slot?.name ?? '戏法', color: arcane),
          if (cast.concentrating) const Tag('专注中', color: success),
        ],
      ),
      const Divider(),
      if (cast.step == StepKind.attack) ...[
        Text(
          '${cast.attackName} · ${signed(cast.attackBonus)}',
          style: const TextStyle(color: arcane),
        ),
        const SizedBox(height: 9),
        if (cast.naturalAttack == null)
          _action('掷命中骰', () => combat.rollAttack(cast))
        else ...[
          Text(
            'd20 ${cast.naturalAttack} ${signed(cast.attackBonus)} = ${cast.naturalAttack! + cast.attackBonus}',
          ),
          const SizedBox(height: 9),
          Wrap(
            spacing: 8,
            runSpacing: 6,
            children: [
              _action('命中', () => combat.markAttack(cast, hit: true)),
              _secondary('未命中', () => combat.markAttack(cast, hit: false)),
            ],
          ),
        ],
      ],
      if (cast.step == StepKind.save) ...[
        Text(
          '${cast.phase == null ? '' : '${cast.phase} · '}${cast.saveAbility}豁免 DC ${cast.dc}',
          style: const TextStyle(color: arcane),
        ),
        const SizedBox(height: 6),
        Text(
          cast.halfOnSave ? '选择目标的豁免结果。成功减半。' : '选择目标的豁免结果。成功免伤。',
          style: const TextStyle(color: muted),
        ),
        const SizedBox(height: 9),
        Wrap(
          spacing: 8,
          runSpacing: 6,
          children: [
            _action('豁免失败', () => combat.markSave(cast, success: false)),
            _secondary('豁免成功', () => combat.markSave(cast, success: true)),
          ],
        ),
      ],
      if (cast.step == StepKind.damage) ...[
        Text(
          '${cast.strikes > 1 ? '${cast.attackName} · ' : ''}${cast.damage.formula(critical: cast.critical)} ${cast.damage.type}伤害${cast.half ? ' · 减半' : ''}',
          style: const TextStyle(color: danger, fontWeight: FontWeight.w700),
        ),
        const SizedBox(height: 10),
        _action('掷伤害', () => combat.rollDamage(cast)),
      ],
      if (cast.step == StepKind.done && cast.concentrating) ...[
        const Text('目标处于法术范围内时，按实际时点分别触发。', style: TextStyle(color: muted)),
        const SizedBox(height: 9),
        Wrap(
          spacing: 8,
          runSpacing: 6,
          children: [
            _action('目标回合开始', () => combat.hazardStart(cast)),
            _secondary('目标回合结束', () => combat.hazardEnd(cast)),
            _secondary('结束专注', () => combat.endConcentration(cast)),
          ],
        ),
      ],
      if (cast.step == StepKind.done &&
          cast.spell.id == 'armor-of-agathys') ...[
        Text(
          '当前临时生命 ${combat.character.tempHp}',
          style: const TextStyle(color: arcane),
        ),
        if (cast.ownsTempHp && combat.character.tempHp > 0) ...[
          const SizedBox(height: 9),
          _action(
            '受到近战命中 · ${cast.damage.bonus} 寒冷反伤',
            () => combat.retaliate(cast),
          ),
        ],
      ],
      if (cast.step == StepKind.done &&
          !cast.concentrating &&
          cast.spell.id != 'armor-of-agathys')
        const Text('本次施法已结算。', style: TextStyle(color: success)),
    ],
  );

  Widget _action(String label, VoidCallback action) =>
      FilledButton(onPressed: () => update(action), child: Text(label));
  Widget _secondary(String label, VoidCallback action) =>
      OutlinedButton(onPressed: () => update(action), child: Text(label));
}

class _Health extends StatefulWidget {
  const _Health({required this.character, required this.apply});
  final Character character;
  final ValueChanged<int> apply;

  @override
  State<_Health> createState() => _HealthState();
}

class _HealthState extends State<_Health> {
  int amount = 0;

  @override
  Widget build(BuildContext context) => V4Panel(
    child: Wrap(
      spacing: 9,
      runSpacing: 10,
      crossAxisAlignment: WrapCrossAlignment.center,
      children: [
        const Icon(Icons.favorite_border, color: success, size: 19),
        Text(
          '生命 ${widget.character.hp} / ${widget.character.maxHp}',
          style: const TextStyle(fontWeight: FontWeight.w700),
        ),
        if (widget.character.tempHp > 0)
          Tag('+${widget.character.tempHp} 临时', color: arcane),
        SizedBox(
          width: 68,
          child: TextField(
            keyboardType: TextInputType.number,
            onChanged: (value) =>
                setState(() => amount = int.tryParse(value) ?? 0),
            decoration: const InputDecoration(hintText: '数值'),
          ),
        ),
        OutlinedButton(
          onPressed: amount > 0 ? () => widget.apply(-amount) : null,
          style: OutlinedButton.styleFrom(foregroundColor: danger),
          child: const Text('− 伤'),
        ),
        OutlinedButton(
          onPressed: amount > 0 ? () => widget.apply(amount) : null,
          style: OutlinedButton.styleFrom(foregroundColor: success),
          child: const Text('+ 治'),
        ),
      ],
    ),
  );
}
