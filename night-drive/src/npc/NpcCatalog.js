// Shared data contract for the game and NPC editor; no server or build step required.
const baseFigure = {height:1, width:1, coat:'#384048', pants:'#21242b', skin:'#8f6b57', hair:'#1f1a14', accent:'#753d33'};
const baseAnimation = {stride:1, armSwing:1, tempo:1};
const baseBehavior = {speedMultiplier:1, hostilityRadiusMultiplier:1, talkRadiusMultiplier:1, panicMultiplier:1, hostileBehavior:'inherit', reactToWeapons:true, reactToCars:true, friendly:true, pitch:1};
export const DEFAULT_CATALOG = {version:1, profiles:[
  {id:'local', name:'Residente', weight:1, figure:{...baseFigure}, animation:{...baseAnimation}, behavior:{...baseBehavior}},
  {id:'commuter', name:'Viajero nocturno', weight:1, figure:{...baseFigure,coat:'#292e38',pants:'#1a1c24',skin:'#85614d',hair:'#14120f',accent:'#475761'}, animation:{...baseAnimation,tempo:1.08}, behavior:{...baseBehavior,pitch:0.92}},
  {id:'guard', name:'Seguridad', weight:1, figure:{...baseFigure,coat:'#24302b',pants:'#171c1a',skin:'#7a5945',hair:'#171412',accent:'#8a7033',width:1.1}, animation:{...baseAnimation}, behavior:{...baseBehavior,pitch:0.84,hostileBehavior:'confront'}},
  {id:'nightwalker', name:'Caminante nocturno', weight:1, figure:{...baseFigure,coat:'#4d2e33',pants:'#1f1f24',skin:'#94705e',hair:'#33241a',accent:'#7a7557'}, animation:{...baseAnimation}, behavior:{...baseBehavior,pitch:1.18}}
]};
const bound=(x,def,min,max)=>Number.isFinite(Number(x))?Math.max(min,Math.min(max,Number(x))):def;
const color=(x,def)=>typeof x==='string' && /^#[0-9a-f]{6}$/i.test(x)?x.toLowerCase():def;
export function normalizeCatalog(input) {
  if (input?.version !== undefined && input.version !== 1) throw new Error('Versión de catálogo NPC no compatible.');
  if (!input || !Array.isArray(input.profiles) || input.profiles.length === 0) throw new Error('El JSON debe contener al menos un perfil en profiles.');
  if (input.profiles.length > 32) throw new Error('Máximo: 32 perfiles.');
  const seen=new Set();
  const profiles=input.profiles.map((raw,i)=>{
    if (!raw || typeof raw !== 'object') throw new Error(`Perfil ${i+1} inválido.`);
    const id=String(raw.id||'').trim();
    if (!/^[a-z0-9][a-z0-9_-]{0,39}$/.test(id) || seen.has(id)) throw new Error(`ID inválido o repetido: ${id || '(vacío)'}. Usá letras minúsculas, números, guion o guion bajo.`);
    seen.add(id);
    const f=raw.figure||{}, a=raw.animation||{}, b=raw.behavior||{};
    const figure={height:bound(f.height,1,.65,1.4),width:bound(f.width,1,.65,1.5)};
    for(const key of ['coat','pants','skin','hair','accent']) figure[key]=color(f[key],baseFigure[key]);
    return {id,name:String(raw.name||id).slice(0,60),weight:bound(raw.weight,1,0,10),figure,
      animation:{stride:bound(a.stride,1,0,2),armSwing:bound(a.armSwing,1,0,2),tempo:bound(a.tempo,1,0,2)},
      behavior:{speedMultiplier:bound(b.speedMultiplier,1,0,2.5), hostilityRadiusMultiplier:bound(b.hostilityRadiusMultiplier,1,0,3),talkRadiusMultiplier:bound(b.talkRadiusMultiplier,1,0,3),panicMultiplier:bound(b.panicMultiplier,1,0,2),hostileBehavior:['inherit','retaliate_flee','confront','panic'].includes(b.hostileBehavior)?b.hostileBehavior:'inherit',reactToWeapons:b.reactToWeapons!==false,reactToCars:b.reactToCars!==false,friendly:b.friendly!==false,pitch:bound(b.pitch,1,.5,2)}};
  });
  return {version:1,profiles};
}
export async function loadNpcCatalog(url='./npc.json') {
  try {const response=await fetch(url,{cache:'no-store'});if(!response.ok)throw new Error(`HTTP ${response.status}`);return normalizeCatalog(await response.json());}
  catch(e){console.warn('No se pudo cargar npc.json; se utilizan perfiles de respaldo:',e.message);return structuredClone(DEFAULT_CATALOG);}
}
