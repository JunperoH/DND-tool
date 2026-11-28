import { Link } from 'react-router-dom';
import { useState } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import { readCombatState } from '../../../shared/combat';
import { classLevel } from '../../../shared/combat-character';
import { SORCERER_SPELL_UNLOCKS } from '../../../shared/sorcerer-learning-state';
import { api } from '../../lib/api';

interface Props {
  character: CharacterRecord;
  zh: boolean;
  busy: boolean;
  onBusy: (busy: boolean) => void;
  onSaved: (character: CharacterRecord) => void;
}

export function SorcererLearningPanel({character,zh,...repairProps}: Props) {
  const state=readCombatState(character.combat_state_json).classState.sorcerer.learning;
  if (!state) return null;
  const l=(cn:string,en:string)=>zh?cn:en;
  const name=(id:string)=>{const spell=character.spells.find(row=>row.spell_id===id);return zh?spell?.name_zh || spell?.name_en || id:spell?.name_en || id;};
  return <details className="mb-4 rounded border border-border p-4 text-sm" data-testid="sorcerer-learning" open>
    <summary className="cursor-pointer font-semibold">{l('术士法术学习记录','Sorcerer spell learning')}</summary>
    {state.review.length ? <SorcererLearningRepairForm key={character.revision} character={character} zh={zh} {...repairProps}/> : <>
      <p className="mt-2">{state.pendingLevels.length ? l(`可处理 ${state.pendingLevels.join('、')} 级各一次换法。普通法术和神圣魔法赠法共用次数。`,`One replacement is available for each level: ${state.pendingLevels.join(', ')}. Ordinary and Divine Magic spells share these uses.`) : l('当前没有待处理的升级换法机会。','No level-up replacements are pending.')}</p>
      <p>{l('删除法术、休息或重升旧等级不会返还次数；开始游戏操作后，未使用的本次升级换法机会结束。','Deleting spells, resting or regaining old levels does not refund uses. Resuming play closes unused replacements from this advancement.')}</p>
      {!!state.replacedLevels.length && <p data-testid="sorcerer-replaced-levels">{l('已使用等级：','Used at levels: ')}{state.replacedLevels.join(', ')}</p>}
      <Link className="mt-2 inline-block underline" to={`/characters/${character.id}/edit`}>{l('编辑角色与法术','Edit character and spells')}</Link>
      {state.changes.slice(0,5).map(change=><p key={change.at} className="mt-2 border-t pt-2">{l(`${change.level} 级`, `Level ${change.level}`)} · {l('学会：','Learned: ')}{change.learned.map(name).join(', ') || '—'} · {l('替换等级：','Replacement levels: ')}{change.replacedLevels.join(', ') || '—'}</p>)}
    </>}
  </details>;
}

function SorcererLearningRepairForm({ character, zh, busy, onBusy, onSaved }: Props) {
  const l = (cn: string, en: string) => zh ? cn : en;
  const rows = character.spells.filter(spell => spell.sorcerer_review_sources !== undefined);
  const [choices, setChoices] = useState<Record<string, string>>(() => Object.fromEntries(rows.map(spell => {
    const sources = spell.sorcerer_review_sources!;
    const current = spell.spellcasting_source?.trim().toLowerCase();
    return [spell.spell_id, current && sources.includes(current) ? current : sources.length === 1 ? sources[0] : ''];
  })));
  const [error, setError] = useState('');
  const level = classLevel(character, 'sorcerer');
  const max = SORCERER_SPELL_UNLOCKS.filter(at => at <= level).length;
  const known = Object.values(choices).filter(source => source === 'sorcerer').length;
  const revision = character.revision;
  const valid = revision !== undefined && level > 0 && known <= max && rows.every(spell => choices[spell.spell_id]);

  async function save() {
    if (!valid || revision === undefined || busy) return;
    setError('');
    onBusy(true);
    try {
      const selections = Object.fromEntries(Object.entries(choices).map(([id, source]) => [id, source === 'remove' ? null : source]));
      onSaved(await api.repairSorcererLearning(character.id, { expectedRevision: revision, selections }));
    } catch (error) {
      setError(error instanceof Error ? error.message : l('核对保存失败。', 'Could not save the review.'));
    } finally {
      onBusy(false);
    }
  }

  return <div className="mt-2 space-y-3">
    <p>{l('为下列旧法术确认施法职业。若有超额或不再掌握的法术，可选择从法术表移除。核对会按当前术士等级重建记录。', 'Confirm each legacy spell’s casting class. Remove any excess or no longer known spells. The review rebuilds the record at your current Sorcerer level.')}</p>
    <p role="status">{l(`术士 ${level} 级 · 普通已知法术 ${known}/${max}`, `Sorcerer level ${level} · Ordinary spells known ${known}/${max}`)}</p>
    <div className="grid gap-2 sm:grid-cols-2">
      {rows.map(spell => <label className="grid gap-1" key={spell.spell_id}>
        <span>{(zh ? spell.name_zh : spell.name_en) || spell.name_en || spell.spell_id} · {l(`${spell.level}环`, `Level ${spell.level}`)}</span>
        <select className="min-w-0 rounded border border-border bg-background p-2" disabled={busy} value={choices[spell.spell_id]} onChange={event => setChoices(previous => ({ ...previous, [spell.spell_id]: event.target.value }))}>
          <option value="">{l('请选择', 'Choose an option')}</option>
          {spell.sorcerer_review_sources!.map(source => {
            const entry = character.classes.find(row => row.class_id === source);
            return <option key={source} value={source}>{(zh ? entry?.class_name_zh : entry?.class_name_en) || source}</option>;
          })}
          <option value="remove">{l('从法术表移除', 'Remove from spell list')}</option>
        </select>
      </label>)}
    </div>
    {error && <p role="alert">{error}</p>}
    <button type="button" className="rounded border border-border px-3 py-2 disabled:opacity-50" disabled={!valid || busy} onClick={() => void save()}>{l('保存术士法术核对', 'Save Sorcerer spell review')}</button>
  </div>;
}
