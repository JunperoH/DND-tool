import { Link } from 'react-router-dom';
import type { CharacterRecord } from '../../../shared/character-document';
import { readCombatState } from '../../../shared/combat';

export function SorcererLearningPanel({character,zh}:{character:CharacterRecord;zh:boolean}) {
  const state=readCombatState(character.combat_state_json).classState.sorcerer.learning;
  if (!state) return null;
  const l=(cn:string,en:string)=>zh?cn:en;
  const name=(id:string)=>{const spell=character.spells.find(row=>row.spell_id===id);return zh?spell?.name_zh || spell?.name_en || id:spell?.name_en || id;};
  return <details className="mb-4 rounded border border-border p-4 text-sm" data-testid="sorcerer-learning" open>
    <summary className="cursor-pointer font-semibold">{l('术士法术学习记录','Sorcerer spell learning')}</summary>
    {state.review.length ? <p role="status" className="mt-2">{l('旧记录需要先核对施法职业和法术数量；不能据此获得新的换法机会。','Review the casting classes and spell count in the old record before replacing spells.')}</p> : <>
      <p className="mt-2">{state.pendingLevels.length ? l(`可处理 ${state.pendingLevels.join('、')} 级各一次换法。普通法术和神圣魔法赠法共用次数。`,`One replacement is available for each level: ${state.pendingLevels.join(', ')}. Ordinary and Divine Magic spells share these uses.`) : l('当前没有待处理的升级换法机会。','No level-up replacements are pending.')}</p>
      <p>{l('删除法术、休息或重升旧等级不会返还次数；开始游戏操作后，未使用的本次升级换法机会结束。','Deleting spells, resting or regaining old levels does not refund uses. Resuming play closes unused replacements from this advancement.')}</p>
      {!!state.replacedLevels.length && <p data-testid="sorcerer-replaced-levels">{l('已使用等级：','Used at levels: ')}{state.replacedLevels.join(', ')}</p>}
      <Link className="mt-2 inline-block underline" to={`/characters/${character.id}/edit`}>{l('编辑角色与法术','Edit character and spells')}</Link>
      {state.changes.slice(0,5).map(change=><p key={change.at} className="mt-2 border-t pt-2">{l(`${change.level} 级`, `Level ${change.level}`)} · {l('学会：','Learned: ')}{change.learned.map(name).join(', ') || '—'} · {l('替换等级：','Replacement levels: ')}{change.replacedLevels.join(', ') || '—'}</p>)}
    </>}
  </details>;
}
