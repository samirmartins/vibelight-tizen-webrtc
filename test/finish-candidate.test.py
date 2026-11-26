"""Finishing a candidate: audit the three built files and replace the workspace-root ones, never half way."""
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import struct
import tempfile
import unittest
from unittest import mock
import zipfile

ROOT=Path(__file__).resolve().parent.parent
def load():
    spec=importlib.util.spec_from_file_location('finish_candidate',ROOT/'tools/finish_candidate.py')
    module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module);return module

def exe_bytes(machine=0x8664,magic=0x20b,subsystem=2,extra=b''):
    dos=b'MZ'+b'\0'*58+struct.pack('<I',0x80)+b'\0'*(0x80-64)
    coff=b'PE\0\0'+struct.pack('<HHIIIHH',machine,1,0,0,0,240,0x22)
    optional=struct.pack('<H',magic)+b'\0'*66+struct.pack('<H',subsystem)+b'\0'*(240-70)
    return dos+coff+optional+b'\0'*640+extra

def wgt_file(path,variant='GameMode',build='abcdef012345',game_mode=True,extra=b'bundle'):
    config=('<widget xmlns:tizen="http://tizen.org/ns/widgets"><tizen:metadata key="http://samsung.com/tv/metadata/use.game.mode" value="%s"/></widget>'%('true' if game_mode else 'false'))
    info='window.vibelightInfo = '+json.dumps({'variant':variant,'build':build,'version':'0.1.0'})+';\n'
    with zipfile.ZipFile(path,'w') as archive:
        archive.writestr('config.xml',config);archive.writestr('app-info.js',info);archive.writestr('app.bundle.js',extra)

class Workspace:
    def __init__(self,folder):
        self.root=Path(folder);self.build=self.root/'local-data/build/candidate-0.1.0';self.build.mkdir(parents=True)
        self.names=load().names()
    def candidates(self,build='abcdef012345',exe=None):
        wgt_file(self.build/self.names['wgt'],build=build)
        (self.build/self.names['exe']).write_bytes(exe if exe is not None else exe_bytes())
    def old_root(self):
        for name in self.names.values():(self.root/name).write_bytes(b'old '+name.encode())

class Finish(unittest.TestCase):
    def setUp(self):
        self.module=load();self.folder=tempfile.TemporaryDirectory();self.addCleanup(self.folder.cleanup);self.ws=Workspace(self.folder.name)
    def run_finish(self,**kwargs):
        defaults={'head':'abcdef012345','product_changed':lambda build:False,'exe_is_current':lambda exe:True}
        defaults.update(kwargs)
        return self.module.finish(self.ws.root,self.ws.build,**defaults)

    def test_a_complete_valid_set_replaces_the_root_candidates_and_rewrites_the_checksums(self):
        self.ws.candidates();self.ws.old_root()
        self.run_finish()
        names=self.ws.names
        for key in ('wgt','exe'):
            self.assertEqual((self.ws.root/names[key]).read_bytes(),(self.ws.build/names[key]).read_bytes() if (self.ws.build/names[key]).exists() else (self.ws.root/names[key]).read_bytes())
            self.assertFalse((self.ws.root/names[key]).read_bytes().startswith(b'old '),key+' still the old file')
        lines=(self.ws.root/'SHA256SUMS').read_text().splitlines()
        self.assertEqual(sorted(line.split('  ',1)[1] for line in lines),sorted(names.values()))
        for line in lines:
            digest,name=line.split('  ',1);self.assertEqual(digest,hashlib.sha256((self.ws.root/name).read_bytes()).hexdigest())

    def test_a_read_only_old_checksum_file_cannot_leave_the_root_half_changed(self):
        import os
        self.ws.candidates();self.ws.old_root()
        (self.ws.root/'SHA256SUMS').write_text('old\n');os.chmod(self.ws.root/'SHA256SUMS',0o444)
        self.run_finish()
        names=self.ws.names
        lines=(self.ws.root/'SHA256SUMS').read_text().splitlines()
        self.assertEqual(len(lines),2)
        for line in lines:
            digest,name=line.split('  ',1);self.assertEqual(digest,hashlib.sha256((self.ws.root/name).read_bytes()).hexdigest())
        self.assertEqual([p.name for p in self.ws.root.iterdir() if p.name.endswith('.new')],[],'no temporary file is left behind')
    def test_nothing_is_replaced_when_a_write_fails_halfway(self):
        self.ws.candidates();self.ws.old_root()
        before={n:(self.ws.root/n).read_bytes() for n in self.ws.names.values()}
        real=self.module.shutil.copyfile
        calls={'n':0}
        def failing(source,target):
            calls['n']+=1
            if calls['n']==2:raise OSError('disk full')
            return real(source,target)
        self.module.shutil.copyfile=failing
        try:
            with self.assertRaises(OSError):self.run_finish()
        finally:self.module.shutil.copyfile=real
        for name,data in before.items():self.assertEqual((self.ws.root/name).read_bytes(),data,name+' was touched')
        self.assertEqual([p.name for p in self.ws.root.iterdir() if p.name.endswith('.new')],[],'no temporary file is left behind')
    def refused(self,message,**kwargs):
        self.ws.old_root();before={p.name:p.read_bytes() for p in self.ws.root.iterdir() if p.is_file()}
        with self.assertRaises(self.module.CandidateError) as caught:self.run_finish(**kwargs)
        self.assertIn(message,str(caught.exception))
        after={p.name:p.read_bytes() for p in self.ws.root.iterdir() if p.is_file()}
        self.assertEqual(before,after,'a refused candidate must not touch the root')

    def test_a_missing_file_is_refused(self):
        self.ws.candidates();(self.ws.build/self.ws.names['exe']).unlink()
        self.refused('missing')
    def test_an_exe_that_is_not_a_64_bit_windows_gui_program_is_refused(self):
        for exe in (b'not an exe',exe_bytes(machine=0x14c),exe_bytes(magic=0x10b),exe_bytes(subsystem=3)):
            with self.subTest(size=len(exe)):
                self.ws.candidates(exe=exe);self.refused('EXE')
    def test_a_private_key_or_a_home_path_in_any_file_is_refused(self):
        key=b'-----BEGIN PRIVATE KEY-----\n'+b'A'*200+b'\n-----END PRIVATE KEY-----'  # security-scan: allow
        self.ws.candidates(exe=exe_bytes(extra=key));self.refused('private')
        self.ws.candidates(exe=exe_bytes(extra=b'/home/jdoe/x'));self.refused('private')  # security-scan: allow
    def test_private_terms_come_from_the_environment_and_are_not_part_of_the_source(self):
        self.ws.candidates();wgt_file(self.ws.build/self.ws.names['wgt'],extra=b'x someone@x')
        self.run_finish()
        self.ws.candidates();wgt_file(self.ws.build/self.ws.names['wgt'],extra=b'x someone@x')
        with mock.patch.dict(os.environ,{'VIBELIGHT_PRIVATE_TERMS':'other, someone'}):self.refused('private')
    def test_the_upstream_helper_build_paths_are_not_personal_paths(self):
        self.ws.candidates(exe=exe_bytes(extra=b'/home/web_user/ /home/moonlight/.emscripten_ports/ssl/openssl-1.1.1d'));self.run_finish()
    def test_openssl_label_constants_are_not_mistaken_for_a_key(self):
        self.ws.candidates(exe=exe_bytes(extra=b'-----BEGIN PRIVATE KEY-----\0-----END PRIVATE KEY-----\0/workspace/build/x'));self.run_finish()  # security-scan: allow
    def test_the_widget_must_be_the_game_mode_widget(self):
        self.ws.candidates();wgt_file(self.ws.build/self.ws.names['wgt'],game_mode=False);self.refused('Game Mode')
        self.ws.candidates();wgt_file(self.ws.build/self.ws.names['wgt'],'Normal');self.refused('variant')
        self.ws.candidates();wgt_file(self.ws.build/self.ws.names['wgt'],'ForceGM');self.refused('variant')
    def test_the_widget_must_still_match_the_product(self):
        self.ws.candidates();self.refused('changed since',product_changed=lambda build:True)
    def test_older_root_candidates_move_aside_instead_of_staying_next_to_the_new_one(self):
        self.ws.candidates()
        old=['VibeLight-WebRTC-SamirMartins-0.0.9.exe','VibeLight-WebRTC-SamirMartins-0.0.9.wgt','VibeLight-WebRTC-SamirMartins-0.0.9-ForceGM.wgt']
        for name in old:(self.ws.root/name).write_bytes(b'previous '+name.encode())
        (self.ws.root/'notes.txt').write_text('kept')
        self.run_finish()
        aside=self.ws.root/'local-data/build/previous-candidates'
        for name in old:
            self.assertFalse((self.ws.root/name).exists(),name+' still in the root')
            self.assertEqual((aside/name).read_bytes(),b'previous '+name.encode())
        self.assertTrue((self.ws.root/'notes.txt').exists())
        self.assertEqual(sorted(p.name for p in self.ws.root.iterdir() if p.name.startswith('VibeLight-WebRTC-')),sorted(self.ws.names.values()))
    def test_an_exe_older_than_the_last_gateway_change_is_refused(self):
        self.ws.candidates();self.refused('older than',exe_is_current=lambda exe:False)

if __name__=='__main__':unittest.main()
