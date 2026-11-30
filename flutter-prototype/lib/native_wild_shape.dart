import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_shape_attack.dart';
import 'native_shape_damage.dart';
import 'native_shape_equipment.dart';
import 'native_shape_special_actions.dart';
import 'native_shape_special_results.dart';
import 'native_shape_target_results.dart';
import 'native_shape_trait_results.dart';
import 'native_shape_traits.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

class NativeWildShape extends StatefulWidget {
  const NativeWildShape({
    super.key,
    required this.loadForms,
    this.loadDamagePreview,
    required this.character,
    required this.view,
    required this.command,
    required this.busy,
  });
  final Future<Json> Function() loadForms;
  final LoadNaturalDamage? loadDamagePreview;
  final Json character, view;
  final SettleSpell command;
  final bool busy;

  @override
  State<NativeWildShape> createState() => _NativeWildShapeState();
}

class _NativeWildShapeState extends State<NativeWildShape> {
  final naturalAttack = NaturalAttackDraft();
  final damageDrafts = <Object, NaturalDamageDraft>{};

  NaturalDamageDraft _damageDraft(Object key) =>
      damageDrafts.putIfAbsent(key, NaturalDamageDraft.new);
  final elapsed = TextEditingController(text: '10');
  String? healingSlot;
  final formSearch = TextEditingController();
  Future<Json>? catalogue;
  String? pickedForm;
  final equipmentModes = <String, String>{};
  final fittedItems = <String>{};
  bool choosing = false, seenForm = false, useAction = false;
  bool transforming = false;

  Json get character => widget.character;
  Json get view => widget.view;
  bool get busy => widget.busy;
  SettleSpell get command => widget.command;

  Object? _shapeId(Json state) =>
      jsonMap(jsonMap(jsonMap(state['classActions'])['druid'])['shape'])['id'];

  @override
  void didUpdateWidget(NativeWildShape oldWidget) {
    super.didUpdateWidget(oldWidget);
    final differentCharacter = oldWidget.character['id'] != character['id'];
    final differentBuild =
        oldWidget.character['build_revision'] != character['build_revision'];
    if (differentCharacter || differentBuild) catalogue = null;
    if (jsonMap(oldWidget.view['classActions'])['turn'] !=
        jsonMap(view['classActions'])['turn']) {
      damageDrafts.clear();
    }
    if (differentCharacter || _shapeId(oldWidget.view) != _shapeId(view)) {
      elapsed.text = '10';
      healingSlot = null;
      naturalAttack.reset();
      damageDrafts.clear();
      _resetPicker();
    }
  }

  void _resetPicker() {
    choosing = false;
    seenForm = false;
    useAction = false;
    pickedForm = null;
    formSearch.clear();
    equipmentModes.clear();
    fittedItems.clear();
  }

  @override
  void dispose() {
    naturalAttack.dispose();
    elapsed.dispose();
    formSearch.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l;
    final combat = jsonMap(view['classActions']);
    final druid = jsonMap(combat['druid']);
    final shape = jsonMap(druid['shape']);
    final form = jsonMap(shape['form']);
    final controls = jsonMap(combat['druidControls']);
    final limits = jsonMap(controls['limits']);
    final traits = jsonMap(controls['traits']);
    final availableTiming = jsonList(controls['transform']);
    final resource = jsonMap(
      jsonMap(character['feature_resources_json'])['rule:druid:wild-shape'],
    );
    final maximumUses = integer(resource['max']);
    final uses = (maximumUses - integer(resource['used'])).clamp(
      0,
      maximumUses,
    );
    final bonus = !busy && controls['bonusReady'] == true;
    final active = controls['active'] == true;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (shape.isNotEmpty)
          _shapeStatus(shape, form, controls, limits, uses, active, bonus),
        if (active) ...[
          NativeShapeTraits(
            key: ValueKey(('shape-traits', shape['id'])),
            shapeId: shape['id'],
            controls: controls,
            turn: integer(combat['turn']),
            busy: busy,
            command: command,
          ),
          _formActions(context, druid, shape, form, controls, combat),
          NativeShapeSpecialActions(
            key: ValueKey(('shape-special-actions', shape['id'])),
            controls: controls,
            druid: druid,
            turn: integer(combat['turn']),
            ownTurn: combat['ownTurn'] == true,
            canAct: combat['cannotAct'] != true,
            busy: busy,
            command: command,
            buildSwallowDamage: (action, binding, strike, ready) =>
                _damagePanel(
                  action,
                  records(
                        controls['formActions'],
                      ).where((row) => row['id'] == action['id']).firstOrNull ??
                      {'id': action['id'], 'melee': true},
                  binding,
                  _damageDraft(('swallow', shape['id'])),
                  controls,
                  ready: ready,
                  attackAction: false,
                  strike: strike,
                  showDamageActions: strike.isNotEmpty,
                ),
          ),
          const Divider(),
        ] else if (shape.isNotEmpty && controls['suppressed'] == true)
          _formActions(context, druid, shape, form, controls, combat),
        NativeShapeEquipment(
          controls: controls,
          shapeId: shape['id'],
          busy: busy,
          command: command,
        ),
        NativeShapeSpecialResults(
          effects: records(controls['specials']),
          busy: busy,
          command: command,
        ),
        NativeShapeTargetResults(
          druid: druid,
          controls: controls,
          combat: combat,
          history: records(jsonMap(character['combat_state_json'])['history']),
          busy: busy,
          command: command,
          buildBonusDamage: (bonus, binding, profile, ready) => _damagePanel(
            records(
                  form['actions'],
                ).where((row) => row['id'] == bonus['actionId']).firstOrNull ??
                const {},
            profile,
            binding,
            _damageDraft(('bonus', binding['bonusId'])),
            controls,
            ready: ready,
            attackAction: false,
            strike: bonus,
          ),
        ),
        NativeShapeTraitResults(traits: traits, busy: busy, command: command),
        if (shape.isNotEmpty)
          actionButton(
            l('选择另一形态', 'Choose another form'),
            !busy && limits['enabled'] == true
                ? () => setState(() => choosing = !choosing)
                : null,
          ),
        if (limits['enabled'] == true && (shape.isEmpty || choosing))
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: _formPicker(
              controls,
              uses,
              resource.isEmpty ? 2 : maximumUses,
              availableTiming,
            ),
          ),
      ],
    );
  }

  Widget _shapeStatus(
    Json shape,
    Json form,
    Json controls,
    Json limits,
    int uses,
    bool active,
    bool bonus,
  ) {
    final l = context.l;
    final body = jsonMap(controls['body']);
    final movement = jsonMap(controls['movement']);
    final remaining = integer(shape['remainingSeconds']);
    final seconds = (remaining % 60).toString().padLeft(2, '0');
    final time = '${remaining ~/ 60}:$seconds';
    final hp = "${shape['currentHp'] ?? '—'}/${form['maxHp'] ?? '—'}";
    final originalHp =
        "${body['hp'] ?? character['current_hp'] ?? '—'}/${body['max'] ?? character['max_hp'] ?? '—'}";
    final gear = shape['equipmentChoices'] == null
        ? l('装备已融入', 'Equipment merged')
        : l('已保存逐件装备处理', 'Individual equipment choices saved');
    final minutes = int.tryParse(elapsed.text.trim());
    final validTime =
        minutes != null &&
        minutes >= 1 &&
        minutes <= 1440 &&
        RegExp(r'^[0-9]{1,4}$').hasMatch(elapsed.text.trim());
    final cost = limits['unlimited'] == true ? '∞' : l('1 次', '1 use');
    return V4Panel(
      key: const ValueKey('active-wild-shape'),
      padding: const EdgeInsets.all(12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        spacing: 9,
        children: [
          Wrap(
            alignment: WrapAlignment.spaceBetween,
            runSpacing: 7,
            spacing: 12,
            children: [
              Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                spacing: 3,
                children: [
                  Text(
                    ruleName(form, language: context.language),
                    style: const TextStyle(
                      fontWeight: FontWeight.w800,
                      fontSize: 16,
                    ),
                  ),
                  note(
                    l(
                      '形态生命 $hp · 本体生命 $originalHp',
                      'Form HP $hp · Original HP $originalHp',
                    ),
                    color: active ? success : muted,
                  ),
                  note(l('剩余 $time · $gear', 'Remaining $time · $gear')),
                ],
              ),
              actionButton(
                l('恢复原形 · 附赠', 'Revert · bonus'),
                active && bonus ? () => command('end-wild-shape', {}) : null,
              ),
            ],
          ),
          if (controls['suppressed'] == true)
            note(
              l(
                '变形术生效期间保留荒野形态记录。',
                'Wild Shape is retained while Polymorph is active.',
              ),
            ),
          if (active) ...[
            if (movement.isNotEmpty)
              Wrap(
                spacing: 7,
                runSpacing: 5,
                children: [
                  for (final (mode, zh, en) in const [
                    ('walk', '步行', 'Walk'),
                    ('climb', '攀爬', 'Climb'),
                    ('swim', '游泳', 'Swim'),
                    ('fly', '飞行', 'Fly'),
                    ('burrow', '掘地', 'Burrow'),
                  ])
                    if (integer(movement[mode]) > 0)
                      Tag("${l(zh, en)} ${movement[mode]} ft"),
                ],
              ),
            Wrap(
              crossAxisAlignment: WrapCrossAlignment.center,
              spacing: 8,
              runSpacing: 7,
              children: [
                SizedBox(
                  width: 138,
                  child: TextField(
                    key: const ValueKey('wild-shape-elapsed'),
                    controller: elapsed,
                    enabled: !busy,
                    keyboardType: TextInputType.number,
                    decoration: InputDecoration(
                      labelText: l('经过分钟', 'Minutes elapsed'),
                    ),
                    onChanged: (_) => setState(() {}),
                  ),
                ),
                actionButton(
                  l('推进时间', 'Advance time'),
                  !busy && validTime
                      ? () => command('wild-shape-time', {
                          'seconds': minutes * 60,
                        })
                      : null,
                ),
                actionButton(
                  l('续时 · $cost', 'Renew duration · $cost'),
                  !busy &&
                          controls['canExtend'] == true &&
                          (limits['unlimited'] == true || uses > 0)
                      ? () => command('extend-wild-shape', {})
                      : null,
                ),
              ],
            ),
            if (controls['canHeal'] == true) _formHealing(controls, bonus),
          ],
        ],
      ),
    );
  }

  Widget _formPicker(
    Json controls,
    int uses,
    int maximumUses,
    List<dynamic> availableTiming,
  ) {
    final l = context.l;
    final language = context.language;
    final inventory = records(
      controls['inventory'],
    ).where((row) => row['mode'] != 'dropped').toList();
    return V4Panel(
      key: const ValueKey('wild-shape-picker'),
      padding: const EdgeInsets.all(12),
      child: FutureBuilder<Json>(
        future: catalogue ??= Future.sync(widget.loadForms),
        builder: (context, snapshot) {
          if (snapshot.hasError) {
            return Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              spacing: 8,
              children: [
                note(l('形态目录加载失败。', 'Could not load forms.'), color: danger),
                actionButton(l('重试目录', 'Retry catalog'), () {
                  setState(() => catalogue = Future.sync(widget.loadForms));
                }),
              ],
            );
          }
          if (!snapshot.hasData) {
            return Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              spacing: 7,
              children: [
                note(l('正在加载形态…', 'Loading forms…')),
                const LinearProgressIndicator(),
              ],
            );
          }

          final activeEquipment = {
            for (final row in inventory)
              if (equipmentModes[row['itemKey']] case final mode?)
                "${row['itemKey']}": mode,
          };
          final data = snapshot.data!;
          final limits = jsonMap(data['limits']);
          final available = records(
            data['forms'],
          ).where((row) => jsonList(row['issues']).isEmpty).toList();
          final selected = available
              .where((row) => jsonMap(row['form'])['id'] == pickedForm)
              .firstOrNull;
          final form = jsonMap(selected?['form']);
          final query = formSearch.text.trim().toLowerCase();
          final canChooseTiming = limits['category'] == 'bonus';
          final timing = canChooseTiming && !useAction ? 'bonus' : 'action';
          final unlimited = limits['unlimited'] == true;
          final cost = unlimited ? 0 : integer(selected?['uses']);
          final hitDice = jsonMap(form['hitDice']);
          final eligible =
              !busy &&
              !transforming &&
              selected != null &&
              availableTiming.contains(timing) &&
              cost <= uses &&
              (selected['seenConfirmationRequired'] != true || seenForm) &&
              activeEquipment.entries.every(
                (entry) =>
                    entry.value != 'retained' ||
                    fittedItems.contains(entry.key),
              );
          final heading = [
            unlimited ? '∞' : '$uses/$maximumUses',
            if (limits['durationMinutes'] case final num duration)
              '${duration % 60 == 0 ? duration ~/ 60 : duration / 60} ${l('小时', 'hours')}',
            "CR ≤ ${limits['maxCr'] ?? '—'}",
            if (limits['elemental'] == true)
              l('可变四种元素', 'Four elementals available'),
          ].join(' · ');

          return Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            spacing: 8,
            children: [
              PanelTitle(Icons.pets_outlined, l('荒野形态选择', 'Wild Shape form')),
              note(heading),
              TextField(
                controller: formSearch,
                decoration: InputDecoration(
                  labelText: l('搜索形态', 'Search forms'),
                  hintText: l(
                    '搜索可用形态，如狼、熊…',
                    'Search eligible forms, e.g. wolf, bear…',
                  ),
                  prefixIcon: const Icon(Icons.search, size: 16),
                ),
                onChanged: (_) => setState(() {}),
              ),
              selector<String>(
                l('形态', 'Form'),
                pickedForm,
                {
                  for (final row in available)
                    if (jsonMap(row['form'])['id'] == pickedForm ||
                        "${ruleName(jsonMap(row['form']))} ${jsonMap(row['form'])['nameEn'] ?? ''}"
                            .toLowerCase()
                            .contains(query))
                      "${jsonMap(row['form'])['id']}":
                          "${ruleName(jsonMap(row['form']), language: language)} · CR ${jsonMap(row['form'])['cr']} · HP ${jsonMap(row['form'])['maxHp'] ?? '—'}",
                },
                busy || transforming
                    ? null
                    : (value) {
                        setState(() {
                          pickedForm = value;
                          seenForm = false;
                          fittedItems.clear();
                        });
                      },
              ),
              if (available.isEmpty)
                note(
                  l(
                    '当前等级与特性没有可用形态。',
                    'No eligible forms at your current level and features.',
                  ),
                ),
              if (selected != null) ...[
                note(
                  [
                    "AC ${form['armorClass'] ?? '—'}",
                    "HP ${form['maxHp'] ?? '—'}",
                    if (hitDice.isNotEmpty)
                      "${hitDice['count']}d${hitDice['sides']}",
                    l('消耗 $cost 次', 'Cost $cost uses'),
                  ].join(' · '),
                  color: arcane,
                ),
                if (selected['seenConfirmationRequired'] == true)
                  settlementCheck(
                    l('角色曾经见过这种野兽', 'My character has seen this beast before'),
                    seenForm,
                    (value) => setState(() => seenForm = value),
                  ),
                if (inventory.isNotEmpty) _formEquipment(inventory),
              ],
              if (canChooseTiming)
                settlementCheck(
                  l('改用动作变形', 'Use an action to transform'),
                  useAction,
                  (value) => setState(() => useAction = value),
                ),
              actionButton(
                l(
                  timing == 'bonus' ? '变形 · 附赠' : '变形 · 动作',
                  timing == 'bonus'
                      ? 'Transform · bonus'
                      : 'Transform · action',
                ),
                eligible ? () => _submitShape(timing, activeEquipment) : null,
                primary: true,
              ),
            ],
          );
        },
      ),
    );
  }

  Widget _formEquipment(List<Json> inventory) {
    final l = context.l;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      spacing: 6,
      children: [
        const Divider(),
        PanelTitle(
          Icons.inventory_2_outlined,
          l('变形时的装备', 'Equipment when transforming'),
        ),
        note(
          l(
            '装备不会随形态变大或变小。保留穿戴或使用须符合体型和身体结构，由 DM 裁定。同一行的装备统一处理。',
            'Equipment keeps its size and shape. The DM decides whether this form can wear or use it. Each inventory stack is handled together.',
          ),
        ),
        for (final row in inventory) _formEquipmentRow(row),
      ],
    );
  }

  Widget _formEquipmentRow(Json row) {
    final l = context.l;
    final id = row['itemKey'] as String;
    final name = ruleName(row, language: context.language);
    final mode = equipmentModes[id] ?? 'merged';
    final equipped = row['equipped'] == true
        ? ' · ${l('已穿戴／持用', 'Equipped')}'
        : '';
    return V4Panel(
      padding: const EdgeInsets.all(8),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        spacing: 4,
        children: [
          selector<String>(
            "$name × ${row['quantity']}$equipped",
            mode,
            {
              'merged': l('融入形态', 'Merge into form'),
              'retained': l('保留穿戴／携带', 'Keep worn / carried'),
              'dropped': l('掉在原地', 'Drop to ground'),
            },
            busy || transforming
                ? null
                : (value) {
                    setState(() {
                      equipmentModes[id] = value ?? 'merged';
                      fittedItems.remove(id);
                    });
                  },
          ),
          if (mode == 'retained')
            settlementCheck(
              l(
                'DM 已确认此形态能够穿戴或使用这件装备',
                'The DM confirmed this form can wear or use this item',
              ),
              fittedItems.contains(id),
              (value) => setState(() {
                if (value) {
                  fittedItems.add(id);
                } else {
                  fittedItems.remove(id);
                }
              }),
            ),
        ],
      ),
    );
  }

  Future<void> _submitShape(
    String timing,
    Map<String, String> activeEquipment,
  ) async {
    setState(() => transforming = true);
    try {
      final saved = await command('wild-shape', {
        'formId': pickedForm,
        'seen': seenForm,
        'timing': timing,
        'equipmentChoices': [
          for (final row in activeEquipment.entries)
            {
              'itemKey': row.key,
              'mode': row.value,
              'fitConfirmed': fittedItems.contains(row.key),
            },
        ],
      });
      if (mounted && saved) setState(_resetPicker);
    } finally {
      if (mounted) setState(() => transforming = false);
    }
  }

  Widget _formHealing(Json controls, bool ready) {
    final l = context.l;
    final slots = {
      for (final slot in records(view['resources'])) slot['id'] as String: slot,
    };
    final selection =
        healingSlot ?? (slots.length == 1 ? slots.keys.single : null);
    final picked = slots[selection];
    final dice = picked == null ? '' : " ${picked['level']}d8";
    final result = jsonMap(controls['heal']);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      spacing: 8,
      children: [
        const Divider(height: 1),
        PanelTitle(
          Icons.favorite_border,
          l('战斗荒野形态治疗', 'Combat Wild Shape healing'),
        ),
        Wrap(
          spacing: 8,
          runSpacing: 7,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            if (slots.isNotEmpty)
              SizedBox(
                width: 200,
                child: selector<String>(
                  l('形态治疗法术位', 'Form healing spell slot'),
                  selection,
                  {
                    for (final entry in slots.entries)
                      entry.key: spellSlotLabel(entry.value, context.language),
                  },
                  busy ? null : (value) => setState(() => healingSlot = value),
                  disabled: {
                    for (final entry in slots.entries)
                      if (integer(entry.value['remaining']) <= 0) entry.key,
                  },
                ),
              ),
            actionButton(
              l('治疗$dice · 附赠', 'Heal$dice · bonus'),
              ready && picked != null && integer(picked['remaining']) > 0
                  ? () => command('combat-wild-shape-healing', {
                      'pool': picked['pact'] == true
                          ? 'pact'
                          : picked['created'] == true
                          ? 'created'
                          : 'regular',
                      'slotLevel': picked['level'],
                    })
                  : null,
              primary: true,
            ),
          ],
        ),
        if (slots.values.every((slot) => integer(slot['remaining']) <= 0))
          note(l('法术位已用尽。', 'No spell slots remain.'), color: danger),
        if (result.isNotEmpty)
          note(
            l(
              "最近治疗 · ${result['formula']} = ${result['total']} 点",
              "Last healing · ${result['formula']} = ${result['total']} HP",
            ),
            color: success,
          ),
      ],
    );
  }

  Widget _formActions(
    BuildContext context,
    Json druid,
    Json shape,
    Json form,
    Json controls,
    Json combat,
  ) {
    final l = context.l;
    final shapeId = shape['id'];
    final currentTurn = combat['turn'];
    final recordedSequence = jsonMap(druid['sequence']);
    final sequence =
        recordedSequence['turn'] == currentTurn &&
            recordedSequence['shapeId'] == shapeId
        ? recordedSequence
        : const <String, dynamic>{};
    final strikes = records(sequence['strikes']);
    final pendingSequence = strikes.any((row) => row['damageId'] == null);
    final singles = records(druid['singleAttacks'])
        .where(
          (row) =>
              row['shapeId'] == shapeId &&
              row['turn'] == currentTurn &&
              row['damageId'] == null,
        )
        .toList();
    final attacks = records(form['actions']);
    final actionsById = {for (final row in attacks) row['id']: row};
    final profiles = {
      for (final row in records(controls['formActions'])) row['id']: row,
    };
    final localizedNames = {
      for (final action in attacks)
        action['nameEn']: _actionName(
          action,
          profiles[action['id']] ?? const {},
        ),
    };

    final attackControls = jsonMap(combat['attackActions']);
    final paidAction = jsonMap(jsonMap(attackControls['state'])['action']);
    final sharedStrikes = records(paidAction['strikes']);
    final remainingStrike = paidAction['expired'] == true
        ? null
        : sharedStrikes.where((row) => row['damageId'] == null).firstOrNull;
    final sharesAction = remainingStrike != null;
    final canContinueAction =
        sharesAction &&
        paidAction['pactOnly'] == null &&
        remainingStrike['attackId'] == null;
    final active = controls['active'] == true;
    final ownTurn = combat['ownTurn'] == true;
    final able = !busy && combat['cannotAct'] != true;
    final traits = jsonMap(controls['traits']);
    final rampage = jsonMap(traits['rampage']);
    final rampageReady = rampage['canBite'] == true;
    final opportunity = controls['canUseOpportunity'] == true;
    final attached = traits['attached'] == true;
    final canRoll = able && active && !attached;
    final canStartAction =
        canRoll &&
        ownTurn &&
        singles.isEmpty &&
        !pendingSequence &&
        attackControls['canStart'] != false;
    final defaultSource =
        singles.any((row) => jsonMap(row['payment'])['kind'] == 'reaction')
        ? 'reaction'
        : rampageReady
        ? 'rampage'
        : 'normal';
    final desiredSource = naturalAttack.source ?? defaultSource;
    final source = desiredSource == 'reaction' || desiredSource == 'rampage'
        ? desiredSource
        : sharesAction
        ? '${paidAction['source'] ?? desiredSource}'
        : desiredSource;
    final paid = sharesAction && source == paidAction['source']
        ? paidAction
        : const <String, dynamic>{};
    final availableSources = {
      if (canStartAction && !sharesAction)
        for (final row in records(attackControls['actionSources']))
          if (row['wildActionId'] == null) '${row['source']}',
      if (canRoll &&
          ownTurn &&
          canContinueAction &&
          !pendingSequence &&
          singles.isEmpty)
        '${paidAction['source']}',
      if (canRoll && ownTurn && rampageReady) 'rampage',
      if (canRoll && opportunity) 'reaction',
    };
    final multiSources = <String>{
      if (canRoll &&
          ownTurn &&
          !sharesAction &&
          !pendingSequence &&
          singles.isEmpty &&
          (controls['charmed'] != true ||
              naturalAttack.has('targetNotCharmer')))
        ...jsonList(controls['formActionSources']).whereType<String>(),
    };
    final spent = jsonMap(shape['spentActions']);
    final inlineSwallow =
        active &&
        jsonMap(controls['swallow']).isNotEmpty &&
        attacks.any((action) => action['nameEn'] == 'Bite');

    if (attacks.isEmpty && singles.isEmpty && strikes.isEmpty) {
      return const SizedBox.shrink();
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      spacing: 7,
      children: [
        PanelTitle(Icons.gps_fixed_outlined, l('形态行动', 'Form actions')),
        if (integer(controls['attackMinimum']) > 1)
          note(
            l(
              "秩序恍惚保留原始 d20，低骰按 ${controls['attackMinimum']} 判定，再加形态命中加值。",
              "Trance of Order retains the raw d20, treats low dice as ${controls['attackMinimum']}, then adds the form attack modifier.",
            ),
          ),
        if (active)
          _naturalAttackControls(
            controls,
            profiles.values,
            canRoll,
            source,
            availableSources,
            paid: paid,
            sharedStrikes: sharedStrikes,
            rampage: rampage,
            normalUsed: jsonMap(attackControls['state'])['normalUsed'] == true,
            reactionUsed: combat['reactionUsed'] == true,
            fireElemental: form['id'] == 'fire-elemental',
          ),
        if (strikes.isNotEmpty &&
            (active ||
                strikes.any(
                  (row) => row['attackId'] != null && row['damageId'] == null,
                )))
          V4Panel(
            key: const ValueKey('natural-attack-sequence'),
            padding: const EdgeInsets.all(10),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              spacing: 8,
              children: [
                PanelTitle(
                  Icons.format_list_numbered,
                  l('当前多重攻击', 'Current Multiattack'),
                ),
                for (final (index, strike) in strikes.indexed)
                  if (active ||
                      (strike['damageId'] == null &&
                          strike['attackId'] != null))
                    _strike(
                      context,
                      shapeId,
                      strike,
                      {'sequenceId': sequence['id'], 'index': index},
                      able && ownTurn && !attached,
                      controls,
                      profiles[strike['actionId']],
                      action: actionsById[strike['actionId']] ?? const {},
                      druid: druid,
                    ),
              ],
            ),
          ),
        for (final single in singles)
          if (!inlineSwallow || single['swallow'] == null)
            _strike(
              context,
              shapeId,
              single,
              {'singleId': single['id']},
              able &&
                  !attached &&
                  (ownTurn || jsonMap(single['payment'])['kind'] == 'reaction'),
              controls,
              profiles[single['actionId']],
              action: actionsById[single['actionId']] ?? const {},
              druid: druid,
            ),
        if (active)
          for (final row in attacks)
            if (!const [
                  'Swallow',
                  'Ink Cloud',
                  'Whirlwind',
                  'Whelm',
                ].contains(row['nameEn']) &&
                !singles.any((strike) => strike['actionId'] == row['id']) &&
                (!pendingSequence ||
                    source == 'reaction' ||
                    source == 'rampage' ||
                    row['attackBonus'] == null))
              _action(
                context,
                row,
                profiles[row['id']] ?? {'id': row['id']},
                shapeId,
                controls,
                druid,
                spent: jsonMap(spent[row['id']]),
                turn: integer(currentTurn),
                recharge: able && ownTurn,
                multiSources: multiSources,
                localizedNames: localizedNames,
                source:
                    availableSources.contains(source) &&
                        (source != 'rampage' || row['nameEn'] == 'Bite')
                    ? source
                    : null,
                paid: paid,
                rampageId: jsonMap(rampage['paid'])['id'],
              ),
        if (attached)
          note(
            l(
              '已附着目标。先结算回合开始失血，或花 5 尺移动脱离后再攻击。',
              'Attached to a target. Resolve turn-start blood loss or spend 5 ft. of movement to detach before attacking.',
            ),
          ),
      ],
    );
  }

  Widget _naturalAttackControls(
    Json controls,
    Iterable<Json> profiles,
    bool canRoll,
    String source,
    Set<String> availableSources, {
    required Json paid,
    required List<Json> sharedStrikes,
    required Json rampage,
    required bool normalUsed,
    required bool reactionUsed,
    required bool fireElemental,
  }) {
    final l = context.l;
    final language = context.language;
    final sources = {...naturalSourceLabels(language)};
    if (rampage.isEmpty) sources.remove('rampage');
    final creature = naturalAttack.has('creature');
    final canGrapple = profiles.any(
      (row) => jsonMap(row['hit'])['grapple'] != null,
    );
    Widget check(String key, String label, {bool enabled = true}) =>
        _naturalCheck(
          label,
          naturalAttack.has(key),
          canRoll && enabled
              ? (value) => setState(() => naturalAttack.set(key, value))
              : null,
        );

    return V4Panel(
      key: const ValueKey('natural-attack-context'),
      padding: const EdgeInsets.all(10),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        spacing: 8,
        children: [
          selector<String>(
            l('形态攻击来源', 'Form attack source'),
            source,
            sources,
            canRoll
                ? (value) => setState(() {
                    naturalAttack.source = value;
                    naturalAttack.set('actionAvailable', false);
                    naturalAttack.set('opportunityConfirmed', false);
                  })
                : null,
            disabled: sources.keys
                .where((id) => !availableSources.contains(id))
                .toSet(),
          ),
          if (source == 'reaction') ...[
            check(
              'opportunityConfirmed',
              l(
                '已确认可见敌人离开触及，且满足机会攻击触发条件',
                'Confirmed a visible enemy is leaving reach and an opportunity attack is triggered',
              ),
              enabled: !reactionUsed,
            ),
            if (reactionUsed)
              note(
                l(
                  '反应已使用，仍可完成已记录命中的伤害。',
                  'Reaction used. Damage for a recorded attack can still be resolved.',
                ),
              ),
          ] else if (source == 'rampage')
            note(
              l(
                '狂暴冲杀已支付附赠动作，可选择新目标啮咬一次。',
                'Rampage bonus action is paid. Make one Bite against a creature of your choice.',
              ),
            )
          else if (paid.isNotEmpty)
            note(
              l(
                '继续当前攻击动作 · ${sharedStrikes.where((row) => row['damageId'] != null).length}/${sharedStrikes.length} · 选择下方天然攻击消耗下一击',
                'Continue the current Attack action · ${sharedStrikes.where((row) => row['damageId'] != null).length}/${sharedStrikes.length} · Choose a natural attack below to use the next strike',
              ),
            )
          else if (source == 'haste' || source == 'other') ...[
            check(
              'actionAvailable',
              l(
                '已确认该额外动作本回合可用',
                'Confirmed this additional action is available this turn',
              ),
            ),
            if (source == 'other')
              TextFormField(
                controller: naturalAttack.reason,
                enabled: canRoll,
                maxLength: 100,
                onChanged: (_) => setState(() {}),
                decoration: InputDecoration(
                  labelText: l('形态额外动作说明', 'Form additional action reason'),
                  counterText: '',
                ),
              ),
          ] else if (normalUsed)
            note(l('本回合动作已使用。', 'The normal action has been used this turn.')),
          note(
            l(
              '天然攻击与武器共用攻击次数。多重攻击按条目分开结算。机会攻击仅限一击近战攻击。',
              'Natural weapons share Attack action strikes with other weapons. Multiattack follows its printed combination. Opportunity attacks allow one melee attack.',
            ),
          ),
          note(
            l(
              '用名称或编号区分生物，同一目标沿用相同标签，例如地精 1、地精 2。',
              'Use a distinct name or number for each creature, such as Goblin 1 and Goblin 2. Reuse the same label for the same target.',
            ),
          ),
          LayoutBuilder(
            builder: (context, constraints) {
              final target = TextFormField(
                controller: naturalAttack.target,
                enabled: canRoll,
                maxLength: 100,
                onChanged: (_) => setState(naturalAttack.changeTarget),
                decoration: InputDecoration(
                  labelText: l('形态攻击目标', 'Form attack target'),
                  hintText: l('目标名称', 'Target name'),
                  counterText: '',
                ),
              );
              final mode = selector<String>(
                l('形态攻击模式', 'Form attack mode'),
                naturalAttack.mode,
                settlementModeLabels(language),
                canRoll
                    ? (value) =>
                          setState(() => naturalAttack.mode = value ?? 'normal')
                    : null,
              );
              return constraints.maxWidth >= 470
                  ? Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      spacing: 8,
                      children: [
                        Expanded(child: target),
                        SizedBox(width: 172, child: mode),
                      ],
                    )
                  : Column(spacing: 8, children: [target, mode]);
            },
          ),
          LayoutBuilder(
            builder: (context, constraints) {
              final creatureCheck = check(
                'creature',
                l('目标是生物', 'Target is a creature'),
              );
              final proneCheck = check(
                'targetProne',
                l('目标当前倒地', 'Target is currently prone'),
                enabled: creature,
              );
              return constraints.maxWidth >= 400
                  ? Row(
                      children: [
                        Expanded(child: creatureCheck),
                        Expanded(child: proneCheck),
                      ],
                    )
                  : Column(children: [creatureCheck, proneCheck]);
            },
          ),
          if (naturalAttack.has('targetProne'))
            check('within5', l('目标在 5 尺内', 'Target is within 5 ft.')),
          if (fireElemental && !creature)
            check(
              'flammable',
              l(
                '物件可燃且未被穿戴或携带',
                'Object is flammable and is not worn or carried',
              ),
            ),
          if (canGrapple) ...[
            check(
              'grappleImmune',
              l('目标免疫抓抱', 'Target immune to grappled'),
              enabled: creature,
            ),
            check(
              'restrainedImmune',
              l('目标免疫束缚', 'Target immune to restrained'),
              enabled: creature,
            ),
          ],
          if (controls['packTactics'] == true)
            check(
              'packTactics',
              l(
                '集群战术：该生物旁 5 尺内有未失能盟友',
                'Pack Tactics: an ally within 5 ft. of this creature is not incapacitated',
              ),
              enabled: creature,
            ),
          if (controls['bloodFrenzy'] == true)
            check(
              'bloodFrenzy',
              l(
                '嗜血：该生物当前未满生命，近战命中取优势',
                'Blood Frenzy: this creature is below full HP; melee attacks have advantage',
              ),
              enabled: creature,
            ),
          if (controls['charmed'] == true)
            check(
              'targetNotCharmer',
              l('目标并未魅惑我', 'This target is not charming me'),
            ),
          if (controls['frightened'] == true)
            check(
              'fearSourceVisible',
              l('恐惧来源在视线内', 'The source of fear is visible'),
            ),
        ],
      ),
    );
  }

  Widget _naturalCheck(
    String label,
    bool value,
    ValueChanged<bool>? onChanged,
  ) => CheckboxListTile(
    dense: true,
    visualDensity: VisualDensity.compact,
    contentPadding: EdgeInsets.zero,
    controlAffinity: ListTileControlAffinity.leading,
    title: Text(label),
    value: value,
    onChanged: onChanged == null ? null : (value) => onChanged(value == true),
  );

  String _actionName(Json action, Json profile) => context.l(
    '${profile['name'] ?? action['nameEn'] ?? '形态攻击'}',
    '${action['nameEn'] ?? profile['name'] ?? 'Form attack'}',
  );

  String _actionDamage(Json action) => records(action['damage'])
      .map(
        (part) =>
            '${part['formula']} ${damageName(part['type'], context.language)}',
      )
      .join(' + ');

  Widget _action(
    BuildContext context,
    Json action,
    Json profile,
    Object? shapeId,
    Json controls,
    Json druid, {
    required Json spent,
    required int turn,
    required bool recharge,
    required Object? rampageId,
    required Set<String> multiSources,
    required Map<dynamic, String> localizedNames,
    required String? source,
    required Json paid,
  }) {
    final l = context.l;
    final name = _actionName(action, profile);
    final damage = _actionDamage(action);
    final usage = jsonMap(action['usage']);
    final supportsRecharge =
        usage['type'] == 'recharge on roll' &&
        usage['dice'] == '1d6' &&
        integer(usage['min_value']) > 0;
    final canRecharge =
        recharge &&
        supportsRecharge &&
        integer(spent['spentTurn']) < turn &&
        spent['rechargeTurn'] != turn;
    final hasAttack = action['attackBonus'] != null;
    final isMulti = action['multiattackType'] == 'actions';
    final binding = {'shapeId': shapeId, 'actionId': action['id']};
    final draft = _damageDraft(('single', action['id']));
    final strength = profile['strengthChoice'] == true && draft.strength;
    final selection =
        !hasAttack ||
            source == null ||
            spent.isNotEmpty ||
            (usage.isNotEmpty && !supportsRecharge)
        ? null
        : naturalAttack.selection(
            profile,
            controls,
            druid,
            shapeId,
            attackSource: source,
            paid: paid,
          );
    final roll = selection == null
        ? null
        : {
            ...binding,
            ...selection,
            if (strength) 'strengthAttack': true,
            if (source == 'rampage') 'rampageId': rampageId,
          };
    final multi = records(action['multiattack'])
        .map(
          (part) =>
              "${localizedNames[part['action_name']] ?? part['action_name']} × ${part['count']}",
        )
        .join(' + ');

    return V4Panel(
      key: ValueKey(('natural', action['id'])),
      padding: const EdgeInsets.all(10),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        spacing: 7,
        children: [
          Wrap(
            spacing: 8,
            runSpacing: 6,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              Text(name, style: const TextStyle(fontWeight: FontWeight.w700)),
              if (damage.isNotEmpty) Tag(damage, color: danger),
              if (hasAttack)
                actionButton(
                  '${l('命中', 'Attack')} ${signed(integer(action['attackBonus']))}',
                  roll == null
                      ? null
                      : () => command('wild-shape-roll', {
                          ...roll,
                          'kind': 'attack',
                        }),
                ),
            ],
          ),
          if (hasAttack) ..._naturalRules(action, profile, druid, shapeId),
          if (profile['strengthChoice'] == true) _naturalStrength(draft),
          if (hasAttack && damage.isNotEmpty)
            _damagePanel(
              action,
              profile,
              roll ?? _previewContext(binding, profile, strength),
              draft,
              controls,
              ready: roll != null && usage.isEmpty,
              attackAction: source != 'reaction' && source != 'rampage',
            ),
          if (supportsRecharge)
            Wrap(
              crossAxisAlignment: WrapCrossAlignment.center,
              spacing: 7,
              children: [
                note(
                  '${l('充能', 'Recharge')} ${usage['min_value']}–6 · ${spent.isEmpty ? l('可用', 'Ready') : l('已用，后续自身回合开始时检查', 'Spent, check at the start of a later turn')}',
                ),
                if (spent.isNotEmpty)
                  actionButton(
                    l('检查充能', 'Check recharge'),
                    canRecharge
                        ? () => command('wild-shape-recharge', binding)
                        : null,
                  ),
              ],
            ),
          if (isMulti) ...[
            if (multi.isNotEmpty)
              note('${l('分别结算', 'Resolve separately')} · $multi'),
            Wrap(
              spacing: 8,
              runSpacing: 6,
              children: [
                actionButton(
                  l('开始多重攻击', 'Start Multiattack'),
                  multiSources.contains('normal')
                      ? () => command('wild-shape-multiattack', {
                          ...binding,
                          'source': 'normal',
                        })
                      : null,
                  primary: true,
                ),
                if (multiSources.contains('surge'))
                  actionButton(
                    l('用动作如潮多重攻击', 'Action Surge Multiattack'),
                    () => command('wild-shape-multiattack', {
                      ...binding,
                      'source': 'surge',
                    }),
                  ),
              ],
            ),
          ] else if (!hasAttack)
            note(
              l(
                '特殊效果按下方原文单独裁定。',
                'Adjudicate the special effect using the rule below.',
              ),
            ),
          if (action['descriptionEn'] case final String description
              when description.isNotEmpty)
            ExpansionTile(
              tilePadding: EdgeInsets.zero,
              title: Text(l('规则原文与附加效果', 'Rules and additional effects')),
              expandedCrossAxisAlignment: CrossAxisAlignment.start,
              children: [note(description)],
            ),
        ],
      ),
    );
  }

  List<Widget> _naturalRules(
    Json action,
    Json profile,
    Json druid,
    Object? shapeId,
  ) {
    final l = context.l;
    final hit = jsonMap(profile['hit']);
    final charge = jsonMap(hit['charge']);
    final venom = jsonMap(profile['venom']);
    final grapple = jsonMap(hit['grapple']);
    final charged = naturalAttack.chargedActions.contains(action['id']);
    final issue = naturalAttack.targetIssue(profile, druid, shapeId);
    return [
      if (charge.isNotEmpty &&
          (naturalAttack.has('creature') || charge['bonusAction'] == null))
        _naturalCheck(
          l(
            '本回合已先向该目标直线移动至少 20 尺',
            'Moved at least 20 ft. straight toward this target before this attack on this turn',
          ),
          charged,
          busy
              ? null
              : (value) => setState(() {
                  if (value) {
                    naturalAttack.chargedActions.add(action['id']);
                  } else {
                    naturalAttack.chargedActions.remove(action['id']);
                  }
                }),
        ),
      if (charged && charge['damage'] != null)
        note(
          l(
            '冲锋附加 ${charge['damage']} 伤害。暴击时这些骰也翻倍。',
            'Charge adds ${charge['damage']} damage. Critical hits double these dice.',
          ),
        ),
      if (hit['proneDC'] != null)
        note(
          l(
            '符合条件并命中后，力量豁免 DC ${hit['proneDC']}。失败时在目标效果中结算倒地。',
            'After an eligible hit, STR save DC ${hit['proneDC']}. Resolve prone on failure in target effects.',
          ),
        ),
      if (grapple.isNotEmpty)
        note(
          l(
            '命中生物即抓抱 · 挣脱 DC ${grapple['dc']} · 最多维持 ${grapple['capacity']} 个目标',
            'A creature hit is grappled · Escape DC ${grapple['dc']} · Hold up to ${grapple['capacity']} targets',
          ),
        ),
      if (hit['web'] == true)
        note(
          l(
            '命中后在目标效果中结算蛛网束缚、挣脱或蛛网受伤。',
            'Resolve web restraint, escape, or damage to webbing in target effects after a hit.',
          ),
        ),
      if (venom.isNotEmpty)
        note(
          l(
            '命中后结算毒素 · 体质 DC ${venom['dc']} · ${venom['formula'] ?? '—'}',
            'Resolve venom on hit · CON DC ${venom['dc']} · ${venom['formula'] ?? '—'}',
          ),
        ),
      if (naturalAttack.target.text.trim().isNotEmpty && issue != null)
        note(switch (issue) {
          'creature' => l(
            '这个招式需要生物目标。',
            'This action requires a creature target.',
          ),
          'prone' => l(
            '确认目标当前倒地后才能使用此招式。',
            'Confirm that the target is prone to use this action.',
          ),
          'held' => l(
            '此招式不能攻击正被你抓抱的目标。',
            'This action cannot target a creature you are grappling.',
          ),
          _ => l(
            '已达抓抱上限。请先释放一个已抓抱的目标。',
            'Grapple capacity reached. Release a held target first.',
          ),
        }, color: danger),
    ];
  }

  Json _previewContext(Json binding, Json profile, bool strength) => {
    ...binding,
    'target': naturalAttack.target.text.trim(),
    'creature': naturalAttack.has('creature'),
    'charge': naturalAttack.chargedActions.contains(profile['id']),
    if (strength) 'strengthAttack': true,
  };

  Widget _naturalStrength(NaturalDamageDraft draft) => _naturalCheck(
    context.l(
      'DM 已确认此天然攻击使用力量（原条目有特殊加值）',
      'DM confirms this natural attack uses Strength (the stat block has exceptional modifiers)',
    ),
    draft.strength,
    busy ? null : (value) => setState(() => draft.strength = value),
  );

  Widget _damagePanel(
    Json action,
    Json profile,
    Json attack,
    NaturalDamageDraft draft,
    Json controls, {
    required bool ready,
    required bool attackAction,
    Json strike = const {},
    bool showDamageActions = true,
  }) => NativeShapeDamage(
    action: action,
    profile: profile,
    attack: attack,
    strike: strike,
    draft: draft,
    ready: ready,
    attackAction: attackAction,
    showDamageActions: showDamageActions,
    charmed: controls['charmed'] == true,
    busy: busy,
    command: command,
    view: view,
    loadPreview: widget.loadDamagePreview,
    revision: character['revision'],
  );

  Widget _strike(
    BuildContext context,
    Object? shapeId,
    Json strike,
    Json binding,
    bool ready,
    Json controls,
    Json? profile, {
    required Json action,
    required Json druid,
  }) {
    final l = context.l;
    final label = strike['swallow'] != null
        ? l('吞咽', 'Swallow')
        : _actionName(action, profile ?? const {});
    final target = '${strike['target'] ?? ''}';
    final index = binding['index'] as int?;
    final captured = strike['attackId'] != null;
    final done = strike['damageId'] != null;
    final nat = strike['natural'];
    final missed = strike['outcome'] == 'miss';
    final payment = jsonMap(strike['payment']);
    final payload = {
      'shapeId': shapeId,
      'actionId': strike['actionId'],
      ...binding,
    };
    final rawProfile = profile ?? {'id': strike['actionId']};
    final draft = _damageDraft(switch (index) {
      final int index => (binding['sequenceId'], index),
      _ =>
        strike['swallow'] != null
            ? ('swallow', shapeId)
            : ('single', strike['actionId']),
    });
    final strength = rawProfile['strengthChoice'] == true && draft.strength;
    final fresh = !done && ready && !captured
        ? naturalAttack.selection(rawProfile, controls, druid, shapeId)
        : null;
    final damage = _actionDamage(action);
    final capturedOptions = jsonMap(strike['hitOptions']);
    final recordedCharge = capturedOptions['charge'] == true;
    final charge = jsonMap(jsonMap(rawProfile['hit'])['charge']);
    final hitTotal = records(
      view['history'],
    ).where((row) => row['id'] == strike['attackId']).firstOrNull?['total'];

    return V4Panel(
      key: ValueKey(('natural-strike', index ?? strike['id'])),
      padding: const EdgeInsets.all(9),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        spacing: 7,
        children: [
          Wrap(
            spacing: 8,
            runSpacing: 5,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              Tag(
                '${index == null ? '' : '${index + 1}. '}$label${target.isEmpty ? '' : ' · $target'}',
                color: arcane,
              ),
              if (damage.isNotEmpty) Tag(damage, color: danger),
              if (done)
                note(
                  missed
                      ? l('已跳过／未命中', 'Missed / skipped')
                      : l('伤害已记录', 'Damage recorded'),
                )
              else if (captured)
                note(
                  '${hitTotal == null ? '' : "${l('命中', 'Attack')} $hitTotal · "}d20 = $nat · ${nat == 1 ? l('自然 1，记录未命中', 'Natural 1, record a miss') : l('等待伤害或未命中确认', 'Resolve damage or confirm a miss')}',
                )
              else
                note(l('等待此击', 'Awaiting this strike')),
            ],
          ),
          if (!done) ...[
            if (captured && payment['kind'] == 'reaction')
              note(
                l(
                  '此击已消耗反应，可直接继续伤害。',
                  'Reaction already spent for this attack. Continue the damage directly.',
                ),
              ),
            if (captured && payment['kind'] == 'rampage')
              note(
                l(
                  '此击已支付狂暴冲杀的附赠动作。',
                  'Rampage bonus action already spent for this attack.',
                ),
              ),
            if (captured && recordedCharge && charge['damage'] != null)
              note(
                l(
                  '此击已记录冲锋 · 附加 ${charge['damage']} 伤害',
                  'Charge recorded for this attack · adds ${charge['damage']} damage',
                ),
              ),
            if (!captured) ..._naturalRules(action, rawProfile, druid, shapeId),
            if (!captured && rawProfile['strengthChoice'] == true)
              _naturalStrength(draft),
            Wrap(
              spacing: 7,
              runSpacing: 5,
              children: [
                if (!captured) ...[
                  actionButton(
                    '${l('命中', 'Attack')} ${signed(integer(action['attackBonus']))}',
                    fresh == null
                        ? null
                        : () => command('wild-shape-roll', {
                            ...payload,
                            ...fresh,
                            if (strength) 'strengthAttack': true,
                            'kind': 'attack',
                          }),
                  ),
                ],
                actionButton(
                  l('未命中／跳过', 'Miss / skip'),
                  ready
                      ? () => command(
                          index == null
                              ? 'wild-shape-single-miss'
                              : 'wild-shape-miss',
                          {
                            'shapeId': shapeId,
                            if (index == null)
                              'id': binding['singleId']
                            else
                              ...binding,
                          },
                        )
                      : null,
                ),
              ],
            ),
            if (nat != 1 && (captured || damage.isNotEmpty))
              _damagePanel(
                action,
                rawProfile,
                captured
                    ? {...payload, 'target': target}
                    : fresh == null
                    ? _previewContext(payload, rawProfile, strength)
                    : {
                        ...payload,
                        ...fresh,
                        if (strength) 'strengthAttack': true,
                      },
                draft,
                controls,
                ready: captured
                    ? ready
                    : fresh != null && jsonMap(action['usage']).isEmpty,
                attackAction: payment['kind'] == 'action',
                strike: strike,
              ),
          ],
        ],
      ),
    );
  }
}
