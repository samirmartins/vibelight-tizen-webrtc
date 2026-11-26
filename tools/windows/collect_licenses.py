#!/usr/bin/env python3
"""Assemble licenses/windows-gateway.txt, the file the gateway EXE embeds, from the license files of a real build.

    python3 tools/windows/collect_licenses.py <install-support/windows/licenses of that build>

Run it again when sources.lock.json or the vendored code changes; test/license-texts.test.py checks the sections.
"""
import json
from pathlib import Path
import sys

ROOT=Path(__file__).resolve().parents[2]

def main(arguments):
    staged=Path(arguments[0])
    linked=[item['name'] for item in json.loads((ROOT/'tools/windows/sources.lock.json').read_text())['components']]
    header=('Licenses of the VibeLight WebRTC gateway and of the code linked into it.\n'
            'The gateway is distributed under GNU GPL version 3; source: https://github.com/samirmartins/vibelight-tizen-webrtc\n'
            'GCC runtime libraries are linked under the GCC Runtime Library Exception.\n')
    sections=[('vibelight-webrtc-gateway',(ROOT/'LICENSE').read_text())]
    for name in linked+['moonlight-common-c','enet','nanors','json','dav1d','mingw-w64']:
        files=sorted(staged.glob(name+'-*'))
        if not files:raise SystemExit(f'No license file for {name} in {staged}')
        sections.append((name,'\n\n'.join(path.read_text(errors='replace').strip() for path in files)))
    text=header+''.join(f'\n===== {name} =====\n\n{body.strip()}\n' for name,body in sections)
    (ROOT/'licenses/windows-gateway.txt').write_text(text)
    print(f'licenses/windows-gateway.txt: {len(sections)} sections, {len(text.encode())} bytes')

if __name__=='__main__':main(sys.argv[1:])
