# KREOVA Core — 0.1.0

**OPEN CREATIVE ECOSYSTEM**

Primera base funcional de KREOVA: aplicación web estática, sin backend propio y con almacenamiento local mediante IndexedDB.

## Incluye
- Panel principal y navegación responsive.
- Secciones iniciales para Voice, Edit, Studio y Convert.
- Creación, listado y eliminación de proyectos locales.
- Exportación preliminar de proyectos con extensión `.kreova`.
- Manifest y Service Worker iniciales.

## Importante sobre el formato
En esta versión 0.1, `.kreova` es un documento JSON con estructura versionada, no un paquete ZIP. La estructura ZIP con recursos multimedia se implementará cuando se incorporen los activos y las líneas de tiempo.

## Ejecutar localmente
Abre `index.html` en un navegador moderno. Para probar el Service Worker y la instalación PWA, sirve la carpeta mediante un servidor HTTP local.

## Publicar en GitHub Pages
1. Crea un repositorio llamado `KREOVA`.
2. Sube el contenido de esta carpeta a la raíz del repositorio.
3. En GitHub abre **Settings → Pages**.
4. Selecciona **Deploy from a branch**, rama `main`, carpeta `/ (root)`.
5. Guarda y espera la publicación.

## Privacidad y límites
Los proyectos se almacenan en IndexedDB en el navegador y dispositivo actuales. Borrar los datos del sitio o cambiar de navegador/dispositivo puede hacer que se pierdan. Exporta copias de seguridad. Esta versión no sincroniza proyectos ni incluye procesamiento multimedia todavía.

## Estructura
- `index.html`: interfaz.
- `styles.css`: estilos.
- `app.js`: lógica y almacenamiento local.
- `manifest.json`: metadatos PWA.
- `sw.js`: caché inicial.
