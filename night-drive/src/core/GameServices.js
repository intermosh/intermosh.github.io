import { ScenarioManager } from "../world/ScenarioManager.js";
import { EnvironmentCycle } from "../world/EnvironmentCycle.js";
import { WeatherSystem } from "../world/WeatherSystem.js";
import { CockpitBuilder } from "../cockpit/CockpitBuilder.js";
import { PlayerCarMesh } from "../game/PlayerCarMesh.js";
import { AmbientAudio } from "../audio/AmbientAudio.js";
import { CarMusicPlayer } from "../audio/CarMusicPlayer.js";

// Mode-independent presentation, atmosphere and audio services. Mode-specific
// world providers and controllers remain separate until their capabilities match.
export function createGameServices(runtime, config) {
  const { scene, cockpitScene } = runtime;
  const scenario = new ScenarioManager(config),
    environment = new EnvironmentCycle(config);
  const weather = new WeatherSystem(scene, config),
    cockpit = new CockpitBuilder(scene, cockpitScene, config);
  const player = new PlayerCarMesh(scene),
    audio = new AmbientAudio(config),
    music = new CarMusicPlayer(config);
  music.discoverTracks().then((tracks) => {
    if (tracks.length > 0 && audio.initialized && audio.ctx) {
      music.attachAudioContext(audio.ctx);
      music.tryStartPlayback();
    }
  });
  return { scenario, environment, weather, cockpit, player, audio, music };
}

export function updateMovementKeys(input, event, down) {
  const k = event.key.toLowerCase();
  if (k === "w" || event.key === "ArrowUp") input.w = down;
  if (k === "s" || event.key === "ArrowDown") input.s = down;
  if (k === "a" || event.key === "ArrowLeft") input.a = down;
  if (k === "d" || event.key === "ArrowRight") input.d = down;
  return k;
}
