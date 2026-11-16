"""Validate Tizen metadata in a temporary stage; never create or sign WGT."""
import importlib.util
import json
from pathlib import Path
import re
import tempfile
import unittest
import xml.etree.ElementTree as ET
import zipfile

ROOT=Path(__file__).resolve().parent.parent
NS={'w':'http://www.w3.org/ns/widgets','t':'http://tizen.org/ns/widgets'}
spec=importlib.util.spec_from_file_location('package_wgt',ROOT/'tools/package_wgt.py')
package=importlib.util.module_from_spec(spec);spec.loader.exec_module(package)
class Identity(unittest.TestCase):
    def config(self):return ET.parse(ROOT/'packaging/config.xml')
    def check_modified(self,mutate):
        tree=self.config();mutate(tree)
        with tempfile.TemporaryDirectory() as folder:
            config=Path(folder)/'config.xml';tree.write(config)
            with self.assertRaises(ValueError):package.package_info(config)
    def test_real_identity_has_ten_alphanumeric_package_characters_and_consistent_app_id(self):
        app=self.config().find('t:application',NS)
        self.assertRegex(app.get('package'),r'^[A-Za-z0-9]{10}$')
        self.assertEqual(app.get('id'),app.get('package')+'.WebRTC')
        self.assertNotEqual(app.get('id'),'Moonlight.TV')
        self.assertEqual(app.get('id'),json.loads((ROOT/'packaging/release-channel.json').read_text())['applicationId'])
        original=ET.parse(package.RESOURCE_DIR/'source-config.xml').getroot()
        old_app=original.find('t:application',NS)
        self.assertNotEqual(app.get('package'),old_app.get('package'),'coexist with the actual WASM package')
        self.assertNotEqual(app.get('id'),old_app.get('id'),'coexist with the actual WASM application')
        self.assertNotEqual(self.config().getroot().get('id'),original.get('id'),'keep a distinct widget identity')
    def test_wrong_package_length_or_alphabet_is_rejected_before_staging(self):
        for value in ['VibeLight','VibeLightRT','Vibe-LighR','VibeLighéR']:
            with self.subTest(value=value):self.check_modified(lambda tree:tree.find('t:application',NS).set('package',value))
    def test_mismatched_package_is_rejected_even_when_application_id_matches_the_release_channel(self):
        self.check_modified(lambda tree:tree.find('t:application',NS).set('package','OtherApp01'))
    def test_invalid_or_classic_application_id_is_rejected(self):
        for value in ['Moonlight.TV','VibeLightR.Other','VibeLightWebRTC.WebRTC','VibeLightR.'+'x'*53]:
            with self.subTest(value=value):self.check_modified(lambda tree:tree.find('t:application',NS).set('id',value))
    def test_declared_minimum_agrees_with_the_bundled_javascript_target(self):
        runtime=json.loads((ROOT/'packaging/web-runtime.json').read_text())
        self.assertEqual(runtime,{'tizenVersion':'5.5','javascriptTarget':'chrome69','ecmaVersion':2018})
        self.assertEqual(self.config().find('t:application',NS).get('required_version'),runtime['tizenVersion'])
        self.check_modified(lambda tree:tree.find('t:application',NS).set('required_version','5.0'))
    def test_widget_version_obeys_samsung_numeric_limits(self):
        for version in ['256.0.0','0.256.0','0.0.65536','1.2','1.02.3']:
            with self.subTest(version=version):self.check_modified(lambda tree:tree.getroot().set('version',version))
    def test_staged_config_metadata_and_update_consumer_share_one_identity(self):
        with tempfile.TemporaryDirectory() as folder:
            stage=Path(folder);info=package.prepare_stage(stage)
            app=ET.parse(stage/'config.xml').find('t:application',NS)
            self.assertEqual(info['applicationId'],app.get('id'))
            self.assertEqual(info['packageId'],app.get('package'))
            self.assertIn(info['applicationId'],(stage/'app-info.js').read_text())
            self.assertIn(info['applicationId'],(stage/'app.bundle.js').read_text())
            self.assertFalse(list(stage.rglob('*.wgt')))
if __name__=='__main__':unittest.main()
