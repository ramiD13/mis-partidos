# Cómo publicar «Mis Partidos» gratis y abrirla en tu iPhone

La app necesita estar en una dirección **https** para instalarse en el iPhone. La forma más sencilla y gratuita es **GitHub Pages**: no hace falta usar comandos, todo se hace desde la web.

## Archivos que hay que subir

Sube solo esto (sin la foto de WhatsApp, sin la carpeta `.claude` y sin esta guía):

```
index.html
styles.css
app.js
teams.js
manifest.json
sw.js
icons/   (la carpeta entera, con sus 6 imágenes)
```

---

## Opción A · GitHub Pages (recomendada)

1. Entra en **github.com** y crea una cuenta gratuita (botón *Sign up*).
2. Arriba a la derecha pulsa **＋ → New repository**.
   - *Repository name*: `mis-partidos`
   - Márcalo como **Public**. Las cuentas gratuitas solo pueden publicar Pages de repositorios públicos. Tus partidos **no** se suben, porque se guardan solo en tu iPhone; lo único público es el código de la app.
   - Pulsa **Create repository**.
3. En la página del repositorio recién creado, pulsa el enlace **uploading an existing file**.
4. Desde el Explorador de Windows, **arrastra** a la ventana del navegador los 6 archivos y la carpeta `icons`. Espera a que se suban todos.
5. Abajo, pulsa **Commit changes**.
6. Ve a **Settings** (pestaña superior) → **Pages** (menú izquierdo).
   - En *Branch* elige **main** y la carpeta **/ (root)**, y pulsa **Save**.
7. Espera 1–2 minutos y recarga la página. Arriba aparecerá:
   **Your site is live at `https://TU-USUARIO.github.io/mis-partidos/`**

## Opción B · Netlify Drop (todavía más rápida)

1. Crea una carpeta nueva solo con los archivos de la lista de arriba.
2. Entra en **app.netlify.com/drop** y arrastra esa carpeta.
3. Te da una dirección `https://algo.netlify.app` al momento. Crea una cuenta gratuita para que no caduque.

---

## Instalarla en el iPhone 15 Pro Max

1. Abre la dirección en **Safari**. Tiene que ser Safari, no Chrome.
2. Pulsa el botón **Compartir** (cuadrado con flecha) → **Añadir a pantalla de inicio**.
3. Deja el nombre «Partidos» y pulsa **Añadir**.
4. Abre la app **desde el icono verde** de la pantalla de inicio. Se abre a pantalla completa, sin barras de Safari, y funciona sin conexión.

> ⚠️ Importante: la app instalada y la pestaña de Safari guardan los datos **por separado**. Usa siempre la app del icono, también para importar tu nota.

## Pasar tus partidos de Notas a la app

1. En Notas, abre tu lista → mantén pulsado el texto → **Seleccionar todo** → **Copiar**.
2. En la app: **Ajustes → Importar desde Notas** → pega el texto.
3. Comprueba el **año del primer partido**: si tu lista empezó en enero de 2026, pon 2026. Si en la lista se pasa de diciembre a enero, la app sube el año ella sola.
4. Revisa la vista previa (cuántos partidos ha reconocido y qué líneas no) y pulsa **Importar**.
5. En **Ajustes → Equipo favorito** escribe tu equipo, por ejemplo «Real Oviedo».

## Copias de seguridad

- **Ajustes → Exportar copia** abre el menú de compartir de iOS → **Guardar en Archivos** (mejor en iCloud Drive).
- Para recuperarla: **Ajustes → Restaurar copia** y elige el archivo. Se combina con lo que ya tengas, sin duplicar partidos.
- Si llevas más de 30 días sin hacer copia, la app te lo recuerda.
- Si borras el icono de la pantalla de inicio, iOS borra también los datos, así que exporta una copia antes.

## Publicar una nueva versión de la app

Si cambias algún archivo:
1. Abre `sw.js` y sube el número de la versión: `mis-partidos-v1` → `mis-partidos-v2`.
2. Vuelve a subir los archivos cambiados a GitHub: *Add file → Upload files → Commit changes*.
3. En el iPhone, abre la app, ciérrala del todo y vuelve a abrirla: se actualiza sola. Tus partidos no se tocan.
