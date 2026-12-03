import 'dart:convert';
import 'dart:io';

import 'character.dart';
import 'native_ui.dart';
import 'rules_client.dart';

Future<void> smokeNativeRules(String output, {String? dataDirectory}) async {
  final engine = await RulesClient.start(dataDirectory: dataDirectory);
  try {
    final initial = jsonMap(await engine.call('/desktop/wizard'));
    final draft = jsonMap(initial['draft'])
      ..addAll({
        'characterName': 'Flutter 原生流程验证',
        'raceId': 'human',
        'backgroundId': 'sage',
        'abilityMode': 'manual',
        'baseAbilityScores': {
          'str': 8,
          'dex': 14,
          'con': 14,
          'int': 11,
          'wis': 10,
          'cha': 15,
        },
        'classes': [
          {
            'classId': 'warlock',
            'subclassId': 'fiend',
            'level': 1,
            'hitDieRolls': [],
          },
        ],
        'selectedSpells': [
          'eldritch-blast',
          'chill-touch',
          'arms-of-hadar',
          'witch-bolt',
        ],
      });
    final payload = await engine.call(
      '/desktop/wizard/payload',
      method: 'POST',
      body: {'draft': draft},
    );
    var character = jsonMap(
      await engine.call('/characters', method: 'POST', body: payload),
    );
    final id = character['id'];
    if (character['name'] != 'Flutter 原生流程验证')
      throw StateError('Wizard create failed');
    final editing = jsonMap(await engine.call('/desktop/wizard/$id'));
    final edit = jsonMap(editing['draft'])
      ..['characterName'] = 'Flutter V4 原生角色';
    records(edit['classes']).first['level'] = 2;
    edit['selectedSpells'] = [...jsonList(edit['selectedSpells']), 'hex'];
    final changed = await engine.call(
      '/desktop/wizard/payload',
      method: 'POST',
      body: {'draft': edit, 'id': id},
    );
    character = jsonMap(
      await engine.call(
        '/characters/$id',
        method: 'PUT',
        body: changed,
        buildRevision: editing['buildRevision'] as int,
      ),
    );
    if (character['level'] != 2) throw StateError('Wizard level-up failed');

    final combat = jsonMap(await engine.call('/desktop/combat/$id'));
    if (!records(combat['spells']).any((row) => row['spellId'] == 'witch-bolt'))
      throw StateError('Spell outside prototype missing');
    character = await engine.command(character, 'cast-spell', {
      'spellId': 'arms-of-hadar',
      'castingClass': 'warlock',
      'pool': 'pact',
      'slotLevel': 1,
      'targets': {
        'targets': [
          {'name': '训练目标', 'metamagic': false},
        ],
        'eligibleTargets': true,
      },
    });
    final state = jsonMap(await engine.call('/desktop/combat/$id'));
    final cast = records(state['casts']).last;
    final castId = cast['id'];
    character = await engine.command(character, 'spell-target-save', {
      'castId': castId,
      'index': 0,
      'number': 1,
      'saveAbility': 'str',
      'result': 'failed',
    });
    final current = records(
      jsonMap(await engine.call('/desktop/combat/$id'))['casts'],
    ).last;
    final stages = records(current['stages']);
    final rolls = jsonMap(current['rolls']);
    final command = stages.isEmpty ? 'spell-roll-damage' : 'spell-stage-damage';
    if (rolls.isEmpty) throw StateError('No shared spell damage session');
    character = await engine.command(character, command, {
      'castId': castId,
      'index': 0,
      if (stages.isNotEmpty) ...{
        'stageId': stages.first['id'],
        'target': '训练目标',
        'damageTriggered': true,
      },
    });
    if (character['pact_slots_used'] != 1) throw StateError('Slot not spent');
    character = await engine.command(character, 'cast-spell', {
      'spellId': 'witch-bolt',
      'castingClass': 'warlock',
      'pool': 'pact',
      'slotLevel': 1,
    });
    final witch = records(
      jsonMap(await engine.call('/desktop/combat/$id'))['casts'],
    ).firstWhere((cast) => cast['spellId'] == 'witch-bolt');
    final witchId = witch['id'];
    final witchStages = records(witch['stages']);
    if (!witchStages.any((stage) => stage['id'] == 'hit') ||
        !witchStages.any((stage) => stage['id'] == 'sustain')) {
      throw StateError(
        'Spell outside the prototype did not expose both damage triggers',
      );
    }
    character = await engine.command(character, 'spell-stage-damage', {
      'castId': witchId,
      'index': 0,
      'stageId': 'hit',
      'damageTriggered': true,
      'target': '训练目标',
    });
    character = await engine.command(character, 'spell-manual-next', {
      'castId': witchId,
      'expectedCount': 1,
    });
    character = await engine.command(character, 'spell-stage-damage', {
      'castId': witchId,
      'index': 1,
      'stageId': 'sustain',
      'damageTriggered': true,
      'target': '训练目标',
    });
    if (character['pact_slots_used'] != 2)
      throw StateError('Repeated damage should not spend another slot');
    character = await engine.action(character, {
      'type': 'returnSpellSlot',
      'pool': 'pact',
    });
    final spellbookView = jsonMap(await engine.call('/desktop/combat/$id'));
    final pact = records(
      spellbookView['resources'],
    ).firstWhere((slot) => slot['pact'] == true);
    if (pact['remaining'] != 1 ||
        records(jsonMap(spellbookView['spellbook'])['stats']).isEmpty) {
      throw StateError('Spellbook did not refresh the pact pool or statistics');
    }
    character = await engine.action(character, {
      'type': 'addInventory',
      'customName': '便携版验收物品',
      'customWeight': 1.25,
      'quantity': 2,
      'itemDetails': {
        'magical': true,
        'charges': {'max': 3, 'current': 2, 'recharge': '黎明'},
      },
    });
    final inventory = jsonMap(await engine.call('/desktop/inventory/$id'));
    if (inventory['revision'] != character['revision'] ||
        (inventory['totalWeight'] as num) < 2.5) {
      throw StateError('Inventory did not derive custom item weight');
    }
    final features = records(await engine.call('/desktop/features/$id'));
    if (!features.any((row) => row['group'] == 'class')) {
      throw StateError('Character features did not contain class sources');
    }
    final directory = records(
      await engine.call('/rules/reference?directory=1'),
    );
    if (!directory.any(
          (row) =>
              row['kind'] == 'equipment' &&
              records(row['directory']).length == 2,
        ) ||
        !directory.any(
          (row) =>
              row['kind'] == 'feature' && records(row['directory']).length == 2,
        )) {
      throw StateError('Reference documents did not contain directories');
    }
    final document = await engine.call('/characters/$id/export');
    await File(output).writeAsString(
      const JsonEncoder.withIndent('  ').convert(document),
      flush: true,
    );
  } finally {
    await engine.close();
  }
}
