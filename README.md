# KREOVA Core 0.2.1

**OPEN CREATIVE ECOSYSTEM**

Aplicación web estática, sin backend propio. Esta versión amplía el administrador local de proyectos.

## Identidad visual
- Incluye el logotipo oficial proporcionado para KREOVA en `kreova-logo.jpg`.

## Correcciones 0.3.2
- Corrección del evento de acciones para abrir, exportar, descargar ZIP y eliminar proyectos.
- Actualización segura del esquema IndexedDB para asegurar el índice de recursos.
- Eliminación de proyectos y recursos mediante cursor dentro de una única transacción.
- Limpieza y activación del Service Worker actualizado.

## Funciones
- Interfaz adaptable a móvil y escritorio.
- Navegación entre inicio y proyectos.
- Creación, búsqueda, listado y eliminación de proyectos.
- Exportación e importación de archivos `.kreova`.
- Almacenamiento local mediante IndexedDB.
- Manifest PWA y Service Worker básico.

## Formato `.kreova` en 0.2.0
En esta versión, `.kreova` es un documento JSON versionado que contiene metadatos y estructura del proyecto. Todavía no es un contenedor ZIP con medios incrustados. El paquete ZIP se incorporará cuando se desarrolle la gestión de recursos multimedia.

## Actualizar GitHub Pages
1. Descomprime el ZIP.
2. Sube los archivos de esta carpeta directamente a la raíz del repositorio, reemplazando los archivos anteriores.
3. Confirma los cambios con **Commit changes**.
4. Espera a que GitHub Pages publique la actualización.
5. Si el navegador muestra la versión anterior, recarga la página o borra la caché del sitio.

## Datos y privacidad
Los proyectos permanecen en IndexedDB del navegador y dispositivo donde se crearon. Exporta copias `.kreova` para trasladarlos o respaldarlos. Borrar los datos del sitio puede eliminar los proyectos locales. No existe sincronización en la nube.

## Limitaciones
Los cuatro módulos multimedia todavía están en desarrollo. Esta versión es el núcleo de gestión de proyectos y no realiza edición ni conversión multimedia.

## Archivos
- `index.html`: interfaz.
- `styles.css`: estilos.
- `app.js`: lógica, importación/exportación y almacenamiento local.
- `manifest.json`: metadatos PWA.
- `kreova-logo.jpg`: logotipo oficial de KREOVA.
- `sw.js`: caché de recursos.

## Corrección 0.3.1
- Se prioriza la red para HTML, CSS y JavaScript y se actualiza la caché del Service Worker.
- Se incorpora un botón para exportar directamente con extensión `.zip`, además del formato `.kreova` (también ZIP).
- No se cambia el nombre de la base IndexedDB: los proyectos existentes permanecen guardados.
- Si aún ves tarjetas sin el botón **Abrir**, comprueba que `app.js` e `index.html` se reemplazaron en la raíz del repositorio y recarga la página.
