# WebRTC release channel

The product repository is **samirmartins/vibelight-tizen-webrtc** ([release-channel.json](release-channel.json) is the single
source). This file does not authorize creating a remote or publishing.

A stable release is recognized when it is tagged `vX.Y.Z` (not draft, not prerelease) in that repository, `X.Y.Z` matches
`packaging/config.xml`, and it carries these two nonempty assets, from the same repository and tag, with exactly these names:
`VibeLight-WebRTC-<label>-X.Y.Z.wgt` and `VibeLight-WebRTC-<label>-X.Y.Z.exe` (`tools/candidate_name.py`; `<label>` is
`candidateLabel`). Since 0.1.2 there is one widget (game mode on) and it looks for that WGT plus the EXE. Installed
0.1.0/0.1.1 widgets keep their own rule: Normal looks for the `.wgt`, ForceGM for `VibeLight-WebRTC-<label>-X.Y.Z-ForceGM.wgt`;
releases carry only the single WGT (user decision 26/11/2026), so a ForceGM install sees no notice: install the new
widget by hand once. Unsigned staging WGTs, other products' assets, equal or older
versions and prereleases show no notice, and no binary is downloaded or inspected.

The localized notice appears once per version in the PC library: one public GET, 5 s timeout, at least 60 s between menu
actions, no periodic polling; leaving the library, Settings, stream start and hiding cancel it, and failures stay silent.
Nothing is installed automatically: update the TV and PC components together.
