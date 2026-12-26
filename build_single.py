#!/usr/bin/env python3
"""產生離線單檔 pocket-scanner.html：python3 build_single.py"""
import base64, pathlib, re
R = pathlib.Path(__file__).parent
old = (R/'pocket-scanner.html').read_text(encoding='utf-8')
cvjs = re.search(r'<script>\n\(function\(root,factory\).*?</script>', old, re.S).group(0)   # 沿用舊單檔內的 OpenCV
html = (R/'index.html').read_text(encoding='utf-8')
html, n = re.subn(r'<script src="https://cdn[^"]*opencv\.js"[^>]*></script>', lambda m: cvjs, html); assert n == 1
blobs = ''.join('<script type="application/octet-stream" id="%s">%s</script>\n' % (i, base64.b64encode((R/p).read_bytes()).decode()) for i, p in
  [('b-mjs','vendor/ort-wasm-simd-threaded.mjs'), ('b-wasm','vendor/ort-wasm-simd-threaded.wasm'), ('b-model','models/docaligner.onnx')])
ort = '<script>' + (R/'vendor/ort.wasm.min.js').read_text(encoding='utf-8').replace('</script', '<\\/script') + '</script>\n'
i = html.index(cvjs)
(R/'pocket-scanner.html').write_text(html[:i] + blobs + ort + html[i:], encoding='utf-8')
