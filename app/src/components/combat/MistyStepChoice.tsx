import type {useMistyStep} from './useMistyStep';
import {combatInput} from './styles';
export function MistyStepChoice({draft:d,zh}:{draft:ReturnType<typeof useMistyStep>;zh:boolean}){
 if(!d.active)return null;
 return <div data-testid="misty-step-landing" className="space-y-2"><p>{zh?'迷踪步落点位面：':'Misty Step destination plane: '}{d.plane}</p><label>{zh?'落点':'Destination'}<input data-testid="misty-step-to" className={combatInput} maxLength={160} value={d.to} onChange={e=>{d.setTo(e.target.value);d.setConfirmed(false);}}/></label><label>{zh?'距离（尺，最多30）':'Distance (ft, up to 30)'}<input data-testid="misty-step-feet" className={combatInput} type="number" min={0} max={30} value={d.feet} onChange={e=>{d.setFeet(e.target.value);d.setConfirmed(false);}}/></label><label className="flex min-h-11 gap-2"><input data-testid="misty-step-confirm" type="checkbox" checked={d.confirmed} onChange={e=>d.setConfirmed(e.target.checked)}/>{zh?'确认落点可见、未被占据且位于当前位面':'Confirm a visible, unoccupied destination on your current plane'}</label></div>;
}
