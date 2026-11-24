"""Record the WASM 4.0.4 -> tagged-release delta as file hashes (read-only on the reference).

Usage: python3 -I tools/record_wasm_delta.py <reference-repository> [tag]
The reference repository is only read through `git`; its working tree is never touched.
"""
import hashlib
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SCOPE = ('wasm/', 'res/')
SCOPE_FILES = ('CMakeLists.txt', 'LICENSE')


def git(repository, *args):
    return subprocess.run(['git', '-c', 'safe.directory=*', '-C', repository, *args],
                          check=True, capture_output=True).stdout


def main():
    repository = sys.argv[1]
    tag = sys.argv[2] if len(sys.argv) > 2 else 'v4.0.7'
    baseline = json.loads((ROOT / 'provenance/wasm-baseline.json').read_text())
    commit = git(repository, 'rev-parse', f'{tag}^{{commit}}').decode().strip()
    names = [n for n in git(repository, 'ls-tree', '-r', '--name-only', commit).decode().splitlines()
             if n.startswith(SCOPE) or n in SCOPE_FILES]
    files = {}
    for name in sorted(names):
        sha = hashlib.sha256(git(repository, 'show', f'{commit}:{name}')).hexdigest()
        old = baseline['files'].get(name, {}).get('sha256')
        status = 'added' if old is None else 'unchanged' if old == sha else 'modified'
        files[name] = {'status': status, 'sha256': sha}
    for name in sorted(set(baseline['files']) - set(files)):
        files[name] = {'status': 'removed'}
    counts = {s: sum(1 for r in files.values() if r['status'] == s)
              for s in ('added', 'modified', 'removed', 'unchanged')}
    record = {'reference_tag': tag, 'reference_commit': commit,
              'base_tag': baseline['reference_tag'], 'base_commit': baseline['reference_commit'],
              'counts': counts, 'files': files}
    (ROOT / 'provenance/wasm-4.0.7-delta.json').write_text(json.dumps(record, indent=1, sort_keys=True) + '\n')
    print(counts)


main()
