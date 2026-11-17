#!/usr/bin/env python3
"""Verify cached Windows dependency sources; reused from the frozen prototype GPL-3.0 tooling."""
import hashlib,json,os,argparse
from pathlib import Path, PurePosixPath
ROOT=Path(__file__).resolve().parents[2]
def safe_relative(value):
    path = PurePosixPath(value)
    if not value or path.is_absolute() or ".." in path.parts or "\\" in value:
        raise ValueError("Invalid source-relative path")
    return path


def matches(path, prefixes):
    return any(path == prefix or path.startswith(prefix + "/") for prefix in prefixes)


def source_manifest(base, includes, excludes):
    for prefix in includes + excludes:
        safe_relative(prefix)
    records = {}
    if not base.is_dir() or base.is_symlink():
        raise ValueError("Source directory is missing or linked")
    for file in base.rglob("*"):
        name = file.relative_to(base).as_posix()
        if matches(name, excludes):
            continue
        # Reject linked parents too, even when their children are outside the include set.
        if file.is_symlink():
            raise ValueError("Linked dependency source: " + name)
        if includes and not matches(name, includes):
            continue
        if file.is_file():
            records[name] = hashlib.sha256(file.read_bytes()).hexdigest()
        elif not file.is_dir():
            raise ValueError("Unexpected dependency file type: " + name)
    payload = "".join(name + "\0" + records[name] + "\n" for name in sorted(records))
    return len(records), hashlib.sha256(payload.encode("utf-8")).hexdigest()


def verify(sources=None):
    sources=Path(sources or Path(os.environ.get("VIBELIGHT_WORKSPACE",ROOT.parent))/"local-data/dependencies/windows-cache/windows-sources").resolve()
    lock=json.loads((ROOT/'tools/windows/sources.lock.json').read_text())
    for item in lock['components']:
        base=sources/safe_relative(item.get('parent',item['name']))
        if 'subdirectory' in item: base/=safe_relative(item['subdirectory'])
        count,digest=source_manifest(base,[],item.get('exclude',[]))
        if count!=item['fileCount'] or digest!=item['manifestSha256']: raise ValueError('Source mismatch: '+item['name'])
    print('Verified eight pinned Windows dependency source sets')
if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--sources');verify(parser.parse_args().sources)
