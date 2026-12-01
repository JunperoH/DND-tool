import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

class SpellCastTargetDraft {
  SpellCastTargetDraft([this.name = '']);

  String name;
  String? _sightSource;
  Json? _confirmed;
  Object? _sceneRevision;
  final _paths = <Object?, String>{};
  bool _obstructed = false;

  void rename(String value) {
    name = value.trim();
    _sightSource = null;
    _clearEvidence();
  }

  void _clearEvidence() {
    _paths.clear();
    _obstructed = false;
    _confirmed = null;
  }

  Json? _evidence(Json scene) {
    final receipt = _confirmed;
    return receipt?['revision'] == scene['revision'] &&
            receipt?['observerId'] == scene['observerId']
        ? receipt
        : null;
  }

  bool validSight(Json scene, {required bool requiresSight}) {
    final invisible = _sightSource != null;
    if (invisible && _sightSource != scene['sightSourceId']) return false;
    if (!requiresSight && !invisible) return true;
    if (scene['canSee'] == false) return false;
    return records(scene['fog']).isEmpty || _evidence(scene) != null;
  }

  Json? surgeSight(Json scene) => _sightSource == null
      ? null
      : {
          'sourceId': _sightSource,
          'lineOfSight': true,
          if (_evidence(scene) case final visual?) 'visual': visual,
        };

  Json? visual(Json scene) => _sightSource == null ? _evidence(scene) : null;

  List<Widget> sightFields(
    Json scene,
    DesktopLanguage language,
    VoidCallback refresh, {
    required bool usesSight,
    String? targetName,
  }) {
    final identity = targetName ?? name;
    if (_sceneRevision != scene['revision'] ||
        (_confirmed != null && _confirmed!['target'] != identity)) {
      _sceneRevision = scene['revision'];
      _clearEvidence();
    }
    final l = language.text;
    final fog = records(scene['fog']);
    final source = scene['sightSourceId'] as String?;
    final invisible = _sightSource != null;
    final inspectFog = fog.isNotEmpty && (usesSight || invisible);
    final confirmed = _evidence(scene) != null;
    final canConfirm =
        identity.isNotEmpty &&
        scene['observerId'] != null &&
        scene['revision'] != null &&
        scene['canSee'] != false &&
        !_obstructed &&
        (!invisible || _sightSource == source) &&
        fog.every((area) => _paths[area['castId']] == 'clear');
    return [
      if (source != null || invisible)
        settlementCheck(
          l(
            '目标隐形，使用浪涌视力并确认可以看见',
            'The target is invisible. Use surge sight and confirm you can see it.',
          ),
          invisible,
          (value) {
            _sightSource = value ? source : null;
            _confirmed = null;
            refresh();
          },
        ),
      if (invisible && _sightSource != source)
        note(
          l(
            '浪涌视力已失效，请重新确认此目标。',
            'Surge sight has expired. Check this target again.',
          ),
          color: danger,
        ),
      if (inspectFog) ...[
        for (final area in fog)
          selector(
            l('云雾视线 · ${area['location']}', 'Fog sight · ${area['location']}'),
            _paths[area['castId']] ?? 'unknown',
            {
              'unknown': l('尚未确认', 'Not confirmed'),
              'clear': l(
                '双方在区域外，视线不穿过云雾',
                'Both outside; sight does not cross fog',
              ),
              'observer-inside': l('我在云雾内', 'I am inside the fog'),
              'target-inside': l('目标在云雾内', 'Target is inside the fog'),
              'crosses': l('视线穿过云雾', 'Sight crosses fog'),
            },
            (value) {
              _paths[area['castId']] = value ?? 'unknown';
              _confirmed = null;
              refresh();
            },
          ),
        settlementCheck(
          l('其他障碍妨碍看见此目标', 'Other obstructions prevent seeing this target'),
          _obstructed,
          (value) {
            _obstructed = value;
            _confirmed = null;
            refresh();
          },
        ),
        actionButton(
          confirmed
              ? l('已确认当前目标视线', 'Target sight confirmed')
              : l('确认当前目标视线', 'Confirm current target sight'),
          !canConfirm || confirmed
              ? null
              : () {
                  _confirmed = {
                    'observerId': scene['observerId'],
                    'revision': scene['revision'],
                    'target': identity,
                    'targetInvisible': invisible,
                    'otherObstruction': _obstructed,
                    if (invisible) 'surgeSightSourceId': _sightSource,
                    'fog': [
                      for (final area in fog)
                        {
                          'castId': area['castId'],
                          'location': area['location'],
                          'relation': _paths[area['castId']],
                        },
                    ],
                  };
                  refresh();
                },
        ),
        note(
          l(
            '逐区确认视线。浪涌视力可以看见隐形生物，云雾仍会遮挡视线。',
            'Confirm every fog area. Surge sight sees invisible creatures, and fog still blocks sight.',
          ),
        ),
      ],
    ];
  }
}
