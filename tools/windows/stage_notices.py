"""Stage the actual static-build licenses and hashes outside the source checkout."""
from pathlib import Path
import argparse,json,hashlib,shutil,os,sys
ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/'tools'))
from candidate_name import candidate_name
def main():
    parser=argparse.ArgumentParser();parser.add_argument('output',type=Path);parser.add_argument('--sources',required=True,type=Path);args=parser.parse_args()
    workspace=Path(os.environ.get('VIBELIGHT_WORKSPACE',ROOT.parent)).resolve()
    output=args.output.resolve()
    support=(workspace/'local-data' if output==workspace else output)/'install-support/windows'
    licenses=support/'licenses';licenses.mkdir(parents=True,exist_ok=True)
    lock=json.loads((ROOT/'tools/windows/sources.lock.json').read_text());rows=[]
    for item in lock['components']:
        base=args.sources/item.get('parent',item['name'])
        if 'subdirectory' in item:base/=item['subdirectory']
        for file in base.iterdir():
            if file.is_file() and file.name.upper().startswith(('LICENSE','COPYING','COPYRIGHT','NOTICE')):shutil.copyfile(file,licenses/(item['name']+'-'+file.name))
        rows.append('| '+item['name']+' | '+item.get('version',item['commit'][:12])+' | '+item['commit']+' |')
    for name in ['moonlight-common-c','json']:
        base=ROOT/'gateway/third_party'/name
        for file in base.iterdir():
            if file.is_file() and file.name.upper().startswith(('LICENSE','COPYING','COPYRIGHT')):shutil.copyfile(file,licenses/(name+'-'+file.name))
    for name in ['enet','nanors']:
        base=ROOT/'gateway/third_party/moonlight-common-c'/name
        for file in base.iterdir():
            if file.is_file() and file.name.upper().startswith(('LICENSE','COPYING')):shutil.copyfile(file,licenses/(name+'-'+file.name))
    shutil.copyfile(workspace/'local-data/dependencies/windows-build-tools/dav1d-1.5.1/COPYING',licenses/'dav1d-COPYING')
    shutil.copyfile(ROOT/'LICENSE',support/'LICENSE');shutil.copyfile(ROOT/'gateway/THIRD_PARTY_NOTICES.md',licenses/'UPSTREAM_NOTICES.md')
    for source in [Path('/usr/share/doc/gcc-13-mingw-w64-x86-64-posix/copyright'),Path('/usr/share/doc/mingw-w64-common/copyright')]:
        if source.exists():shutil.copyfile(source,licenses/(source.parent.name+'-copyright'))
    text='# Static Windows build notices\n\nThis build uses Windows system DLLs only. The historical upstream installer DLL list does not describe this build.\n\n| Component | Version | Commit |\n|---|---|---|\n'+'\n'.join(rows)+'\n\nAdditional dependency: dav1d 1.5.1 (BSD-2-Clause), used only for AV1 sequence-header parsing. GCC runtime libraries retain the GCC Runtime Library Exception. Full source notices are preserved in licenses/.\n'
    (support/'THIRD_PARTY_NOTICES.md').write_text(text);(support/'BUILD-SOURCES.json').write_text(json.dumps(lock,indent=2)+'\n')
    write_checksums(output)
def write_checksums(output):
    # The EXE is required; each widget variant is listed when it sits in the same folder.
    paths=[output/candidate_name('exe')]
    for variant in ('Normal','ForceGM'):
        wgt=output/candidate_name('wgt',variant=variant)
        if wgt.exists():paths.append(wgt)
    (output/'SHA256SUMS').write_text(''.join(hashlib.sha256(p.read_bytes()).hexdigest()+'  '+str(p.relative_to(output))+'\n' for p in paths))
if __name__=='__main__':main()
