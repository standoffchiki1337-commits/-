from pathlib import Path
import base64
d=Path('next')
def enc(name,mime):
 return 'data:'+mime+';base64,'+base64.b64encode((d/name).read_bytes()).decode()
s=(d/'index.html').read_text()
s=s.replace('href="logo.svg"','href="'+enc('logo.svg','image/svg+xml')+'"').replace('src="logo.svg"','src="'+enc('logo.svg','image/svg+xml')+'"')
s=s.replace('<link rel="stylesheet" href="style.css">','<style>'+(d/'style.css').read_text()+'</style>')
for name in ['rings.js','mp4.js','twitch.js','studio.js']:
 s=s.replace('<script src="'+name+'" defer></script>','').replace('</body>','<script>'+(d/name).read_text()+'</script></body>')
Path('index.html').write_text(s)
import json
Path("worker.mjs").write_text("const HTML="+json.dumps(s,ensure_ascii=False)+";\n"+(d/'api.mjs').read_text())
