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
