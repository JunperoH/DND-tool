import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

class NativeTinkering extends StatelessWidget {
  const NativeTinkering({
    super.key,
    required this.options,
    required this.command,
    required this.busy,
  });
  final Json options;
  final SettleSpell command;
  final bool busy;

  @override
  Widget build(BuildContext context) {
    final contents = records(options['objects']);
    final use = !busy && options['canUse'] == true;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const PanelTitle(Icons.handyman_outlined, '魔法工艺', color: arcane),
        note(
          '生效物件 ${contents.length} / ${options['capacity']} · 使用一个动作赋予微型物件魔法效果。',
        ),
        actionButton(
          '为物件赋予魔法效果',
          use ? () => _create(context) : null,
          primary: true,
        ),
        for (final item in contents) ...[
          const SizedBox(height: 9),
          note('${ruleName(item)} · ${item['detail']}'),
          if (item['accessible'] == true)
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                if (jsonMap(item['property'])['kind'] == 'message')
                  actionButton(
                    '轻触并播放消息',
                    busy ? null : () => _tap(context, item),
                  ),
                actionButton('触摸并解除效果', use ? () => _end(context, item) : null),
              ],
            )
          else
            note('物件当前融入形态或无法触碰。'),
        ],
      ],
    );
  }

  Future<void> _create(BuildContext context) async {
    final targets = records(options['targets']);
    final tools = records(options['tools']);
    final replacements = jsonList(options['endedIds']);
    final replaced = records(
      options['objects'],
    ).where((row) => replacements.contains(row['id'])).map(ruleName).join('、');
    String? item, tool;
    String otherItem = '', otherTool = '', toolType = 'artisan';
    String kind = 'light', content = '', phenomenon = 'odor';
    double? seconds = 6;
    int? words = 0;
    bool touched = false, evidence = false;
    void reset(VoidCallback refresh) {
      touched = false;
      evidence = false;
      refresh();
    }

    final choice = await settlementDialog(
      context,
      title: '为微型物件赋予魔法效果',
      submit: '触碰目标并施加效果',
      fields: (refresh) => [
        selector(
          '目标物件',
          item,
          {
            for (final row in targets)
              '${row['itemKey']}': '${ruleName(row)} ×${row['quantity']}',
            'external': '场景中的其他物件',
          },
          (value) {
            item = value;
            reset(refresh);
          },
        ),
        if (item == 'external')
          settlementInput('场景物件的唯一名称', (value) {
            otherItem = value.trim();
            reset(refresh);
          }, initial: otherItem),
        selector(
          '已持握的工具',
          tool,
          {
            for (final row in tools) '${row['itemKey']}': ruleName(row),
            'external': '借用或场景工具',
          },
          (value) {
            tool = value;
            reset(refresh);
          },
        ),
        if (tool == 'external') ...[
          selector(
            '工具类型',
            toolType,
            const {'artisan': '工匠工具', 'thieves': '盗贼工具'},
            (value) {
              toolType = value ?? 'artisan';
              reset(refresh);
            },
          ),
          settlementInput('工具名称与来源', (value) {
            otherTool = value.trim();
            reset(refresh);
          }, initial: otherTool),
        ],
        selector(
          '赋予的效果',
          kind,
          const {
            'light': '光照',
            'message': '录制短消息',
            'sensory': '气味或非语言声音',
            'visual': '静态图像或文字',
          },
          (value) {
            kind = value ?? 'light';
            content = '';
            reset(refresh);
          },
        ),
        if (kind == 'light') note('物件在 5 尺内发出明亮光照，外侧再延伸 5 尺微光。'),
        if (kind != 'light')
          settlementInput(
            kind == 'message' ? '实际说出的消息' : '效果描述',
            (value) {
              content = value.trim();
              reset(refresh);
            },
            key: ValueKey(kind),
            initial: content,
            limit: 300,
          ),
        if (kind == 'message') ...[
          settlementInput(
            '消息时长（最多 6 秒）',
            (value) {
              seconds = double.tryParse(value.trim());
              reset(refresh);
            },
            initial: seconds?.toString() ?? '',
            limit: 5,
          ),
          settlementCheck('这段消息由角色实际说出', evidence, (value) {
            evidence = value;
            refresh();
          }),
        ],
        if (kind == 'sensory') ...[
          selector(
            '感官效果种类',
            phenomenon,
            const {'odor': '气味', 'sound': '非语言声音'},
            (value) {
              phenomenon = value ?? 'odor';
              reset(refresh);
            },
          ),
          settlementCheck('该效果符合气味或非语言声音的限制', evidence, (value) {
            evidence = value;
            refresh();
          }),
        ],
        if (kind == 'visual') ...[
          settlementInput(
            '文字词数（纯图像填 0，最多 25）',
            (value) {
              words = int.tryParse(value);
              reset(refresh);
            },
            initial: words?.toString() ?? '',
            numeric: true,
            limit: 2,
          ),
          settlementCheck('已核对图像或文字和实际词数', evidence, (value) {
            evidence = value;
            refresh();
          }),
        ],
        if (replaced.isNotEmpty) note('此操作会结束最早的效果 · $replaced'),
        settlementCheck('已持握所选工具，正触碰微型非魔法物件', touched, (value) {
          touched = value;
          refresh();
        }),
      ],
      selection: () {
        if (!touched ||
            item == null ||
            tool == null ||
            (item == 'external' && otherItem.isEmpty) ||
            (tool == 'external' && otherTool.isEmpty) ||
            (kind != 'light' && (content.isEmpty || !evidence)))
          return null;
        if (kind == 'message' &&
            (seconds == null ||
                !seconds!.isFinite ||
                seconds! <= 0 ||
                seconds! > 6))
          return null;
        if (kind == 'visual' && (words == null || words! < 0 || words! > 25))
          return null;
        return {
          'target': item == 'external'
              ? {'kind': 'external', 'name': otherItem, 'distinctObject': true}
              : {'kind': 'inventory', 'itemKey': item},
          'tools': tool == 'external'
              ? {'kind': 'external', 'name': otherTool, 'toolType': toolType}
              : {'kind': 'inventory', 'itemKey': tool},
          'property': {
            'kind': kind,
            if (kind != 'light') 'content': content,
            if (kind == 'message') ...{'seconds': seconds, 'spoken': true},
            if (kind == 'sensory') ...{
              'phenomenon': phenomenon,
              'nonverbal': true,
            },
            if (kind == 'visual') ...{
              'textWords': words,
              'wordCountConfirmed': true,
            },
          },
          'toolsInHand': true,
          'touched': true,
          'tiny': true,
          'nonmagical': true,
          'endedIds': replacements,
        };
      },
    );
    if (choice != null && context.mounted)
      await command('magical-tinkering', choice);
  }

  Future<void> _end(BuildContext context, Json item) async {
    if (await confirm(
          context,
          '解除魔法工艺',
          '确认你正触摸 ${ruleName(item)}，并消耗动作解除效果。',
          action: '解除效果',
        ) &&
        context.mounted) {
      await command('end-tinkering', {'objectId': item['id'], 'touched': true});
    }
  }

  Future<void> _tap(BuildContext context, Json item) async {
    String name = '';
    bool tapped = false;
    final choice = await settlementDialog(
      context,
      title: '播放 ${ruleName(item)} 的消息',
      submit: '登记播放',
      fields: (refresh) => [
        note('${jsonMap(item['property'])['content']}'),
        settlementInput('轻触物件的生物名称（选填）', (value) {
          name = value.trim();
          tapped = false;
          refresh();
        }),
        settlementCheck('该生物已轻触物件', tapped, (value) {
          tapped = value;
          refresh();
        }),
      ],
      selection: () => tapped
          ? {
              'objectId': item['id'],
              'actor': tableTargetName(name, context.language),
              'tapped': true,
            }
          : null,
    );
    if (choice != null && context.mounted)
      await command('tap-tinkering', choice);
  }
}
