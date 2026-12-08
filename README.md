# KREOVA PWA 0.7.4

KREOVA — Open Creative Ecosystem. Aplicación web progresiva estática para GitHub Pages.

## Novedades 0.7.4
- KREOVA Enhance: superresolución IA 4× mediante Real-ESRGAN General x4v3 (ONNX Runtime Web).
- El modelo se descarga bajo demanda y se almacena en una base IndexedDB independiente (`kreova-ai-models`).
- Ajustes locales de enfoque, suavizado aproximado, iluminación y saturación.
- Exportación PNG local.
- Mantiene KREOVA Convert, proyectos, biblioteca multimedia y base `kreova-local` sin cambios de versión ni esquema.

## Instalación/actualización en GitHub Pages
1. Descomprime el ZIP.
2. Sube los archivos que están dentro de `KREOVA/` a la raíz del repositorio, reemplazando los anteriores.
3. Espera la publicación de GitHub Pages y abre KREOVA con conexión para actualizar la caché.
4. En KREOVA Enhance, descarga el modelo IA la primera vez; la descarga del modelo ya no depende de cargar previamente ONNX Runtime. Después se conserva en IndexedDB para uso sin conexión (el motor ONNX Runtime Web se carga desde CDN y requiere conectividad si no está ya en caché del navegador).

## Privacidad y limitaciones
- Las imágenes se procesan en el dispositivo; no se envían a un backend. El modelo se obtiene desde Hugging Face y ONNX Runtime Web desde jsDelivr.
- Real-ESRGAN genera una salida 4× y puede inventar detalles plausibles; no recupera información perdida de forma exacta.
- Para proteger la memoria, el módulo limita la entrada IA a 1.2 megapíxeles. El procesamiento puede ser lento o no funcionar en dispositivos con memoria limitada.
- La opción de perfil sirve como preferencia de flujo; el modelo integrado es el modelo general, no un modelo de restauración facial dedicado. La restauración facial dedicada (GFPGAN) no se incluye en esta versión.
- Los controles de suavizado, enfoque, iluminación y color son filtros locales convencionales, no modelos generativos de IA.
- La primera descarga necesita Internet. El modelo guardado permanece en IndexedDB; la disponibilidad offline del runtime depende de que el navegador haya conservado su recurso CDN.
- Los modelos conservan licencias propias. Real-ESRGAN General x4v3: BSD-3-Clause. ONNX Runtime Web: MIT.

## Arquitectura
- Sin backend.
- PWA y Service Worker.
- Proyectos y recursos: IndexedDB existente `kreova-local` (DB_VERSION 3, sin migración).
- Pesos IA: IndexedDB independiente `kreova-ai-models`.


## Correcciones 0.7.4
- Si la ejecución de Real-ESRGAN falla en WebGPU, Enhance cambia automáticamente a WASM.
- Se reconoce la salida del modelo tanto en formato NHWC como NCHW, evitando interpretar incorrectamente sus dimensiones.
- La biblioteca de proyectos y su IndexedDB no se modifican.


## 0.7.4 — Enhance por bloques

- Real-ESRGAN procesa imágenes por bloques de 256 px con solapamiento para reducir picos de memoria.
- Se comprueba que cada bloque produzca salida 4× y que el lienzo final mida exactamente cuatro veces el original.
- Límite de entrada: 2 megapíxeles; límite de salida: 36 megapíxeles para proteger dispositivos móviles.
- Si WebGPU falla durante un bloque, se reintenta con WASM.


## KREOVA Enhance 0.7.7
- La carga de Enhance utiliza `createImageBitmap` sobre el archivo seleccionado para leer y procesar sus dimensiones originales, con alternativa de decodificación mediante `Image`.
- La interfaz informa las dimensiones reales del archivo fuente y la resolución 4× esperada.
- Antes de exportar se verifica que la salida conserve exactamente cuatro veces el ancho y el alto del original; si no coincide, se cancela la exportación.
- Se mantiene Real-ESRGAN por bloques y el fallback WebGPU → WASM.
- Límite actual para superresolución IA: 2 MP de entrada y 36 MP de salida para dispositivos móviles.


## KREOVA 0.7.7 — Enhance
- Muestra las dimensiones exactas del archivo seleccionado y la salida 4× esperada.
- Advierte cuando el archivo parece una miniatura.
- No reduce automáticamente la imagen original antes de IA.
- Reduce el uso de memoria al aplicar los ajustes visuales finales.
- Mantiene el límite de seguridad móvil de 2 MP para entrada IA.


## KREOVA Enhance 0.7.7
- Panel de diagnóstico al final de la página Enhance: estado, dimensiones de entrada/salida, motor, bloques, WebGPU, conectividad y último error.
- Inferencia Real-ESRGAN en mosaicos de tamaño fijo 256×256; los bordes se rellenan para evitar tensores parciales incompatibles.
- Mosaicos solapados con recorte calculado a partir de la posición real, incluida la última columna/fila.
- Alternativa WASM si WebGPU falla durante la inicialización o la inferencia.
- Filtros finales aplicados por pequeños bloques sobre el mismo lienzo para reducir memoria.
- Verificación estricta de dimensiones 4× antes de exportar.


## KREOVA PWA 0.7.8 — selector de imagen y diagnóstico

- Enhance ofrece dos rutas en Android: selector de galería y selector genérico de archivos.
- Para evitar que el proveedor de fotos entregue una copia reducida, se puede abrir el selector de archivos y buscar el original en `DCIM/Camera` o `Pictures`.
- El panel de diagnóstico registra nombre, tamaño, tipo MIME, dimensiones y método de selección.
- KREOVA procesa exactamente los píxeles que recibe; no puede reconstruir la resolución original si Android o el proveedor de galería entrega una copia reducida.
- No se modifica ni reinicializa la base IndexedDB `kreova-local`.

## KREOVA PWA 0.8.0 — KREOVA Voice 0.1

Se incorpora el primer módulo funcional de KREOVA Voice:

- Grabación desde el micrófono mediante MediaRecorder (requiere HTTPS o localhost y permiso del usuario).
- Importación de archivos de audio admitidos por el navegador.
- Reproducción del audio seleccionado.
- Recorte por punto inicial y final.
- Ajuste de volumen de salida.
- Exportación del fragmento procesado a WAV PCM de 16 bits.
- Guardado del WAV en un proyecto local `KREOVA Voice` mediante IndexedDB.

El procesamiento se realiza en el navegador. La compatibilidad de formatos de entrada depende del navegador y del dispositivo. Esta versión es una primera herramienta de edición de una sola pista; todavía no incluye mezcla multipista, reducción de ruido, efectos ni automatización.

KREOVA Enhance se conserva sin cambios funcionales en esta versión.


## KREOVA 0.8.2 — HTTPS y permiso de micrófono

- La aplicación redirige automáticamente de HTTP a HTTPS, excepto en `localhost`.
- Al entrar por primera vez a **KREOVA Voice**, el navegador solicita el permiso del micrófono. La comprobación abre y cierra el flujo de audio sin iniciar una grabación.
- Después de conceder el permiso, el botón **Grabar** queda listo para iniciar la captura.
- Para GitHub Pages, activa también **Settings → Pages → Enforce HTTPS** en el repositorio. Esta opción es una configuración de GitHub y no puede activarse desde los archivos del sitio.
- El permiso puede administrarse posteriormente desde la configuración del sitio en el navegador.


## KREOVA 0.8.2 — Edición mejorada de Voice

- Recorte por inicio y final.
- Control de volumen de salida.
- Fundido de entrada y fundido de salida configurables.
- Normalización automática de pico a aproximadamente -1 dBFS.
- Los efectos se aplican al WAV exportado y al audio guardado en el proyecto.
- Procesamiento local en el navegador; no se envía audio a servidores.

## KREOVA PWA 0.9.2 — automatización de clips
- Cada clip de la línea de tiempo dispone de volumen independiente (0–200%).
- Fundido de entrada y de salida configurables por clip, hasta 5 segundos y limitados automáticamente a la mitad de la duración disponible.
- La reproducción y la exportación WAV multipista aplican el volumen y los fundidos de cada clip.
- Los ajustes de automatización forman parte del historial Deshacer/Rehacer.
- No se modifica el esquema de IndexedDB ni se requiere backend.

## KREOVA PWA 0.9.4 — precisión temporal de la línea de tiempo
- Control de zoom de la línea de tiempo entre 30 y 180 píxeles por segundo.
- Ajuste opcional a cuadrícula con intervalos de 1 s, 0.1 s o 0.01 s al arrastrar clips.
- Campo numérico para establecer el inicio exacto del clip seleccionado con precisión de centésimas de segundo.
- Los cambios del inicio exacto se registran en Deshacer/Rehacer.
- Se conservan la automatización de volumen y los fundidos por clip de la versión 0.9.2.


## KREOVA PWA 0.9.4 — forma de onda y fundidos visuales
- Cada clip muestra una forma de onda calculada localmente a partir del primer canal de su AudioBuffer.
- Los fundidos de entrada y salida se representan sobre el clip con zonas sombreadas y etiquetas IN/OUT.
- La visualización se actualiza al modificar los controles de fundido.
- La representación es visual; el audio sigue usando los mismos parámetros de reproducción y exportación de 0.9.3.
- No se modifica el esquema de IndexedDB ni se requiere conexión a un servidor.


## KREOVA PWA 0.9.5 — envolventes de volumen por clip

- Curva de volumen editable directamente sobre la forma de onda de cada clip.
- Tocar/clicar en la curva agrega un punto; arrastrar modifica su tiempo y nivel.
- Clic derecho sobre un punto lo elimina (en pantallas táctiles, usa el menú contextual del navegador si está disponible).
- Restablecimiento de curva a volumen uniforme.
- Las curvas se aplican durante reproducción y exportación WAV multipista, combinadas con volumen de pista, volumen de clip y fundidos.
- Las curvas se incluyen en deshacer/rehacer y se dividen proporcionalmente al dividir un clip.

Los puntos extremos quedan anclados al inicio y final del clip. El nivel de la envolvente va de 0 a 200 %.


## KREOVA PWA 0.9.6 — panorama estéreo por clip

- Control de panorama independiente por clip, desde izquierda total (-100 %) hasta derecha total (+100 %), con centro (0 %).
- El panorama se aplica durante la reproducción multipista y en la exportación WAV mediante Web Audio StereoPannerNode.
- Conserva el editor de envolventes de volumen, fundidos, zoom y precisión temporal de la versión anterior.
- Procesamiento local en el navegador; no requiere backend.

Nota: el panorama se establece por clip y permanece constante durante su reproducción; no es todavía una curva de panorama automatizada en el tiempo.


## KREOVA PWA 0.9.7 — automatización panorámica

- Cada clip admite una curva de panorama independiente, con puntos de control entre -100 % (izquierda) y +100 % (derecha).
- Toca o haz clic sobre la línea cian del clip para añadir puntos; arrástralos verticalmente para cambiar el panorama y usa clic derecho sobre un punto para eliminarlo (si quedan más de dos).
- La curva se aplica durante la reproducción multipista y la exportación WAV mediante StereoPannerNode.
- Las curvas se incluyen en el historial de deshacer/rehacer.


## KREOVA PWA 0.9.8 — Master Audio

- Control de volumen maestro de 0 a 150 %, aplicado después de la suma de todas las pistas.
- Protección de picos opcional mediante `DynamicsCompressorNode` configurado con umbral de −1 dBFS, ratio 20:1, knee 0 dB, ataque 3 ms y release 120 ms. Es un limitador tipo soft-knee de Web Audio, no un brickwall true-peak.
- Medidor de nivel de salida en dBFS durante la reproducción, con lectura de pico de la ventana de análisis.
- La exportación WAV usa el mismo volumen maestro y la misma configuración de protección.
- Todo el procesamiento permanece local en el navegador; no requiere backend ni servicios externos.

Referencia de implementación: Web Audio API (`GainNode`, `DynamicsCompressorNode`, `AnalyserNode`) y los patrones de cadena de procesamiento descritos por el proyecto open source `delislt/audio-editor`; el medidor se basa en el análisis temporal de Web Audio.


## KREOVA PWA 0.9.9 — ecualizador paramétrico de cinco bandas
- Cada pista multipista incorpora cinco bandas de EQ: graves (shelf 120 Hz), medios bajos (peaking 400 Hz), medios (peaking 1 kHz), medios altos (peaking 4 kHz) y agudos (shelf 10 kHz).
- Ganancia ajustable por banda entre −12 y +12 dB, en pasos de 0.5 dB, con opción de restablecer la respuesta plana.
- El EQ se procesa mediante nodos BiquadFilter de Web Audio API y se aplica tanto a reproducción en tiempo real como a exportación WAV offline.
- La configuración pertenece a cada pista; no modifica el archivo de audio original.
- Inspiración técnica consultada: `teropa/weq8` (MIT), que documenta ecualización basada en BiquadFilterNodes y filtros shelf/peaking; y Tone.js (MIT) como referencia de arquitectura Web Audio. KREOVA implementa la cadena con APIs nativas y no incorpora código externo de esos proyectos.
- No requiere backend ni conexión externa.


## KREOVA PWA 1.1.0 — Audio Engine

- Se separan las primitivas de construcción del grafo Web Audio en `audio-engine.js`, independientes de la interfaz y del transporte de la aplicación.
- El motor recibe un `AudioContext` y opciones desde la capa de aplicación; no crea permisos, controles DOM ni estado de proyecto.
- EQ de pista, conexión de cadenas y cadena maestra se delegan al motor modular.
- Se conserva el procesamiento Web Audio nativo, sin dependencias externas obligatorias ni backend.
- La interfaz y el transporte permanecen en `app.js`; el motor puede ampliarse con nuevos procesadores y rutas en versiones posteriores.

### Referencias de arquitectura
- Web Audio API: grafo modular de `AudioNode` y conexión de nodos. https://www.w3.org/TR/webaudio/
- Tone.js: transporte y bloques de construcción de audio de alto nivel. https://github.com/Tonejs/Tone.js (MIT).
- audiojs/web-audio-api: separación entre grafo, nodos y DSP. https://github.com/audiojs/web-audio-api (MIT; implementación para Node.js, no dependencia incluida en KREOVA).

KREOVA no incorpora ni copia código de esos proyectos en esta versión; se utilizan como referencias de diseño.


## KREOVA 1.1.0 — Effects Studio

- FX Rack por pista: Reverb, Delay, Chorus y Distorsión con bypass individual y mezcla wet/dry.
- Controles de tiempo de delay y drive de distorsión.
- Efectos conectados al grafo de reproducción y al render offline WAV.
- Accesos rápidos visibles para Master Audio, FX Rack, EQ y línea de tiempo; controles para abrir/cerrar paneles.
- Procesamiento local con Web Audio API, sin servicio backend.

Referencias de diseño consultadas: [Tone.js](https://github.com/Tonejs/Tone.js) (MIT), [waveform-playlist](https://github.com/naomiaro/waveform-playlist) (MIT) y [delislt/audio-editor](https://github.com/delislt/audio-editor) (MIT). Se tomaron como referencia la organización modular del grafo, el uso de efectos por pista y la equivalencia entre reproducción y render offline. La implementación de KREOVA usa Web Audio API nativa y no copia sus paquetes.


## KREOVA PWA 1.2.0 — Feature Hub & Studio Navigation

- Se incorpora una vista independiente KREOVA Studio para el editor multipista, separada de KREOVA Enhance.
- Se añade un Centro de control en Inicio con accesos directos a las funciones existentes de proyectos, voz, multipista, mezcla, conversión y mejora de imagen.
- Los accesos directos ejecutan los controles existentes o navegan al panel correspondiente; no son botones decorativos.
- En KREOVA Studio se agrupan accesos a línea de tiempo, automatización, EQ de cinco bandas, FX Rack, Master Audio, paneles de pista, reproducción y exportación WAV.
- Se conserva el procesamiento local y la arquitectura PWA.
- Referencias de diseño consultadas: Toneflix Studio (MIT), waveform-playlist (MIT) y delislt/audio-editor (MIT). KREOVA no copia sus implementaciones; adopta patrones de navegación modular, edición multipista y accesos a herramientas.
