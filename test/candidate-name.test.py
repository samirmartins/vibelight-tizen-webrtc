"""Standard names of the workspace-root candidate artifacts; never builds one."""
import hashlib
import importlib.util
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
import xml.etree.ElementTree as ET

ROOT=Path(__file__).resolve().parent.parent
def load(name,relative):
    spec=importlib.util.spec_from_file_location(name,ROOT/relative)
    module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
    return module
class CandidateName(unittest.TestCase):
    def setUp(self):
        self.names=load('candidate_name','tools/candidate_name.py')
        self.version=ET.parse(ROOT/'packaging/config.xml').getroot().attrib['version']
    def test_wgt_and_exe_follow_one_pattern_with_the_widget_version(self):
        self.assertEqual(self.names.candidate_name('wgt'),f'VibeLight-WebRTC-SamirMartins-{self.version}.wgt')
        self.assertEqual(self.names.candidate_name('exe'),f'VibeLight-WebRTC-SamirMartins-{self.version}.exe')
        self.assertEqual(self.names.candidate_name('exe','0.2.3'),'VibeLight-WebRTC-SamirMartins-0.2.3.exe')
    def test_the_forcegm_widget_carries_the_variant_after_the_version_like_wasm(self):
        self.assertEqual(self.names.candidate_name('wgt',variant='ForceGM'),f'VibeLight-WebRTC-SamirMartins-{self.version}-ForceGM.wgt')
        self.assertEqual(self.names.candidate_name('wgt',variant='Normal'),self.names.candidate_name('wgt'))
        for kind,variant in [('exe','ForceGM'),('wgt','forcegm'),('wgt',''),('wgt','Other')]:
            with self.subTest(kind=kind,variant=variant),self.assertRaises(ValueError):self.names.candidate_name(kind,variant=variant)
        out=subprocess.check_output([sys.executable,str(ROOT/'tools/candidate_name.py'),'wgt-forcegm'],text=True).strip()
        self.assertEqual(out,self.names.candidate_name('wgt',variant='ForceGM'))
    def test_the_label_lives_in_the_release_channel_file(self):
        self.assertEqual(json.loads((ROOT/'packaging/release-channel.json').read_text())['candidateLabel'],'SamirMartins')
    def test_invalid_kind_version_or_label_is_rejected(self):
        for kind in ['zip','','WGT']:
            with self.subTest(kind=kind),self.assertRaises(ValueError):self.names.candidate_name(kind)
        for version in ['0.2','1.0.0-rc.1','00.1.0','0.1.0.1','1000000.0.0','']:
            with self.subTest(version=version),self.assertRaises(ValueError):self.names.candidate_name('wgt',version)
        with tempfile.TemporaryDirectory() as folder:
            for label in ['','../Other','a/b','Sam irMartins','x'*33,None]:
                channel=Path(folder)/'release-channel.json'
                channel.write_text(json.dumps({'candidateLabel':label} if label is not None else {}))
                with self.subTest(label=label),self.assertRaises(ValueError):self.names.candidate_label(channel)
    def test_command_line_prints_the_name_for_shell_builds(self):
        for kind in ['wgt','exe']:
            out=subprocess.check_output([sys.executable,str(ROOT/'tools/candidate_name.py'),kind],text=True).strip()
            self.assertEqual(out,self.names.candidate_name(kind))
    def test_packager_writes_the_candidate_name_not_the_neutral_one(self):
        package=load('package_wgt','tools/package_wgt.py')
        output=package.output_path({'version':'0.2.3'},Path('/artifacts'))
        self.assertEqual(output,Path('/artifacts/VibeLight-WebRTC-SamirMartins-0.2.3.wgt'))
        self.assertNotIn('unsigned',output.name)
    def test_app_info_carries_the_label_the_update_notice_uses_to_find_the_assets(self):
        package=load('package_wgt','tools/package_wgt.py')
        info=package.package_info(ROOT/'packaging/config.xml')
        self.assertEqual(info['update']['candidateLabel'],self.names.candidate_label())
        self.assertEqual(info['update']['candidateLabel'],'SamirMartins')
    def test_checksums_cover_the_candidate_exe_and_wgt_by_their_standard_names(self):
        notices=load('stage_notices','tools/windows/stage_notices.py')
        with tempfile.TemporaryDirectory() as folder:
            output=Path(folder)
            exe=output/self.names.candidate_name('exe');wgt=output/self.names.candidate_name('wgt')
            forcegm=output/self.names.candidate_name('wgt',variant='ForceGM')
            exe.write_bytes(b'exe');wgt.write_bytes(b'wgt');forcegm.write_bytes(b'forcegm')
            (output/'VibeLight-WebRTC-gateway.exe').write_bytes(b'stale neutral build output')
            notices.write_checksums(output)
            lines=(output/'SHA256SUMS').read_text().splitlines()
            self.assertEqual(sorted(line.split('  ',1)[1] for line in lines),sorted([exe.name,wgt.name,forcegm.name]))
            self.assertIn(hashlib.sha256(b'exe').hexdigest()+'  '+exe.name,lines)
if __name__=='__main__':unittest.main()
