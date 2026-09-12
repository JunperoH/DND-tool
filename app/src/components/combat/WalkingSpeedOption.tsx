export function WalkingSpeedOption({zh,value,onChange}:{zh:boolean;value:boolean;onChange:(value:boolean)=>void}){
 return <label className="flex min-h-11 items-center gap-2"><input data-testid="walking-speed-option" type="checkbox" checked={value} onChange={e=>onChange(e.target.checked)}/>{zh?'改用步行速度攀爬／游泳，计入额外移动消耗':'Use walking speed to climb / swim, including extra movement cost'}</label>;
}
