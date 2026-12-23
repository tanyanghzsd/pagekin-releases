"""Verify the renderer-only update relative to the previous local edition."""
import json, hashlib, sys, mmap, re, io
from pathlib import Path
from PIL import Image
here=Path(__file__).resolve().parent.parent
before='92b4dee09afd795b59598eca61ad74265da1172ab96af0408bc78bf9746e814f'
previous=here/'backup/app-92b4dee09afd.asar'
target=here/'.work/finalization.asar'
installed=here/'win-unpacked/resources/app.asar'
def digest(data):return hashlib.sha256(data).hexdigest()
def parse(data):
    offset=int.from_bytes(data[4:8],'little')+8
    header=json.loads(data[16:16+int.from_bytes(data[12:16],'little')].decode())
    def walk(base,key):
        for name,item in base['files'].items():
            if 'files' in item:
                yield from walk(item,key+name+'/')
            else:
                i=int(item.get('offset',0))+offset
                yield (key+name,({k:v for k,v in item.items() if k!='offset'},
                    memoryview(data)[i:i+int(item['size'])] if 'offset' in item else None))
    return dict(walk(header,''))
def image_file(path):
    with path.open('rb') as f:return mmap.mmap(f.fileno(),0,access=mmap.ACCESS_READ)
base=image_file(previous)
assert digest(base)==before
old=parse(base)
candidate=image_file(target)
signature=digest(candidate)
new=parse(candidate)
assert not set(old)-set(new)
changed={n for n in new if n not in old or new[n]!=old[n]}
renderer='dist/assets/App-DTF5x-a2.js'
assets='dist/assets/studio/'
assert renderer in changed
for name in sorted(changed):
    if name!=renderer:
        assert name.startswith(assets) and name.endswith(('.webp','.css')),name
        assert new[name][1]==(here/'ui'/name[len(assets):]).read_bytes()
    if name.endswith('.webp'):
        with Image.open(io.BytesIO(new[name][1])) as im:
            im.load()
            assert im.size in [(680,960),(2800,800)]
    assert digest(new[name][1])==new[name][0]['integrity']['hash']
    print('+' if name not in old else '~',name)
source=bytes(new[renderer][1]).decode('utf8')
for name in ['PkShelfTools','PkAtlas','PkAtlasButton','PkDesk','PkDivider','PkParagraphs','PkReference','PkStoryBoard','PkBoardModes']:
    assert source.count('function '+name+'(')==1,name
for code in ['atlas.js','gallery.js','wall.js','desk.js']:
    content=(here/'ui'/code).read_text(encoding='utf-8')
    assert not re.search(r'\b(?:fetch|eval|XMLHttpRequest|openExternal|WebSocket)\s*\(',content)
    assert content.strip() in source.replace('\r\n','\n')
assert not any(term in source for term in ['仅文风审核','仅文风审稿','Style review only'])
assert len(new)>9700
print('total',len(new),'identical',len(new)-len(changed),'changed',len(changed),'previous',len(old),'sha256',signature)
if '--installed' in sys.argv:
    assert digest(image_file(installed))==signature
    assert (here/'backup/installed.sha256').read_text().strip()==signature
    print('Installed executable resources equal tested image.')

