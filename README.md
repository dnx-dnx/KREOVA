# KREOVA Core 0.4.0

**OPEN CREATIVE ECOSYSTEM**

Aplicación web estática, sin backend propio. Esta versión amplía la biblioteca multimedia local de cada proyecto.

## Funciones
- Interfaz adaptable a móvil y escritorio con el logotipo oficial.
- Crear, buscar, abrir y eliminar proyectos.
- Añadir imágenes, audios y videos a proyectos.
- Vista previa de imágenes y videos compatibles con el navegador.
- Reproductor de audio integrado mediante los controles del navegador.
- Información de tipo MIME, tamaño y duración cuando el navegador la puede leer.
- Descargar recursos individualmente.
- Eliminar recursos sin eliminar el proyecto.
- Ver cantidad de recursos y espacio ocupado por proyecto.
- Exportar proyectos como ZIP real con extensión `.kreova` o `.zip`.
- Importar paquetes `.kreova` generados por KREOVA.
- Almacenamiento local mediante IndexedDB.

## Formato `.kreova`
Un archivo `.kreova` es un ZIP sin compresión (método STORE) que contiene `project.json` y los recursos en `assets/images`, `assets/audio` y `assets/video`.

## Actualizar GitHub Pages
1. Descomprime el ZIP de esta versión.
2. Sube los siete archivos directamente a la raíz del repositorio, reemplazando los anteriores.
3. Confirma los cambios y espera a que GitHub Pages publique.
4. Si el navegador muestra la versión anterior, recarga la página o limpia únicamente la caché del sitio. No borres los datos del sitio: allí están los proyectos locales.

## Privacidad y límites
Los proyectos y recursos se guardan en IndexedDB del navegador y dispositivo actuales. Exporta copias `.kreova` para respaldarlos o trasladarlos. No hay sincronización en la nube. La reproducción y vista previa dependen de los formatos que soporte el navegador y del espacio disponible en el dispositivo.
