"""The pre-publication scan finds what must never reach a public repository, in files, in history and in messages."""
import importlib.util
import os
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest import mock

ROOT=Path(__file__).resolve().parent.parent
def load():
    spec=importlib.util.spec_from_file_location('security_scan',ROOT/'tools/security_scan.py')
    module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module);return module

class Repo:
    def __init__(self,folder):
        self.path=Path(folder)
        self.git('init','-q');self.git('config','user.name','t');self.git('config','user.email','t@users.noreply.github.com')
    def git(self,*args):
        return subprocess.run(['git','-c','safe.directory=*','-C',str(self.path),*args],capture_output=True,text=True,check=True).stdout
    def commit(self,files,message='change'):
        for name,text in files.items():
            target=self.path/name;target.parent.mkdir(parents=True,exist_ok=True);target.write_text(text)
        self.git('add','-A');self.git('commit','-q','-m',message)

class SecurityScan(unittest.TestCase):
    def setUp(self):
        self.module=load();self.dir=tempfile.TemporaryDirectory();self.repo=Repo(self.dir.name)
    def tearDown(self):self.dir.cleanup()
    def rules(self,history=False):
        return sorted({finding.rule for finding in self.module.scan(self.repo.path,history=history)})

    def test_a_clean_repository_passes(self):
        self.repo.commit({'a.py':'print(1)\n','docs/x.md':'see noreply@users.noreply.github.com and 192.168.1.10\n'})
        self.assertEqual(self.rules(True),[])

    def test_secrets_personal_paths_and_emails_are_found(self):
        self.repo.commit({
            'key.txt':'-----BEGIN '+'PRIVATE KEY-----\nAAAA\n',
            'tok.js':"const t='ghp_"+'a'*30+"';\n",
            'cfg.json':'{"password": "hunter2hunter2"}\n',  # security-scan: allow
            'url.md':'https://user:pass@example.org/x\n',  # security-scan: allow
            'path.py':"p='/home/someone/project'\n",  # security-scan: allow
            'mail.md':'write to someone@gmail.com\n'})  # security-scan: allow
        self.assertEqual(self.rules(),['credential','email','home-path','private-key','token','url-credentials'])

    def test_allowed_domains_helper_paths_and_marked_lines_are_not_findings(self):
        self.repo.commit({'a.md':'a@example.org b@host.invalid c@x.test /home/web_user/ /home/moonlight/x\n',
                          'b.py':"p='/home/someone/x'  # security-scan: allow\n"})
        self.assertEqual(self.rules(),[])

    def test_private_terms_come_from_the_environment(self):
        self.repo.commit({'a.md':'owner Jdoe here\n'})
        self.assertEqual(self.rules(),[])
        with mock.patch.dict(os.environ,{'VIBELIGHT_PRIVATE_TERMS':'other, jdoe'}):self.assertEqual(self.rules(),['private-term'])

    def test_agent_files_and_secret_file_names_are_refused(self):
        self.repo.commit({'AGENTS.md':'x\n','.claude/skills/a/SKILL.md':'x\n','.env':'A=1\n','id.pem':'x\n'})
        self.assertEqual(self.rules(),['forbidden-file'])

    def test_history_finds_what_a_later_commit_removed_and_bad_messages(self):
        self.repo.commit({'a.txt':'ghp_'+'b'*30+'\n'})
        self.repo.commit({'a.txt':'clean\n'},'Remove it\n\nCo-Authored-By: Someone <noreply@example.org>')
        self.assertEqual(self.rules(),[])
        self.assertEqual(self.rules(True),['commit-message','token'])

    def test_findings_never_print_the_secret(self):
        self.repo.commit({'tok.js':"const t='ghp_"+'c'*30+"';\n"})
        text=' '.join(self.module.describe(finding) for finding in self.module.scan(self.repo.path))
        self.assertNotIn('c'*30,text);self.assertIn('tok.js:1',text)

    def test_the_command_line_exits_nonzero_on_a_finding(self):
        self.repo.commit({'a.md':'x\n'})
        run=lambda:subprocess.run(['python3',str(ROOT/'tools/security_scan.py'),str(self.repo.path)],capture_output=True,text=True)
        self.assertEqual(run().returncode,0)
        self.repo.commit({'b.md':'ghp_'+'d'*30+'\n'})
        self.assertEqual(run().returncode,1)

if __name__=='__main__':unittest.main()
