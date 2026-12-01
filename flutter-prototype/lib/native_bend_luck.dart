import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

const _kinds = {
  'attack': '攻击检定',
  'ability-check': '属性检定',
  'saving-throw': '豁免',
};
const _fogPaths = {
  'unknown': '尚未核对',
  'clear': '双方在区域外，视线不穿过云雾',
  'observer-inside': '我在云雾内',
  'target-inside': '目标在云雾内',
  'crosses': '视线穿过云雾',
};

class NativeBendLuck extends StatefulWidget {
  const NativeBendLuck({
    super.key,
    required this.view,
    required this.readTargets,
    required this.command,
    required this.busy,
  });
  final Json view;
  final Future<List<Json>> Function() readTargets;
  final SettleSpell command;
  final bool busy;

  @override
  State<NativeBendLuck> createState() => _NativeBendLuckState();
}

class _NativeBendLuckState extends State<NativeBendLuck> {
  String? selectedId, message;
  var loading = false;
  Json get sorcerer =>
      jsonMap(jsonMap(widget.view['classActions'])['sorcerer']);
  Json get data => jsonMap(sorcerer['bendLuck']);
  bool get charmed => jsonMap(widget.view['spellCasting'])['charmed'] == true;

  @override
  Widget build(BuildContext context) {
    final history = records(data['records']);
    final recent =
        history.where((row) => row['id'] == selectedId).firstOrNull ??
        history.firstOrNull;
    final points = integer(sorcerer['availablePoints']);
    final ready =
        !widget.busy && !loading && points >= 2 && data['ready'] == true;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const PanelTitle(Icons.casino_outlined, '扭曲幸运', color: arcane),
        note('在可见的其他生物掷骰之后、效果发生之前，可消耗反应和 2 术法点，用 1d4 调整掷骰。'),
        Tag('术法点剩余 $points', color: arcane),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            actionButton(
              '调整桌上掷骰',
              ready ? () => _adjust(context) : null,
              primary: true,
            ),
            actionButton('联动变形术豁免', ready ? () => _linked(context) : null),
          ],
        ),
        if (loading) const LinearProgressIndicator(),
        if (message != null) note(message!, color: danger),
        if (recent != null) ...[
          const Divider(),
          selector('调整记录', '${recent['id']}', {
            for (final row in history)
              '${row['id']}':
                  '${row['target']} · ${_kinds[row['kind']]} · ${row['total']}',
          }, (value) => setState(() => selectedId = value)),
          note(
            '${recent['target']} · ${_kinds[recent['kind']]} · ${recent['original']} ${recent['direction'] == 'bonus' ? '+' : '−'} ${recent['die']} = ${recent['total']}',
            color: arcane,
          ),
          if (recent['targetSave'] != null)
            note('已更新目标角色卡上的待结算豁免。', color: success)
          else if (recent['applied'] == true)
            note('调整已应用到原掷骰。', color: success)
          else
            actionButton(
              '调整已应用到原掷骰',
              widget.busy
                  ? null
                  : () => widget.command('bend-luck-applied', {
                      'id': recent['id'],
                      'appliedToRoll': true,
                    }),
            ),
        ],
      ],
    );
  }

  Future<void> _linked(BuildContext context) async {
    setState(() {
      loading = true;
      message = null;
    });
    List<Json>? candidates;
    try {
      candidates = await widget.readTargets();
    } catch (error) {
      if (mounted) setState(() => message = '无法读取待结算的角色豁免 · $error');
    } finally {
      if (mounted) setState(() => loading = false);
    }
    if (!context.mounted || candidates == null) return;
    if (candidates.isEmpty) {
      setState(() => message = '其他角色卡当前没有已掷出、待确认的变形术豁免。');
      return;
    }
    await _adjust(context, candidates: candidates);
  }

  Future<void> _adjust(BuildContext context, {List<Json>? candidates}) async {
    final fog = records(data['fog']);
    final sight = data['sightSourceId'];
    final hasEvidence = data['observerId'] != null && data['revision'] != null;
    final relations = <Object?, String>{};
    String? characterId;
    var target = '', kind = 'attack', direction = 'bonus';
    int? total = 10;
    var visible = false,
        before = false,
        invisible = false,
        blocked = false,
        notCharmer = false;
    Json? linked() => candidates
        ?.where((row) => '${row['characterId']}' == characterId)
        .firstOrNull;
    String name() => '${linked()?['name'] ?? target}';
    bool lineClear() =>
        !blocked &&
        (!invisible || sight != null && hasEvidence) &&
        (fog.isEmpty ||
            hasEvidence &&
                fog.every((row) => relations[row['castId']] == 'clear'));
    void clearScene() {
      relations.clear();
      visible = false;
      before = false;
      invisible = false;
      blocked = false;
      notCharmer = false;
    }

    final fields = await settlementDialog(
      context,
      title: candidates == null ? '扭曲幸运 · 桌上掷骰' : '扭曲幸运 · 变形术豁免',
      submit: '消耗反应和 2 术法点并掷 d4',
      fields: (refresh) => [
        if (candidates != null) ...[
          selector(
            '待结算的角色豁免',
            characterId,
            {
              for (final row in candidates)
                '${row['characterId']}':
                    '${row['name']} · ${row['total']} / DC ${row['dc']}',
            },
            (value) {
              characterId = value;
              clearScene();
              refresh();
            },
          ),
          if (linked() case final link?)
            note(
              '${link['name']} · 原豁免 ${link['total']} / DC ${link['dc']}',
              color: arcane,
            ),
        ] else ...[
          settlementInput('其他生物名称（选填）', (value) {
            target = value.trim();
            clearScene();
            refresh();
          }),
          selector('需要调整的掷骰', kind, _kinds, (value) {
            kind = value ?? 'attack';
            before = false;
            refresh();
          }),
          settlementInput(
            '调整前总值',
            (value) {
              total = int.tryParse(value);
              before = false;
              refresh();
            },
            initial: '10',
            numeric: true,
            signed: true,
            limit: 5,
          ),
        ],
        selector(
          '调整方向',
          direction,
          const {'bonus': '加入 d4', 'penalty': '减去 d4'},
          (value) {
            direction = value ?? 'bonus';
            notCharmer = false;
            refresh();
          },
        ),
        for (final area in fog)
          selector(
            '云雾视线 · ${area['location']}',
            relations[area['castId']] ?? 'unknown',
            _fogPaths,
            (value) {
              relations[area['castId']] = value ?? 'unknown';
              visible = false;
              refresh();
            },
          ),
        settlementCheck(sight == null ? '目标隐形' : '目标隐形，使用浪涌视力', invisible, (
          value,
        ) {
          invisible = value;
          visible = false;
          refresh();
        }),
        settlementCheck('其他遮蔽物阻挡视线', blocked, (value) {
          blocked = value;
          visible = false;
          refresh();
        }),
        if (!lineClear()) note('视线尚未证实。逐一核对云雾、遮蔽物和隐形。', color: danger),
        settlementCheck('我可以看见这是另一名生物', visible, (value) {
          visible = value && lineClear();
          refresh();
        }),
        settlementCheck('原掷骰已完成，效果尚未发生', before, (value) {
          before = value;
          refresh();
        }),
        if (charmed && direction == 'penalty')
          settlementCheck('目标不是魅惑我的生物', notCharmer, (value) {
            notCharmer = value;
            refresh();
          }),
      ],
      selection: () {
        final link = linked();
        final original = link == null ? total : link['total'];
        final targetName = tableTargetName(name(), context.language);
        if (original is! int ||
            original.abs() > 1000 ||
            candidates != null && link == null ||
            !visible ||
            !before ||
            !lineClear() ||
            charmed && direction == 'penalty' && !notCharmer)
          return null;
        return {
          'target': targetName,
          'kind': link == null ? kind : 'saving-throw',
          'direction': direction,
          'original': original,
          'otherVisibleCreature': true,
          'beforeEffects': true,
          'targetNotCharmer': notCharmer,
          if (link != null)
            'targetSave': {
              'characterId': link['characterId'],
              'revision': link['revision'],
              'castId': link['castId'],
              'rollId': link['rollId'],
            },
          if (hasEvidence)
            'visual': {
              'observerId': data['observerId'],
              'revision': data['revision'],
              'target': targetName,
              'targetInvisible': invisible,
              'otherObstruction': false,
              if (invisible) 'surgeSightSourceId': sight,
              'fog': [
                for (final area in fog)
                  {
                    'castId': area['castId'],
                    'location': area['location'],
                    'relation': relations[area['castId']],
                  },
              ],
            },
          if (invisible) 'surgeSight': {'sourceId': sight, 'lineOfSight': true},
        };
      },
    );
    if (!context.mounted || fields == null) return;
    if (await widget.command('bend-luck', fields) && mounted)
      setState(() => selectedId = null);
  }
}
