"""The license texts travel inside the binaries: the widgets carry theirs and the gateway embeds one file."""
import importlib.util,json,tempfile,unittest
from pathlib import Path
ROOT=Path(__file__).resolve().parent.parent
TEXT=ROOT/'licenses/windows-gateway.txt'

class LicenseTexts(unittest.TestCase):
    def test_the_gateway_text_has_a_section_for_every_linked_component(self):
        text=TEXT.read_text()
        linked=[item['name'] for item in json.loads((ROOT/'tools/windows/sources.lock.json').read_text())['components']]
        for name in linked+['moonlight-common-c','enet','nanors','json','dav1d','mingw-w64']:
            section=text.split(f'\n===== {name} =====\n')
            self.assertEqual(len(section),2,name)
            self.assertGreater(len(section[1].split('\n===== ')[0].strip()),200,name+' has its license text')
        for wording in ('GNU GENERAL PUBLIC LICENSE','Mozilla Public License','Apache License','Redistribution and use in source and binary forms'):
            self.assertIn(wording,text)
    def test_the_executable_embeds_that_file_and_a_change_to_it_outdates_the_build(self):
        resources=(ROOT/'gateway/resources/WindowsResources.rc').read_text()
        self.assertIn('VIBELIGHT_LICENSES RCDATA "../../licenses/windows-gateway.txt"',resources)
        finisher=(ROOT/'tools/finish_candidate.py').read_text()
        product,gateway=(finisher.split('\n'+name+'=[',1)[1].split(']',1)[0] for name in ('PRODUCT_PATHS','GATEWAY_PATHS'))
        for path in ("'LICENSE'","'THIRD_PARTY_NOTICES.md'","'licenses'"):self.assertIn(path,product)
        self.assertIn("'licenses/windows-gateway.txt'",gateway)
    def test_each_widget_carries_its_license_texts(self):
        spec=importlib.util.spec_from_file_location('package_wgt',ROOT/'tools/package_wgt.py')
        package=importlib.util.module_from_spec(spec);spec.loader.exec_module(package)
        wanted=['LICENSE','THIRD_PARTY_NOTICES.md']+sorted(str(path.relative_to(ROOT)) for part in ('ui','wake-helper') for path in (ROOT/'licenses'/part).iterdir())
        self.assertGreaterEqual(len(wanted),9)
        for variant in ('Normal','ForceGM'):
            with tempfile.TemporaryDirectory() as folder:
                package.prepare_stage(Path(folder),variant)
                for name in wanted:
                    staged=Path(folder)/'licenses'/name.removeprefix('licenses/')
                    self.assertTrue(staged.is_file(),name)
                    self.assertEqual(staged.read_bytes(),(ROOT/name).read_bytes(),name)
if __name__=='__main__':unittest.main()
