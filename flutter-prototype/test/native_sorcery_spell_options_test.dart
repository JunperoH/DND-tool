import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../lib/character.dart';
import '../lib/desktop_language.dart';
import '../lib/native_cast_settlement.dart';
import '../lib/native_sorcery_spell_effects.dart';
import '../lib/native_spell_cast.dart';
import 'native_cleric_bard_test.dart' show Commands, enter, press, showPanel;
import 'native_sorcerer_learning_test.dart' show pick;

void main() {
  const confirmCast = '确认施放';
  const canMove = '路径可通行，已按顺序确认法术目标与终点';

  Future<void> surface(WidgetTester tester) async {
    await tester.binding.setSurfaceSize(const Size(1100, 940));
    addTearDown(() => tester.binding.setSurfaceSize(null));
  }

  Future<void> openCast(
    WidgetTester tester,
    Json entry,
    Json casting,
    Json base,
    ValueChanged<Json?> choose, {
    Json? slot,
  }) async {
    await surface(tester);
    await showPanel(
      tester,
      Builder(
        builder: (context) => TextButton(
          onPressed: () async => choose(
            await castSpellOptions(context, entry, casting, base, slot, '术士'),
          ),
          child: const Text('打开施法'),
        ),
      ),
    );
    await press(tester, '打开施法');
  }

  testWidgets(
    'Glyph inscription reserves a separate slot for the stored spell',
    (tester) async {
      const glyphSlot = {
        'id': 'regular:4',
        'level': 4,
        'remaining': 1,
        'total': 1,
        'label': '普通',
      };
      const spellSlot = {
        'id': 'regular:3',
        'level': 3,
        'remaining': 2,
        'total': 2,
        'label': '普通',
      };
      const entry = {
        'spellId': 'glyph-of-warding',
        'name': '守卫刻文',
        'glyphOptions': [
          {
            'spellId': 'fireball',
            'name': '火球术',
            'level': 3,
            'sources': ['wizard'],
            'targeting': ['area'],
            'slots': [glyphSlot, spellSlot],
          },
        ],
      };
      const base = {
        'spellId': 'glyph-of-warding',
        'pool': 'regular',
        'slotLevel': 4,
      };
      expect(needsCastOptions(entry, base, {}), isTrue);
      Json? result;
      await openCast(
        tester,
        entry,
        {},
        base,
        (value) => result = value,
        slot: glyphSlot,
      );
      await pick<String>(tester, '刻纹效果', '储存法术');
      await enter(tester, '刻画位置', '档案室墙壁');
      await enter(tester, '触发条件与例外', '触碰标记砖块');
      await pick<String>(tester, '储存的已备法术', '火球术 · 3环');
      final submit = find.widgetWithText(FilledButton, confirmCast);
      expect(tester.widget<FilledButton>(submit).onPressed, isNull);
      await press(tester, '确认这个法术符合所选目标方式，并准备好施法材料');
      await press(tester, confirmCast);
      expect(result, {
        ...base,
        'glyph': {
          'kind': 'stored',
          'medium': 'surface',
          'location': '档案室墙壁',
          'trigger': '触碰标记砖块',
          'spell': {
            'spellId': 'fireball',
            'castingClass': 'wizard',
            'slotLevel': 3,
            'pool': 'regular',
            'targeting': 'area',
            'eligibleTargeting': true,
          },
        },
      });
    },
  );

  testWidgets(
    'Symbol records the inscription and defers targets until activation',
    (tester) async {
      const entry = {
        'spellId': 'symbol',
        'name': '徽记术',
        'save': {
          'abilities': ['con', 'wis', 'int', 'cha'],
        },
        'symbolEffects': {
          'death': {
            'ability': 'con',
            'label': ['死亡徽记', 'Symbol of death'],
          },
          'fear': {
            'ability': 'wis',
            'label': ['恐惧徽记', 'Symbol of fear'],
          },
        },
      };
      const base = {'spellId': 'symbol', 'pool': 'regular', 'slotLevel': 7};
      expect(needsCastOptions(entry, base, {}), isTrue);
      Json? result;
      await openCast(tester, entry, {}, base, (value) => result = value);
      final submit = find.widgetWithText(FilledButton, confirmCast);
      expect(tester.widget<FilledButton>(submit).onPressed, isNull);
      await pick<String>(tester, '徽记效果', '恐惧徽记 · 感知豁免');
      await pick<String>(tester, '刻画介质', '可闭合物件');
      await enter(tester, '刻画位置', '大厅宝箱');
      expect(tester.widget<FilledButton>(submit).onPressed, isNull);
      await enter(tester, '触发条件与例外', '未说出口令便打开宝箱');
      await press(tester, confirmCast);
      expect(result, {
        ...base,
        'symbol': {
          'effect': 'fear',
          'medium': 'object',
          'location': '大厅宝箱',
          'trigger': '未说出口令便打开宝箱',
        },
      });
    },
  );

  testWidgets('English glyph reserves the stored spell slot', (tester) async {
    await surface(tester);
    const slot = {
      'id': 'regular:3',
      'level': 3,
      'remaining': 2,
      'total': 2,
      'labelEn': 'Regular',
    };
    const entry = {
      'spellId': 'glyph-of-warding',
      'name': '守卫刻文',
      'nameEn': 'Glyph of Warding',
      'glyphOptions': [
        {
          'spellId': 'fireball',
          'name': '火球术',
          'nameEn': 'Fireball',
          'level': 3,
          'sources': ['wizard'],
          'targeting': ['area'],
          'slots': [slot],
        },
      ],
    };
    const base = {
      'spellId': 'glyph-of-warding',
      'pool': 'regular',
      'slotLevel': 3,
    };
    Json? result;
    await tester.pumpWidget(
      MaterialApp(
        locale: const Locale('en'),
        localizationsDelegates: const [DesktopLanguage.delegate],
        home: Scaffold(
          body: Builder(
            builder: (context) => TextButton(
              onPressed: () async => result = await castSpellOptions(
                context,
                entry,
                {},
                base,
                slot,
                'Wizard',
              ),
              child: const Text('Open spell'),
            ),
          ),
        ),
      ),
    );
    await press(tester, 'Open spell');
    expect(find.text('Glyph of Warding'), findsOneWidget);
    await pick<String>(tester, 'Glyph effect', 'Spell Glyph');
    await enter(tester, 'Inscription location', 'Archive wall');
    await enter(
      tester,
      'Trigger conditions and exceptions',
      'Touch the marked brick',
    );
    await pick<String>(tester, 'Prepared spell to store', 'Fireball · Level 3');
    expect(find.text('Regular · Level 3 · 1/2'), findsOneWidget);
    await press(
      tester,
      'The spell meets the selected targeting requirements and its components are ready',
    );
    await press(tester, 'Confirm cast');
    expect(jsonMap(result?['glyph'])['spell'], {
      'spellId': 'fireball',
      'castingClass': 'wizard',
      'slotLevel': 3,
      'pool': 'regular',
      'targeting': 'area',
      'eligibleTargeting': true,
    });
  });

  testWidgets(
    'Tempestuous Magic confirms the pre-cast route and enforces ten feet',
    (tester) async {
      const entry = {
        'spellId': 'magic-missile',
        'name': '魔法飞弹',
        'tempestuous': {'issue': null},
      };
      const base = {
        'spellId': 'magic-missile',
        'pool': 'regular',
        'slotLevel': 1,
      };
      expect(needsCastOptions(entry, base, {}), isTrue);
      Json? result;
      await openCast(tester, entry, {}, base, (value) => result = value);
      await press(tester, '本次施法使用暴风魔法飞行');
      await pick<String>(tester, '飞行时机', '紧接施法前');
      await enter(tester, '暴风魔法飞行距离（尺）', '11');
      await enter(tester, '飞行起点与终点', '甲板到平台');
      await press(tester, canMove);
      final submit = find.widgetWithText(FilledButton, confirmCast);
      expect(tester.widget<FilledButton>(submit).onPressed, isNull);
      await enter(tester, '暴风魔法飞行距离（尺）', '8.5');
      expect(tester.widget<FilledButton>(submit).onPressed, isNull);
      await press(tester, canMove);
      await press(tester, confirmCast);
      expect(result, {
        ...base,
        'tempestuous': {
          'timing': 'before',
          'feet': 8.5,
          'route': '甲板到平台',
          'movementAvailable': true,
        },
      });
    },
  );

  testWidgets(
    'Heart of the Storm uses Transmuted Spell and individual creature defenses',
    (tester) async {
      const entry = {
        'spellId': 'fireball',
        'name': '火球术',
        'heartStormBase': 3,
        'transmutableDamageTypes': ['fire'],
      };
      const base = {
        'spellId': 'fireball',
        'pool': 'regular',
        'slotLevel': 3,
        'metamagic': 'transmuted',
      };
      Json? result;
      await openCast(
        tester,
        entry,
        {
          'sorceryPoints': 4,
          'transmutableTypes': ['fire', 'lightning', 'cold'],
        },
        base,
        (value) => result = value,
      );
      expect(find.text('本次施法触发风暴之心'), findsNothing);
      await pick<String>(tester, '原始元素类型', '火焰');
      await pick<String>(tester, '转换为', '闪电');
      await press(tester, '本次施法触发风暴之心');
      await pick<String>(tester, '风暴爆发伤害类型', '雷鸣');
      await enter(tester, '风暴之心目标 1', '守卫');
      await press(tester, '抗性');
      await press(tester, '添加风暴之心目标');
      await enter(tester, '风暴之心目标 2', '守卫');
      const visible = '施法开始时，这些生物都在 10 尺内且可见';
      await press(tester, visible);
      final submit = find.widgetWithText(FilledButton, confirmCast);
      expect(tester.widget<FilledButton>(submit).onPressed, isNull);
      await enter(tester, '风暴之心目标 2', '斥候');
      await press(tester, visible);
      await press(tester, confirmCast);
      expect(result, {
        ...base,
        'damageConversion': {'from': 'fire', 'to': 'lightning'},
        'heartStorm': {
          'triggerType': 'lightning',
          'damageType': 'thunder',
          'visibleWithin10': true,
          'targets': [
            {'name': '守卫', 'resistant': true},
            {'name': '斥候'},
          ],
        },
      });
    },
  );

  testWidgets(
    'a paid cast offers one immediate flight and shows per-target eruption receipts',
    (tester) async {
      await surface(tester);
      final commands = Commands();
      const cast = {
        'id': 'paid',
        'name': '雷鸣波',
        'canTempestuousAfterCast': true,
        'heartStorm': {
          'triggerType': 'thunder',
          'damageType': 'lightning',
          'baseDamage': 3,
          'targets': [
            {'name': '守卫', 'damage': 1},
            {'name': '元素', 'damage': 0},
          ],
        },
      };
      Future<void> show(Json state) => showPanel(
        tester,
        NativeCastSettlement(cast: state, command: commands.run, busy: false),
      );
      await show(cast);
      expect(find.text('守卫 · 1 点'), findsOneWidget);
      expect(find.text('元素 · 0 点'), findsOneWidget);
      await press(tester, '现在使用 · 施法后飞行');
      await enter(tester, '飞行起点与终点', '台阶到地面');
      await press(tester, canMove);
      final submit = find.widgetWithText(FilledButton, '确认飞行');
      expect(tester.widget<FilledButton>(submit).onPressed, isNull);
      await press(tester, '施法后尚未进行其他行动或移动');
      await press(tester, '确认飞行');
      commands.check('tempestuous-after-cast', {
        'castId': 'paid',
        'feet': 10.0,
        'route': '台阶到地面',
        'movementAvailable': true,
        'immediatelyAfterCasting': true,
      });
      await show({
        ...cast,
        'canTempestuousAfterCast': false,
        'tempestuous': {'timing': 'after', 'feet': 10, 'route': '台阶到地面'},
      });
      expect(find.text('现在使用 · 施法后飞行'), findsNothing);
      expect(find.textContaining('飞行 10 尺 · 台阶到地面'), findsOneWidget);
    },
  );

  testWidgets(
    'Eyes of the Dark keeps its sight and timer separate from spell-slot Darkness',
    (tester) async {
      await surface(tester);
      final commands = Commands();
      Future<void> show(Json state) => showPanel(
        tester,
        NativeEyesOfTheDark(view: state, command: commands.run, busy: false),
      );
      await show(const {'enabled': true});
      expect(find.text('推进黑暗术计时'), findsNothing);
      await show(const {
        'enabled': true,
        'active': {'remainingSeconds': 1200},
        'last': {'level': 2, 'points': 3},
      });
      expect(find.textContaining('剩余 1200 游戏秒'), findsOneWidget);
      expect(find.textContaining('共消耗 3 术法点'), findsOneWidget);
      await press(tester, '推进黑暗术计时');
      await press(tester, '游戏中已经过这段时间');
      await press(tester, '推进游戏时间');
      commands.check('shadow-darkness-time', {
        'seconds': 60,
        'elapsedInGame': true,
      });
    },
  );

  testWidgets(
    'Psionic Sorcery requires available material stacks and a fresh consumption confirmation',
    (tester) async {
      const entry = {
        'spellId': 'legend-lore',
        'name': '通晓传奇',
        'psionicMaterial': 'incense',
      };
      const base = {
        'spellId': 'legend-lore',
        'psionicSorcery': true,
        'castingClass': 'sorcerer',
        'slotLevel': 5,
      };
      expect(needsCastOptions(entry, base, {}), isTrue);
      Json? result;
      await openCast(
        tester,
        entry,
        const {
          'sorceryPoints': 9,
          'baseSorceryPoints': 8,
          'inventory': [
            {
              'itemKey': 'carried-incense',
              'name': '熏香',
              'quantity': 2,
              'retained': true,
            },
            {
              'itemKey': 'merged-incense',
              'name': '不可用材料',
              'quantity': 7,
              'retained': false,
            },
          ],
        },
        base,
        (value) => result = value,
      );
      expect(find.textContaining('不可用材料'), findsNothing);
      const acknowledge = '所选数量满足消耗材料与价值要求，确认立即消耗';
      await enter(tester, '熏香（库存 2）', '3');
      await press(tester, acknowledge);
      final submit = find.widgetWithText(FilledButton, confirmCast);
      expect(tester.widget<FilledButton>(submit).onPressed, isNull);
      await enter(tester, '熏香（库存 2）', '1');
      expect(tester.widget<FilledButton>(submit).onPressed, isNull);
      await press(tester, acknowledge);
      await press(tester, confirmCast);
      expect(result, {
        ...base,
        'psionicMaterials': {
          'requirementsConfirmed': true,
          'items': [
            {'itemKey': 'carried-incense', 'quantity': 1},
          ],
        },
      });
    },
  );
}
