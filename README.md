# KREOVA Core 0.5.0

**OPEN CREATIVE ECOSYSTEM**

Aplicación web estática, sin backend propio. Esta versión incorpora el primer módulo funcional: KREOVA Convert para imágenes.

## KREOVA Convert — imágenes
- Abrir imágenes desde el dispositivo o arrastrarlas al área de carga.
- Formatos de entrada admitidos según el navegador: JPG/JPEG, PNG, WebP, GIF (se procesa un fotograma), BMP y otros formatos que el navegador pueda decodificar.
- Exportar a PNG, JPG/JPEG y WebP, sujeto a la compatibilidad de codificación del navegador.
- Cambiar ancho y alto en píxeles.
- Mantener proporción automáticamente.
- Ajustar calidad para JPG y WebP.
- Vista previa del resultado y descarga.
- Procesamiento local mediante HTML Canvas; no se envían archivos a un servidor.

## Core y biblioteca multimedia
- Crear, buscar, abrir y eliminar proyectos.
- Añadir imágenes, audios y videos a proyectos.
- Vista previa de imágenes y videos compatibles.
- Reproductor de audio.
- Información de formato, tamaño y duración cuando el navegador la puede leer.
- Descargar recursos individualmente.
- Exportar proyectos como ZIP real con extensión `.kreova` o `.zip`.
- Importar paquetes `.kreova` generados por KREOVA.
- Almacenamiento local mediante IndexedDB.

## Limitaciones de conversión
La conversión de imágenes utiliza el decodificador y Canvas del navegador. Los perfiles de color, metadatos EXIF, animaciones y transparencias pueden variar según el formato de salida. JPG no conserva transparencia; las zonas transparentes se convierten a fondo blanco. GIF animado se convierte a partir de un único fotograma. La conversión de audio y video todavía no está implementada en esta versión.

## Actualizar GitHub Pages
1. Descomprime el ZIP.
2. Sube los siete archivos directamente a la raíz del repositorio, reemplazando los anteriores.
3. Confirma los cambios y espera a que GitHub Pages publique.
4. Si se muestra una versión anterior, recarga la página o limpia únicamente la caché del sitio. No borres los datos del sitio: allí están los proyectos locales.

## Privacidad
Los archivos se procesan en el navegador y no se envían a un backend de KREOVA. La disponibilidad de formatos depende del navegador y del dispositivo.
