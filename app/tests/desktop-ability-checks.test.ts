import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { readCombatState } from '../shared/combat.js';

const directory = mkdtempSync(join(tmpdir(), 'dnd5e-ability-checks-'));
const worker = spawn(process.execPath, ['--import', './tests/node-user-shim.mjs', '--import', 'tsx', './server/desktop.ts'], {
  env: {...process.env, CHARACTERS_DB_PATH: join(directory, 'characters.db'), TSX_TSCONFIG_PATH: 'server/tsconfig.json'},
  stdio: ['pipe', 'pipe', 'inherit'], windowsHide: true,
});
const closed = once(worker, 'close');
const lines = createInterface({input: worker.stdout})[Symbol.asyncIterator]();
let serial = 0;

async function call(method: string, path: string, body?: unknown, status = 200) {
  const id = ++serial;
  worker.stdin.write(JSON.stringify({id, method, path: '/api' + path, body}) + '\n');
  const reply = await lines.next();
  assert.equal(reply.done, false);
  const response = JSON.parse(reply.value!);
  assert.equal(response.id, id);
  assert.equal(response.status, status, path + ' ' + JSON.stringify(response.body));
  return response.body;
}

function character(classId: string, level: number, features: string[], subclassId?: string) {
  return {
    name:'检定验收', race_id:'human', class_id:classId, subclass_id:subclassId, level, max_hp:50, current_hp:50,
    ability_scores_json:JSON.stringify({str:14,dex:12,con:14,int:14,wis:18,cha:16}),
    _classes:[{class_id:classId,subclass_id:subclassId,level}],
    _features:features.map(feature_id=>({feature_id,name:feature_id})),
  };
}
const state = (row: {combat_state_json: string}) => readCombatState(row.combat_state_json);
const read = (id: number) => call('GET', `/characters/${id}`);
const view = (id: number) => call('GET', `/desktop/combat/${id}`);
const roll = (attribute: string, fields: object = {}) => ({ability:'roll-ability-check',attribute,...fields});
const latest = (row: {combat_state_json:string}) => state(row).classState.abilityChecks.at(-1)!;
async function act(id: number, selection: object, status = 200) {
  return call('POST', `/characters/${id}/actions`, {
    type:'resolveClassAction',selection,expectedRevision:(await read(id)).revision,requestId:randomUUID(),
  },status);
}
async function preview(id: number, selection: object, status = 200, revision?: number) {
  const before = await read(id);
  const preview = await call('POST', `/desktop/combat/${id}/ability-check-plan`,
    {...selection, expectedRevision:revision ?? before.revision},status);
  const after = await read(id);
  for (const field of ['revision','combat_state_json','spell_slots_used_json','feature_resources_json'])
    assert.equal(after[field], before[field], 'preview is read-only: ' + field);
  return preview;
}

try {
  assert.equal(JSON.parse((await lines.next()).value!).ready, true);
  const ranger = (await call('POST','/characters',{
    ...character('ranger',6,['favored-enemy-1-type','favored-enemy-2-types']),
    _spells:[{spell_id:'hunters-mark',spellcasting_source:'ranger',is_prepared:1}],
  },201)).id;
  await act(ranger,{ability:'configure-favored-enemy',level:1,choice:{kind:'type',type:'dragon'},speaks:false});
  await act(ranger,{ability:'configure-favored-enemy',level:6,choice:{kind:'humanoids',races:['兽人','豺狼人']},speaks:false});
  await act(ranger,{ability:'apply-self-effect',kind:'other',name:'畏惧龙',conditions:['frightened']});
  await act(ranger,{ability:'cast-spell',spellId:'hunters-mark',pool:'regular',slotLevel:1,
    targetMark:{target:'兽人斥候',eligibleCreature:true}});
  const rangerView = (await view(ranger)).checks;
  const {hunter, enemies, revision} = rangerView.abilityCheck;
  assert.equal(rangerView.abilityCheck.frightened,true);
  assert.deepEqual(enemies.map(({label,race}: {label:string;race?:string})=>[label,race]),
    [['龙',undefined],['兽人','兽人'],['豺狼人','豺狼人']]);
  const markSearch = {...hunter, findingTarget:true};
  const favoredEnemy = {purpose:'track', target:'兽人斥候',type:'humanoid',race:'兽人',confirmed:true};
  const track = roll('wis',{skill:'survival',markSearch,favoredEnemy,fearSourceVisible:true});
  const trackPlan = await preview(ranger,track);
  assert.equal(trackPlan.mode,'normal');
  assert.equal(trackPlan.markEvidence.castId,hunter.castId);
  assert.equal(trackPlan.favoredEnemy.target.race,'兽人');
  assert.equal((await preview(ranger,{...track,fearSourceVisible:false})).mode,'advantage');
  assert.equal((await preview(ranger,roll('int',{favoredEnemy:{...favoredEnemy,purpose:'recall'}}))).mode,'advantage');
  await preview(ranger,{...track,favoredEnemy:{...favoredEnemy,race:'精灵'}},400);
  await preview(ranger,{...track,markSearch:{...markSearch,target:'另一个目标'}},400);
  const tracked = latest(await act(ranger,{...track,rolls:[12]}));
  assert.equal(tracked.original.total,12 + trackPlan.bonus);
  assert.deepEqual(tracked.markEvidence,trackPlan.markEvidence);
  assert.deepEqual(tracked.favoredEnemy,trackPlan.favoredEnemy);
  await preview(ranger,track,409,revision);

  const clockwork = (await call('POST','/characters',{
    ...character('sorcerer',5,['font-of-magic','clockwork-soul--restore-balance--lvl1','tcoe2020--sorcerer-magical-guidance'],'clockwork-soul'),
    combat_state_json:JSON.stringify({...readCombatState(undefined),turnMode:'tracked'}),
  },201)).id;
  const clockView = (await view(clockwork)).checks;
  const frustrated = roll('cha',{mode:'disadvantage'});
  const frustratedPlan = await preview(clockwork,frustrated);
  const balance = {...frustrated,restoreBalance:{visible:true}};
  const balancedPlan = await preview(clockwork,balance);
  assert.equal(balancedPlan.mode,'normal');
  assert.equal(balancedPlan.originalMode,'disadvantage');
  assert.equal(clockView.guidancePoints,5);
  await preview(clockwork,{...balance,mode:'normal'},400);
  const check = latest(await act(clockwork,{...balance,rolls:[3]}));
  await preview(clockwork,balance,400);
  await act(clockwork,{ability:'ability-check-outcome',checkId:check.id,resultId:check.id,outcome:'failed',adjudicated:true});
  const failed = (await view(clockwork)).checks;
  const rerolled = await act(clockwork,{ability:'magical-guidance',checkId:check.id,resultId:check.id,dieIndex:0,stillResolving:true,roll:16});
  assert.equal(latest(rerolled).guidance?.total,16 + balancedPlan.bonus);
  assert.equal(state(rerolled).classState.sorcerer.balance?.used,1);
  assert.equal((await view(clockwork)).checks.guidancePoints,4);

  const dragon = (await call('POST','/characters',{
    ...character('sorcerer',5,['font-of-magic','dragon-ancestor'],'draconic'),
    skill_prof_json:JSON.stringify(['persuasion']),
  },201)).id;
  const dragonView = (await view(dragon)).checks;
  assert.equal(dragonView.abilityCheck.dragonAncestor,true);
  const conversation = roll('cha',{skill:'persuasion', dragonInteraction:{target:'青铜龙',dragon:true}});
  const dragonPlan = await preview(dragon,conversation);
  assert.equal(dragonPlan.dragonInteraction.bonus,3);
  const negotiation = latest(await act(dragon,{...conversation,rolls:[10]}));
  assert.equal(negotiation.original.total,10 + dragonPlan.bonus);
  assert.deepEqual(negotiation.dragonInteraction,dragonPlan.dragonInteraction);

  const wild = (await call('POST','/characters',{
    ...character('sorcerer',3,['font-of-magic','wild-magic--wild-magic-surge--lvl1','wild-magic--tides-of-chaos--lvl1'],'wild-magic'),
    _spells:[{spell_id:'thunderwave',spellcasting_source:'sorcerer',is_prepared:1}],
  },201)).id;
  const cast = await act(wild,{ability:'cast-spell',spellId:'thunderwave',pool:'regular',slotLevel:1});
  const surge = await act(wild,{ability:'wild-magic-surge',castId:state(cast).classState.sorcerer.surge!.window!.castId,
    reason:'check',dmRequires:true,roll:1});
  const surgeId = state(surge).classState.sorcerer.surge!.records[0].id;
  await act(wild,{ability:'wild-surge-roll',id:surgeId,rolls:[25]});
  await act(wild,{ability:'wild-surge-effect',id:surgeId});
  const wildView = (await view(wild)).checks;
  assert.equal(wildView.abilityCheck.visualSurge,true);
  const visual = roll('wis',{skill:'perception',sightBased:true});
  const visualPlan = await preview(wild,visual);
  assert.equal(visualPlan.surgeEyeId,surgeId);
  assert.equal(visualPlan.mode,'advantage');
  assert.equal((await preview(wild,{...visual,sightBased:false})).mode,'normal');
  const perceived = latest(await act(wild,{...visual,rolls:[3,17]}));
  assert.equal(perceived.original.total,17 + visualPlan.bonus);
  assert.equal(perceived.surgeEyeId,surgeId);
  await act(wild,{ability:'wild-surge-time',seconds:60,elapsedInGame:true});
  assert.equal((await view(wild)).checks.abilityCheck.visualSurge,false);

  const geniusActor = (await call('POST','/characters',{
    ...character('ranger',11,['artificer--flash-of-genius--lvl7']),
    _classes:[{class_id:'ranger',level:2},{class_id:'warlock',level:2},{class_id:'artificer',level:7}],
    _spells:[
      {spell_id:'hunters-mark',spellcasting_source:'ranger',is_prepared:1},
      {spell_id:'hex',spellcasting_source:'warlock',is_prepared:1},
    ],
  },201)).id;
  await act(geniusActor,{ability:'cast-spell',spellId:'hunters-mark',pool:'regular',slotLevel:1,
    targetMark:{target:'标记目标',eligibleCreature:true}});
  const search = (await view(geniusActor)).checks.abilityCheck.hunter;
  const selfCheck = latest(await act(geniusActor,roll('wis',{
    skill:'perception',markSearch:{...search,findingTarget:true},rolls:[4,10],
  })));
  const geniusView = await view(geniusActor);
  const ownWindow = geniusView.classActions.genius.checks.find((row: {id:string})=>row.id===selfCheck.id);
  assert.equal(ownWindow.target,undefined);
  const ownAdd = {ability:'flash-of-genius-after',source:{kind:'check',checkId:selfCheck.id,resultId:selfCheck.original.id},stillResolving:true};
  await act(geniusActor,{...ownAdd,otherTarget:{distance:10,visible:true}},400);
  const adjusted = latest(await act(geniusActor,ownAdd));
  assert.equal(adjusted.geniusResult?.total,selfCheck.original.total+2);
  await act(geniusActor,{ability:'cast-spell',spellId:'hex',pool:'pact',slotLevel:1,
    targetMark:{target:'对方守卫',eligibleCreature:true,hexAbility:'wis'}});
  const hexMark = state(await read(geniusActor)).classState.targetMark!;
  const otherCheck = latest(await act(geniusActor,{ability:'roll-hex-target-check',castId:hexMark.cast.id,
    target:hexMark.target,attribute:'wis',targetModifier:2,targetCanCheck:true,rolls:[4,10]}));
  const hexView = await view(geniusActor);
  const otherWindow = hexView.classActions.genius.checks.find((row: {id:string})=>row.id===otherCheck.id);
  assert.equal(otherWindow.target,'对方守卫');
  const otherAdd = {ability:'flash-of-genius-after',source:{kind:'check',checkId:otherCheck.id,resultId:otherCheck.original.id},stillResolving:true};
  await act(geniusActor,otherAdd,400);
  const otherAdjusted = latest(await act(geniusActor,{...otherAdd,otherTarget:{distance:15,visible:true}}));
  assert.equal(otherAdjusted.geniusResult?.total,otherCheck.original.total+2);

  const fighter = await call('POST','/characters',{
    ...character('fighter',11,['indomitable-1-use','danger-sense']),
    _classes:[{class_id:'fighter',level:9},{class_id:'barbarian',level:2}],
  },201);
  await act(fighter.id,{ability:'apply-self-effect',kind:'other',name:'被绳索束缚',conditions:['restrained']});
  const fightPlan = (await view(fighter.id)).savingThrows;
  assert.equal(fightPlan.modifierLimit,100);
  assert.equal(fightPlan.options.dex.modes.base.normal,'disadvantage');
  assert.equal(fightPlan.options.dex.modes.visible.normal,'normal');
  const fighterSave = await act(fighter.id,{ability:'roll-saving-throw',save:'dex',otherModifier:-4,rolls:[4,16]});
  const originalSave = state(fighterSave).history[0];
  assert.equal(originalSave.geniusSaveWindow?.dc,null);
  assert.equal(originalSave.total,4+fightPlan.options.dex.total-4);
  const linkedPlan = (await view(fighter.id)).savingThrows;
  assert.deepEqual(linkedPlan.latest,{id:originalSave.id,name:originalSave.name,nameEn:originalSave.nameEn,total:originalSave.total});
  assert.equal(linkedPlan.rerolls[0]?.nameEn, originalSave.nameEn);
  assert.deepEqual(linkedPlan.rerolls.map(({id,mode,dice}: {id:string;mode:string;dice:number[]})=>[id,mode,dice]),
    [[originalSave.id,'disadvantage',[4,16]]]);
  const rerolledFighter = await act(fighter.id,{
    ability:'indomitable',save:'dex',failedSave:true,sourceRollId:originalSave.id,dieIndex:0,roll:19,
  });
  const newRoll = state(rerolledFighter).history[0];
  assert.deepEqual(newRoll.rows[0].dice,[19,16]);
  assert.equal(newRoll.rows[0].bonus,originalSave.rows[0].bonus);
  assert.equal(newRoll.total,16+originalSave.rows[0].bonus);
  assert.equal(JSON.parse(rerolledFighter.feature_resources_json)['rule:fighter:indomitable'].used,1);
  assert.equal((await view(fighter.id)).savingThrows.rerolls.some((row: {id:string})=>row.id===originalSave.id),false);
  await act(fighter.id,{ability:'apply-self-effect',kind:'other',name:'被震慑',conditions:['stunned']});
  const stunned = (await view(fighter.id)).savingThrows;
  assert.equal(stunned.options.str.autoFail,true);
  assert.equal(stunned.options.dex.autoFail,true);
  assert.equal(stunned.options.con.autoFail,false);
  await act(fighter.id,{ability:'roll-saving-throw',save:'dex',otherModifier:1},400);
  await act(fighter.id,{ability:'roll-saving-throw',save:'con',rolls:[10]});

  await act(clockwork,{ability:'next-turn'});
  await act(clockwork,{ability:'start-own-turn'});
  await act(clockwork,{ability:'apply-self-effect',kind:'other',name:'束缚',conditions:['restrained']});
  const clockSavePlan = (await view(clockwork)).savingThrows;
  assert.ok(clockSavePlan.restoreBalance > 0);
  const restoredSave = state(await act(clockwork,{ability:'roll-saving-throw',save:'dex',otherModifier:6,
    restoreBalance:{visible:true},rolls:[9]})).history[0];
  assert.equal(restoredSave.mode,'normal');
  assert.ok(restoredSave.restoreBalanceId);
  assert.equal(restoredSave.total,9+6+clockSavePlan.options.dex.total);
  assert.equal((await view(clockwork)).savingThrows.restoreBalance,0);

  const alien = (await call('POST','/characters',
    character('sorcerer',6,['font-of-magic','aberrant-mind--psychic-defenses--lvl6'],'aberrant-mind'),201)).id;
  const mentalPlan = (await view(alien)).savingThrows;
  assert.equal(mentalPlan.psychicDefenses,true);
  assert.equal(mentalPlan.options.wis.modes.mental.normal,'advantage');
  assert.equal(mentalPlan.options.wis.modes.mental.disadvantage,'normal');
  const psychicSave = state(await act(alien,{ability:'roll-saving-throw',save:'wis',saveMode:'disadvantage',
    mentalEffect:'frightened',otherModifier:-1,rolls:[10]})).history[0];
  assert.equal(psychicSave.psychicDefense,'frightened');
  assert.equal(psychicSave.mode,'normal');

  const monk = await call('POST','/characters',character('monk',14,['ki','diamond-soul']),201);
  const monkSave = await act(monk.id,{ability:'roll-saving-throw',save:'wis',saveMode:'advantage',otherModifier:3,rolls:[7,13]});
  const monkPlan = (await view(monk.id)).savingThrows;
  const monkOriginal = state(monkSave).history[0];
  assert.equal(monkPlan.options.wis.proficiency,5);
  const monkResult = await act(monk.id,{
    ability:'diamond-soul',save:'wis',failedSave:true,sourceRollId:monkOriginal.id,dieIndex:1,roll:2,
  });
  assert.deepEqual(state(monkResult).history[0].rows[0].dice,[7,2]);
  assert.equal(state(monkResult).history[0].total,7+monkOriginal.rows[0].bonus);
  assert.equal(JSON.parse(monkResult.feature_resources_json)['rule:monk:ki'].used,1);
  const dyingMonk = await act(monk.id,{ability:'receive-damage',amount:50});
  assert.equal(dyingMonk.life_status,'dying');
  const deathView = await view(monk.id);
  assert.equal(deathView.deathSaves.diamondSoul,13);
  const revivedMonk = await act(monk.id,{ability:'diamond-soul',save:'death',failedSave:true,roll:20});
  assert.equal(revivedMonk.current_hp,1);
  assert.equal(JSON.parse(revivedMonk.feature_resources_json)['rule:monk:ki'].used,2);

  const saveFixture = process.env.DND_FLUTTER_SAVE_FIXTURE;
  if (saveFixture) writeFileSync(saveFixture,JSON.stringify({
    fighter:{character:fighterSave, plan:linkedPlan, stunned},
    clockwork:{plan:clockSavePlan, result:restoredSave},
    psychic:{plan:mentalPlan, result:psychicSave},
    monk:{character:monkSave, plan:monkPlan, deathView:{vitals:deathView.vitals,deathSaves:deathView.deathSaves}},
  }));

  const fixture = process.env.DND_FLUTTER_ABILITY_FIXTURE;
  if (fixture) writeFileSync(fixture,JSON.stringify({
    ranger:{view:rangerView, trackPlan, tracked},
    clockwork:{view:clockView, frustratedPlan, balancedPlan, failed, rerolled:latest(rerolled)},
    dragon:{view:dragonView, dragonPlan, negotiation},
    wild:{view:wildView, visualPlan, perceived},
    genius:{self:{checks:geniusView.checks,classActions:{genius:geniusView.classActions.genius}}, adjusted, otherCheck,
      otherPlan:hexView.classActions.genius},
  }));
  console.log('Desktop check and saving throw plans match live conditions, linked rerolls, resources and stored receipts');
} finally {
  worker.stdin.end();
  await closed;
  rmSync(directory,{recursive:true,force:true});
}
