import * as THREE from 'three';
import { GaussianNpcSystem } from '../world/GaussianNpcSystem.js';
import { loadNpcCatalog, normalizeCatalog } from './NpcCatalog.js';

const $=id=>document.getElementById(id);
let catalog=await loadNpcCatalog('./npc.json'), selected=0, fileHandle=null, pose='idle', dirty=false;
const channel=typeof BroadcastChannel!=='undefined'?new BroadcastChannel('night-drive-npc'):null;
const status=(text,error=false)=>{ $('status').textContent=text; $('status').classList.toggle('error',error); };
const fmt=n=>Number(n).toFixed(2).replace(/\.00$/,'').replace(/(\.\d)0$/,'$1');
const pathGet=(obj,path)=>path.split('.').reduce((a,k)=>a[k],obj);
function pathSet(obj,path,val){const a=path.split('.');const k=a.pop();a.reduce((o,x)=>o[x],obj)[k]=val;}
const sections=[
  {title:'Identidad',fields:[{path:'name',label:'Nombre',type:'text',maxLength:60},{path:'weight',label:'Frecuencia de aparición',type:'range',min:0,max:10,step:.1}]},
  {title:'Figura y vestuario',fields:[{path:'figure.height',label:'Altura',type:'range',min:.65,max:1.4,step:.01},{path:'figure.width',label:'Anchura',type:'range',min:.65,max:1.5,step:.01},...['coat:Abrigo','pants:Pantalón','skin:Piel','hair:Cabello','accent:Detalle'].map(x=>{let [p,label]=x.split(':');return {path:`figure.${p}`,label,type:'color'}})]},
  {title:'Animación',fields:[{path:'animation.stride',label:'Amplitud de piernas',type:'range',min:0,max:2,step:.05},{path:'animation.armSwing',label:'Movimiento de brazos',type:'range',min:0,max:2,step:.05},{path:'animation.tempo',label:'Ritmo de paso',type:'range',min:0,max:2,step:.05}]},
  {title:'Comportamiento',fields:[{path:'behavior.speedMultiplier',label:'Velocidad al caminar ×',type:'range',min:0,max:2.5,step:.05},{path:'behavior.hostilityRadiusMultiplier',label:'Detección de amenaza ×',type:'range',min:0,max:3,step:.1},{path:'behavior.talkRadiusMultiplier',label:'Distancia para hablar ×',type:'range',min:0,max:3,step:.1},{path:'behavior.panicMultiplier',label:'Velocidad de pánico ×',type:'range',min:0,max:2,step:.1},{path:'behavior.pitch',label:'Tono de voz',type:'range',min:.5,max:2,step:.05},{path:'behavior.hostileBehavior',label:'Respuesta ante amenaza',type:'select',options:[['inherit','Usar ajuste de Studio'],['retaliate_flee','Advertir y huir'],['confront','Confrontar'],['panic','Huir']]},{path:'behavior.reactToWeapons',label:'Reacciona a armas',type:'checkbox'},{path:'behavior.reactToCars',label:'Reacciona a conducción peligrosa',type:'checkbox'},{path:'behavior.friendly',label:'Saluda al conversar',type:'checkbox'}]}
];
function renderList(){
 $('profiles').innerHTML=''; $('count').textContent=`${catalog.profiles.length} / 32`;
 catalog.profiles.forEach((p,i)=>{const b=document.createElement('button');b.className='profile'+(i===selected?' active':'');b.type='button';const sw=document.createElement('span');sw.className='swatch';sw.style.background=p.figure.coat;const label=document.createElement('span');const name=document.createElement('b');name.textContent=p.name;const sub=document.createElement('small');sub.textContent=`${p.id} · peso ${fmt(p.weight)}`;label.append(name,sub);b.append(sw,label);b.onclick=()=>{selected=i;pose='idle';render();};$('profiles').append(b);});
 $('stageName').textContent=catalog.profiles[selected].name;
 $('remove').disabled=catalog.profiles.length===1;
}
function renderForm(){
 const form=$('form');form.innerHTML='';const profile=catalog.profiles[selected];
 for(const section of sections){const group=document.createElement('section');group.className='group';const h=document.createElement('h3');h.textContent=section.title;group.append(h);
 for(const f of section.fields){const row=document.createElement('div');row.className='field';const label=document.createElement('label');const id='field-'+f.path.replace('.','-');label.htmlFor=id;label.textContent=f.label;let input;
 if(f.type==='select'){input=document.createElement('select');for(const [v,t] of f.options){const opt=document.createElement('option');opt.value=v;opt.textContent=t;input.append(opt);}}
 else{input=document.createElement('input');input.type=f.type;if(f.maxLength)input.maxLength=f.maxLength;if(f.type==='range'){input.min=f.min;input.max=f.max;input.step=f.step;}}
 input.id=id;input.dataset.path=f.path;if(f.type==='checkbox')input.checked=pathGet(profile,f.path);else input.value=pathGet(profile,f.path);
 row.append(label);if(f.type==='range'){const wrap=document.createElement('div');wrap.className='range';const out=document.createElement('output');out.textContent=fmt(input.value);wrap.append(input,out);row.append(wrap);}else row.append(input);
 input.addEventListener('input',()=>{const val=f.type==='checkbox'?input.checked:f.type==='range'?Number(input.value):input.value;pathSet(profile,f.path,val);if(f.type==='range')row.querySelector('output').textContent=fmt(val);dirty=true;renderList();refreshPreview();status('Cambios sin guardar · guardá npc.json para usarlos al iniciar el juego.');});group.append(row);}
 form.append(group);}
}
function render(){renderList();renderForm();refreshPreview();}
function newId(base){let i=1, id=base;while(catalog.profiles.some(p=>p.id===id))id=`${base.slice(0,35)}-${i++}`;return id;}
$('add').onclick=()=>{if(catalog.profiles.length>=32)return status('Máximo 32 perfiles.',true);const p=structuredClone(catalog.profiles[0]);p.id=newId('nuevo');p.name='Nuevo personaje';catalog.profiles.push(p);selected=catalog.profiles.length-1;dirty=true;render();status('Nuevo perfil creado. Guardá npc.json para conservarlo.');};
$('duplicate').onclick=()=>{if(catalog.profiles.length>=32)return status('Máximo 32 perfiles.',true);const p=structuredClone(catalog.profiles[selected]);p.id=newId(p.id);p.name=p.name+' copia';catalog.profiles.push(p);selected=catalog.profiles.length-1;dirty=true;render();status('Perfil duplicado.');};
$('remove').onclick=()=>{if(catalog.profiles.length<=1)return;if(!confirm('¿Eliminar este perfil?'))return;catalog.profiles.splice(selected,1);selected=Math.min(selected,catalog.profiles.length-1);dirty=true;render();status('Perfil eliminado.');};
function parseText(text){const next=normalizeCatalog(JSON.parse(text));catalog=next;selected=0;pose='idle';dirty=false;render();}
$('open').onclick=async()=>{try{if(window.showOpenFilePicker){const [h]=await window.showOpenFilePicker({multiple:false,types:[{description:'JSON',accept:{'application/json':['.json']}}]});const f=await h.getFile();if(f.size>2*1024*1024)throw Error('El archivo supera 2 MB.');parseText(await f.text());fileHandle=h;status('Archivo abierto. Guardar escribirá en el archivo seleccionado.');}else $('fileInput').click();}catch(e){if(e.name!=='AbortError')status('No se pudo abrir: '+e.message,true);}};
$('fileInput').onchange=async e=>{const f=e.target.files[0];if(!f)return;try{if(f.size>2*1024*1024)throw Error('El archivo supera 2 MB.');parseText(await f.text());fileHandle=null;status('Archivo abierto. Al guardar se descargará npc.json; reemplazalo en el proyecto.');}catch(err){status('JSON inválido: '+err.message,true)}e.target.value='';};
$('save').onclick=async()=>{try{catalog=normalizeCatalog(catalog);const contents=JSON.stringify(catalog,null,2)+'\n';if(!fileHandle && window.showSaveFilePicker)fileHandle=await window.showSaveFilePicker({suggestedName:'npc.json',types:[{description:'JSON',accept:{'application/json':['.json']}}]});if(fileHandle){const w=await fileHandle.createWritable();await w.write(contents);await w.close();status('Archivo guardado. Para conservarlo en el juego, asegurate de elegir el npc.json de la carpeta del proyecto.');}else{const blob=new Blob([contents],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='npc.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);status('Descargado npc.json. Reemplazá el archivo del proyecto para usarlo al iniciar.');}dirty=false;renderList();}catch(e){if(e.name!=='AbortError')status('No se pudo guardar: '+e.message,true);}};
$('apply').onclick=()=>{try{const validated=normalizeCatalog(catalog);if(!channel)return status('Este navegador no admite sincronización entre pestañas. Guardá npc.json y recargá el juego.',true);channel.postMessage({type:'NIGHT_DRIVE_NPC_CATALOG',catalog:validated});status('Aplicado a las pestañas del juego abiertas. Guardá npc.json para conservarlo.');}catch(e){status(e.message,true)}};
for(const btn of document.querySelectorAll('[data-pose]'))btn.onclick=()=>{pose=btn.dataset.pose;refreshPreview();};
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue='';}});

// Real game renderer and animation system, with a stationary local preview spline.
const host=$('viewport'),scene=new THREE.Scene();scene.fog=new THREE.FogExp2(0x16211b,.004);
const renderer=new THREE.WebGLRenderer({antialias:true,alpha:true});renderer.setPixelRatio(Math.min(devicePixelRatio||1,2));renderer.setClearColor(0x000000,0);host.prepend(renderer.domElement);
const camera=new THREE.PerspectiveCamera(38,1,.1,100);camera.position.set(0,1.25,4.5);camera.lookAt(0,1.05,0);
const ground=new THREE.Mesh(new THREE.CircleGeometry(1.15,64),new THREE.MeshBasicMaterial({color:0x6a8664,transparent:true,opacity:.24,side:THREE.DoubleSide}));ground.rotation.x=-Math.PI/2;ground.position.y=-.025;scene.add(ground);
const f={pos:new THREE.Vector3(),right:new THREE.Vector3(1,0,0),fwd:new THREE.Vector3(0,0,-1),up:new THREE.Vector3(0,1,0),yaw:Math.PI};
const spline={roadHalfWidth:-1.85,getFrameAt:()=>f};const scenario={getStateAt:()=>({weights:{townStreet:1,downtown:0}})};
const config={npcAi:{enabled:true,density:0,walkSpeedMps:1.35,hostilityRadius:18,panicSpeedMult:2.4,talkRadius:8.5,splatPointScale:1,splatSoftness:1}};
const sys=new GaussianNpcSystem(scene,spline,scenario,config,catalog);
const car={carGroundPos:new THREE.Vector3(100,0,100),lookFwd:new THREE.Vector3(0,0,-1),speedMph:0,s:0};
const environment={headlightFactor:0,daylightFactor:.85,duskFactor:.4};
function refreshPreview(){sys.applyCatalog(catalog);const p=catalog.profiles[selected];sys.spawnCustomNpcAhead(0,0,{forceAnywhere:true,archetype:p.id,distanceAhead:0,side:1});const npc=sys.npcs[0];npc.state=pose;npc.stateTimer=10000;npc.lastKnownPlayerPos.copy(camera.position);}
function resize(){const w=host.clientWidth,h=host.clientHeight;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();}new ResizeObserver(resize).observe(host);resize();render();status('npc.json cargado. Los cambios aún no se guardan automáticamente.');
let last=performance.now();function tick(now){requestAnimationFrame(tick);const dt=Math.min(.05,(now-last)/1000);last=now;sys.update(dt,0,camera.position,camera.quaternion,car,false,false,environment,now/1000,null);renderer.render(scene,camera);}requestAnimationFrame(tick);
