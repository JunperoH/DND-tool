interface BasicRuleText {
  id: string
  name_zh: string
  name_en: string
  description_zh: string
  description_en: string
  keywords?: string
}

export type BasicRule = BasicRuleText & { kind: 'basic'; level: null; source: 'phb2014' }

// Table references summarized from the 2014 Player's Handbook, chapters 7–10.
const topics: BasicRuleText[] = [
  {
    id: 'advantage-disadvantage', name_zh: '优势与劣势', name_en: 'Advantage and Disadvantage',
    description_zh: '有优势时掷两颗 d20，取较高值。有劣势时取较低值。同一方向有多个来源也只多掷一颗。同时有至少一个优势和一个劣势时，照常掷一颗 d20。',
    description_en: 'Roll two d20s and keep the higher on advantage or the lower on disadvantage. Multiple sources on the same side still add only one die. If both apply, roll one d20 as usual.',
  },
  {
    id: 'cover', name_zh: '掩护', name_en: 'Cover',
    description_zh: '半身掩护为护甲等级（AC）和敏捷豁免提供 +2，四分之三掩护提供 +5。全身掩护使目标无法被攻击或法术直接指定，但某些范围效应仍可能波及。只采用来自攻击或效果方向的最高掩护等级。',
    description_en: 'Half cover gives +2 to AC and Dexterity saves. Three-quarters cover gives +5. Total cover prevents direct targeting by an attack or spell, though some area effects can reach the target. Use the strongest applicable cover from the effect’s direction.',
  },
  {
    id: 'combat-turn', name_zh: '战斗回合、动作与反应', name_en: 'Combat Turns, Actions and Reactions',
    keywords: '先攻 附赠动作 奖励动作 initiative bonus action',
    description_zh: '每轮约 6 秒，按先攻顺序各进行一个回合。在自己的回合里可在速度范围内移动并执行一个动作，可以把移动拆开。只有能力明确提供时才能用附赠动作，每回合至多一次。反应需要满足触发条件，用过后直到下个回合开始才恢复。',
    description_en: 'A round is about six seconds. Each participant takes a turn in initiative order. On your turn you can take an action and move up to your speed, splitting the movement if needed. You can take one bonus action if an ability grants one. After taking a triggered reaction, you regain it at the start of your next turn.',
  },
  {
    id: 'opportunity-attack', name_zh: '借机攻击', name_en: 'Opportunity Attacks',
    description_zh: '你能看见的敌对生物离开你的触及范围时，可以用反应对它做一次近战攻击，攻击发生在它离开前。撤离和传送都不会触发。生物被移动且没有用自己的移动、动作或反应时，也不会触发。',
    description_en: 'When a hostile creature you can see moves out of your reach, you can use your reaction to make one melee attack before it leaves. Disengaging, teleporting, or being moved without using the creature’s movement, action or reaction does not provoke.',
  },
  {
    id: 'saving-throws', name_zh: '豁免检定', name_en: 'Saving Throws',
    description_zh: '掷 d20，加上指定属性的调整值，以及适用的熟练加值。总值达到或超过难度等级（DC）即成功，具体后果由触发豁免的效果决定。',
    description_en: 'Roll a d20 and add the named ability modifier plus proficiency if applicable. Meeting or exceeding the DC succeeds. The effect that calls for the saving throw determines what success and failure mean.',
  },
  {
    id: 'concentration', name_zh: '专注', name_en: 'Concentration',
    description_zh: '一次只能维持一个专注法术，施放另一个专注法术会结束原专注。每次受到伤害时进行体质豁免，DC 取 10 和该次伤害的一半（向下取整）中的较高值。豁免失败、陷入失能或死亡时结束专注，也可随时主动结束。',
    description_en: 'You can concentrate on one spell at a time. Casting another concentration spell ends the first. Each time you take damage, make a Constitution save against DC 10 or half that damage, rounded down, whichever is higher. Failure, incapacitation or death ends concentration. You can also end it at will.',
  },
  {
    id: 'short-rest', name_zh: '短休', name_en: 'Short Rest',
    keywords: '休息 短暂休息 生命骰 resting hit dice',
    description_zh: '至少休息 1 小时，期间可进食、阅读或处理伤口。结束时可以逐颗花费生命骰，每颗恢复骰值加体质调整值的生命值，最低为 0。部分职业资源会在短休时恢复，以各自说明为准。',
    description_en: 'Spend at least one hour on light activities such as eating, reading or tending wounds. At the end, you can spend Hit Dice one at a time, healing the roll plus your Constitution modifier for each die, to a minimum of 0. Some class resources recover if their rules say so.',
  },
  {
    id: 'long-rest', name_zh: '长休', name_en: 'Long Rest',
    keywords: '休息 长时间休息 生命骰 resting hit dice',
    description_zh: '至少休息 8 小时，通常至少睡眠 6 小时，轻度活动至多 2 小时。按 2014 版通则，结束时恢复全部生命值，最多取回生命骰总数的一半（向下取整，至少一颗已消耗的生命骰）。起始时须至少有 1 点生命值，且每 24 小时只能获得一次长休收益。',
    description_en: 'Rest for at least eight hours, normally with at least six hours of sleep and at most two hours of light activity. Regain all lost hit points and up to half your total Hit Dice, rounded down with a minimum of one spent die. You need at least 1 hit point at the start and can benefit once per 24 hours.',
  },
]

export const basicRules: BasicRule[] = topics.map(topic => ({ ...topic, kind: 'basic', level: null, source: 'phb2014' }))
