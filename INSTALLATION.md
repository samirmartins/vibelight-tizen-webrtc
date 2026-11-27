# Install and update VibeLight WebRTC

It needs a Samsung TV with Tizen 5.5 or newer and a Windows PC with VibeShine (or Sunshine). The TV, the PC and the
device used for installation must be on the same network.

Download the `.wgt` and the `.exe` from the
[latest release](https://github.com/samirmartins/vibelight-tizen-webrtc/releases/latest). Both are needed.

## TV: install the widget

### Apps2Samsung (recommended)

1. On the TV, open **Apps / App Settings**, enter `12345`, enable **Developer Mode**, enter the installer device's IP
   address and restart the TV. Menu details vary by model.
2. Download [Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung/releases/latest), open it, and select the TV or
   enter its IP address.
3. Select the downloaded `.wgt` and follow the signing and installation prompts. Sign in to Samsung if requested.

### Tizen Studio (alternative)

1. Install Tizen Studio with the **TV Extensions** and the **Samsung Certificate Extension**.
2. Connect the TV in **Device Manager**, choose **Permit to install applications**, and create a Samsung certificate
   profile containing the TV's DUID.
3. Import the downloaded `.wgt` through **File > Import > Tizen > Tizen Project**.
4. Repackage and sign it with that profile, then run it on the TV.

The downloaded `.wgt` must be signed for the TV; installing it unchanged may fail. See Samsung's
[Tizen Studio instructions](https://developer.samsung.com/smarttv/develop/faq/tizen-studio.html).

## PC: run the gateway

1. Run the `.exe` on the Windows PC with VibeShine and choose **Start gateway**.
2. Choose **Pair with Sunshine** and type the PIN shown by the gateway into the VibeShine web interface.
3. Choose **Pair a TV**.
4. On the TV, open VibeLight WebRTC, choose **Add PC** and select the PC, or enter its address.
5. Compare the certificate shown on the TV with the one in the gateway window, choose **Certificate matches**, then
   approve the TV on the PC.

Keep the gateway running while you play.

## Update

Update the widget and the gateway together. Sign the new widget with the same author certificate and do not uninstall the
old one: settings and pairing are kept. A clean reinstall requires pairing again.
