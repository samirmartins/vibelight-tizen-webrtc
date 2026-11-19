# WebRTC release channel

The configured product repository is **samirmartins/vibelight-tizen-webrtc**;
[release-channel.json](release-channel.json) is the single source of that identity.
This document does not authorize creating a remote, publishing or changing app IDs.

For a future stable release to be recognized:

1. Set numeric `X.Y.Z` in `packaging/config.xml`; packaging applies it to app-info,
   the WGT filename and the local manifest.
2. Validate the complete TV + Windows gateway combination.
3. Only after explicit publication authorization, use `vX.Y.Z` with draft and
   prerelease both false in the configured repository.
4. Upload the candidate files as they are named: `VibeLight-WebRTC-<label>-X.Y.Z.wgt`
   and `VibeLight-WebRTC-<label>-X.Y.Z.exe` (`tools/candidate_name.py`; `<label>` is
   `candidateLabel` in `packaging/release-channel.json`, also carried in the app info).
   No other asset name, label, version or archive format is recognized.

Both components must be uploaded, nonempty and have URLs from the same repository
and tag. Unsigned staging WGTs, ForceGM, WASM, equal/older versions and prereleases
do not trigger a notice. Metadata validation does not download, inspect or install binaries.

The localized notice appears in the PC library once per advertised version on that
TV. A public GET has a 5 s timeout and passive minimum 60 s interval between menu
actions, without periodic polling. Library exit, Settings, stream start and hiding
cancel the request. Offline/rate-limit/404 before a first release remain silent,
without a false up-to-date confirmation. There is no automatic installer: users
update the matching TV and PC components together.
