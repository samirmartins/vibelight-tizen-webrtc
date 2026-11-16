# Selected public source provenance

These records retain the integrity data needed by the source verifier and UI tests.
They are not private plans or a claim of hardware parity.

- `wasm-baseline.json`: public WASM 4.0.4 file hashes; no private checkout path.
- `ui/control-ids.json`: all 75 reference control identifiers, without private TDD notes.
- `ui/import-manifest.json`: original presentation files and explicit adaptations.
- `gateway/source-snapshot.json`: only the frozen source entries needed by the import.
- `gateway/core-import.json`: imported files, exact adaptations and local additions.

The historical full-review digest identifies the original review snapshot; it is
not presented as the digest of this reduced public selection. Imported vendor files
remain unmodified. The source verifier checks selected hashes and original identities.
Original license and attribution notices remain in the source tree.
