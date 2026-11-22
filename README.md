<p align="center">
  <img width="128" height="128" alt="SupraTube" src="icons/icon-128.png" />
</p>

# SupraTube

SupraTube es una extensión gratuita creada para que cualquier persona disfrute YouTube sin barreras ni enredos. Quita anuncios, pone buena imagen, elige tu idioma y agrega subtítulos claros para que todos puedan entender cualquier video, manteniendo el YouTube de siempre.

# Qué es lo que tiene

1. **Sin anuncios:** Bloquea avisos antes y durante el video; si alguno no se deja saltar, lo acelera en silencio al instante.
2. **Salto de patrocinios:** Salta menciones pagadas e intros con SponsorBlock y marca esos tramos en verde en la barra.
3. **Imagen 1080p automática:** Elige 1080p (o 1080p Premium si tienes cuenta) sin bajar la calidad ni abrir avisos de pago.
4. **Audio en tu idioma:** En videos con varios idiomas elige el tuyo automáticamente, respetando siempre si tú eliges otro.
5. **Subtítulos automáticos:** Detecta tu idioma según tu país y enciende subtítulos en videos extranjeros, incluso en Shorts.
6. **Subtítulos IA locales:** Si falta texto, transcribe el audio en hilos de 5 min en tu computadora con formato tipo YouTube.
7. **Atajos en el chat IA:** Suma dos botones verdes (*Resume de verdad* y *Versión corregida*) sin tapar las opciones originales.
8. **Descargar texto (.txt):** Baja la transcripción original o la generada por IA desde el menú de tres puntos del video.
9. **Fácil de actualizar:** Activa o apaga cada función desde la extensión y descarga mejoras desde GitHub con un solo clic.

# De dónde salió cada cosa

- El núcleo de la extensión y su actualizador desde GitHub salieron de un fork del proyecto propio **Maximus Orden | Blackboard** (`tivp`).
- La descarga de transcripciones en `.txt` y el respaldo de audio en página salieron del proyecto propio **Canal de YouTube a TXT (`Chan2TXT`)** (`tivp`).
- La base inicial de bloqueo y saltos salió del script [EasyTube V5](https://greasyfork.org/en/scripts/561432) (`#561432`, por **2pixel**), extraído de Greasy Fork.
- El bloqueo temprano y acelerado de anuncios se inspiró en [All-in-One Video Downloader & Ad Blocker](https://greasyfork.org/scripts/579352-all-in-one-video-downloader-ad-blocker-youtube-tiktok-x-instagram-facebook-more) (`#579352`, por **Juls**), de Greasy Fork.
- El salto de patrocinios y la barra verde usan la API de [SponsorBlock](https://sponsor.ajay.app) e ideas de [SponsorBlock Lite](https://greasyfork.org/scripts/560869-sponsorblock-lite) (`#560869`, **hxueh**) y [YT SuperTool](https://greasyfork.org/scripts/604559-yt-supertool) (`#604559`, **CheemsGalaxy**), de Greasy Fork.
- La selección segura de 1080p / Premium se inspiró en [YouTube HD Plus](https://greasyfork.org/scripts/508784-youtube-hd-plus) (`#508784`, **Fznhq**) y [Youtube HD](https://greasyfork.org/scripts/23661-youtube-hd) (`#23661`, **adisib**), de Greasy Fork.
- El control de subtítulos y detección de audio se inspiró en [YouTube +](https://greasyfork.org/scripts/537017-youtube) (`#537017`, **diorhc**), [YouTube Alchemy](https://greasyfork.org/scripts/521686-youtube-alchemy) (`#521686`, **Tim Macy**) y [More YouTube Hotkeys](https://greasyfork.org/scripts/383570-more-youtube-hotkeys) (`#383570`, **jcunews**), de Greasy Fork.
- El rescate de pistas ocultas y transcripción se inspiró en [YouTube Enhancer Tools](https://greasyfork.org/scripts/543423-youtube-%E6%B2%B9%E7%AE%A1%E6%B5%8F%E8%A7%88%E5%8A%A9%E6%89%8B) (`#543423`, **RunningCheese**), [YouTube Subtitle Downloader](https://greasyfork.org/scripts/593216-youtube-subtitle-downloader-current-captions-to-txt) (`#593216`, **Johnny Chen**) y [YouTube Force Transcript Loader](https://greasyfork.org/scripts/581415-youtube-force-transcript-loader-debugger-trusted-types-dom) (`#581415`, **User**), de Greasy Fork.
- La recarga limpia en pestañas abiertas se inspiró en [MouseTooltipTranslator](https://github.com/ttop32/MouseTooltipTranslator) (**ttop32**, GitHub) y [Youtube bilingual subtitles](https://greasyfork.org/scripts/403096-youtube%E8%AE%B0%E5%BF%86%E6%81%A2%E5%A4%8D%E5%8F%8C%E8%AF%AD%E5%AD%97%E5%B9%95%E5%92%8C%E6%92%AD%E6%94%BE%E9%80%9F%E5%BA%A6-%E4%B8%8B%E8%BD%BD%E5%AD%97%E5%B9%95) (`#403096`, **szdailei**, Greasy Fork).
- La captura de audio y el botón de subtítulos IA se inspiraron en [VIE-Translate-by-me](https://github.com/chu0n6-iot/VIE-Translate-by-me-) (**chu0n6-iot**), [image-copy](https://github.com/rafa-coelho/image-copy) (**rafa-coelho**), [murmur](https://github.com/wankdanker/murmur) (**wankdanker**), [saybeam](https://github.com/byjoellobo/saybeam) (**byjoellobo**) y [Amazon IVS WebGPU Captions Demo](https://github.com/aws-samples/amazon-ivs-webgpu-captions-demo), de GitHub.
- El motor de voz IA local usa [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) (**k2-fsa**), [@sherpaw/asr](https://github.com/moeru-ai/sherpaw) (**moeru-ai**), [Kroko Streaming Zipformer](https://huggingface.co/csukuangfj/sherpa-onnx-streaming-zipformer-es-kroko-2025-08-06), [Silero VAD v5](https://github.com/snakers4/silero-vad), [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) y [Transformers.js](https://github.com/huggingface/transformers.js).
- El ícono de descarga usa [Heroicons](https://heroicons.com); el idioma por país y traducción usan servicios públicos (`ipapi.co`, `freeipapi.com`, `ipwho.is`, `api.country.is`, Google Translate y MyMemory).

# Descargo de responsabilidad

Este proyecto nació con vibecoding, uniendo ideas y aportes de la comunidad para crear una extensión útil, gratuita y transparente.

Fue creado con Gemini 4 Hydrogen Extra en Antigravity (iniciado el 15/11/2026 y actualizado hasta el 22/11/2026).

Las librerías incluidas conservan sus licencias MIT y Apache-2.0. Respetamos a cada autor citado y atendemos cualquier reclamo en Issues.

El código original de SupraTube se protege bajo licencia de uso personal no comercial y sin forks ni derivados (ver [LICENSE](LICENSE)).

# Cómo instalar la extensión en navegadores Chromium

1. Descarga este repositorio en **Code > Download ZIP** (o clónalo) y descomprime la carpeta en tu computadora.
2. Abre `chrome://extensions` en tu navegador Chromium (Chrome, Brave, Edge, Opera o Vivaldi).
3. Activa **Modo de desarrollador** en la esquina superior derecha.
4. Pulsa **Cargar descomprimida** y selecciona la carpeta `supratube`.
5. Entra en **Detalles** de SupraTube y activa **Permitir scripts de usuario** (*Allow User Scripts*) para recibir actualizaciones desde GitHub.
