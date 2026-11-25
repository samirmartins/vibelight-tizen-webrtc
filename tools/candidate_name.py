"""Standard names of the workspace-root candidate artifacts.

    VibeLight-WebRTC-<label>-<version>.wgt   VibeLight-WebRTC-<label>-<version>-ForceGM.wgt   and   .exe

The ForceGM widget is the same app with the request to put the TV panel in Game Mode, as in WASM.

<version> is the widget version in packaging/config.xml and <label> is
candidateLabel in packaging/release-channel.json. This is the candidate name only:
GitHub release assets keep the names the update notice recognizes (packaging/RELEASES.md).
"""
import json
from pathlib import Path
import re
import sys
import xml.etree.ElementTree as ET

ROOT=Path(__file__).resolve().parent.parent
VERSION=re.compile(r'(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})')
LABEL=re.compile(r'[A-Za-z0-9]{1,32}')
KINDS=('wgt','exe')
VARIANTS=('Normal','ForceGM')

def widget_version(config=ROOT/'packaging/config.xml'):
    return ET.parse(config).getroot().attrib['version']

def candidate_label(channel=ROOT/'packaging/release-channel.json'):
    label=json.loads(Path(channel).read_text()).get('candidateLabel')
    if not isinstance(label,str) or not LABEL.fullmatch(label):
        raise ValueError('candidateLabel must be 1-32 letters or digits')
    return label

def candidate_name(kind,version=None,label=None,variant='Normal'):
    if kind not in KINDS:raise ValueError('Candidate kind must be wgt or exe')
    if variant not in VARIANTS or (kind=='exe' and variant!='Normal'):raise ValueError('Candidate variant must be Normal, or ForceGM for the widget')
    version=widget_version() if version is None else version
    if not isinstance(version,str) or not VERSION.fullmatch(version):
        raise ValueError('Candidate version must be numeric X.Y.Z')
    suffix='' if variant=='Normal' else '-'+variant
    return f'VibeLight-WebRTC-{candidate_label() if label is None else label}-{version}{suffix}.{kind}'

if __name__=='__main__':
    if len(sys.argv)!=2 or sys.argv[1] not in ('wgt','wgt-forcegm','exe'):raise SystemExit('usage: candidate_name.py wgt|wgt-forcegm|exe')
    print(candidate_name('wgt',variant='ForceGM') if sys.argv[1]=='wgt-forcegm' else candidate_name(sys.argv[1]))
