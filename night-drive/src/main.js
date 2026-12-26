import * as THREE from 'three';
import { loadExternalConfig, deepMerge, normalizeConfig } from './config/ConfigSchema.js';
import { RoadSpline } from './world/RoadSpline.js';
import { SplineRoadGraph } from './world/spatial/SplineRoadGraph.js';
import { WorldBuilder } from './world/WorldBuilder.js';
import { BackdropPool } from './world/BackdropPool.js';
import { PoppyFieldSystem } from './world/PoppyFieldSystem.js';
import { TrafficManager } from './world/TrafficManager.js';
import { GameRuntime, bindKeyboard, bindEditorMessages } from './core/GameRuntime.js';
import { createGameServices, updateMovementKeys } from './core/GameServices.js';
import { CarPhysics } from './game/CarPhysics.js';
import { WalkController } from './game/WalkController.js';
import { PlayerSidearm } from './game/PlayerSidearm.js';
import { NukeSequence } from './world/NukeSequence.js';
import { GaussianNpcSystem } from './world/GaussianNpcSystem.js';
import { loadNpcCatalog } from './npc/NpcCatalog.js';
import {createSaveHandler,makeSave,applySavedEnvironment} from './save/SaveGame.js';

function scenarioNeedsWorldRebuild(prev, next) {
  const p = prev?.scenarios ?? {};
  const n = next?.scenarios ?? {};
  return JSON.stringify(p) !== JSON.stringify(n);
}

function splineProgressionChanged(prev, next) {
  const a=prev?.scenarios ?? {}, b=next?.scenarios ?? {};
  return ['sequence','initialScenario','lockCurrentScenario','biomeLengthMeters','transitionLengthMeters']
    .some(key=>JSON.stringify(a[key])!==JSON.stringify(b[key]));
}

function backdropPoolNeedsRebuild(prev, next) {
  const p = prev?.backdropPool ?? {};
  const n = next?.backdropPool ?? {};
  return (
    p.lateralExtentMeters !== n.lateralExtentMeters ||
    p.terrainReliefHeight !== n.terrainReliefHeight ||
    p.cityFillDensity !== n.cityFillDensity ||
    p.forestFillDensity !== n.forestFillDensity
  );
}

async function initGame(initialConfig) {
  const npcCatalog = await loadNpcCatalog('./npc.json');
  let currentConfig = initialConfig;

  const runtime = new GameRuntime(currentConfig);
  const {renderer, scene:worldScene, cockpitScene, camera:worldCamera, cockpitCamera, pipeline} = runtime;
  worldScene.fog = new THREE.FogExp2(0x101412, 0.0012);

  const worldAmb = new THREE.AmbientLight(0x16241a, 0.75);
  worldScene.add(worldAmb);

  const worldDirLight = new THREE.DirectionalLight(0x9ab5be, 0.35);
  worldDirLight.position.set(-0.4, 1.0, 0.3);
  worldScene.add(worldDirLight);

  const camCfg = currentConfig.camera ?? {};

  const services = createGameServices(runtime, currentConfig);
  const {scenario:scenarioManager, environment:envCycle, weather, cockpit, player:playerCarMesh, audio, music:musicPlayer} = services;
  const spline = new RoadSpline(currentConfig, scenarioManager);
  const routeGraph = new SplineRoadGraph(spline);
  const world = new WorldBuilder(worldScene, spline, scenarioManager, currentConfig);
  const backdropPool = new BackdropPool(worldScene, spline, scenarioManager, currentConfig);
  const poppyField = new PoppyFieldSystem(worldScene, spline, scenarioManager, currentConfig);
  const traffic = new TrafficManager(worldScene, spline, scenarioManager, currentConfig);
  const physics = new CarPhysics(spline, currentConfig);
  const walkCtrl = new WalkController(spline, scenarioManager, currentConfig);
  const sidearm = new PlayerSidearm(cockpitScene, worldScene);
  const nuke = new NukeSequence(worldScene, currentConfig);
  const npcSystem = new GaussianNpcSystem(worldScene, spline, scenarioManager, currentConfig, npcCatalog);
  const initSt = scenarioManager.getStateAt(0);
  if (initSt.oncomingWeight > 0.5) {
    physics.resetToSpawn(currentConfig, 0, 1.8);
  }

  let lastCarState = null;
  let lastEnvState = null;
  let baseOpticsPasses = currentConfig.optics?.cockpitBlurPasses ?? 4;
  let baseOpticsSpread = currentConfig.optics?.cockpitBlurSpread ?? 1.52;
  let currentFov = camCfg.fov ?? 54;
  let lastNpcStats = { total: 0, friendly: 0, hostile: 0, nearby: 0, splatsRendered: 0 };
  let lastLightningTime = -99;

  function applyLiveConfig(nextCfg) {
    const prevCfg = currentConfig;
    try { currentConfig = normalizeConfig(deepMerge(currentConfig, nextCfg)); } catch (error) { console.warn('Configuración inválida:', error.message); return; }
    runtime.applyConfig(currentConfig);
    baseOpticsPasses = currentConfig.optics?.cockpitBlurPasses ?? 4;
    baseOpticsSpread = currentConfig.optics?.cockpitBlurSpread ?? 1.52;

    const newFov = currentConfig.camera?.fov ?? 54;
    if (Math.abs(worldCamera.fov - newFov) > 1e-3 && sidearm.adsBlend < 0.05) {
      currentFov = newFov;
      worldCamera.fov = newFov;
      worldCamera.updateProjectionMatrix();
      cockpitCamera.fov = newFov;
      cockpitCamera.updateProjectionMatrix();
    }

    scenarioManager.applyConfig(currentConfig);
    envCycle.applyConfig(currentConfig, false);
    weather.applyConfig(currentConfig);

    const roadChanged = spline.applyConfig(currentConfig, scenarioManager);
    const scenarioPropsChanged = scenarioNeedsWorldRebuild(prevCfg, currentConfig);
    const poolPropsChanged = backdropPoolNeedsRebuild(prevCfg, currentConfig);
    const signsChanged = prevCfg.world?.roadSignsEnabled !== currentConfig.world?.roadSignsEnabled ||
      prevCfg.world?.roadSignSpacingMeters !== currentConfig.world?.roadSignSpacingMeters;
    if (roadChanged || scenarioPropsChanged || signsChanged) {
      if (!roadChanged && splineProgressionChanged(prevCfg,currentConfig)) {
        spline.rebuild();
      }
      routeGraph.invalidate();
      world.rebuildGeometry();
      backdropPool.rebuildAll();
      poppyField.rebuildAll();
      npcSystem.rebuildAmbientPopulation();
    } else if (poolPropsChanged) {
      backdropPool.rebuildAll();
    }
    world.applyConfig(currentConfig);
    backdropPool.applyConfig(currentConfig);
    poppyField.applyConfig(currentConfig);
    traffic.applyConfig(currentConfig, walkCtrl.mode === 'walking' ? walkCtrl.walkS : physics.s);
    cockpit.applyConfig(currentConfig);
    pipeline.applyConfig(currentConfig);
    physics.applyConfig(currentConfig);
    walkCtrl.applyConfig(currentConfig);
    audio.applyConfig(currentConfig);
    musicPlayer.applyConfig(currentConfig);
    nuke.applyConfig(currentConfig);
    npcSystem.applyConfig(currentConfig);
    if (currentConfig.npcAi?.allowPlayerSidearm === false) {
      sidearm.holster();
    }
  }

  function releasePointerLockIfAny() {
    if (document.pointerLockElement === renderer.domElement && document.exitPointerLock) {
      document.exitPointerLock();
    }
  }

  function jumpToScenario(targetId, nextCfg) {
    if (nextCfg) {
      try { currentConfig = normalizeConfig(deepMerge(currentConfig, nextCfg)); }
      catch (error) { console.warn('Configuración inválida:', error.message); return; }
      runtime.applyConfig(currentConfig);
      baseOpticsPasses = currentConfig.optics?.cockpitBlurPasses ?? 4;
      baseOpticsSpread = currentConfig.optics?.cockpitBlurSpread ?? 1.52;
    }
    releasePointerLockIfAny();
    sidearm.holster();
    walkCtrl.resetToDriving();
    scenarioManager.applyConfig(currentConfig);
    spline.applyConfig(currentConfig, scenarioManager);
    spline.rebuild();
    routeGraph.invalidate();
    world.rebuildGeometry();
    world.applyConfig(currentConfig);
    backdropPool.rebuildAll();
    backdropPool.applyConfig(currentConfig);
    poppyField.rebuildAll();
    poppyField.applyConfig(currentConfig);

    const jumpS = scenarioManager.getJumpSForScenario(targetId);
    spline.ensureAhead(jumpS + 2000);
    const dstState = scenarioManager.getStateAt(jumpS);
    const lat = dstState.oncomingWeight > 0.5 ? 1.8 : -1.8;

    physics.resetToSpawn(currentConfig, jumpS, lat);
    traffic.resetToSpawn(currentConfig, jumpS);
    npcSystem.applyConfig(currentConfig);
    npcSystem.rebuildAmbientPopulation();
    cockpit.applyConfig(currentConfig);
    pipeline.applyConfig(currentConfig);
    walkCtrl.applyConfig(currentConfig);
    audio.applyConfig(currentConfig);
    musicPlayer.applyConfig(currentConfig);
    if (nuke.detonated || nuke.ended) {
      nuke.applyConfig(currentConfig);
      nuke.reset();
    } else {
      nuke.applyConfig(currentConfig);
    }
    lastCarState = physics.update(0, { w: false, a: false, s: false, d: false }, traffic.vehicles);
  }

  function respawnAtSpawn(nextCfg) {
    if (nextCfg) {
      try { currentConfig = normalizeConfig(deepMerge(currentConfig, nextCfg)); }
      catch (error) { console.warn('Configuración inválida:', error.message); return; }
      runtime.applyConfig(currentConfig);
      baseOpticsPasses = currentConfig.optics?.cockpitBlurPasses ?? 4;
      baseOpticsSpread = currentConfig.optics?.cockpitBlurSpread ?? 1.52;
    }
    releasePointerLockIfAny();
    sidearm.holster();
    walkCtrl.resetToDriving();
    scenarioManager.applyConfig(currentConfig);
    envCycle.applyConfig(currentConfig, true);
    spline.applyConfig(currentConfig, scenarioManager);
    spline.rebuild();
    routeGraph.invalidate();
    world.rebuildGeometry();
    world.applyConfig(currentConfig);
    backdropPool.rebuildAll();
    backdropPool.applyConfig(currentConfig);
    poppyField.rebuildAll();
    poppyField.applyConfig(currentConfig);

    const st0 = scenarioManager.getStateAt(0);
    const lat = st0.oncomingWeight > 0.5 ? 1.8 : -1.8;
    physics.resetToSpawn(currentConfig, 0, lat);
    traffic.resetToSpawn(currentConfig, 0);
    npcSystem.applyConfig(currentConfig);
    npcSystem.clearAll();
    cockpit.applyConfig(currentConfig);
    pipeline.applyConfig(currentConfig);
    walkCtrl.applyConfig(currentConfig);
    audio.applyConfig(currentConfig);
    musicPlayer.applyConfig(currentConfig);
    nuke.applyConfig(currentConfig);
    nuke.reset();
    lastCarState = physics.update(0, { w: false, a: false, s: false, d: false }, traffic.vehicles);
  }

  function unlockAudioAndMusic() {
    audio.unlock();
    if (audio.initialized && audio.ctx) {
      musicPlayer.attachAudioContext(audio.ctx);
      musicPlayer.tryStartPlayback();
    }
  }

  function fireSidearmShot() {
    if (walkCtrl.mode !== 'walking' || !sidearm.drawn || nuke.ended) return;
    if (!sidearm.fire(worldCamera.position, worldCamera.quaternion)) return;
    unlockAudioAndMusic();
    audio.playSidearmShot();
    const rayDir = new THREE.Vector3(0, 0, -1).applyQuaternion(worldCamera.quaternion).normalize();
    npcSystem.onWeaponFired(worldCamera.position, worldCamera.position, rayDir, audio);
  }

  function talkToNearbyNpc() {
    if (nuke.ended) return;
    unlockAudioAndMusic();
    const camFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(worldCamera.quaternion).normalize();
    return npcSystem.tryTalkToNearest(
      worldCamera.position,
      camFwd,
      walkCtrl.mode === 'walking' && sidearm.drawn,
      audio
    );
  }

  const saveHandler = createSaveHandler('procedural', () => {
    if (nuke.enabled && nuke.phase !== 'countdown' && nuke.phase !== 'idle') throw Error('No se puede guardar durante la explosión nuclear.');
    const npcs=npcSystem.npcs.map(n=>({id:n.id,s:n.s,lat:n.lat,baseLat:n.baseLat,yaw:n.yaw,walkPhase:n.walkPhase,stateTimer:n.stateTimer,greetTimer:n.greetTimer,voiceCooldown:n.voiceCooldown,hp:n.hp,hitFlash:n.hitFlash,threatX:n.lastKnownPlayerPos.x,threatY:n.lastKnownPlayerPos.y,threatZ:n.lastKnownPlayerPos.z,archetype:n.archetype,state:n.state,walkDir:n.walkDir,isCustom:n.isCustom,sectorIdx:n.sectorIdx,hostileBehavior:n.hostileBehavior}));
    const vehicles=traffic.vehicles.map(v=>({type:v.type,dir:v.dir,brightTails:v.brightTails,silverBody:v.silverBody,aiState:v.aiState,s:v.s,laneOffset:v.laneOffset,speedMps:v.speedMps,baseSpeedMps:v.baseSpeedMps,blockedTime:v.blockedTime,hornCooldown:v.hornCooldown,targetLane:v.targetLane,parkTimer:v.parkTimer}));
    return makeSave('procedural',{...currentConfig,world:{...currentConfig.world,mode:'procedural'}},envCycle,
      {mode:walkCtrl.mode,car:{s:physics.s,latOffset:physics.latOffset,headingOffset:physics.headingOffset,speedMps:physics.speedMps},
        walk:{s:walkCtrl.walkS,lat:walkCtrl.walkLat,yaw:walkCtrl.walkYaw,pitch:walkCtrl.walkPitch}},
      {dynamics:{catalog:npcSystem.catalog,npcs,vehicles,sectors:[...npcSystem.builtSectors],nukeElapsed:nuke.elapsed}});
  }, save => {
    respawnAtSpawn(save.config);
    const car=save.player.car, walk=save.player.walk;
    physics.s=car.s;physics.latOffset=car.latOffset;physics.headingOffset=car.headingOffset;physics.speedMps=car.speedMps;
    walkCtrl.walkS=walk.s;walkCtrl.walkLat=walk.lat;walkCtrl.walkYaw=walk.yaw;walkCtrl.walkPitch=walk.pitch;walkCtrl.mode=save.player.mode;
    walkCtrl.walkVel.set(0,0,0);
    traffic._clearAll();for(const v of save.dynamics.vehicles){traffic._addVehicle({s:v.s,laneOffset:v.laneOffset,targetSpeedMph:v.baseSpeedMps/0.44704,type:v.type,brightTails:v.brightTails,silverBody:v.silverBody,dir:v.dir});const record=traffic.vehicles.at(-1);Object.assign(record,{speedMps:v.speedMps,baseSpeedMps:v.baseSpeedMps,aiState:v.aiState,blockedTime:v.blockedTime,hornCooldown:v.hornCooldown,targetLane:v.targetLane,parkTimer:v.parkTimer});}
    npcSystem.applyCatalog(save.dynamics.catalog);
    for(const n of save.dynamics.npcs){const record=npcSystem._createNpcRecord({id:n.id,s:n.s,lat:n.lat,archetypeKey:n.archetype,walkDir:n.walkDir,sectorIdx:n.sectorIdx,isCustom:n.isCustom,hostileBehavior:n.hostileBehavior});
      for(const key of ['baseLat','yaw','walkPhase','stateTimer','greetTimer','voiceCooldown','hp','hitFlash','state'])record[key]=n[key];record.lastKnownPlayerPos.set(n.threatX,n.threatY,n.threatZ);npcSystem.npcs.push(record);if(n.isCustom)npcSystem.customNpcs.push(record);
    }
    npcSystem.builtSectors=new Set(save.dynamics.sectors);npcSystem._customIdSeq=1+Math.max(0,...npcSystem.customNpcs.map(n=>Number(n.id.match(/^custom-(\d+)$/)?.[1])||0));
    nuke.elapsed=save.dynamics.nukeElapsed;
    applySavedEnvironment(envCycle,save.environment);
    lastCarState=physics.update(0,{w:false,a:false,s:false,d:false},[]);
  });
  const handleExternalMessage = (data) => {
    if (!data || typeof data !== 'object') return;
    if (data.type === 'NIGHT_DRIVE_SAVE_REQUEST') { saveHandler(data); return; }
    if (data.type === 'NIGHT_DRIVE_CONFIG_UPDATE' && data.config) {
      applyLiveConfig(data.config);
    } else if (data.type === 'NIGHT_DRIVE_NPC_CATALOG' && data.catalog) {
      try { npcSystem.applyCatalog(data.catalog); } catch (e) { console.warn('Catálogo NPC inválido:', e.message); }
    } else if (data.type === 'NIGHT_DRIVE_RESPAWN') {
      respawnAtSpawn(data.config);
    } else if (data.type === 'NIGHT_DRIVE_JUMP_SCENARIO' && data.scenarioId) {
      jumpToScenario(data.scenarioId, data.config);
    } else if (data.type === 'NIGHT_DRIVE_SET_TIME' && typeof data.hour === 'number') {
      envCycle.setHour(data.hour);
    } else if (data.type === 'NIGHT_DRIVE_SPAWN_NPC') {
      const isWalk = walkCtrl.mode === 'walking';
      const viewS = isWalk ? walkCtrl.walkS : physics.s;
      const yaw = isWalk ? walkCtrl.walkYaw : 0;
      const opts = {
        distanceAhead: isWalk ? 6.2 : 14.0,
        ...(data.options || {}),
      };
      const res = npcSystem.spawnCustomNpcAhead(viewS, yaw, opts);
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({ type: 'NIGHT_DRIVE_SPAWN_NPC_RESULT', result: res }, location.origin);
      }
    } else if (data.type === 'NIGHT_DRIVE_CLEAR_NPCS') {
      npcSystem.clearCustomNpcs();
    } else if (data.type === 'NIGHT_DRIVE_TALK_NPC') {
      const res = talkToNearbyNpc();
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({ type: 'NIGHT_DRIVE_TALK_RESULT', result: res }, location.origin);
      }
    } else if (data.type === 'NIGHT_DRIVE_TRIGGER_LIGHTNING') {
      unlockAudioAndMusic();
      weather.triggerLightningNow();
    } else if (data.type === 'NIGHT_DRIVE_MUSIC_NEXT') {
      unlockAudioAndMusic();
      musicPlayer.nextTrack();
    } else if (data.type === 'NIGHT_DRIVE_MUSIC_TOGGLE') {
      unlockAudioAndMusic();
      musicPlayer.togglePlayPause();
    } else if (data.type === 'NIGHT_DRIVE_MUSIC_RESCAN') {
      musicPlayer.discoverTracks(true).then((tracks) => {
        if (tracks.length > 0 && audio.initialized && audio.ctx) {
          musicPlayer.attachAudioContext(audio.ctx);
          musicPlayer.tryStartPlayback();
        }
      });
    } else if (data.type === 'NIGHT_DRIVE_FOCUS') {
      window.focus();
      renderer.domElement.focus();
    } else if (data.type === 'NIGHT_DRIVE_KEY' && typeof data.key === 'string') {
      handleKey({ key: data.key, repeat: Boolean(data.repeat) }, Boolean(data.down));
    }
  };

  // An embedded preview receives Studio commands directly; listening to the same
  // broadcast as well executes jumps, respawns and spawns twice. Standalone tabs
  // continue receiving live config over BroadcastChannel.
  bindEditorMessages(handleExternalMessage, ['night-drive-npc', ...(window.parent === window ? ['night-drive-config'] : [])]);

  const input = { w: false, a: false, s: false, d: false, adsKey: false, adsMouse: false };
  const handleKey = (e, down) => {
    const k = updateMovementKeys(input, e, down);
    if (k === 'q') input.adsKey = down;

    if (down && !e.repeat && !nuke.ended) {
      if (k === 'f' && lastCarState && walkCtrl.canEnterCar(lastCarState, worldCamera.position)) {
        if (walkCtrl.mode === 'walking') {
          releasePointerLockIfAny();
          sidearm.holster();
        }
        walkCtrl.toggleEnterExit(lastCarState, worldCamera.position, worldCamera.quaternion);
      } else if (k === '1' && walkCtrl.mode === 'walking') {
        sidearm.toggle(currentConfig.npcAi?.allowPlayerSidearm !== false);
      } else if (k === 't') {
        talkToNearbyNpc();
      } else if (k === 'm') {
        musicPlayer.nextTrack();
      } else if (k === 'n') {
        musicPlayer.togglePlayPause();
      }
    }
    if (down) unlockAudioAndMusic();
  };

  bindKeyboard(handleKey, () => {
    input.w = input.a = input.s = input.d = input.adsKey = input.adsMouse = false;
    walkCtrl.mouseDragging = false;
  });
  window.addEventListener('contextmenu', (e) => e.preventDefault());

  window.addEventListener('mousedown', (e) => {
    unlockAudioAndMusic();
    if (walkCtrl.mode !== 'walking') return;
    if (e.target !== renderer.domElement && document.pointerLockElement !== renderer.domElement) return;

    if (e.button === 2) {
      input.adsMouse = true;
    } else if (e.button === 0) {
      walkCtrl.mouseDragging = true;
      if (sidearm.drawn) {
        fireSidearmShot();
      }
    }

    if (
      document.pointerLockElement !== renderer.domElement &&
      renderer.domElement.requestPointerLock
    ) {
      try {
        const maybePromise = renderer.domElement.requestPointerLock();
        if (maybePromise && typeof maybePromise.catch === 'function') {
          maybePromise.catch(() => {});
        }
      } catch {
        // Pointer lock optional
      }
    }
  });

  window.addEventListener('mouseup', (e) => {
    if (e.button === 2) input.adsMouse = false;
    if (e.button === 0) walkCtrl.mouseDragging = false;
  });

  window.addEventListener('mousemove', (e) => {
    if (walkCtrl.mode !== 'walking') return;
    if (document.pointerLockElement === renderer.domElement || walkCtrl.mouseDragging) {
      const dx = THREE.MathUtils.clamp(e.movementX || 0, -60, 60);
      const dy = THREE.MathUtils.clamp(e.movementY || 0, -60, 60);
      walkCtrl.onMouseDelta(dx, dy);
    }
  });

  document.addEventListener('pointerlockchange', () => {
    walkCtrl.pointerLocked = document.pointerLockElement === renderer.domElement;
  });

  window.__NIGHT_DRIVE_STATE__ = () => ({
    mode: walkCtrl.mode,
    s: Math.round(walkCtrl.mode === 'walking' ? walkCtrl.walkS : physics.s),
    scenario: scenarioManager.getStateAt(walkCtrl.mode === 'walking' ? walkCtrl.walkS : physics.s).primaryId,
    weather: lastEnvState?.weatherName ?? 'Overcast',
    rainAmount: Number((lastEnvState?.rainAmount ?? 0).toFixed(2)),
    lightningAgoSec: Number((performance.now() * 0.001 - lastLightningTime).toFixed(2)),
    sidearmDrawn: sidearm.drawn,
    adsBlend: Number(sidearm.adsBlend.toFixed(2)),
    npcs: lastNpcStats,
    npcProfiles: npcSystem.catalog.profiles.map(p => p.id),
    roadNodes: routeGraph.graph.nodes.size,
    roadEdges: routeGraph.graph.edges.length,
    trainVisible: Array.from(world.chunks.values()).some(g => g.children.some(o => o.userData.railCrossing && o.railTrain.visible)),
    railCrossings: Array.from(world.chunks.values()).flatMap(g => g.children.filter(o => o.userData.railCrossing).map(o => ({s:o.userData.railS, trainX:o.railTrain.position.x, visible:o.railTrain.visible}))),
    pylons: Array.from(world.chunks.values()).reduce((n, g) => n + g.children.filter(o => o.userData.powerPylon).length, 0),
    railSections: Array.from(world.chunks.values()).reduce((n, g) => n + g.children.filter(o => o.userData.railCrossing).length, 0),
    roadSigns: Array.from(world.chunks.values()).reduce((n, g) => n + g.children.filter(o => o.userData.roadSign).length, 0),
    music: musicPlayer.getStatus(),
  });

  let lastTelemetryAt = 0;
  let lastTelemetryMode = walkCtrl.mode;
  let lastTelemetryNukePhase = 'idle';

  const _seatPos = new THREE.Vector3();
  const _seatQuat = new THREE.Quaternion();
  const _invSeatQuat = new THREE.Quaternion();
  const _deltaPos = new THREE.Vector3();
  const _deltaQuat = new THREE.Quaternion();
  const _camFwd = new THREE.Vector3();
  const _camRight = new THREE.Vector3();
  const _carTailPos = new THREE.Vector3();
  const _noInput = { w: false, a: false, s: false, d: false };
  const _carPose = {
    pos: new THREE.Vector3(),
    fwd: new THREE.Vector3(),
    right: new THREE.Vector3(),
    tailPos: new THREE.Vector3(),
    isParked: false,
  };

  if (window.parent && window.parent !== window) {
    window.parent.postMessage({ type: 'NIGHT_DRIVE_READY', config: currentConfig }, location.origin);
  }


  function animate({now, realDt, dt}) {
    const simDt = nuke.ended ? 0 : dt;
    const activeInput = nuke.ended ? _noInput : input;

    const visibleTraffic = traffic.vehicles;
    const carState = physics.update(simDt, activeInput, visibleTraffic, {
      autoPark: walkCtrl.isAutoParkingCar(),
      trafficWorld: traffic,
    });
    lastCarState = carState;

    const view = walkCtrl.update(simDt, activeInput, carState, visibleTraffic, {trafficWorld: traffic});
    spline.ensureAhead(view.viewS + 1600);
    routeGraph.update(view.viewS);
    const scenarioState = scenarioManager.getStateAt(view.viewS);
    const envState = envCycle.update(simDt, scenarioState);
    lastEnvState = envState;

    _camFwd.set(0, 0, -1).applyQuaternion(view.camQuat).normalize();
    _camRight.set(1, 0, 0).applyQuaternion(view.camQuat).normalize();

    const nukeState = nuke.update(simDt, view.camPos, _camFwd, now);
    if (nukeState.ended) {
      releasePointerLockIfAny();
    }

    const lightningState = weather.update(
      simDt,
      view.camPos,
      _camFwd,
      _camRight,
      view.mode === 'driving' ? carState.speedMps : 0.6,
      envState
    );
    if (lightningState.justStruck && !nuke.ended) {
      lastLightningTime = now;
      audio.triggerThunder(lightningState.distanceMeters, lightningState.thunderVolume);
    }

    const nFlash = nukeState.flashIntensity;
    const nAsh = nukeState.ashDarkness;
    const nBlack = nukeState.blackout;
    const nVis = Math.max(0.0, 1.0 - nBlack);
    const lFlash = (lightningState.flash ?? 0) * nVis;

    // Modulate exterior ambient & directional overcast lighting + scene fog dynamically
    worldAmb.intensity = (envState.ambientStrength + nFlash * 1.45 + lFlash * 0.95) * nVis;
    worldAmb.color.setRGB(0.09, 0.14, 0.11).lerp(envState.skyHorizon, 0.55);
    if (lFlash > 0.02) {
      worldAmb.color.lerp(new THREE.Color(0.75, 0.86, 1.0), Math.min(0.8, lFlash * 0.6));
    }
    if (nFlash > 0.02) {
      worldAmb.color.lerp(new THREE.Color(1.0, 0.88, 0.72), Math.min(1.0, nFlash * 0.65));
    }

    worldDirLight.intensity =
      (0.25 + envState.daylightFactor * 1.15 + envState.duskFactor * 0.45 + nFlash * 3.8 + lFlash * 2.4) * nVis;
    worldDirLight.color.copy(envState.skyHorizon).lerp(new THREE.Color(0xd2dde0), 0.45);
    if (nFlash > 0.02 && nukeState.groundZeroDir) {
      worldDirLight.position.set(
        nukeState.groundZeroDir.x,
        0.22,
        nukeState.groundZeroDir.z
      );
      worldDirLight.color.lerp(new THREE.Color(1.0, 0.93, 0.78), Math.min(1.0, nFlash * 0.85));
    } else if (lFlash > 0.05 && lightningState.dir) {
      worldDirLight.position.copy(lightningState.dir);
      worldDirLight.color.lerp(new THREE.Color(0.82, 0.91, 1.0), Math.min(0.95, lFlash * 0.8));
    } else {
      worldDirLight.position.set(-0.4, 1.0, 0.3);
    }

    worldScene.fog.color.copy(envState.fogColor);
    if (lFlash > 0.02) {
      worldScene.fog.color.lerp(new THREE.Color(0.62, 0.74, 0.92), Math.min(0.65, lFlash * 0.42));
    }
    if (nFlash > 0.02) {
      worldScene.fog.color.lerp(new THREE.Color(0.95, 0.84, 0.66), Math.min(0.82, nFlash * 0.48));
    }
    if (nAsh > 0.01) {
      worldScene.fog.color.lerp(new THREE.Color(0.045, 0.036, 0.030), Math.min(0.95, nAsh));
    }
    if (nBlack > 0.01) {
      worldScene.fog.color.multiplyScalar(nVis);
    }

    const mistyW = envState.mistyWeight ?? 0;
    const pylonW = envState.pylonWeight ?? 0;
    worldScene.fog.density =
      0.00075 +
      envState.fogDensity * 0.00095 +
      mistyW * 0.0086 +
      pylonW * 0.0020 +
      nAsh * 0.0095;

    // Update parked player exterior car model (visible during exit/walk/enter)
    playerCarMesh.update(
      view.carMeshVisible,
      carState.carGroundPos,
      carState.lookFwd,
      carState.carRight,
      view.doorOpenRad,
      envState,
      carState.isBraking
    );

    _carTailPos
      .copy(carState.carGroundPos)
      .addScaledVector(carState.carRight, 0.26)
      .addScaledVector(carState.lookFwd, -2.25)
      .addScaledVector(carState.roadUp, 0.7);
    _carPose.pos.copy(carState.eyePos);
    _carPose.fwd.copy(carState.lookFwd);
    _carPose.right.copy(carState.carRight);
    _carPose.tailPos.copy(_carTailPos);
    _carPose.isParked = view.carMeshVisible;

    let pedestrian = null;
    if (view.mode === 'walking') {
      const f = spline.getFrameAt(walkCtrl.walkS);
      const foot = f.pos.clone().addScaledVector(f.right, walkCtrl.walkLat);
      const projection = routeGraph.project(foot.x, foot.z, {hintS:walkCtrl.walkS, height:foot.y});
      pedestrian = projection ? {s:projection.s, lat:projection.lat} : {s:walkCtrl.walkS, lat:walkCtrl.walkLat};
    }
    traffic.update(simDt, carState.s, carState.latOffset, carState.speedMps, envState, view.viewS, view.camPos, pedestrian, audio);
    world.update(
      view.viewS,
      view.camPos,
      _camFwd,
      _camRight,
      visibleTraffic,
      envState,
      now,
      _carPose,
      nukeState
    );
    backdropPool.update(view.viewS, view.camPos, envState, now);
    poppyField.update(
      view.viewS,
      view.camPos,
      now,
      envState,
      _carPose,
      view.walkFootPos,
      view.walkMoveDir,
      view.mode === 'walking' || view.mode === 'entering',
      nukeState
    );

    lastNpcStats = npcSystem.update(
      simDt,
      view.viewS,
      view.camPos,
      view.camQuat,
      carState,
      view.mode === 'walking',
      view.mode === 'walking' && sidearm.drawn,
      envState,
      now,
      audio
    );

    const walkMoving = !nuke.ended && view.mode === 'walking' && (input.w || input.s);
    const sidearmOut = sidearm.update(
      simDt,
      view.mode === 'walking' && !nuke.ended,
      input.adsMouse || input.adsKey,
      envState,
      now,
      walkMoving
    );

    const isDrivingOrDoor = view.mode !== 'walking';
    cockpit.cockpitRoot.visible = isDrivingOrDoor;
    cockpit.hudRoot.visible = isDrivingOrDoor;
    if (isDrivingOrDoor) {
      cockpit.update(simDt, carState, envState, now, view.doorOpenRad, view.cockpitOpacity, nukeState, lFlash);
      currentConfig.optics.cockpitBlurPasses = baseOpticsPasses;
      currentConfig.optics.cockpitBlurSpread = baseOpticsSpread;
    } else if (sidearm.drawn) {
      const bp = sidearm.getBlurParams();
      currentConfig.optics.cockpitBlurPasses = bp.passes;
      currentConfig.optics.cockpitBlurSpread = bp.spread;
    } else {
      currentConfig.optics.cockpitBlurPasses = baseOpticsPasses;
      currentConfig.optics.cockpitBlurSpread = baseOpticsSpread;
    }

    audio.update(
      nuke.ended ? 0 : carState.speedMph,
      carState.rpm,
      envState.rainAmount,
      view.mode === 'walking',
      view.carDistMeters,
      Boolean(view.inMeadow),
      walkMoving,
      nukeState
    );
    musicPlayer.update(view.mode === 'walking', view.carDistMeters, view.doorOpenRad, nukeState);

    // Dynamic ADS FOV when aiming sidearm on foot
    const baseFov = currentConfig.camera?.fov ?? 54;
    const targetFov =
      view.mode === 'walking' && sidearm.drawn
        ? THREE.MathUtils.lerp(baseFov, 41, sidearmOut.adsFactor)
        : baseFov;
    if (Math.abs(targetFov - currentFov) > 0.02) {
      currentFov += (targetFov - currentFov) * Math.min(1, 11.5 * dt);
      worldCamera.fov = currentFov;
      worldCamera.updateProjectionMatrix();
      cockpitCamera.fov = currentFov;
      cockpitCamera.updateProjectionMatrix();
    }

    worldCamera.position.copy(view.camPos);
    worldCamera.quaternion.copy(view.camQuat);

    // Apply physical shockwave camera rattle when blast front slams past camera
    const camShake = nukeState.cameraShake;
    if (camShake > 0.002) {
      const sx = (Math.sin(now * 57.3) + Math.cos(now * 89.1) * 0.5) * 0.065 * camShake;
      const sy = (Math.cos(now * 63.7) + Math.sin(now * 107.0) * 0.5) * 0.052 * camShake;
      worldCamera.position.addScaledVector(_camRight, sx);
      worldCamera.position.y += sy;
      worldCamera.rotateZ(Math.sin(now * 44.0) * 0.022 * camShake);
      worldCamera.rotateX(Math.cos(now * 51.0) * 0.015 * camShake);
    }

    // Keep cockpit hazePlane and cockpitCamera aligned to seat even as camera moves out the door
    walkCtrl.computeSeatCameraPose(carState, _seatPos, _seatQuat);
    cockpit.hudRoot.position.copy(_seatPos);
    cockpit.hudRoot.quaternion.copy(_seatQuat);

    if (view.mode === 'walking') {
      cockpitCamera.position.set(0, 0, 0);
      cockpitCamera.quaternion.identity();
    } else if (view.mode === 'driving') {
      cockpitCamera.position.set(
        camShake > 0.002 ? Math.sin(now * 57.3) * 0.028 * camShake : 0,
        camShake > 0.002 ? Math.cos(now * 63.7) * 0.022 * camShake : 0,
        0
      );
      cockpitCamera.rotation.set(
        -carState.pitch * 0.35 + Math.cos(now * 51.0) * 0.015 * camShake,
        -carState.steerNorm * 0.004,
        -carState.roll * 0.45 + Math.sin(now * 44.0) * 0.022 * camShake
      );
    } else if (view.cockpitOpacity > 0.002) {
      _invSeatQuat.copy(_seatQuat).invert();
      _deltaPos.copy(view.camPos).sub(_seatPos).applyQuaternion(_invSeatQuat);
      _deltaQuat.copy(_invSeatQuat).multiply(view.camQuat);
      cockpitCamera.position.copy(_deltaPos);
      cockpitCamera.quaternion.copy(_deltaQuat);
    }

    const activeCockpitOpacity =
      view.mode === 'walking' ? (sidearm.drawn ? 1.0 : 0.0) : view.cockpitOpacity;

    pipeline.render(
      worldScene,
      worldCamera,
      cockpitScene,
      cockpitCamera,
      envState,
      now,
      activeCockpitOpacity,
      view.windshieldRainFactor,
      nukeState
    );

    // Release dense spline samples far behind the player; old locations remain
    // reconstructible from sparse checkpoints for saved games and Studio jumps.
    spline.trimBehind(Math.min(view.viewS, physics.s));

    // Send live status telemetry only to parent editor (zero UI in game viewport!)
    if (
      window.parent &&
      window.parent !== window &&
      (view.mode !== lastTelemetryMode ||
        nukeState.phase !== lastTelemetryNukePhase ||
        now - lastTelemetryAt > 0.25)
    ) {
      lastTelemetryAt = now;
      lastTelemetryMode = view.mode;
      lastTelemetryNukePhase = nukeState.phase;
      const mStat = musicPlayer.getStatus();
      const bWeight = (scenarioState.weights.townStreet ?? 0) + (scenarioState.weights.downtown ?? 0) + (scenarioState.weights.sunsetStreet ?? 0) + (scenarioState.weights.urbanRail ?? 0);
      window.parent.postMessage(
        {
          type: 'NIGHT_DRIVE_TELEMETRY',
          telemetry: {
            hour: envState.timeOfDay,
            phaseName: envState.phaseName,
            weatherName: envState.weatherName,
            headlightsOn: envState.headlightFactor > 0.25 && !nuke.ended,
            wetness: envState.wetness,
            scenarioId: scenarioState.primaryId,
            nextScenarioId: scenarioState.secondaryId,
            blend: scenarioState.blend,
            distanceM: Math.round(view.viewS),
            playerMode: view.mode,
            nukeEnabled: nukeState.enabled,
            nukePhase: nukeState.phase,
            nukeRemainingSec: nukeState.remainingSec,
            nukeEnded: nukeState.ended,
            buildingsNearby: bWeight > 0.18,
            npcTotal: lastNpcStats.total,
            npcFriendly: lastNpcStats.friendly,
            npcHostile: lastNpcStats.hostile,
            musicHasTracks: mStat.hasTracks,
            musicTrack: mStat.currentTrack,
            musicPlaying: mStat.playing,
            lightningEnabled: currentConfig.weather?.lightningEnabled !== false,
          },
        },
        location.origin
      );
    }
  }

  runtime.start(animate);
}

const bootConfig = await loadExternalConfig('./config.json');
const modeParam = new URLSearchParams(location.search).get('mode');
const selectedMode = ['fixed','procedural','sandbox'].includes(modeParam) ? modeParam : bootConfig.world?.mode;
if (selectedMode === 'fixed' || selectedMode === 'sandbox') {
  const { initFixedGame } = await import('./level/FixedGame.js');
  await initFixedGame(bootConfig, selectedMode);
} else {
  await initGame(bootConfig);
}
