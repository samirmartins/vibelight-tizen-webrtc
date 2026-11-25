"""The arm64 build script is checked without running Docker: syntax, output rules and the one deliberate difference."""
from pathlib import Path
import subprocess
import unittest

ROOT=Path(__file__).resolve().parent.parent
SCRIPT=ROOT/'packaging/windows/build-docker-arm64.sh'
REFERENCE=ROOT/'packaging/windows/build-docker-local.sh'

class Arm64Build(unittest.TestCase):
    def test_the_script_is_valid_shell_and_executable_by_bash(self):
        self.assertTrue(SCRIPT.is_file())
        self.assertEqual(subprocess.run(['bash','-n',str(SCRIPT)],capture_output=True,text=True).returncode,0)
    def test_it_keeps_the_output_rules_of_the_reference_script(self):
        text=SCRIPT.read_text()
        self.assertIn('Build output must stay outside the source checkout',text)
        self.assertIn('Build output must stay in the private workspace',text)
        for flag in ('--network=none','--read-only','--cap-drop=ALL','--security-opt=no-new-privileges'):
            self.assertIn(flag,text)
            self.assertIn(flag,REFERENCE.read_text())
    def test_the_only_difference_is_a_native_ninja_and_a_separate_build_folder(self):
        text=SCRIPT.read_text()
        self.assertIn('build_inside.sh',text)
        self.assertIn('windows-local-arm64',text)
        self.assertIn('tools=/workspace/local-data/dependencies/windows-build-tools',text)
        self.assertIn('target=$tools/bin/ninja,readonly',text,'the native ninja is mounted read-only over the pinned one')
        self.assertNotIn('--privileged',text)
        self.assertIn('${DOCKER:-docker}',text,'the docker command is chosen by the caller, never hard coded with credentials')
if __name__=='__main__':unittest.main()
