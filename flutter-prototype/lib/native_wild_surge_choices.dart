import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';

int surgeBand(int face) => face < 1 || face > 100
    ? 0
    : face.isEven
    ? face - 1
    : face;

const surgeAutomaticEffects = {
  1: '启动每回合浪涌',
  3: '看见隐形生物',
  7: '施放火球术',
  9: '施放五环魔法飞弹',
  15: '启动每回合治疗',
  17: '长出羽毛胡须',
  21: '下一次法术豁免劣势',
  23: '皮肤变蓝',
  25: '长出额头眼睛',
  27: '启动附赠动作施法',
  33: '下一次伤害最大化',
  39: '掷 2d10 并恢复生命',
  41: '变为盆栽',
  43: '获得附赠动作传送',
  49: '失去说话能力',
  51: '获得灵体护盾',
  53: '掷 5d6 并应用醉酒免疫',
  55: '头发脱落',
  57: '触碰可燃物时点燃',
  61: '说话变为喊叫',
  71: '获得全伤害抗性',
  79: '蝴蝶与花瓣环绕',
  81: '获得立即额外动作',
  85: '施放镜影术',
  89: '获得隐形及无声效果',
  93: '增大体型',
  97: '附近响起音乐',
  99: '恢复已消耗术法点',
};

const surgeSpecialEffects = {
  5: '放置魔冢',
  11: '掷身高变化',
  13: '施放困惑术',
  19: '施放油腻术',
  29: '传送至可见空位',
  31: '前往星界',
  35: '掷年龄变化',
  37: '放置气孢',
  45: '施放浮空术',
  47: '放置独角兽',
  59: '恢复一个法术位',
  63: '施放云雾术',
  65: '选择浪涌闪电目标',
  67: '记录恐惧来源',
  69: '记录范围隐形目标',
  73: '随机决定中毒目标',
  75: '启用明亮光照',
  77: '施放变形术并掷豁免',
  83: '选择黯蚀伤害目标',
  87: '随机决定飞行术目标',
  91: '设置转生窗口',
  95: '记录穿刺易伤目标',
};

Future<Json?> chooseSurgeEffect(
  BuildContext context,
  int face,
  Json record,
  Json surge,
) => switch (surgeBand(face)) {
  5 => _placeCreatures(context, '魔冢', 1, 5, emptySpace: true),
  11 => _alteration(context, age: false),
  13 => _area(context, '困惑术'),
  19 => _area(context, '油腻术', grease: true),
  29 => surgeTeleport(context, jsonMap(surge['planarPosition']), 60).then(
    (result) => result == null
        ? null
        : {
            'relocation': {...result, 'destinationVisibleUnoccupied': true},
          },
  ),
  31 => _astral(
    context,
    jsonMap(surge['planarPosition']),
    manual: surge['manual'] == true,
  ),
  35 => _alteration(context, age: true),
  37 => _placeCreatures(
    context,
    '气孢',
    integer(record['flumphCount']),
    60,
    emptySpace: true,
    flumphs: true,
  ),
  45 => _levitate(context),
  47 => _placeCreatures(context, '独角兽', 1, 5),
  59 => _restoreSlot(context, records(surge['restoreSlots'])),
  63 => _area(context, '云雾术'),
  65 => _targets(context, '闪电', 'lightning', maximum: 3),
  67 => _fear(context),
  69 => _targets(context, '范围隐形', 'veil'),
  73 => _targets(
    context,
    '中毒',
    'poison',
    feet: 60,
    caster: '${surge['casterName']}',
  ),
  75 => _glow(context),
  77 => _polymorph(context),
  83 => _targets(context, '黯蚀伤害', 'necrotic'),
  87 => _targets(
    context,
    '飞行术',
    'flight',
    feet: 60,
    caster: '${surge['casterName']}',
  ),
  91 => _reincarnation(context),
  95 => _targets(context, '穿刺易伤', 'piercing'),
  _ => Future.value(null),
};

Future<Json?> _area(BuildContext context, String spell, {bool grease = false}) {
  String location = '';
  bool standing = true;
  return settlementDialog(
    context,
    title: '浪涌$spell',
    submit: '在当前位置施放',
    fields: (refresh) => [
      note('以浪涌触发时的位置为中心。区域的位置在施法后固定。'),
      settlementInput('触发时的位置', (value) {
        location = value.trim();
        refresh();
      }, limit: 160),
      if (grease)
        settlementCheck('我站在受影响的地面上，需要初始豁免', standing, (value) {
          standing = value;
          refresh();
        }),
    ],
    selection: () => location.isEmpty
        ? null
        : {
            'area': {
              'location': location,
              if (grease) 'casterStandingInGrease': standing,
            },
          },
  );
}

Future<Json?> _alteration(BuildContext context, {required bool age}) {
  double? current;
  bool confirmed = false;
  return settlementDialog(
    context,
    title: age ? '年龄变化' : '身高变化',
    submit: '掷 1d10',
    fields: (refresh) => [
      note('点数为偶数时增加，为奇数时减少。'),
      settlementInput(
        age ? '当前年龄（整岁）' : '当前身高（英寸）',
        (value) {
          current = double.tryParse(value.trim());
          confirmed = false;
          refresh();
        },
        numeric: age,
        limit: 8,
      ),
      settlementCheck('确认当前数值', confirmed, (value) {
        confirmed = value;
        refresh();
      }),
    ],
    selection: () {
      final value = current;
      return confirmed &&
              value != null &&
              value > 0 &&
              value <= 100000 &&
              (!age || value == value.roundToDouble())
          ? {
              'alteration': {
                'current': age ? value.toInt() : value,
                'confirmedCurrent': true,
              },
            }
          : null;
    },
  );
}

Future<Json?> surgeTeleport(BuildContext context, Json planar, int maximum) {
  String from = '${planar['location'] ?? ''}', to = '';
  double? feet;
  bool visible = false;
  return settlementDialog(
    context,
    title: '浪涌传送',
    submit: '传送',
    fields: (refresh) => [
      if (planar['plane'] != null) note('当前位面 · ${planar['plane']}'),
      settlementInput(
        '传送起点',
        (value) {
          from = value.trim();
          visible = false;
          refresh();
        },
        initial: from,
        limit: 160,
      ),
      settlementInput('目的地', (value) {
        to = value.trim();
        visible = false;
        refresh();
      }, limit: 160),
      settlementInput('距离（至多 $maximum 尺）', (value) {
        feet = double.tryParse(value.trim());
        visible = false;
        refresh();
      }, limit: 8),
      settlementCheck('目的地可见，未被占据，位于当前位面', visible, (value) {
        visible = value;
        refresh();
      }),
    ],
    selection: () {
      final distance = feet;
      return visible &&
              from.isNotEmpty &&
              to.isNotEmpty &&
              distance != null &&
              distance >= 0 &&
              distance <= maximum
          ? {
              'from': from,
              'to': to,
              'feet': distance,
              if (planar['plane'] != null) 'destinationPlane': planar['plane'],
            }
          : null;
    },
  );
}

Future<Json?> _astral(
  BuildContext context,
  Json planar, {
  required bool manual,
}) {
  String plane = '${planar['plane'] ?? ''}',
      location = '${planar['location'] ?? ''}';
  bool confirmed = false, own = true;
  return settlementDialog(
    context,
    title: '星界传送',
    submit: '登记离开原位面',
    fields: (refresh) => [
      note('记录原位面与位置，下一次自己的回合结束时返回。'),
      settlementInput(
        '原位面',
        (value) {
          plane = value.trim();
          refresh();
        },
        initial: plane,
        limit: 160,
      ),
      settlementInput(
        '原位置',
        (value) {
          location = value.trim();
          refresh();
        },
        initial: location,
        limit: 160,
      ),
      if (manual)
        settlementCheck('传送发生在自己的回合中', own, (value) {
          own = value;
          confirmed = false;
          refresh();
        }),
      settlementCheck('场景中角色已转移至星界', confirmed, (value) {
        confirmed = value;
        refresh();
      }),
    ],
    selection: () => confirmed && plane.isNotEmpty && location.isNotEmpty
        ? {
            'astral': {
              'plane': plane,
              'location': location,
              'transportedInScene': true,
              if (manual) 'onOwnTurn': own,
            },
          }
        : null,
  );
}

class _Placement {
  String name = '', location = '';
  double? distance;
}

Future<Json?> _placeCreatures(
  BuildContext context,
  String label,
  int count,
  int range, {
  bool emptySpace = false,
  bool flumphs = false,
}) {
  if (count < 1 || count > 6) return Future.value(null);
  final creatures = List.generate(count, (_) => _Placement());
  bool placed = false, dmControlled = false, frightened = false;
  return settlementDialog(
    context,
    title: '浪涌召来的$label',
    submit: '登记放置',
    fields: (refresh) => [
      note('放置 $count 个$label，距离施法者至多 $range 尺，持续一分钟。'),
      for (final (index, row) in creatures.indexed) ...[
        settlementInput('$label ${index + 1} 的名称', (value) {
          row.name = value.trim();
          placed = false;
          refresh();
        }, limit: 160),
        settlementInput('位置', (value) {
          row.location = value.trim();
          placed = false;
          refresh();
        }, limit: 160),
        settlementInput('距离（尺）', (value) {
          row.distance = double.tryParse(value.trim());
          placed = false;
          refresh();
        }, limit: 8),
      ],
      settlementCheck(emptySpace ? '已在场景中将所有生物放入未被占据的空间' : '已在场景中放置', placed, (
        value,
      ) {
        placed = value;
        refresh();
      }),
      settlementCheck('由主持人控制', dmControlled, (value) {
        dmControlled = value;
        refresh();
      }),
      if (flumphs)
        settlementCheck('气孢恐惧施法者', frightened, (value) {
          frightened = value;
          refresh();
        }),
    ],
    selection: () {
      if (!placed ||
          !dmControlled ||
          (flumphs && !frightened) ||
          creatures.any(
            (row) =>
                row.name.isEmpty ||
                row.location.isEmpty ||
                row.distance == null ||
                !row.distance!.isFinite ||
                row.distance! < 0 ||
                row.distance! > range,
          ) ||
          creatures.map((row) => row.name.toLowerCase()).toSet().length !=
              count)
        return null;
      final list = [
        for (final row in creatures)
          {
            'creature': row.name,
            'location': row.location,
            'feet': row.distance,
            'dmControlled': true,
            'placedInScene': true,
            'unoccupied': emptySpace,
          },
      ];
      return flumphs
          ? {
              'flumphs': {'creatures': list, 'frightenedOfCaster': true},
            }
          : {'creature': list.single};
    },
  );
}

Future<Json?> _levitate(BuildContext context) {
  double? weight, rise;
  String location = '';
  bool confirmed = false;
  return settlementDialog(
    context,
    title: '浪涌浮空术',
    submit: '施放浮空术',
    fields: (refresh) => [
      note('对自己施放。浮空术影响的重量上限为 500 磅。'),
      settlementInput('身体与携带物重量（磅）', (value) {
        weight = double.tryParse(value.trim());
        confirmed = false;
        refresh();
      }, limit: 12),
      settlementInput('初始上升距离（0–20 尺）', (value) {
        rise = double.tryParse(value.trim());
        confirmed = false;
        refresh();
      }, limit: 8),
      settlementInput('施法位置', (value) {
        location = value.trim();
        refresh();
      }, limit: 160),
      settlementCheck('已核对垂直路径及上方可用空间', confirmed, (value) {
        confirmed = value;
        refresh();
      }),
    ],
    selection: () {
      final lb = weight, height = rise;
      return confirmed &&
              location.isNotEmpty &&
              lb != null &&
              lb >= 0 &&
              lb <= 1000000 &&
              height != null &&
              height >= 0 &&
              height <= 20
          ? {
              'levitate': {
                'weight': lb,
                'rise': height,
                'location': location,
                'spaceConfirmed': true,
              },
            }
          : null;
    },
  );
}

Future<Json?> _restoreSlot(BuildContext context, List<Json> choices) {
  String? pool = choices.length == 1 ? '${choices.single['pool']}' : null;
  return settlementDialog(
    context,
    title: '恢复已用法术位',
    submit: '确认恢复',
    fields: (refresh) => [
      if (choices.isEmpty)
        note('当前所有法术位已满。')
      else
        selector(
          '最低环位中要恢复的法术位',
          pool,
          {
            for (final row in choices)
              '${row['pool']}': '${row['label']} · ${row['level']} 环',
          },
          (value) {
            pool = value;
            refresh();
          },
        ),
    ],
    selection: () => choices.isEmpty
        ? {}
        : pool == null
        ? null
        : {'pool': pool},
  );
}

Future<Json?> _fear(BuildContext context) {
  String creature = '';
  bool nearest = false;
  return settlementDialog(
    context,
    title: '浪涌恐惧',
    submit: '应用恐惧',
    fields: (refresh) => [
      settlementInput('最近生物的名称（选填）', (value) {
        creature = value.trim();
        nearest = false;
        refresh();
      }, limit: 60),
      settlementCheck('确认这是距离自己最近的生物', nearest, (value) {
        nearest = value;
        refresh();
      }),
    ],
    selection: () => nearest
        ? {
            'fear': {
              'creature': tableTargetName(creature, context.language),
              'nearestConfirmed': true,
            },
          }
        : null,
  );
}

class _SurgeTarget {
  String name = '';
  double? distance;
  bool willing = false;
}

Future<Json?> _targets(
  BuildContext context,
  String title,
  String effect, {
  int maximum = 100,
  int feet = 30,
  String? caster,
}) {
  final flight = effect == 'flight',
      lightning = effect == 'lightning',
      veil = effect == 'veil';
  final candidates = <_SurgeTarget>[];
  bool confirmed = false, self = false;
  final targetLimit = veil
      ? 160
      : lightning
      ? 100
      : 60;
  return settlementDialog(
    context,
    title: '浪涌$title',
    submit: flight || effect == 'poison' ? '掷骰选择目标' : '结算效果',
    fields: (refresh) => [
      note(
        lightning ? '可在 30 尺内选择至多三个生物，共用一组 4d10 闪电伤害。' : '列出 $feet 尺内的全部其他生物。',
      ),
      if (caster != null) note('施法者 $caster 已作为 0 尺的候选。'),
      if (flight)
        settlementCheck('$caster 愿意接受飞行术', self, (value) {
          self = value;
          refresh();
        }),
      if (veil)
        settlementCheck('裁定隐形范围也包括施法者', self, (value) {
          self = value;
          refresh();
        }),
      for (final (index, candidate) in candidates.indexed)
        Column(
          key: ObjectKey(candidate),
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: settlementInput('生物 ${index + 1} 名称（选填）', (value) {
                    candidate.name = value.trim();
                    confirmed = false;
                    refresh();
                  }, limit: targetLimit),
                ),
                const SizedBox(width: 8),
                SizedBox(
                  width: 96,
                  child: settlementInput('距离（尺）', (value) {
                    candidate.distance = double.tryParse(value.trim());
                    confirmed = false;
                    refresh();
                  }, limit: 8),
                ),
                IconButton(
                  tooltip: '移除此生物',
                  onPressed: () {
                    candidates.remove(candidate);
                    confirmed = false;
                    refresh();
                  },
                  icon: const Icon(Icons.close),
                ),
              ],
            ),
            if (flight)
              settlementCheck('该生物愿意接受飞行术', candidate.willing, (value) {
                candidate.willing = value;
                refresh();
              }),
          ],
        ),
      if (candidates.length < maximum - (caster == null ? 0 : 1))
        actionButton('添加生物', () {
          candidates.add(_SurgeTarget());
          confirmed = false;
          refresh();
        }),
      settlementCheck(lightning ? '确认所选生物全在范围内' : '已记录范围内全部生物', confirmed, (
        value,
      ) {
        confirmed = value;
        refresh();
      }),
    ],
    selection: () {
      final labels = [
        for (final (index, row) in candidates.indexed)
          tableTargetName(row.name, context.language, number: index + 1),
      ];
      final names = [
        if (caster != null) caster.toLowerCase(),
        ...labels.map((label) => label.toLowerCase()),
      ];
      if (!confirmed ||
          names.toSet().length != names.length ||
          candidates.any(
            (row) =>
                row.distance == null ||
                !row.distance!.isFinite ||
                row.distance! < 0 ||
                row.distance! > feet,
          ))
        return null;
      final targets = [
        if (caster != null)
          {
            'name': caster,
            'feet': 0,
            'self': true,
            if (flight) 'willing': self,
          },
        for (final (index, row) in candidates.indexed)
          {
            'name': labels[index],
            'feet': row.distance,
            if (caster != null) 'self': false,
            if (flight) 'willing': row.willing,
          },
      ];
      return {
        effect: {
          if (lightning) ...{
            'targets': targets,
            'creaturesInRange': true,
          } else ...{
            (caster == null ? 'others' : 'candidates'): targets,
            'allCreaturesInRange': true,
            if (veil) 'includeSelf': self,
          },
        },
      };
    },
  );
}

Future<Json?> _glow(BuildContext context) {
  bool includeSelf = false, confirmed = false;
  return settlementDialog(
    context,
    title: '浪涌明亮光照',
    submit: '开始发光',
    fields: (refresh) => [
      note('30 尺明亮光照，持续一分钟。生物在 5 尺内结束自己的回合时目盲，直到其下一回合结束。'),
      settlementCheck('裁定范围也包括发光者', includeSelf, (value) {
        includeSelf = value;
        refresh();
      }),
      settlementCheck('已确认光照范围和桌上裁定', confirmed, (value) {
        confirmed = value;
        refresh();
      }),
    ],
    selection: () => confirmed
        ? {
            'glow': {'includeSelf': includeSelf, 'scopeConfirmed': true},
          }
        : null,
  );
}

Future<Json?> _polymorph(BuildContext context) {
  String? kind;
  String mode = 'normal';
  bool components = false;
  return settlementDialog(
    context,
    title: '浪涌变形术',
    submit: '施放并结算感知豁免',
    fields: (refresh) => [
      note('以四环对自身施放，不耗法术位。豁免失败时暂时变为绵羊。'),
      selector(
        '自身的生物类型',
        kind,
        const {'normal': '普通生物', 'shapechanger': '形态变换者 · 免疫'},
        (value) {
          kind = value;
          refresh();
        },
      ),
      settlementCheck('已满足言语、姿势及材料成分', components, (value) {
        components = value;
        refresh();
      }),
      if (kind == 'normal')
        selector(
          '其他豁免优势或劣势',
          mode,
          const {'normal': '无', 'advantage': '优势', 'disadvantage': '劣势'},
          (value) {
            mode = value ?? 'normal';
            refresh();
          },
        ),
    ],
    selection: () => components && kind != null
        ? {
            'polymorph': {
              'componentsAvailable': true,
              'shapechanger': kind == 'shapechanger',
              'saveMode': mode,
            },
          }
        : null,
  );
}

Future<Json?> _reincarnation(BuildContext context) {
  String? repeat;
  return settlementDialog(
    context,
    title: '浪涌转生',
    submit: '设置转生窗口',
    fields: (refresh) => [
      note('一分钟内真正死亡时立即进入转生。请选择主持人裁定的触发次数。'),
      selector(
        '触发次数',
        repeat,
        const {'once': '只触发一次', 'within-minute': '一分钟内可重复触发'},
        (value) {
          repeat = value;
          refresh();
        },
      ),
    ],
    selection: () => repeat != null
        ? {
            'reincarnation': {'repeat': repeat},
          }
        : null,
  );
}
