#!/bin/sh
# Builds _site/ for GitHub Pages: only the application files and the example
# family. The security policy, sent as a header by server.js, goes into the page here.
set -eu

rm -rf _site
mkdir -p _site/data/arbres
cp -R index.html package.json manifest.webmanifest sw.js assets css images js _site/
cp data/arbres/exemple-famille-bertrand.json _site/data/arbres/

# Voice commands run in the browser here (js/services/voice.js): Whisper and Qwen's libraries come
# from jsDelivr (exact versions), their models from Hugging Face; WebAssembly and workers run them.
# worker-src 'self' and manifest-src 'self': the installed application (sw.js, manifest.webmanifest).
CSP="default-src 'self'; script-src 'self' blob: https://cdn.jsdelivr.net 'wasm-unsafe-eval'; worker-src 'self' blob:; manifest-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data: blob: https://tile.openstreetmap.org; connect-src 'self' https://nominatim.openstreetmap.org https://api-lannuaire.service-public.fr https://api.github.com https://raw.githubusercontent.com https://cdn.jsdelivr.net https://huggingface.co https://*.huggingface.co https://*.hf.co; object-src 'none'; base-uri 'none'; form-action 'none'"
sed -i "s|<meta charset=\"utf-8\">|<meta charset=\"utf-8\">\n  <meta http-equiv=\"Content-Security-Policy\" content=\"$CSP\">|" _site/index.html

# Installed application: the service worker keeps every file of this version for working offline
# (version of package.json and fingerprint of the files: a new site, a new cache)
node scripts/precache.mjs _site
