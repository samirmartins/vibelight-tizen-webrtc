"""Build the unsigned local WGT from the reviewed UI tree. No signing, no install."""
import argparse, hashlib, json, os, re, shutil, subprocess, tempfile, zipfile
import xml.etree.ElementTree as ET
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit
import sys
sys.path.insert(0,str(Path(__file__).resolve().parent))
from candidate_name import candidate_label, candidate_name

ROOT = Path(__file__).resolve().parent.parent
WORKSPACE = Path(os.environ.get('VIBELIGHT_WORKSPACE', ROOT.parent)).resolve()
STAGE = WORKSPACE / 'local-data/build/wgt-stage'
OUT_DIR = Path(os.environ.get('VIBELIGHT_ARTIFACT_DIR', WORKSPACE)).resolve()
if OUT_DIR == ROOT or ROOT in OUT_DIR.parents:
    raise ValueError('Installer output must stay outside the source checkout')
RESOURCE_DIR = ROOT / 'resources/wake'
WOL = ['wake-helper.js','wake-helper.js.mem','wake-helper.wasm','wake-helper.worker.js']
WOL_GLUE_SHA256 = 'e8dcd3b93353dd41d79f4225a05c25ed5e4aee9b043e4c60b2378817c85f6e24'
UI = ROOT / 'ui'
BUNDLE = ROOT / 'client/gateway/ui/app.bundle.js'
PACKAGE_ID = 'VibeLightR'
APPLICATION_ID = PACKAGE_ID + '.WebRTC'

def sha(path): return hashlib.sha256(path.read_bytes()).hexdigest()

class AssetReferences(HTMLParser):
    def __init__(self):
        super().__init__(); self.sources=[]
    def handle_starttag(self,tag,attrs):
        values=dict(attrs)
        if tag in {'script','img'} and values.get('src'):self.sources.append(values['src'])
        if tag=='link' and values.get('href'):self.sources.append(values['href'])

def validate_assets(stage):
    """Fail before creating a WGT if an active page asset is missing."""
    parser=AssetReferences();parser.feed((stage/'index.html').read_text())
    base=stage.resolve()
    for source in parser.sources+['wol-module.js']:
        if source=='$WEBAPIS/webapis/webapis.js':continue # Supplied by Tizen, never packaged.
        url=urlsplit(source)
        if url.scheme or url.netloc:raise ValueError('External page asset: '+source)
        target=(base/unquote(url.path)).resolve()
        if not target.is_relative_to(base) or not target.is_file():
            raise ValueError('Missing or escaping package asset: '+source)
    return len(parser.sources)

def wake_module(glue):
    """Scope the reviewed glue without changing its WASM, worker or UDP binding."""
    if hashlib.sha256(glue).hexdigest()!=WOL_GLUE_SHA256:
        raise ValueError('Wake helper glue differs from the reviewed build')
    template=(ROOT/'packaging/wol-module.template.js').read_text()
    marker='/* @CANONICAL_GLUE@ */'
    if template.count(marker)!=1:raise ValueError('Invalid wake helper template')
    return template.replace(marker,glue.decode())

def build_commit():
    try:
        return subprocess.check_output(['git','-C',str(ROOT),'-c',f'safe.directory={ROOT}',
                                       'rev-parse','--short=12','HEAD'],
                                       text=True,stderr=subprocess.DEVNULL).strip()
    except (OSError,subprocess.CalledProcessError):
        return 'Unavailable'

def package_info(config,variant='Normal'):
    widget=ET.parse(config).getroot()
    application=widget.find('{http://tizen.org/ns/widgets}application')
    channel=json.loads((ROOT/'packaging/release-channel.json').read_text())
    runtime=json.loads((ROOT/'packaging/web-runtime.json').read_text())
    version=widget.attrib['version']
    if not re.fullmatch(r'(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})',version) or \
        any(int(part)>limit for part,limit in zip(version.split('.'),[255,255,65535])) or \
        application is None or application.attrib.get('id')!=channel['applicationId'] or \
        not re.fullmatch(r'[A-Za-z0-9]{10}',application.attrib.get('package','')) or \
        application.attrib.get('package')!=PACKAGE_ID or channel['applicationId']!=APPLICATION_ID or \
        application.attrib.get('required_version')!=runtime['tizenVersion'] or \
        channel['product']!='vibelight-webrtc' or \
        not isinstance(channel['repository'],str) or \
        not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9-]{0,38}/[A-Za-z0-9][A-Za-z0-9_.-]{0,99}',channel['repository']) or \
        channel['repository'].lower()=='samirmartins/vibelight-tizen' or channel['tagPrefix']!='v':
        raise ValueError('Invalid WebRTC package/release identity')
    return {'name':'VibeLight WebRTC','product':channel['product'],'applicationId':channel['applicationId'],'packageId':PACKAGE_ID,
            'version':version,'build':build_commit(),'variant':variant,
            'update':{'repository':channel['repository'],'tagPrefix':channel['tagPrefix'],
                      'candidateLabel':candidate_label(ROOT/'packaging/release-channel.json')}}

GAME_MODE_KEY='http://samsung.com/tv/metadata/use.game.mode'
def request_game_mode(config):
    # ForceGM: the same app asks the TV to put the panel in Game Mode, as the WASM ForceGM widget does.
    text=config.read_text()
    old=f'<tizen:metadata key="{GAME_MODE_KEY}" value="false"/>'
    if text.count(old)!=1:raise ValueError('config.xml must declare the panel Game Mode request exactly once')
    config.write_text(text.replace(old,f'<tizen:metadata key="{GAME_MODE_KEY}" value="true"/>'))

def prepare_stage(stage,variant='Normal'):
    if variant not in ('Normal','ForceGM'):raise ValueError('Widget variant must be Normal or ForceGM')
    shutil.copytree(UI, stage, dirs_exist_ok=True)
    shutil.copy(ROOT / 'packaging/config.xml', stage / 'config.xml')
    if variant=='ForceGM':request_game_mode(stage/'config.xml')
    shutil.copy(ROOT / 'packaging/webrtc-icon.png', stage / 'icon.png')
    shutil.copy(BUNDLE, stage / 'app.bundle.js')
    shutil.copy(ROOT / 'packaging/wol-bridge.js', stage / 'wol-bridge.js')
    # The license texts travel inside the widget.
    (stage / 'licenses').mkdir(exist_ok=True)
    for name in ('LICENSE','THIRD_PARTY_NOTICES.md'): shutil.copy(ROOT / name, stage / 'licenses' / name)
    for part in ('ui','wake-helper'): shutil.copytree(ROOT / 'licenses' / part, stage / 'licenses' / part, dirs_exist_ok=True)
    info=package_info(stage/'config.xml',variant)
    (stage / 'app-info.js').write_text('window.vibelightInfo = '+json.dumps(info)+';\n')
    inputs=json.loads((RESOURCE_DIR/'manifest.json').read_text())
    for name, expected in inputs['files'].items():
        if sha(RESOURCE_DIR/name)!=expected: raise ValueError('Modified canonical helper asset: '+name)
    for name in WOL:
        (stage/name).write_bytes((RESOURCE_DIR/name).read_bytes())
    (stage/'wol-module.js').write_text(wake_module((RESOURCE_DIR/'wake-helper.js').read_bytes()))
    index = stage / 'index.html'
    html = index.read_text().replace('../client/gateway/ui/app.bundle.js', 'app.bundle.js')
    html = html.replace('  <script type="text/javascript" src="app.bundle.js"></script>',
        '  <script type="text/javascript" src="app-info.js"></script>\n'
        '  <script type="text/javascript" src="wol-bridge.js"></script>\n'
        '  <script type="text/javascript" src="app.bundle.js"></script>')
    assert 'app-info.js' in html and 'app.bundle.js' in html and 'wol-bridge.js' in html and '../client/' not in html
    index.write_text(html)
    validate_assets(stage)
    return info

def output_path(info,directory):
    # Standard candidate name (tools/candidate_name.py); signing status is in the manifest.
    return Path(directory)/candidate_name('wgt',info['version'],variant=info.get('variant','Normal'))

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check',action='store_true',help='Validate an isolated stage; do not create/replace a WGT')
    parser.add_argument('--variant',choices=['Normal','ForceGM'],default='Normal',help='ForceGM asks the TV to put the panel in Game Mode')
    args=parser.parse_args()
    if args.check:
        with tempfile.TemporaryDirectory(prefix='vibelight-package-check-') as directory:
            stage=Path(directory);prepare_stage(stage,args.variant)
            print('PASS package assets: isolated stage validated; no WGT generated')
        return
    OUT_DIR.mkdir(parents=True,exist_ok=True)
    if STAGE.exists(): shutil.rmtree(STAGE)
    info=prepare_stage(STAGE,args.variant)
    files = sorted(p for p in STAGE.rglob('*') if p.is_file())
    manifest = {'app_id': info['applicationId'], 'version': info['version'], 'signed': False,
                'wol_helper_source': 'resources/wake/manifest.json', 'app_info': info,
                'files': [{'path': str(p.relative_to(STAGE)), 'sha256': sha(p), 'bytes': p.stat().st_size} for p in files]}
    output=output_path(info,OUT_DIR)
    with zipfile.ZipFile(output, 'w', zipfile.ZIP_DEFLATED) as archive:
        for path in files: archive.write(path, path.relative_to(STAGE))
    metadata_dir = WORKSPACE / 'local-data/install-support' if OUT_DIR == WORKSPACE else OUT_DIR
    metadata_dir.mkdir(parents=True, exist_ok=True)
    manifest_name='wgt-manifest.json' if args.variant=='Normal' else 'wgt-manifest-ForceGM.json'
    (metadata_dir / manifest_name).write_text(json.dumps(manifest, indent=2) + '\n')
    print(f'{output} ({output.stat().st_size} bytes, {len(files)} files, unsigned)')

if __name__ == '__main__': main()
