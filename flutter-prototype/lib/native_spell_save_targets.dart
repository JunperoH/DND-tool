import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

class _SaveTargetDraft {
  String name = '';
}

class NativeSpellRollTargets extends StatefulWidget {
  const NativeSpellRollTargets({
    super.key,
    required this.cast,
    required this.profile,
    required this.busy,
    required this.command,
    required this.language,
    required this.compact,
  });

  final Json cast, profile;
  final bool busy, compact;
  final SettleSpell command;
  final DesktopLanguage language;

  @override
  State<NativeSpellRollTargets> createState() => _NativeSpellRollTargetsState();
}

class _NativeSpellRollTargetsState extends State<NativeSpellRollTargets> {
  final _drafts = [_SaveTargetDraft()];
  bool _eligible = false, _notCharmer = false;
  bool _submitting = false, _failed = false;

  bool get _busy => widget.busy || _submitting;

  void _changeTargets(VoidCallback change) {
    setState(() {
      change();
      _eligible = false;
      _notCharmer = false;
      _failed = false;
    });
  }

  Future<void> _submit(List<String> targets) async {
    if (_busy) return;
    setState(() {
      _submitting = true;
      _failed = false;
    });
    final saved = await widget.command('spell-roll-targets', {
      'targets': targets,
      'eligibleTargets': true,
      'targetNotCharmer': _notCharmer,
    });
    if (!mounted) return;
    setState(() {
      _submitting = false;
      _failed = !saved;
    });
  }

  @override
  Widget build(BuildContext context) {
    final language = widget.language;
    final l = language.text;
    final twin = jsonList(
      widget.cast['twinTargets'],
    ).whereType<String>().toList();
    final self = widget.profile['selfOnly'] == true;
    final readOnly = self || twin.isNotEmpty;
    final charmed = widget.cast['charmed'] == true;
    final targets = self
        ? ['${widget.cast['casterName'] ?? ''}']
        : twin.isNotEmpty
        ? twin
        : _drafts.map((draft) => draft.name.trim()).toList();
    final duplicate =
        targets.map((name) => name.toLowerCase()).toSet().length !=
            targets.length &&
        targets.every((name) => name.isNotEmpty);
    final valid =
        _eligible &&
        (!charmed || _notCharmer) &&
        !duplicate &&
        targets.every((name) => name.isNotEmpty);
    final form = Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Divider(),
        PanelTitle(
          Icons.shield_outlined,
          l('按目标记录豁免与伤害', 'Record saves and damage by target'),
          color: arcane,
        ),
        note(
          l(
            '使用本次施法的 ${abilityName('${widget.profile['ability']}', language)}豁免 DC ${widget.profile['dc']}。',
            'Use this cast’s ${abilityName('${widget.profile['ability']}', language)} saving throw DC of ${widget.profile['dc']}.',
          ),
        ),
        if (readOnly)
          note(
            self
                ? l(
                    '豁免目标 · ${targets.single}',
                    'Saving throw target · ${targets.single}',
                  )
                : l(
                    '原双生目标 · ${twin.join('、')}',
                    'Original Twinned Spell targets · ${twin.join(', ')}',
                  ),
          )
        else ...[
          for (final (index, draft) in _drafts.indexed)
            Padding(
              padding: const EdgeInsets.only(top: 8),
              key: ObjectKey(draft),
              child: Row(
                children: [
                  Expanded(
                    child: settlementInput(
                      l('目标 ${index + 1}', 'Target ${index + 1}'),
                      (value) => _changeTargets(() => draft.name = value),
                      initial: draft.name,
                      enabled: !_busy,
                    ),
                  ),
                  if (_drafts.length > 1)
                    IconButton(
                      tooltip: l(
                        '移除目标 ${index + 1}',
                        'Remove target ${index + 1}',
                      ),
                      icon: const Icon(Icons.close),
                      onPressed: _busy
                          ? null
                          : () => _changeTargets(() => _drafts.remove(draft)),
                    ),
                ],
              ),
            ),
          if (_drafts.length < 40 && widget.cast['spellId'] != 'reality-break')
            actionButton(
              l('再加一个豁免目标', 'Add another saving throw target'),
              _busy
                  ? null
                  : () => _changeTargets(() => _drafts.add(_SaveTargetDraft())),
            ),
        ],
        if (duplicate)
          note(
            l(
              '同一次法术中，目标名称不能重复。',
              'Target names must be unique within this cast.',
            ),
            color: danger,
          ),
        settlementCheck(
          l(
            '所列目标在效果范围内，需要进行本次豁免',
            'The listed targets are in the area and must make this save',
          ),
          _eligible,
          _busy ? null : (value) => setState(() => _eligible = value),
        ),
        if (charmed)
          settlementCheck(
            l(
              '所列目标不违反我的魅惑限制',
              'None of these targets is the source of my Charmed condition',
            ),
            _notCharmer,
            _busy ? null : (value) => setState(() => _notCharmer = value),
          ),
        actionButton(
          l('记录目标豁免', 'Record saving throw targets'),
          !valid || _busy ? null : () => _submit(targets),
          primary: true,
        ),
        if (_failed)
          note(
            l('目标未保存，请检查后重试。', 'Targets were not saved; check and retry.'),
            color: danger,
          ),
      ],
    );
    return widget.compact
        ? ExpansionTile(
            tilePadding: EdgeInsets.zero,
            expandedCrossAxisAlignment: CrossAxisAlignment.start,
            maintainState: true,
            title: Text(l('记录目标豁免', 'Record saving throw targets')),
            children: [form],
          )
        : form;
  }
}

class NativeAdditionalSpellSaveTarget extends StatefulWidget {
  const NativeAdditionalSpellSaveTarget({
    super.key,
    required this.existing,
    required this.busy,
    required this.command,
    required this.language,
  });

  final Iterable<String> existing;
  final bool busy;
  final SettleSpell command;
  final DesktopLanguage language;

  @override
  State<NativeAdditionalSpellSaveTarget> createState() =>
      _NativeAdditionalSpellSaveTargetState();
}

class _NativeAdditionalSpellSaveTargetState
    extends State<NativeAdditionalSpellSaveTarget> {
  String _name = '';
  Key _fieldKey = UniqueKey();
  bool _eligible = false, _submitting = false, _failed = false;

  bool get _busy => widget.busy || _submitting;

  Future<void> _submit() async {
    if (_busy) return;
    setState(() {
      _submitting = true;
      _failed = false;
    });
    final saved = await widget.command('spell-save-add-target', {
      'name': _name,
      'eligibleTarget': true,
    });
    if (!mounted) return;
    setState(() {
      _submitting = false;
      _failed = !saved;
      if (saved) {
        _name = '';
        _eligible = false;
        _fieldKey = UniqueKey();
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    final l = widget.language.text;
    final duplicate =
        _name.isNotEmpty &&
        widget.existing.any(
          (name) => name.trim().toLowerCase() == _name.toLowerCase(),
        );
    return ExpansionTile(
      tilePadding: EdgeInsets.zero,
      childrenPadding: const EdgeInsets.only(bottom: 8),
      expandedCrossAxisAlignment: CrossAxisAlignment.start,
      maintainState: true,
      title: Text(l('添加其他受影响目标', 'Add another affected target')),
      children: [
        settlementInput(
          l('新目标姓名', 'New target name'),
          (value) => setState(() {
            _name = value.trim();
            _eligible = false;
            _failed = false;
          }),
          key: _fieldKey,
          enabled: !_busy,
        ),
        if (duplicate)
          note(
            l(
              '这个目标已在本次法术中。',
              'This creature is already a target of this spell.',
            ),
            color: danger,
          ),
        settlementCheck(
          l('目标符合本次法术条件，不追加超魔', 'Target is eligible; no additional Metamagic'),
          _eligible,
          _busy ? null : (value) => setState(() => _eligible = value),
        ),
        actionButton(
          l('添加目标记录', 'Add target record'),
          _busy || _name.isEmpty || !_eligible || duplicate ? null : _submit,
        ),
        if (_failed)
          note(
            l('目标未保存，请检查后重试。', 'Target was not saved; check and retry.'),
            color: danger,
          ),
      ],
    );
  }
}
