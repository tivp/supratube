<div align="center">
  <img width="112" height="112" alt="SupraTube" src="icons/icon-128.png" />

  # SupraTube

  ![Versión](https://img.shields.io/badge/versión-1.0.50-0f172a?style=flat-square)
  ![Manifest](https://img.shields.io/badge/Manifest-V3-2563eb?style=flat-square)
  ![Navegadores](https://img.shields.io/badge/Chromium-Chrome%20%7C%20Brave%20%7C%20Edge-16a34a?style=flat-square)
  ![Licencia](https://img.shields.io/badge/Licencia-Uso%20personal%20NC--ND-b91c1c?style=flat-square)

  [Qué tiene](#qué-es-lo-que-tiene) · [Fuentes](#de-dónde-salió-cada-cosa) · [Descargo](#descargo-de-responsabilidad) · [Instalación](#cómo-instalar-la-extensión-en-navegadores-chromium)
</div>

SupraTube es una extensión gratuita para Chrome, Brave o Edge hecha para que cualquiera vea YouTube con comodidad. Quita anuncios, pone buena imagen, elige tu idioma de audio y crea subtítulos claros en cualquier video, sin cambiar el diseño habitual del sitio.

---

## Qué es lo que tiene

| # | Función | Qué hace |
| :-: | :--- | :--- |
| 1 | Bloqueo de anuncios | Quita avisos antes y durante el video. Si alguno no se puede saltar, lo adelanta en silencio. |
| 2 | Patrocinios | Salta menciones pagadas con SponsorBlock y marca esos tramos en verde sobre la barra del video. |
| 3 | Calidad en 1080p | Fija la imagen en 1080p (o 1080p Premium si tu cuenta lo incluye) sin abrir ventanas de pago. |
| 4 | Audio en tu idioma | Elige tu pista de audio en videos con varios doblajes y respeta si luego cambias de idioma. |
| 5 | Subtítulos por país | Detecta tu idioma según tu país y activa subtítulos en videos extranjeros, en Watch y en Shorts. |
| 6 | Subtítulos IA locales | Incluye 8 modelos locales de voz a texto que descargan fragmentos de fondo y crean subtítulos claros. |
| 7 | Atajos del chat IA | Agrega dos botones verdes (*Resume de verdad* y *Versión corregida*) en el panel de chat de YouTube. |
| 8 | Descarga en `.txt` | Permite bajar en `.txt` la transcripción oficial o la generada por IA desde el menú de tres puntos. |
| 9 | Actualización rápida | Prende o apaga cada función en la extensión y descarga nuevas versiones desde GitHub en un clic. |
| 10 | Miniatura en máxima HD | Agrega "Ver miniatura HD" en el menú de tres puntos para abrir la imagen original en otra pestaña. |
| 11 | Anti-adblock de YouTube | Cierra avisos de bloqueo de anuncios, limpia respuestas y reanuda el video automáticamente. |
| 12 | Modo ligero en Shorts | Acelera Shorts al quitar AV1 lento, animaciones y capturas de audio de fondo, y libera videos fuera de vista. |
| 13 | Modo ligero en videos | Reduce el lag en videos normales al quitar efectos pesados, liberar bloqueos y contener listas largas. |
| 14 | Aligerar plataforma | Bloquea telemetría, vistas previas, sombras y AV1, y optimiza estilos, imágenes y tareas de fondo. |

---

## De dónde salió cada cosa

### Base propia

| Qué aporta | Proyecto | Autor |
| :--- | :--- | :--- |
| Núcleo de la extensión y actualizador desde GitHub | Fork de Maximus Orden \| Blackboard | `tivp` |
| Descarga en `.txt` y respaldo de audio en página | Canal de YouTube a TXT (`Chan2TXT`) | `tivp` |

### Scripts y proyectos de la comunidad

| Qué aporta | Referencia | Autor | Origen |
| :--- | :--- | :--- | :--- |
| Base inicial de bloqueo y saltos | [EasyTube V5](https://greasyfork.org/en/scripts/561432) (`#561432`) | 2pixel | Greasy Fork |
| Bloqueo temprano y acelerado de anuncios | [All-in-One Video Downloader & Ad Blocker](https://greasyfork.org/scripts/579352-all-in-one-video-downloader-ad-blocker-youtube-tiktok-x-instagram-facebook-more) (`#579352`) | Juls | Greasy Fork |
| Salto de patrocinios y barra verde | [SponsorBlock](https://sponsor.ajay.app), [SponsorBlock Lite](https://greasyfork.org/scripts/560869-sponsorblock-lite) (`#560869`) y [YT SuperTool](https://greasyfork.org/scripts/604559-yt-supertool) (`#604559`) | Ajay, hxueh y CheemsGalaxy | API / Greasy Fork |
| Selección segura de 1080p y Premium | [YouTube HD Plus](https://greasyfork.org/scripts/508784-youtube-hd-plus) (`#508784`) y [Youtube HD](https://greasyfork.org/scripts/23661-youtube-hd) (`#23661`) | Fznhq y adisib | Greasy Fork |
| Control de subtítulos y detección de audio | [YouTube +](https://greasyfork.org/scripts/537017-youtube) (`#537017`), [YouTube Alchemy](https://greasyfork.org/scripts/521686-youtube-alchemy) (`#521686`) y [More YouTube Hotkeys](https://greasyfork.org/scripts/383570-more-youtube-hotkeys) (`#383570`) | diorhc, Tim Macy y jcunews | Greasy Fork |
| Rescate de pistas ocultas y transcripción | [YouTube Enhancer Tools](https://greasyfork.org/scripts/543423-youtube-%E6%B2%B9%E7%AE%A1%E6%B5%8F%E8%A7%88%E5%8A%A9%E6%89%8B) (`#543423`), [YouTube Subtitle Downloader](https://greasyfork.org/scripts/593216-youtube-subtitle-downloader-current-captions-to-txt) (`#593216`) y [YouTube Force Transcript Loader](https://greasyfork.org/scripts/581415-youtube-force-transcript-loader-debugger-trusted-types-dom) (`#581415`) | RunningCheese, Johnny Chen y User | Greasy Fork |
| Recarga limpia en pestañas abiertas | [MouseTooltipTranslator](https://github.com/ttop32/MouseTooltipTranslator) y [Youtube bilingual subtitles](https://greasyfork.org/scripts/403096-youtube%E8%AE%B0%E5%BF%86%E6%81%A2%E5%A4%8D%E5%8F%8C%E8%AF%AD%E5%AD%97%E5%B9%95%E5%92%8C%E6%92%AD%E6%94%BE%E9%80%9F%E5%BA%A6-%E4%B8%8B%E8%BD%BD%E5%AD%97%E5%B9%95) (`#403096`) | ttop32 y szdailei | GitHub / Greasy Fork |
| Captura de audio y botón de subtítulos IA | [VIE-Translate-by-me](https://github.com/chu0n6-iot/VIE-Translate-by-me-), [image-copy](https://github.com/rafa-coelho/image-copy), [murmur](https://github.com/wankdanker/murmur), [saybeam](https://github.com/byjoellobo/saybeam) y [Amazon IVS WebGPU Captions Demo](https://github.com/aws-samples/amazon-ivs-webgpu-captions-demo) | chu0n6-iot, rafa-coelho, wankdanker, byjoellobo y aws-samples | GitHub |
| Miniaturas en máxima resolución | [YouTube All-in-One](https://greasyfork.org/scripts/605659-youtube-all-in-one-ad-skip-sponsorblock-4k-hd-cpu-tamer-downloader-toolkit) (`#605659`) y [YouTube Playback Plox](https://greasyfork.org/scripts/553387-youtube-playback-plox) (`#553387`) | Comunidad Greasy Fork | Greasy Fork |
| Eliminación de avisos anti-adblock | [AdGuard Filters](https://github.com/AdguardTeam/AdguardFilters), [AdGuard YT Shield](https://greasyfork.org/scripts/604296) (`#604296`), [YouTube Premium Lite²](https://greasyfork.org/scripts/541424-youtube-premium-lite-beta) (`#541424`), [youtube-adb](https://greasyfork.org/scripts/459541-youtube-adb) (`#459541`), [vBlockTube](https://greasyfork.org/scripts/557720-vblocktube) (`#557720`) y [uBlock Origin uAssets](https://github.com/uBlockOrigin/uAssets) | Comunidad Greasy Fork, AdGuard y uBO | Greasy Fork / GitHub |
| Rendimiento y fluidez en Shorts y videos | [YouTube CPU Tamer by AnimationFrame](https://greasyfork.org/scripts/431573) (`#431573`), [YouTube JS Engine Tamer](https://greasyfork.org/scripts/473972) (`#473972`), [YouTube Boost Chat](https://greasyfork.org/scripts/520755) (`#520755`), [Unhold YouTube Resource Locks](https://greasyfork.org/scripts/457205) (`#457205`), [YouTube Super Fast Chat](https://greasyfork.org/scripts/469878) (`#469878`), [Block Autoplay Preview Thumbnail](https://greasyfork.org/scripts/555488) (`#555488`), [Open YouTube Optimizer](https://greasyfork.org/scripts/562908) (`#562908`), [YT - Advanced Web Tweaks](https://greasyfork.org/scripts/549335) (`#549335`), [YouTube LCP Speed Booster](https://greasyfork.org/scripts/575637) (`#575637`), [YouTube Mobile Lite](https://greasyfork.org/scripts/600230) (`#600230`), [YouTube Plus](https://greasyfork.org/scripts/608800) (`#608800`), [YouTube Ad Remover](https://greasyfork.org/scripts/408680) (`#408680`) y [YouTube All-in-One](https://greasyfork.org/scripts/605659) (`#605659`) | CY Fung y Comunidad Greasy Fork | Greasy Fork |

### Motores locales y servicios públicos

| Componente | Herramienta o servicio | Licencia / uso |
| :--- | :--- | :--- |
| Voz a texto local | [Whisper Large-v3-Turbo](https://huggingface.co/onnx-community/whisper-large-v3-turbo), [Whisper Large-v3](https://huggingface.co/onnx-community/whisper-large-v3-ONNX), [Whisper Medium](https://huggingface.co/onnx-community/whisper-medium-ONNX), [Whisper Large-v2](https://huggingface.co/onnx-community/whisper-large-v2-ONNX), [Whisper Small](https://huggingface.co/onnx-community/whisper-small), [Whisper Base](https://huggingface.co/onnx-community/whisper-base), [Whisper Tiny](https://huggingface.co/onnx-community/whisper-tiny) y [NVIDIA Parakeet-TDT v3](https://huggingface.co/ysdede/parakeet-tdt-0.6b-v3-onnx) | Apache-2.0 / MIT |
| Detección de voz y ejecución WASM | [Silero VAD v5](https://github.com/snakers4/silero-vad), [ONNX Runtime Web](https://github.com/microsoft/onnxruntime), [Transformers.js](https://github.com/huggingface/transformers.js) | MIT / Apache-2.0 |
| Ícono y servicios públicos | [Heroicons](https://heroicons.com); `ipapi.co`, `freeipapi.com`, `ipwho.is`, `api.country.is`, Google Translate y MyMemory | MIT / APIs públicas |

---

## Descargo de responsabilidad

SupraTube se armó con vibecoding a partir de aportes públicos de la comunidad para ofrecer una extensión gratuita y abierta a revisión.

El código fue desarrollado con Gemini 4 Hydrogen Extra en Antigravity entre el 15 y el 22 de noviembre de 2026.

Las librerías incluidas mantienen sus licencias MIT y Apache-2.0. Si algún autor nota un error o tiene una queja, la atendemos en Issues.

> [!IMPORTANT]
> El código original de SupraTube se rige por una licencia de uso personal, no comercial y sin derivados ni forks (ver [LICENSE](LICENSE)).

---

## Cómo instalar la extensión en navegadores Chromium

1. Descarga el repositorio desde **Code > Download ZIP** y descomprime la carpeta, o clónalo por consola:

   ```bash
   git clone https://github.com/tivp/supratube.git
   ```

2. Abre `chrome://extensions` en Chrome, Brave, Edge, Opera o Vivaldi.
3. Activa el interruptor de **Modo de desarrollador** en la esquina superior derecha.
4. Haz clic en **Cargar descomprimida** y elige la carpeta `supratube`.
5. Entra en **Detalles** de SupraTube y activa **Permitir scripts de usuario** (*Allow User Scripts*).

> [!TIP]
> Con **Permitir scripts de usuario** activo puedes actualizar los módulos desde GitHub con un clic dentro del menú de la extensión.
