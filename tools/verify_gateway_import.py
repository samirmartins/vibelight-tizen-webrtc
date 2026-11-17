"""Verify selected imported sources against the frozen, reviewed provenance."""
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main():
    snapshot = json.loads((ROOT / 'provenance/gateway/source-snapshot.json').read_text())
    manifest = json.loads((ROOT / 'provenance/gateway/core-import.json').read_text())
    assert manifest['prototype_commit'] == snapshot['commit']
    assert manifest['prototype_manifest_sha256'] == snapshot['manifest_sha256']
    adaptations = {row['destination']: row for row in manifest['adaptations']}
    destinations = set()
    for row in manifest['files']:
        source, destination = row['source'], row['destination']
        assert destination not in destinations, destination
        destinations.add(destination)
        assert row['sha256'] == snapshot['files'][source]['sha256'], source
        expected = adaptations[destination]['sha256'] if destination in adaptations else row['sha256']
        assert digest(ROOT / destination) == expected, destination
    assert set(adaptations).issubset(destinations)
    for row in manifest['local_files']:
        assert row['destination'] not in destinations
        assert digest(ROOT / row['destination']) == row['sha256'], row['destination']
        for origin in row.get('derived_from', []):
            assert origin['sha256'] == snapshot['files'][origin['source']]['sha256'], origin['source']
    vendors = [name for name in snapshot['files'] if name.startswith('gateway/third_party/')]
    # One reviewed local audio adaptation; all other frozen vendor sources stay exact.
    vendor_adaptations = {'gateway/third_party/moonlight-common-c/src/AudioStream.c'}
    assert vendor_adaptations.issubset(adaptations)
    assert all(name in destinations and (name not in adaptations or name in vendor_adaptations) for name in vendors)
    assert 'Version 3, 29 June 2007' in (ROOT / 'gateway/LICENSE').read_text()
    print(f'PASS provenance: {len(destinations)} imported files, {len(adaptations)} recorded adaptations, '
          f'{len(vendors)-len(vendor_adaptations)} vendor files unchanged, {len(vendor_adaptations)} reviewed vendor adaptation; no product/host/TV validation implied.')


if __name__ == '__main__':
    main()
