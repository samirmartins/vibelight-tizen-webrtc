"""Acquire pinned public build inputs into the private workspace, never into Git."""
from pathlib import Path
import os,json,hashlib,urllib.request,tarfile,zipfile,shutil
from verify_sources import ROOT,source_manifest,verify
WORKSPACE=Path(os.environ.get('VIBELIGHT_WORKSPACE',ROOT.parent)).resolve()
def download(url,path,expected=None):
    if not path.exists():
        path.parent.mkdir(parents=True,exist_ok=True)
        with urllib.request.urlopen(url,timeout=120) as response:path.write_bytes(response.read())
    if expected and hashlib.sha256(path.read_bytes()).hexdigest()!=expected:
        raise ValueError('Downloaded input does not match its locked SHA-256: '+path.name)
def extract(archive,destination):
    destination.mkdir(parents=True,exist_ok=True)
    with tarfile.open(archive) as data:
        if any(m.issym() or m.islnk() for m in data.getmembers()):raise ValueError('Linked source archive member')
        data.extractall(destination,filter='data')
def main():
    cache=WORKSPACE/'local-data/dependencies/windows-cache';sources=cache/'windows-sources'
    lock=json.loads((ROOT/'tools/windows/sources.lock.json').read_text())
    for item in lock['components']:
        parent=sources/item.get('parent',item['name']);target=parent/item['subdirectory'] if 'subdirectory' in item else parent
        if target.is_dir() and source_manifest(target,[],item.get('exclude',[]))==(item['fileCount'],item['manifestSha256']):continue
        url=item['repository'].removesuffix('.git').replace('https://github.com/','https://codeload.github.com/')+'/tar.gz/'+item['commit']
        archive=cache/'downloads'/(item['name']+'-'+item['commit']+'.tar.gz');download(url,archive)
        stage=cache/('extract-'+item['name']);extract(archive,stage);children=list(stage.iterdir())
        if len(children)!=1:raise ValueError('Unexpected archive layout')
        if target.exists():raise ValueError('Refusing to replace a different dependency cache: '+item['name'])
        target.parent.mkdir(parents=True,exist_ok=True);shutil.move(str(children[0]),target);stage.rmdir()
    verify(sources)
    tools=WORKSPACE/'local-data/dependencies/windows-build-tools';tools.mkdir(parents=True,exist_ok=True)
    for item in json.loads((ROOT/'tools/windows/build-tools.lock.json').read_text()):
        filename=item['url'].rsplit('/',1)[-1] if item['name']!='dav1d' else 'dav1d-'+item['version']+'.tar.gz'
        archive=tools/filename;download(item['url'],archive,item['sha256'])
        if filename.endswith('.whl'):
            with zipfile.ZipFile(archive) as data:data.extractall(tools/'python')
        elif not (tools/('dav1d-'+item['version'])).exists():extract(archive,tools)
    binary=next((tools/'python').glob('ninja-*.data/scripts/ninja'));(tools/'bin').mkdir(exist_ok=True)
    shutil.copyfile(binary,tools/'bin/ninja');(tools/'bin/ninja').chmod(0o755)
    print('Pinned dependency sources and build tools verified outside the source checkout.')
if __name__=='__main__':main()
