# Night Drive Studio 1.0.0 — MVP

Experiencia de conducción y exploración nocturna en navegador, con editor de parámetros en tiempo real. Esta entrega define un **producto mínimo viable**: el recorrido procedural es la experiencia principal; el mapa fijo, el sandbox 2D y sus editores están incluidos con las limitaciones indicadas más abajo. No es una simulación vial completa ni una reproducción exacta de las fotografías.

## Inicio rápido

1. Descomprimí la carpeta completa, conservando su estructura.
2. Con **Python 3** instalado, ejecutá `Iniciar-Windows.bat` en Windows o `Iniciar-macOS-Linux.sh` desde una terminal en macOS/Linux. También podés ejecutar `python3 iniciar.py` (en Windows, `py -3 iniciar.py`).
3. Se abrirá `http://127.0.0.1:8000/editor.html`. Dejá abierta la ventana del servidor mientras jugás. Para detenerlo, usá Ctrl+C.
4. Seleccioná **Procedural**, hacé clic en la vista o en **WASD** y conducí con W/A/S/D. **F** permite bajar y volver a entrar cerca de la puerta del conductor. El botón **?** abre la guía rápida.

El servidor incluido usa solo la biblioteca estándar de Python y escucha en la propia computadora. Si el puerto está ocupado: `python3 iniciar.py --port 8001`. Un servidor HTTP estático alternativo también sirve; desde la carpeta del proyecto se puede usar `python3 -m http.server 8000`. No se requiere Node.js, instalación de paquetes ni compilación para jugar. No abras `index.html` con `file://`: los módulos y archivos JSON necesitan HTTP.

Se necesita un navegador de escritorio moderno con **WebGL** y aceleración gráfica, teclado y ratón. La prueba automatizada de esta entrega se realizó en Chromium de escritorio con renderizado por software; otros navegadores, GPU, sistemas operativos y móviles no han sido certificados. Para evitar exponer el servidor a terceros, no cambies la dirección de escucha a una interfaz de red pública.

## Abrir y jugar

- **Studio:** `editor.html`, con vista del juego, parámetros, preajustes, selección de modo y partidas.
- **Juego sin interfaz:** `index.html`, o botón **JUGAR** de Studio. Abre el modo seleccionado con el `config.json` guardado; los cambios de Studio que aún no se hayan guardado no están garantizados al abrir una nueva pestaña.
- **Ayuda:** `ayuda.html`.
- **Editor de niveles:** `level_editor.html`, también accesible desde **LEVEL** en Studio.
- **Editor de NPC:** `NPCeditor.html`, accesible desde la pestaña NPC.

El juego mantiene la vista limpia, sin marcadores ni HUD. Algunos parámetros de Studio conservan nombres en inglés. Los efectos de rayos y del evento nuclear contienen destellos; ambos pueden desactivarse.

### Controles

| Acción | Control |
|---|---|
| Conducir, frenar y marcha atrás | W/A/S/D o flechas |
| Salir del auto / entrar cerca de la puerta | F |
| Caminar | W/S; A/D giran o desplazan según el control del ratón |
| Mirar a pie | Clic en la vista para capturar el puntero; Esc para liberarlo |
| Hablar con un NPC cercano | T |
| Desenfundar/guardar el arma a pie | 1 |
| Apuntar / disparar | Q o botón derecho / botón izquierdo |
| Música siguiente / pausa | M / N |

El navegador puede requerir una tecla o clic para habilitar el audio y la captura del puntero. En Studio, si el teclado no responde, pulsá **WASD** para enfocar la vista.

## Modos y alcance

- **Procedural:** ruta longitudinal generativa con diez escenarios, sus transiciones, ciclo día/noche, clima, tráfico básico, NPC y pradera de amapolas interactiva. En **ESC** están los saltos por escenario; en la lista de preajustes hay opciones para el atardecer y el viaducto con tren. El ciclo de hora es independiente de la elección de escenario.
- **Fijo:** mapa de circulación libre cargado de `level.json`; permite pintar carreteras, edificios y árboles o importar OSM desde Level Editor.
- **Sandbox 2D:** cuadrícula infinita determinista, con cruces transitables, edificios, árboles y adaptaciones de los diez paisajes. En MUN elegí el paisaje individual o la secuencia cinematográfica. Los botones 🌳+ y 🌳− editan árboles; se guardan con la partida.

Los modos fijo y sandbox usan una red vial y controladores diferentes del recorrido procedural. La IA es básica; el tráfico 2D frena y puede tocar bocina, pero no reproduce todas las maniobras del tráfico procedural. Las colisiones son aproximadas, sin daños ni simulación física completa. El sandbox conserva la cuadrícula y mezcla geometría por sectores: no replica todos los detalles, parámetros ni transiciones del mundo original. El agua es visual, no navegable; parte de la vegetación y los postes son decorativos y no colisionan. Los NPC son figuras estilizadas generadas con splats, no reconstrucciones fotogramétricas de personas reales. Sus respuestas y navegación son simplificadas.

Los semáforos opcionales de fijo y sandbox se crean solo en ciertos cruces; el jugador decide si obedecerlos. Las calles OSM se aproximan a un solo nivel: no se importan relaciones complejas, puentes, sentidos ni restricciones de giro. La descarga de OSM requiere Internet, envía las coordenadas elegidas al servicio y depende de su disponibilidad. La importación local funciona sin Internet. Datos de OpenStreetMap © OpenStreetMap contributors, licencia ODbL; verificá las condiciones antes de redistribuirlos.

## Studio y archivos JSON

Las pestañas compactas son **CLM** (clima y evento), **NPC**, **ESC** (escenarios), **FIS** (física), **FX** (óptica) y **MUN** (mundo). Los cambios se aplican a la vista previa; el botón **↻** reinicia la sesión. Para conservar los parámetros al volver a abrir el proyecto, usá **SAVE JSON** o **SAVE AS...** y reemplazá el `config.json` de la carpeta. Si el navegador solo descarga el archivo, movelo manualmente. **Load JSON** carga otro archivo; **Reset** vuelve a la configuración cargada. Los parámetros principales se leen del JSON externo, que se valida antes de aplicarse; un archivo inicial inválido utiliza valores de respaldo y deja un aviso en la consola.

En sandbox, el `config.json` incluido selecciona la revisión visual 4. Las partidas y configuraciones anteriores que especifican las revisiones 1–3 las conservan; las antiguas sin revisión usan v1. Un cambio de paisaje puede ser rechazado si deja al jugador o al auto dentro de un obstáculo. Los preajustes de paisaje en sandbox conservan su semilla, radio, tamaño de sector y revisión.

### Partidas

Los botones de la barra **SAVE** son distintos de los de configuración:

- **💾** guarda manualmente en IndexedDB; hay una ranura por modo.
- **📂** carga la ranura del modo seleccionado.
- **⬇** exporta la partida como JSON; **⬆** importa una partida del mismo modo.

No hay autoguardado. Los datos del navegador pertenecen a la dirección y al puerto utilizados; borrar datos del sitio puede eliminarlos. Exportá copias para conservarlas o moverlas. La carga restaura la configuración guardada en la partida. No se permite guardar durante la detención solicitada para salir, la transición de puerta ni desde el inicio de la explosión nuclear. El formato se mantiene como `night-drive-save-v1`; no hay conversión automática de partidas entre modos.

### Editor de niveles y NPC

En Level Editor, elegí una herramienta y arrastrá sobre el lienzo; **Probar en juego** envía el nivel a una pestaña del modo fijo abierta en el mismo origen. **Guardar level.json** lo guarda o descarga: reemplazá el archivo del proyecto para usarlo al reiniciar. El editor permite importar `.osm`/XML o JSON OSM local, o solicitar una zona online. Consultá los límites del importador en la sección de modos.

En NPC Editor podés crear y modificar perfiles, figura, animación y comportamiento. **Aplicar en juego** actualiza temporalmente pestañas abiertas del mismo origen; para mantenerlos, guardá el catálogo como `npc.json` en la carpeta del proyecto. El juego lee ese archivo al iniciar. Si falta o es inválido, usa perfiles de respaldo.

### Música

Copiá los MP3 que tengas derecho a usar en `music/`. El navegador debe permitir la reproducción después de una interacción. M cambia de pista y N pausa/reanuda. Con servidores que no ofrecen listado de directorio, editá `music/playlist.json`, por ejemplo:

```json
{"tracks": ["tema-1.mp3", "tema-2.mp3"]}
```

En Studio, la sección de audio permite volver a buscar las pistas. No se incluye música de terceros.

## Rendimiento y problemas frecuentes

- Si va lento, en **FX → Resolución interna** probá 0,5–0,75 y reducí los pases de desenfoque; en **MUN** reducí el radio de sectores y la cantidad de tráfico. Cerrá otras pestañas que usen WebGL. El ajuste se aplica en vivo y se guarda en `config.json`.
- Si la pantalla está negra o aparece un error de inicio, comprobá el servidor HTTP, WebGL y la aceleración gráfica. El error de inicio se muestra solo cuando falla el juego, no como HUD permanente.
- Si no se escuchan sonidos, interactuá con el juego y revisá el volumen del navegador y de Studio. La carpeta de música puede estar vacía.
- Si un archivo no se conserva al recargar, verificá que se haya reemplazado el JSON en la carpeta del servidor; las descargas por sí solas no lo modifican.
- El acceso a archivos, audio, IndexedDB, WebGL y sincronización entre pestañas depende de los permisos y capacidades del navegador.

## Pruebas y créditos

Con el servidor activo, abrí `tests/` para la suite sin dependencias y `tests/integration.html` para probar exportación/importación y salida/entrada en los tres modos. La integración no sobrescribe las ranuras del navegador. La entrega fue comprobada con 75 pruebas automatizadas, pruebas de interfaz de guardado/importación, carga de los diez escenarios en procedural y sandbox, pintura y guardado de nivel, importación OSM local y edición/guardado de NPC. Son pruebas puntuales, no certifican rendimiento prolongado ni todos los sistemas. El registro técnico histórico está en `INFORME_TECNICO.md`.

Three.js r187 está incluido localmente bajo licencia MIT; ver `vendor/LICENSE-three.txt`. Las imágenes de referencia y la música del usuario no forman parte de este ejecutable.
