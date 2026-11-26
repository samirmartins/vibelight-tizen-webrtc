"""Finish a candidate: audit the three built files and make them the workspace-root candidates.

Run after the widget (tools/package_wgt.py) and the Windows gateway (packaging/windows/build-docker-local.sh) were built
into one scratch folder:

    python3 tools/finish_candidate.py [scratch-folder]

Everything is checked first; only when every check passes are the previous root candidates replaced and SHA256SUMS
rewritten, so a refused candidate never leaves the root half changed. Candidates of other versions (and the ForceGM
widget of 0.1.0/0.1.1) move to local-data/build/previous-candidates. Nothing is signed, installed or run.
"""
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import struct
import subprocess
import sys
import zipfile

ROOT=Path(__file__).resolve().parent.parent
sys.path.insert(0,str(ROOT/'tools'))
from candidate_name import candidate_name

# Paths whose change makes an already built widget or gateway stale.
PRODUCT_PATHS=['client','ui','gateway','shared','packaging','resources','tools/package_wgt.py','tools/candidate_name.py','tools/windows',
               'LICENSE','THIRD_PARTY_NOTICES.md','licenses']
GATEWAY_PATHS=['gateway','shared','packaging/windows','tools/windows','CMakeLists.txt','licenses/windows-gateway.txt']
PEM_KEY=re.compile(rb'-----BEGIN [A-Z ]*PRIVATE KEY-----\s*[A-Za-z0-9+/=\s]{100,}-----END [A-Z ]*PRIVATE KEY-----')
# The public repository and label are part of the product identity. A home path is not; further private terms (names,
# account or folder names) are never kept in this source: list them, comma separated, in VIBELIGHT_PRIVATE_TERMS.
# /home/web_user/ and /home/moonlight/ are build-time paths of the reviewed upstream wake helper, not this machine.
def personal_pattern():
    terms=[term.strip() for term in os.environ.get('VIBELIGHT_PRIVATE_TERMS','').split(',') if term.strip()]
    return re.compile('|'.join([r'/home/(?!web_user/|moonlight/)[a-z0-9_.-]+/']+[re.escape(term) for term in terms]).encode(),re.I)

class CandidateError(Exception):pass

def names():
    return {'wgt':candidate_name('wgt'),'exe':candidate_name('exe')}

def audit_text(label,data):
    if PEM_KEY.search(data):raise CandidateError(f'{label}: a private key is embedded')
    if personal_pattern().search(data):raise CandidateError(f'{label}: private or personal text is embedded')

def audit_exe(path):
    data=Path(path).read_bytes()
    if len(data)<0x200 or data[:2]!=b'MZ':raise CandidateError('EXE: not a Windows program')
    offset=struct.unpack_from('<I',data,0x3C)[0]
    if data[offset:offset+4]!=b'PE\0\0':raise CandidateError('EXE: missing PE header')
    machine=struct.unpack_from('<H',data,offset+4)[0]
    magic=struct.unpack_from('<H',data,offset+24)[0]
    subsystem=struct.unpack_from('<H',data,offset+24+68)[0]
    if machine!=0x8664 or magic!=0x20b:raise CandidateError('EXE: not a 64-bit x86 Windows program')
    if subsystem!=2:raise CandidateError('EXE: not a GUI program')
    audit_text('EXE',data)

VARIANT='GameMode'
def audit_wgt(path,variant=VARIANT):
    try:archive=zipfile.ZipFile(path)
    except zipfile.BadZipFile:raise CandidateError(f'{Path(path).name}: not a widget archive')
    with archive:
        for name in archive.namelist():
            audit_text(f'{Path(path).name}:{name}',archive.read(name))
        config=archive.read('config.xml').decode()
        info=archive.read('app-info.js').decode()
    found=re.search(r'"variant":\s*"([A-Za-z]+)"',info)
    if not found or found.group(1)!=variant:raise CandidateError(f'{Path(path).name}: variant is not {variant}')
    mode=re.search(r'use\.game\.mode"\s+value="(true|false)"',config)
    if not mode or mode.group(1)!='true':
        raise CandidateError(f'{Path(path).name}: the widget does not ask for Samsung Game Mode')
    build=re.search(r'"build":\s*"([a-f0-9]{7,40})"',info)
    if not build:raise CandidateError(f'{Path(path).name}: no build id')
    return build.group(1)

def git(*args):
    return subprocess.run(['git','-c',f'safe.directory={ROOT}','-C',str(ROOT),*args],capture_output=True,text=True)

def product_changed(build):
    """True when a product file changed after the commit the widgets were built from."""
    run=git('diff','--quiet',build,'HEAD','--',*PRODUCT_PATHS)
    if run.returncode not in (0,1):raise CandidateError(f'the widget build {build} is unknown to this repository')
    return run.returncode==1

def exe_is_current(exe):
    """The gateway must have been built after the last commit that changed it."""
    run=git('log','-1','--format=%ct','--',*GATEWAY_PATHS)
    if run.returncode or not run.stdout.strip():return True
    return Path(exe).stat().st_mtime>=int(run.stdout.strip())

def finish(workspace,build_dir,head=None,product_changed=product_changed,exe_is_current=exe_is_current):
    workspace,build_dir=Path(workspace),Path(build_dir)
    wanted=names()
    for key,name in wanted.items():
        if not (build_dir/name).is_file():raise CandidateError(f'{name} is missing in {build_dir}')
    audit_exe(build_dir/wanted['exe'])
    build=audit_wgt(build_dir/wanted['wgt'])
    if product_changed(build):raise CandidateError(f'the product changed since the widget was built from {build}; build it again')
    if not exe_is_current(build_dir/wanted['exe']):raise CandidateError('the EXE is older than the last gateway change; build it again')
    # Phase 1 stages every file next to its final place; nothing in the root changes yet. A failure here removes
    # what was staged. Phase 2 only renames, which also replaces files this account may not write to directly.
    order=[wanted['exe'],wanted['wgt']]
    staged=[]
    try:
        for name in order:
            shutil.copyfile(build_dir/name,workspace/(name+'.new'));staged.append(name+'.new')
        checksums=''.join(hashlib.sha256((build_dir/name).read_bytes()).hexdigest()+'  '+name+'\n' for name in order)
        (workspace/'SHA256SUMS.new').write_text(checksums);staged.append('SHA256SUMS.new')
    except BaseException:
        for name in staged:(workspace/name).unlink(missing_ok=True)
        raise
    for name in staged:
        (workspace/name).replace(workspace/name[:-len('.new')])
    # Older candidates are not deleted: they move out of the root, so only the current candidate stays there.
    aside=workspace/'local-data/build/previous-candidates'
    for path in sorted(workspace.glob('VibeLight-WebRTC-*')):
        if path.is_file() and path.name not in order and re.fullmatch(r'VibeLight-WebRTC-[A-Za-z0-9]{1,32}-\d+\.\d+\.\d+(-ForceGM)?\.(wgt|exe)',path.name):
            aside.mkdir(parents=True,exist_ok=True);path.replace(aside/path.name)
    return build

def main():
    workspace=ROOT.parent
    build_dir=Path(sys.argv[1]) if len(sys.argv)>1 else workspace/'local-data/build/candidate-0.1.0'
    try:build=finish(workspace,build_dir)
    except CandidateError as error:
        print('REFUSED: '+str(error));raise SystemExit(1)
    print(f'Candidate from build {build} is now in {workspace}: '+', '.join(names().values())+' and SHA256SUMS. Nothing was signed, installed or run.')

if __name__=='__main__':main()
