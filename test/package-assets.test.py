"""Check active local script references; never create a candidate WGT."""
import importlib.util
from html.parser import HTMLParser
from pathlib import Path
import tempfile
import unittest
ROOT=Path(__file__).resolve().parent.parent
class Scripts(HTMLParser):
    def __init__(self):super().__init__();self.sources=[]
    def handle_starttag(self,tag,attrs):
        if tag=='script' and dict(attrs).get('src'):self.sources.append(dict(attrs)['src'])
class PackageAssets(unittest.TestCase):
    def test_next_widget_version_reaches_metadata_and_a_classic_app_identity_is_rejected(self):
        spec=importlib.util.spec_from_file_location('package_wgt',ROOT/'tools/package_wgt.py')
        module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
        with tempfile.TemporaryDirectory() as directory:
            config=Path(directory)/'config.xml'
            original=(ROOT/'packaging/config.xml').read_text()
            config.write_text(original.replace('version="0.1.0" viewmodes','version="0.2.3" viewmodes'))
            self.assertEqual(module.package_info(config)['version'],'0.2.3')
            config.write_text(original.replace('VibeLightR.WebRTC','Moonlight.TV'))
            with self.assertRaises(ValueError):module.package_info(config)
    def test_package_identifies_its_own_release_channel_and_uses_the_widget_version(self):
        import json,xml.etree.ElementTree as ET
        spec=importlib.util.spec_from_file_location('package_wgt',ROOT/'tools/package_wgt.py')
        module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
        with tempfile.TemporaryDirectory() as directory:
            info=module.prepare_stage(Path(directory))
            self.assertEqual(info['product'],'vibelight-webrtc')
            self.assertEqual(info['applicationId'],'VibeLightR.WebRTC')
            self.assertEqual(info['update']['repository'],'samirmartins/vibelight-tizen-webrtc')
            self.assertEqual(info['version'],ET.parse(ROOT/'packaging/config.xml').getroot().attrib['version'])
    def test_source_page_references_only_existing_scripts_or_the_explicit_tizen_api(self):
        parser=Scripts();parser.feed((ROOT/'ui/index.html').read_text())
        missing=[src for src in parser.sources if src!='$WEBAPIS/webapis/webapis.js' and not (ROOT/'ui'/src).is_file()]
        self.assertEqual(missing,[], 'Legacy script references must not survive into the WebRTC package')
    def test_packaging_fails_on_an_unavailable_local_script(self):
        spec=importlib.util.spec_from_file_location('package_wgt',ROOT/'tools/package_wgt.py')
        module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
        with tempfile.TemporaryDirectory() as directory:
            stage=Path(directory);(stage/'index.html').write_text('<script src="missing.js"></script>')
            with self.assertRaises(ValueError):module.validate_assets(stage)
    def test_launcher_uses_the_separate_webrtc_icon(self):
        import xml.etree.ElementTree as ET
        spec=importlib.util.spec_from_file_location('package_wgt',ROOT/'tools/package_wgt.py')
        module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
        with tempfile.TemporaryDirectory() as directory:
            stage=Path(directory);module.prepare_stage(stage)
            icon=ET.parse(stage/'config.xml').getroot().find('{http://www.w3.org/ns/widgets}icon')
            packaged=(stage/icon.get('src')).read_bytes()
            self.assertEqual(packaged,(ROOT/'packaging/webrtc-icon.png').read_bytes())
            self.assertNotEqual(packaged,(module.RESOURCE_DIR/'icon.png').read_bytes())

    def test_wake_bridge_is_available_before_the_shell_is_constructed(self):
        spec=importlib.util.spec_from_file_location('package_wgt',ROOT/'tools/package_wgt.py')
        module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
        with tempfile.TemporaryDirectory() as directory:
            stage=Path(directory);module.prepare_stage(stage)
            parser=Scripts();parser.feed((stage/'index.html').read_text())
            self.assertLess(parser.sources.index('wol-bridge.js'),parser.sources.index('app.bundle.js'))
    def test_private_wake_factory_requires_the_reviewed_glue_and_is_packaged(self):
        spec=importlib.util.spec_from_file_location('package_wgt',ROOT/'tools/package_wgt.py')
        module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
        with tempfile.TemporaryDirectory() as directory:
            stage=Path(directory);module.prepare_stage(stage)
            glue=(stage/'moonlight-wasm.js').read_bytes()
            self.assertEqual((stage/'wol-module.js').read_text(),module.wake_module(glue))
            self.assertIn(glue.decode(),(stage/'wol-module.js').read_text())
            with self.assertRaises(ValueError):module.wake_module(glue+b' ')
            (stage/'wol-module.js').unlink()
            with self.assertRaises(ValueError):module.validate_assets(stage)
if __name__=='__main__':unittest.main()
