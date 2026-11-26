#!/usr/bin/env python3
"""Scan a repository for what must never reach a public host: secrets, personal paths and names, e-mail addresses,
agent or key files, and commit messages or authors that are not the plain noreply identity.

    python3 tools/security_scan.py [repository] [--history]

Without --history only the tracked files are read; with it every line ever added and every commit message too.
Private terms (names, accounts, folders) are never kept in this source: put them, comma separated, in
VIBELIGHT_PRIVATE_TERMS. A line containing "security-scan: allow" is skipped (fixtures with fake values). A finding
prints its rule and place, never the secret. Exit status 1 when anything is found. Nothing is modified or sent.
"""
from collections import namedtuple
import os
from pathlib import Path
import re
import subprocess
import sys

Finding=namedtuple('Finding','rule where text')
MARK='security-scan: allow'
# Vendored, licensed or binary content is reviewed by its provenance record, not by this scan.
SKIP_PREFIXES=('gateway/third_party/','licenses/','gateway/licenses/','resources/wake/wake-helper','ui/static/')
SKIP_SUFFIXES=('.png','.jpg','.gif','.ico','.svg','.wasm','.woff','.woff2','.ttf','.obu','.mem')
ALLOWED_MAIL=re.compile(r'(@users\.noreply\.github\.com|@example\.(org|com|net)|\.invalid|\.test|@localhost)$',re.I)
LINE_RULES={
    'private-key':re.compile(r'-----BEGIN [A-Z ]*PRIVATE KEY-----'),
    'token':re.compile(r'\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[0-9A-Z]{16}|xox[baprs]-[A-Za-z0-9-]{10,}'
                       r'|AIza[0-9A-Za-z_-]{30,}|sk-[A-Za-z0-9]{30,}|eyJ[A-Za-z0-9_-]{15,}\.eyJ[A-Za-z0-9_-]{15,})'),
    'credential':re.compile(r'(?i)(?:passw(?:or)?d|secret|api[_-]?key|auth[_-]?token)["\']?\s*[:=]\s*["\'][^"\'\s$%{<]{8,}["\']'),
    'url-credentials':re.compile(r'https?://[^/\s:@]+:[^/\s:@]+@'),
    'home-path':re.compile(r'/home/(?!web_user/|moonlight/)[a-z0-9_.-]+/|/Users/(?!Shared/)[A-Za-z0-9_.-]+/|[A-Za-z]:\\Users\\(?!Public)[^\\\s]+\\'),
}
EMAIL=re.compile(r'[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}')
FORBIDDEN_NAME=re.compile(r'(^|/)(AGENTS\.md|CLAUDE\.md|\.claude|\.env(\..*)?|settings\.local\.json|id_rsa|id_ed25519)(/|$)|\.(pem|key|p12|pfx|jks|exe|wgt|dll)$',re.I)
BAD_MESSAGE=re.compile(r'(?i)co-authored-by|generated with|claude|anthropic')

def private_terms():
    terms=[term.strip() for term in os.environ.get('VIBELIGHT_PRIVATE_TERMS','').split(',') if term.strip()]
    return re.compile('|'.join(r'(?<![A-Za-z0-9])'+re.escape(term)+r'(?![A-Za-z0-9])' for term in terms),re.I) if terms else None

def skipped(path):
    return path.startswith(SKIP_PREFIXES) or path.lower().endswith(SKIP_SUFFIXES)

def mask(text):
    return text[:3]+'***' if len(text)>3 else '***'

def line_findings(line,where,terms):
    if MARK in line:return
    for rule,pattern in LINE_RULES.items():
        for match in pattern.finditer(line):yield Finding(rule,where,mask(match.group(0)))
    for match in EMAIL.finditer(line):
        if not ALLOWED_MAIL.search(match.group(0)):yield Finding('email',where,mask(match.group(0)))
    if terms:
        for match in terms.finditer(line):yield Finding('private-term',where,mask(match.group(0)))

def git(repo,*args):
    return subprocess.run(['git','-c','safe.directory=*','-C',str(repo),*args],capture_output=True,check=True).stdout

def scan_files(repo,terms):
    for name in git(repo,'ls-files','-z').decode().split('\0'):
        if not name:continue
        if FORBIDDEN_NAME.search(name):yield Finding('forbidden-file',name,'')
        if skipped(name) or not (Path(repo)/name).is_file():continue
        data=(Path(repo)/name).read_bytes()
        if b'\0' in data:continue
        for number,line in enumerate(data.decode('utf-8','replace').splitlines(),1):
            yield from line_findings(line,f'{name}:{number}',terms)

def scan_history(repo,terms):
    for record in git(repo,'log','--all','--format=%H%x1f%an%x1f%ae%x1f%cn%x1f%ce%x1f%B%x1e').decode('utf-8','replace').split('\x1e'):
        if not record.strip():continue
        sha,an,ae,cn,ce,body=record.strip('\n').split('\x1f',5)
        for mail in (ae,ce):
            if not ALLOWED_MAIL.search(mail):yield Finding('commit-message',sha[:7],'identity '+mask(mail))
        if BAD_MESSAGE.search(body):yield Finding('commit-message',sha[:7],'message')
    for name in sorted(set(git(repo,'log','--all','--name-only','--format=').decode('utf-8','replace').split('\n'))):
        if name and FORBIDDEN_NAME.search(name):yield Finding('forbidden-file','history:'+name,'')
    sha=path=''
    number=0
    for line in git(repo,'log','--all','-p','--no-color','--format=@@COMMIT %H').decode('utf-8','replace').split('\n'):
        if line.startswith('@@COMMIT '):sha=line[9:16];continue
        if line.startswith('+++ '):path=line[6:] if line.startswith('+++ b/') else '';continue
        if line.startswith('@@ '):
            match=re.match(r'@@ -\d+(?:,\d+)? \+(\d+)',line);number=int(match.group(1))-1 if match else 0;continue
        if line.startswith('+'):
            number+=1
            if path and not skipped(path):yield from line_findings(line[1:],f'{sha} {path}:{number}',terms)
        elif not line.startswith('-'):number+=1

def scan(repo,history=False):
    terms=private_terms()
    findings=list(scan_files(repo,terms))
    if history:findings.extend(scan_history(repo,terms))
    seen=set();unique=[]
    for finding in findings:
        if finding not in seen:seen.add(finding);unique.append(finding)
    return unique

def describe(finding):
    return f'{finding.rule}: {finding.where}'+(f' ({finding.text})' if finding.text else '')

def main(arguments):
    history='--history' in arguments
    folders=[argument for argument in arguments if not argument.startswith('--')]
    repo=Path(folders[0]) if folders else Path(__file__).resolve().parent.parent
    findings=scan(repo,history)
    for finding in findings:print(describe(finding))
    print(f'{len(findings)} finding(s) in {"files and history" if history else "tracked files"} of {repo}')
    return 1 if findings else 0

if __name__=='__main__':raise SystemExit(main(sys.argv[1:]))
