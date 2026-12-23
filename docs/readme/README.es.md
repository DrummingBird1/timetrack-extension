<p align="center">
  <img src="../../store-assets/promo/readme-banner.svg" alt="TimeTrack" width="100%" />
</p>

<p align="center">
  <a href="https://github.com/DrummingBird1/timetrack-extension/actions/workflows/test.yml"><img src="https://github.com/DrummingBird1/timetrack-extension/actions/workflows/test.yml/badge.svg" alt="Tests"></a>
  <a href="https://github.com/DrummingBird1/timetrack-extension/releases/latest"><img src="https://img.shields.io/github/v/release/DrummingBird1/timetrack-extension?label=release" alt="Latest release"></a>
  <a href="https://drummingbird1.github.io/timetrack-extension/"><img src="https://img.shields.io/badge/website-live-6366f1" alt="Website"></a>
</p>

<p align="center">
  <a href="../../README.md">English</a> ·
  <a href="README.he.md">עברית</a> ·
  <a href="README.ar.md">العربية</a> ·
  <a href="README.ru.md">Русский</a> ·
  <b>Español</b> ·
  <a href="README.fr.md">Français</a>
</p>

# TimeTrack — un rastreador de tiempo de navegación centrado en la privacidad

Una extensión moderna para Chrome que mide cuánto tiempo activo dedica a cada sitio web: una alternativa a Webtime Tracker centrada en la privacidad y en el almacenamiento local, con análisis detallados, objetivos, copia de seguridad en la nube y exportación de datos.

**[🧩 Añadir a Chrome](https://chromewebstore.google.com/detail/icdbdpbaikdclkmichehckncihdgaofp)** · **[🌐 Sitio web](https://drummingbird1.github.io/timetrack-extension/)** · **[📋 Registro de cambios](../../CHANGELOG.md)** · **[🔒 Política de privacidad](../PRIVACY.md)**

*Creado con ayuda de IA y revisado por el desarrollador.*

> Todos los datos se almacenan **localmente** en su dispositivo. No se envía nada a ningún lugar a menos que active una copia de seguridad, o la sincronización entre sus ordenadores, hacia un lugar que usted controle.

<p align="center"><img src="../../docs/images/demo.webp" width="800" alt="El resumen de una semana"></p>

<p align="center">
  <img src="../../store-assets/screenshots/es/02-site-detail.jpg" width="49%" alt="Los detalles de un sitio">
  <img src="../../store-assets/screenshots/es/03-insights.jpg" width="49%" alt="Análisis: cuándo navegas">
</p>
<p align="center">
  <img src="../../store-assets/screenshots/es/04-popup.jpg" width="49%" alt="La ventana emergente">
  <img src="../../store-assets/screenshots/es/05-time-limit.jpg" width="49%" alt="Cuando se acaba el tiempo">
</p>

## ✨ Funciones

- **Mira en qué se va tu tiempo** en cada sitio: por hora, por día y a lo largo de un año.
- **Sesiones de concentración** que bloquean los sitios que distraen, con descansos.
- **Límites y objetivos** que avisan, o cierran el sitio hasta que se reinician.
- **Una puntuación diaria de concentración** según categorías que puedes cambiar.
- **Sincronización y copia cifrada** en un lugar que controlas tú. Ambas están desactivadas hasta que las activas.
- **Privado:** sin cuenta, y todos los datos se quedan en tu dispositivo.

<details>
<summary><b>Todas las funciones</b></summary>

- **Seguimiento inteligente y automático** — cuenta el sitio que tienes delante mientras lo usas, y también mientras ves o escuchas algo sin tocar nada. No cuentan la pantalla bloqueada, el equipo en reposo ni una ventana detrás de otras, y cada total muestra cómo se contó: activo, viendo o dudoso.
- **Diseño moderno** — temas oscuro/claro/automático, soporte completo para RTL y gráficos fluidos hechos a mano.
- **Panel de control completo** con 4 pestañas:
  - **Resumen** — tarjetas de resumen (hoy / rango / promedio / puntuación de enfoque / racha), un gráfico de tendencia a lo largo del tiempo, desglose por categorías y los sitios más visitados.
  - **Sitios** — una tabla con búsqueda y ordenación que muestra tiempo, visitas, porcentaje y un límite por sitio; puede **fijar** sitios en la parte superior y buscar en **todo el historial**, no solo en el rango seleccionado.
  - **Estadísticas inteligentes** — un mapa de calor de día de la semana × hora, distribución horaria, tiempo productivo frente a tiempo de distracción, y su hora de mayor actividad.
  - **Configuración** — control total, con un **cuadro de búsqueda de configuración** para encontrar cualquier opción rápidamente.
- **Categorías inteligentes** — clasificación automática de cerca de mil sitios populares (productividad, redes sociales, entretenimiento, noticias y más) + una **puntuación de enfoque de 0 a 100**. Todas las clasificaciones se pueden editar.
- **Modo enfoque (Pomodoro)** — ciclos de trabajo → descanso que bloquean los sitios que distraen, un modo de "lista de permitidos" (bloquea todo excepto lo que usted permita), **descansos largos** cada cierto número de ciclos, bloqueo/permiso por **dominio específico** (no solo por categoría), y atajos de teclado (Alt+Shift+F).
- **Sitios sin seguimiento** — una lista de sitios que nunca se contabilizan, gestionable desde Configuración o directamente desde la vista de detalle de un sitio ("No rastrear este sitio"), donde también puede **combinar el historial entre dominios** (por ejemplo, cuando un sitio cambia de nombre) y ver la **primera y última visita**.
- **Estadísticas automatizadas** — "Las redes sociales aumentaron un 30 % respecto a la semana pasada", su día de mayor actividad y mucho más.
- **Importación de CSV e iconos de sitio reales (opcional)** — una vía de migración desde otros rastreadores.
- **Objetivos y límites** — un límite de tiempo diario, un límite por sitio, objetivos diarios y semanales, una **advertencia al acercarse al 80 %** antes de la alerta de límite superado (con un botón de posponer 1 hora en la propia notificación), y un resumen semanal automático.
- **Comparación de períodos y detalle de sitio** — esta semana frente a la semana pasada; al hacer clic en un sitio se abre una línea de tiempo diaria **más un desglose por horas** (las horas de mayor actividad de ese sitio).
- **Rangos de fechas personalizados** — además de los rangos rápidos (hoy / 7 / 30 / 90 / todo).
- **Copia de seguridad cifrada en la nube** — sincronización con Google o con un servidor personalizado (HTTPS), con cifrado opcional mediante frase de contraseña AES-256 (de conocimiento cero, con un **medidor de solidez de la frase de contraseña**), y una **vista previa antes de restaurar** (rango de días, tiempo total, número de sitios) para que nunca restaure a ciegas.
- **Etiquetas, logros y paleta de comandos** — agrupa sitios en tus propias etiquetas con límites diarios y presupuestos semanales, consigue logros locales, salta a cualquier parte con Ctrl/Cmd+K y obtén ideas más inteligentes (uso nocturno, sitios nuevos, tu hora más productiva).
- **Más formas de proteger tus datos** — copias programadas en una carpeta de tu equipo o en un servidor WebDAV con historial de versiones, verificación de un archivo de copia sin restaurarlo, restauración solo de un rango de fechas o solo de los ajustes, informes HTML semanales o mensuales y un aviso cuando las copias dejan de funcionar.
- **Sincronización entre tus ordenadores** — opcional y desactivada por defecto: con tu carpeta WebDAV, una carpeta que Dropbox o Drive mantiene igual, o la sincronización de Google (solo días recientes). El tiempo, las etiquetas y las categorías se ven juntos, los límites y objetivos cuentan el total, antes de conectar ves lo que aporta cada ordenador y se respeta el cifrado de las copias.
- **Exportación/importación** — JSON (copia de seguridad completa) y CSV (todo, o solo la vista actual).
- **Seis idiomas** — hebreo, inglés, árabe, ruso, español y francés, con cambio en tiempo real.
- **Privacidad** — sin permisos de host obligatorios, sin seguimiento externo, sin llamadas de red involuntarias (los iconos se generan localmente), eliminación automática de datos antiguos.
- **Presupuestos semanales por categoría** — limite el tiempo semanal por categoría, con barras de progreso en el Resumen y avisos al 80 % y al 100 %.
- **Más análisis** — tendencia semanal de la puntuación de enfoque con su mejor semana, racha de objetivos cumplidos y comparación de dos rangos de fechas cualesquiera con los mayores cambios por sitio.
- **Sesiones de enfoque más inteligentes** — inicio automático programado, modo estricto sin salida anticipada, opción de «pausar 10 minutos» en la página de bloqueo e historial de sesiones.
- **Registro de visitas opcional** — desactivado por defecto: guarda la hora de inicio y la duración de cada visita para ver cuánto duran sus visitas a un sitio. Se queda en su dispositivo.
- **Pensado para historiales grandes** — miles de sitios se muestran al instante; seleccione varios a la vez para categorizarlos, limitarlos, fijarlos o dejar de rastrearlos de una vez.
- **Importación CSV flexible y datos de demostración** — importe CSV de TimeTrack o al estilo RescueTime, o pruebe el panel con datos de demostración que se quitan con un clic.
- **Accesible** — navegación con teclado, etiquetas para lectores de pantalla y contraste de texto AA, comprobado automáticamente con axe-core.
- **Límites que de verdad te paran** — cada límite puede solo avisar o cerrar el sitio hasta que se reinicie, con unos pocos «5 minutos más» al día si quieres. Las **horas bloqueadas** cierran sitios, categorías o etiquetas a horas fijas, también pasada la medianoche.
- **Una pausa antes de aflojar una regla (opcional)** — con el bloqueo de reglas activado, ampliar un límite o bloquear menos sitios espera 10 minutos, una hora o hasta mañana. Ayuda a mantener una decisión; no puede impedir que quites la extensión.
- **Categorías propias** — añade categorías con nombre, color y puntuación, cambia la puntuación de cualquier categoría o sitio y clasifica con un clic los sitios que aún no tienen categoría.
- **Un año de un vistazo** — rangos de un año y de todo el historial por meses, un mapa de los últimos 12 meses y borrado del historial de un solo sitio, con opción de deshacer.
- **Importación desde otros rastreadores** — lee exportaciones de historial habituales en JSON y CSV y muestra qué contiene el archivo antes de añadir nada.

</details>

## 🚀 Instalación

**Desde la Chrome Web Store (recomendado):** [Añadir a Chrome](https://chromewebstore.google.com/detail/icdbdpbaikdclkmichehckncihdgaofp).

**Modo de desarrollador:** para ejecutar el código de este repositorio (puede ser más reciente que la versión de la tienda), cárguelo manualmente:

1. Abra `chrome://extensions`
2. Active el **modo de desarrollador** (esquina superior derecha)
3. Haga clic en **Cargar descomprimida**
4. Seleccione la carpeta **`extension/`** (es la carpeta que se carga o se sube a la tienda)
5. Ancle la extensión a la barra de herramientas — y empiece a navegar 🎉

Al hacer clic en el icono se abre una ventana emergente rápida; el botón "Abrir panel completo" abre el panel de control.

## ☁️ Configuración de la copia de seguridad en la nube

- **Sincronización con Google** — active "Sincronizar con la cuenta de Google" en Configuración. Los datos se respaldan automáticamente mediante el propio mecanismo de sincronización de Chrome (limitado a unos 100 KB; si es necesario, se recortan los días más antiguos, pero sus datos locales permanecen completos).
- **Servidor personalizado** — introduzca una URL (y un token opcional) de un endpoint que usted controle; la extensión envía la copia de seguridad completa mediante `POST`.
- **WebDAV o una carpeta** — cada copia en su servidor WebDAV o en una carpeta de su equipo es un archivo nuevo, así que se conservan las versiones anteriores.
- **Sincronización entre ordenadores** — en Configuración, en «Sincronización entre tus dispositivos», elija un canal y pulse «Conectar»; antes verá una vista previa. Repítalo en cada ordenador.
- **Archivo** — siempre puede exportar JSON/CSV manualmente y guardarlo donde prefiera.

## 🔧 Desarrollo

Sin paso de compilación ni dependencias en la propia extensión — JavaScript modular puro. Las herramientas de desarrollo se ejecutan desde la raíz del repositorio (pruebas unitarias, de integración, de navegador real y de accesibilidad, más una comprobación de tipos):

```bash
pnpm test                                    # unit + integration tests (no browser needed)
pnpm install                                 # dev tooling: Puppeteer, TypeScript, axe-core
pnpm typecheck                               # tsc --checkJs over the extension
pnpm exec puppeteer browsers install chrome  # one-time: download Chrome for Testing
pnpm test:e2e                                # real-browser tests
pwsh scripts/build.ps1                       # builds the upload zips into dist/
```

Para la arquitectura, el modelo de datos y un mapa completo de archivos, consulte **[AGENTS.md](../../AGENTS.md)**; para contribuir (o añadir un idioma), consulte **[CONTRIBUTING.md](../CONTRIBUTING.md)**.

## 📁 Estructura

```
extension/               ← la extensión distribuible (cargue/suba esta carpeta)
  manifest.json          — configuración de la extensión (MV3)
  _locales/              — nombre, descripción y atajos en cada idioma (ficha de la tienda)
  background.js          — el motor de seguimiento (service worker)
  src/lib/                — lógica compartida (almacenamiento, estadísticas, gráficos, copia de seguridad, cifrado, i18n)
  src/lib/locales/        — idiomas de la interfaz (JSON, uno por idioma)
  src/popup/               — la ventana emergente rápida
  src/dashboard/            — el panel de control completo
  src/blocked/              — la página de bloqueo del modo enfoque
  icons/                  — iconos
store-assets/            ← recursos de la tienda: texto de la ficha, capturas, imágenes promocionales, iconos
docs/                    ← documentos: política de privacidad, contribución, hoja de ruta; los README traducidos en docs/readme/
site/                    ← código fuente del sitio web de marketing (publicado en GitHub Pages)
scripts/                 ← scripts de compilación y generadores
tests/                   ← pruebas unitarias, de integración y de navegador real (e2e/)
dist/                    ← los paquetes para subir, una carpeta por navegador: chrome/, edge/, firefox/ (ignorada por git)
archive/                 ← recursos obsoletos (imágenes/versiones de compilación antiguas)
```

## 🔒 Permisos y por qué son necesarios

| Permiso | Uso |
|---|---|
| `storage` / `unlimitedStorage` | Almacenar datos de tiempo y configuración localmente |
| `tabs` | Identificar el dominio de la pestaña activa |
| `idle` | Detener el conteo mientras usted está inactivo |
| `alarms` | Guardado periódico y copia de seguridad automática |
| `notifications` | Alertas de límites de tiempo |
| `favicon` (opcional) | Iconos reales de sitios desde la caché local de Chrome — solo si se activa manualmente |

No se exige ningún permiso de `host` ni hay acceso al contenido de las páginas: solo el nombre de dominio. El acceso a tu propio servidor WebDAV o de copias es opcional: Chrome solo pregunta cuando pulsas su botón. Se usa solo para las copias y la sincronización.

<!-- solvaris-links:start -->

---

<p align="center">
  <b>Hecho por Solvaris</b><br>
  <a href="https://solvaris-website.pages.dev/es/projects/timetrack/">Página del proyecto</a> · <a href="https://solvaris-website.pages.dev/es/">Más aplicaciones, juegos y extensiones</a>
</p>

<p align="center">
  <a href="https://www.youtube.com/@solvaris-studio"><img src="https://img.shields.io/badge/YouTube-FF0000?logo=youtube&amp;logoColor=white" alt="YouTube"></a>
  <a href="https://www.instagram.com/sol.varis/"><img src="https://img.shields.io/badge/Instagram-E4405F?logo=instagram&amp;logoColor=white" alt="Instagram"></a>
  <a href="https://www.tiktok.com/@solvaris1"><img src="https://img.shields.io/badge/TikTok-000000?logo=tiktok&amp;logoColor=white" alt="TikTok"></a>
</p>

<p align="center">
  Este proyecto es gratuito. Si te resulta útil, puedes apoyar su desarrollo:
</p>

<p align="center">
  <a href="https://ko-fi.com/solvaris1"><img src="https://img.shields.io/badge/Ko--fi-FF5E5B?logo=kofi&amp;logoColor=white" alt="Ko-fi"></a>
  <a href="https://buymeacoffee.com/solvaris"><img src="https://img.shields.io/badge/Buy%20Me%20a%20Coffee-FFDD00?logo=buymeacoffee&amp;logoColor=black" alt="Buy Me a Coffee"></a>
  <a href="https://www.patreon.com/c/Solvaris"><img src="https://img.shields.io/badge/Patreon-FF424D?logo=patreon&amp;logoColor=white" alt="Patreon"></a>
</p>

<!-- solvaris-links:end -->
