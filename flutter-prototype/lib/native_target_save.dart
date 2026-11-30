import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

class NativeTargetSave extends StatefulWidget {
  const NativeTargetSave({
    super.key,
    required this.target,
    required this.profile,
    required this.number,
    required this.compact,
    required this.symbol,
    required this.surgeDisadvantage,
    required this.busy,
    required this.language,
    required this.onResolve,
  });

  final Json target, profile;
  final int number;
  final bool compact, symbol, surgeDisadvantage, busy;
  final DesktopLanguage language;
  final Future<bool> Function(Json) onResolve;

  @override
  State<NativeTargetSave> createState() => _NativeTargetSaveState();
}

class _NativeTargetSaveState extends State<NativeTargetSave> {
  String? _ability, _triggerId, _symbolEvent;
  String _result = 'roll', _bonus = '0';
  bool _advantage = false, _disadvantage = false;
  bool _modeConfirmed = false, _triggerConfirmed = false;
  bool _expanded = false, _sending = false, _failed = false;

  bool get _busy => widget.busy || _sending;
  bool get _repeat => widget.number > 1;
  bool get _hound => jsonList(widget.target['houndIds']).isNotEmpty;
  bool get _majesty => widget.target['majestyDisadvantage'] == true;
  List<Json> get _triggers => records(widget.target['triggers']);

  bool get _hasSymbol =>
      widget.symbol || jsonList(widget.target['symbolEvents']).isNotEmpty;
  Map<String, String> get _symbolEvents => {
    for (final value in jsonList(widget.target['symbolEvents']))
      if (jsonList(value) case [final String id, final Object labels])
        id: pairedRuleText(labels, widget.language) ?? id,
  };
  Json? get _trigger => _hasSymbol
      ? _triggers.firstOrNull
      : _triggers.where((row) => row['id'] == _triggerId).firstOrNull;

  Map<String, String> get _abilities {
    final choices = jsonList(widget.profile['abilities']).whereType<String>();
    final defaultAbility = widget.profile['ability'];
    return {
      for (final id in choices) id: abilityName(id, widget.language),
      if (choices.isEmpty && defaultAbility is String)
        defaultAbility: abilityName(defaultAbility, widget.language),
    };
  }

  Json _requiredMode(
    NativeTargetSave source,
    bool advantage,
    bool disadvantage,
  ) {
    final modes = jsonMap(source.target['saveModes']);
    final normal = jsonMap(modes['normal']);
    if (advantage && disadvantage)
      return {'mode': 'normal', 'metamagic': normal['metamagic']};
    final projection = jsonMap(
      modes[advantage
          ? 'advantage'
          : disadvantage
          ? 'disadvantage'
          : 'normal'],
    );
    if (projection['mode'] != null) return projection;
    final otherDisadvantage =
        source.surgeDisadvantage ||
        jsonList(source.target['houndIds']).isNotEmpty ||
        source.target['majestyDisadvantage'] == true ||
        normal['mode'] == 'disadvantage';
    final dis = disadvantage || otherDisadvantage;
    return {
      'mode': advantage == dis
          ? 'normal'
          : advantage
          ? 'advantage'
          : 'disadvantage',
      'metamagic': normal['metamagic'],
    };
  }

  bool get _quick {
    if (!widget.compact ||
        _repeat ||
        _triggers.isNotEmpty ||
        _hasSymbol ||
        _abilities.length != 1)
      return false;
    final normal = _requiredMode(widget, false, false);
    return normal['mode'] == 'normal' && normal['metamagic'] == null;
  }

  @override
  void didUpdateWidget(covariant NativeTargetSave oldWidget) {
    super.didUpdateWidget(oldWidget);
    final oldMode = _requiredMode(oldWidget, _advantage, _disadvantage);
    final newMode = _requiredMode(widget, _advantage, _disadvantage);
    if (oldMode['mode'] != newMode['mode'] ||
        oldMode['metamagic'] != newMode['metamagic'])
      _modeConfirmed = false;
    if (_triggerId != null && _trigger == null) {
      _triggerId = null;
      _triggerConfirmed = false;
    }
    if (_symbolEvent != null && !_symbolEvents.containsKey(_symbolEvent)) {
      _symbolEvent = null;
      _triggerConfirmed = false;
    }
  }

  Future<void> _submit(Json fields) async {
    if (_busy) return;
    setState(() {
      _sending = true;
      _failed = false;
    });
    var saved = false;
    try {
      saved = await widget.onResolve({'number': widget.number, ...fields});
    } finally {
      if (mounted) {
        setState(() {
          _sending = false;
          _failed = !saved;
          if (saved) {
            _expanded = false;
            _triggerConfirmed = false;
            _modeConfirmed = false;
          }
        });
      }
    }
  }

  Json? _choice(String? ability, Json required) {
    if (ability == null || ability.isEmpty) return null;
    if (_hasSymbol && !_symbolEvents.containsKey(_symbolEvent)) return null;
    if (_triggers.isNotEmpty && _trigger == null) return null;
    if ((_hasSymbol || _triggers.isNotEmpty || _repeat) && !_triggerConfirmed)
      return null;
    final careful = required['metamagic'] == 'careful' && _result != 'immune';
    if (careful && _result == 'failed') return null;
    final roll = _result == 'roll' && !careful;
    final modifier = int.tryParse(_bonus.trim());
    if (roll && (modifier == null || modifier.abs() > 100)) return null;
    final reported = !roll && !careful && _result != 'immune';
    if (reported && required['mode'] != 'normal' && !_modeConfirmed)
      return null;
    return {
      'saveAbility': ability,
      if (_trigger case final Json trigger) 'trigger': trigger['id'],
      if (_hasSymbol || _trigger != null) 'triggerConfirmed': true,
      if (_hasSymbol) 'symbolEvent': _symbolEvent,
      'result': careful ? 'passed' : _result,
      if (roll) ...{
        'bonus': modifier,
        'advantage': _advantage,
        'disadvantage': _disadvantage,
      },
      if (reported) ...{
        'resolvedWithRequiredMode': _modeConfirmed,
        if (_advantage) 'advantage': true,
        if (_disadvantage) 'disadvantage': true,
      },
    };
  }

  @override
  Widget build(BuildContext context) {
    final l = widget.language.text;
    final quick = _quick;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      spacing: 7,
      children: [
        if (quick)
          Wrap(
            spacing: 7,
            runSpacing: 5,
            children: [
              for (final (verdict, label) in [
                ('passed', l('判成功', 'Mark passed')),
                ('failed', l('判失败', 'Mark failed')),
              ])
                actionButton(
                  label,
                  _busy
                      ? null
                      : () => _submit({
                          'saveAbility': _abilities.keys.single,
                          'result': verdict,
                        }),
                ),
            ],
          ),
        if (_repeat || quick)
          actionButton(
            _expanded
                ? l('收起豁免选项', 'Hide save options')
                : _repeat
                ? l('再次结算目标豁免', 'Resolve another save')
                : l('掷骰或更多选项', 'Roll or more options'),
            _busy ? null : () => setState(() => _expanded = !_expanded),
          ),
        if (!(_repeat || quick) || _expanded) _form(),
        if (_failed)
          note(
            l(
              '豁免未保存，请核对触发条件、投掷方式和当前记录。',
              'Could not save the result. Check the trigger, roll mode and current record.',
            ),
            color: danger,
          ),
      ],
    );
  }

  Widget _form() {
    final l = widget.language.text;
    final abilities = _abilities;
    final choiceAbility = abilities.containsKey(_ability)
        ? _ability
        : abilities.containsKey(widget.profile['ability'])
        ? widget.profile['ability'] as String
        : abilities.keys.firstOrNull;
    final ability = _trigger?['ability'] as String? ?? choiceAbility;
    final required = _requiredMode(widget, _advantage, _disadvantage);
    final careful = required['metamagic'] == 'careful';
    final auto = careful && _result != 'immune';
    final reported = !auto && _result != 'roll' && _result != 'immune';
    final options = {
      'roll': l('应用内投掷', 'Roll in app'),
      'passed': l('桌上已判定成功', 'Passed at the table'),
      'failed': l('桌上已判定失败', 'Failed at the table'),
      'immune': l('目标免疫', 'Target is immune'),
    };
    final fields = _choice(ability, required);
    return V4Panel(
      padding: const EdgeInsets.all(9),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        spacing: 6,
        children: [
          if (ability != null)
            note(
              '${abilityName(ability, widget.language)} DC ${widget.profile['dc']}',
              color: arcane,
            ),
          ..._triggerFields(abilities, choiceAbility),
          selector<String>(
            l('结算方式', 'Resolution method'),
            _result,
            options,
            _busy
                ? null
                : (value) => setState(() {
                    _result = value ?? 'roll';
                    _modeConfirmed = false;
                  }),
            disabled: careful ? const {'failed'} : const {},
          ),
          if (auto)
            note(
              l(
                '谨慎法术 · 本次豁免自动成功。',
                'Careful Spell · The target automatically succeeds on this save.',
              ),
              color: arcane,
            ),
          if (!auto && _result != 'immune') ...[
            Wrap(
              spacing: 8,
              runSpacing: 4,
              children: [
                FilterChip(
                  label: Text(l('目标另有优势', 'Target has advantage')),
                  selected: _advantage,
                  onSelected: _busy
                      ? null
                      : (value) => setState(() {
                          _advantage = value;
                          _modeConfirmed = false;
                        }),
                ),
                FilterChip(
                  label: Text(l('目标另有劣势', 'Target has other disadvantage')),
                  selected: _disadvantage,
                  onSelected: _busy
                      ? null
                      : (value) => setState(() {
                          _disadvantage = value;
                          _modeConfirmed = false;
                        }),
                ),
              ],
            ),
            if (required['metamagic'] == 'heightened')
              note(
                l(
                  '升阶法术 · 首次豁免具有劣势。',
                  'Heightened Spell · The first save has disadvantage.',
                ),
                color: arcane,
              ),
            if (widget.surgeDisadvantage)
              note(
                l(
                  '狂野浪涌使本次豁免具有劣势。',
                  'Wild Magic Surge imposes disadvantage on this save.',
                ),
                color: arcane,
              ),
            if (_majesty && !_hound)
              note(
                required['mode'] == 'normal'
                    ? l(
                        '优势和绝对统御的劣势抵消，掷 1d20。',
                        'Advantage cancels Unbreakable Majesty’s disadvantage. Roll 1d20.',
                      )
                    : l(
                        '绝对统御的劣势生效，掷 2d20 取低值。',
                        'Unbreakable Majesty imposes disadvantage. Roll 2d20 and keep the lower result.',
                      ),
                color: arcane,
              )
            else
              note(switch (required['mode']) {
                'advantage' => l(
                  '本次掷 2d20，取高值。',
                  'Roll 2d20 and keep the higher result.',
                ),
                'disadvantage' => l(
                  '本次掷 2d20，取低值。',
                  'Roll 2d20 and keep the lower result.',
                ),
                _ => l('本次掷 1d20。', 'Roll 1d20.'),
              }, color: arcane),
            if (_result == 'roll')
              settlementInput(
                l('目标豁免调整', 'Target’s saving throw modifier'),
                (value) => setState(() => _bonus = value),
                initial: _bonus,
                enabled: !_busy,
                numeric: true,
                signed: true,
                limit: 4,
              ),
            if (reported && required['mode'] != 'normal')
              settlementCheck(
                l(
                  '桌上已按本次豁免要求处理优势或劣势',
                  'The tabletop save used the required advantage or disadvantage',
                ),
                _modeConfirmed,
                _busy
                    ? null
                    : (value) => setState(() => _modeConfirmed = value),
              ),
          ],
          actionButton(
            l('结算目标豁免', 'Resolve target save'),
            _busy || fields == null ? null : () => _submit(fields),
            primary: true,
          ),
        ],
      ),
    );
  }

  List<Widget> _triggerFields(Map<String, String> abilities, String? ability) {
    final l = widget.language.text;
    final phases = _triggers;
    final symbol = _hasSymbol;
    final showConfirmation = symbol ? _symbolEvent != null : _trigger != null;
    return [
      if (symbol)
        selector<String>(
          l('触发目标豁免的事件', 'Event triggering the target’s save'),
          _symbolEvent,
          _symbolEvents,
          _busy
              ? null
              : (value) => setState(() {
                  _symbolEvent = value;
                  _triggerConfirmed = false;
                  _modeConfirmed = false;
                }),
        )
      else if (phases.isNotEmpty)
        selector<String>(
          l('豁免触发条件', 'Saving throw trigger'),
          _triggerId,
          {
            for (final phase in phases)
              '${phase['id']}':
                  '${pairedRuleText(phase['label'], widget.language)} · ${abilityName('${phase['ability']}', widget.language)}',
          },
          _busy
              ? null
              : (value) => setState(() {
                  _triggerId = value;
                  _triggerConfirmed = false;
                  _modeConfirmed = false;
                }),
        )
      else
        selector<String>(
          l('豁免属性', 'Saving throw ability'),
          ability,
          abilities,
          _busy || abilities.length == 1
              ? null
              : (value) => setState(() {
                  _ability = value;
                  _triggerConfirmed = false;
                  _modeConfirmed = false;
                }),
        ),
      if (showConfirmation)
        settlementCheck(
          l('确认该触发已发生', 'The trigger has occurred'),
          _triggerConfirmed,
          _busy ? null : (value) => setState(() => _triggerConfirmed = value),
        ),
      if (!symbol && phases.isEmpty && _repeat) ...[
        if ((widget.language.isEnglish
                ? widget.profile['rulesEn'] ?? widget.profile['rules']
                : widget.profile['rules'])
            case final String rules when rules.isNotEmpty)
          ExpansionTile(
            tilePadding: EdgeInsets.zero,
            title: Text(
              l('查看本法术的豁免触发规则', 'View this spell’s saving throw triggers'),
            ),
            children: [note(rules)],
          ),
        settlementCheck(
          l(
            '目标已满足本法术再次豁免的触发条件',
            'The target meets the conditions for another save',
          ),
          _triggerConfirmed,
          _busy ? null : (value) => setState(() => _triggerConfirmed = value),
        ),
      ],
    ];
  }
}
