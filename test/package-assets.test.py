"""Check active local script references; never create a candidate WGT."""
import re,importlib.util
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
            config.write_text(re.sub(r'version="[0-9.]+" viewmodes','version="0.2.3" viewmodes',original))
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
    def test_forcegm_stage_differs_from_normal_only_by_the_panel_game_mode_request(self):
        import json,xml.etree.ElementTree as ET
        spec=importlib.util.spec_from_file_location('package_wgt',ROOT/'tools/package_wgt.py')
        module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
        key='{http://tizen.org/ns/widgets}metadata'
        def game_mode(stage):
            values=[m.attrib['value'] for m in ET.parse(stage/'config.xml').getroot().iter(key) if m.attrib['key'].endswith('/use.game.mode')]
            self.assertEqual(len(values),1);return values[0]
        with tempfile.TemporaryDirectory() as a,tempfile.TemporaryDirectory() as b:
            normal=module.prepare_stage(Path(a));forced=module.prepare_stage(Path(b),variant='ForceGM')
            self.assertEqual((normal['variant'],forced['variant']),('Normal','ForceGM'))
            self.assertEqual((game_mode(Path(a)),game_mode(Path(b))),('false','true'))
            files=lambda root:sorted(str(p.relative_to(root)) for p in Path(root).rglob('*') if p.is_file())
            self.assertEqual(files(a),files(b))
            differ=[name for name in files(a) if (Path(a)/name).read_bytes()!=(Path(b)/name).read_bytes()]
            self.assertEqual(sorted(differ),['app-info.js','config.xml'])
            self.assertEqual(module.output_path(forced,Path('/artifacts')),Path('/artifacts')/('VibeLight-WebRTC-SamirMartins-'+forced['version']+'-ForceGM.wgt'))
            with self.assertRaises(ValueError):module.prepare_stage(Path(a),variant='Other')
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
            glue=(stage/'wake-helper.js').read_bytes()
            self.assertEqual((stage/'wol-module.js').read_text(),module.wake_module(glue))
            self.assertIn(glue.decode(),(stage/'wol-module.js').read_text())
            with self.assertRaises(ValueError):module.wake_module(glue+b' ')
            (stage/'wol-module.js').unlink()
            with self.assertRaises(ValueError):module.validate_assets(stage)
    def test_wake_helper_is_the_reviewed_wake_only_build(self):
        import hashlib,json
        spec=importlib.util.spec_from_file_location('package_wgt',ROOT/'tools/package_wgt.py')
        module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
        digest=lambda path:hashlib.sha256(path.read_bytes()).hexdigest()
        manifest=json.loads((ROOT/'resources/wake/manifest.json').read_text())
        self.assertEqual(manifest['files']['wake-helper.js'],module.WOL_GLUE_SHA256)
        for name in module.WOL:self.assertIn(name,manifest['files'])
        for name,expected in manifest['files'].items():self.assertEqual(digest(ROOT/'resources/wake'/name),expected,name)
        for name,expected in manifest['sources'].items():self.assertEqual(digest(ROOT/'resources/wake/source'/name),expected,name)
        for name in module.WOL:
            data=(ROOT/'resources/wake'/name).read_bytes().lower()
            for library in (b'openssl',b'libcurl',b'moonlight-common',b'libgamestream'):
                self.assertNotIn(library,data,name+' links only the Wake sender')
if __name__=='__main__':unittest.main()
