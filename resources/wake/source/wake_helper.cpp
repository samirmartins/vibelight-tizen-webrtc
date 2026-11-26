// The widget's Wake-on-LAN module (GPL-3.0). It holds only the sender of VibeLight WASM 4.0.7 (wakeonlan.hpp and its
// worker queue, both unchanged) behind that release's JavaScript contract: Module.wakeOnLan(id, mac, subnetBroadcast)
// answers once through handlePromiseMessage(id, 'resolve' | 'reject', text). No streaming, TLS or HTTP code is linked.
#include <emscripten.h>
#include <emscripten/bind.h>

#include <string>

#include "dispatcher.hpp"
#include "wakeonlan.hpp"

namespace {
// Tizen sockets must run on a worker, not on the page thread. The worker sleeps until there is a packet to send.
Dispatcher worker;

void reply(int id, const std::string& type, const std::string& text) {
  MAIN_THREAD_EM_ASM({ handlePromiseMessage($0, UTF8ToString($1), UTF8ToString($2)); }, id, type.c_str(), text.c_str());
}

void wakeOnLan(int id, std::string macAddress, std::string broadcastAddress) {
  worker.start();
  worker.post_job([id, macAddress, broadcastAddress]() {
    const std::string error = mlwol::Send(macAddress, broadcastAddress);
    reply(id, error.empty() ? "resolve" : "reject", error.empty() ? "Wake packet sent" : error);
  }, false);
}
}  // namespace

EMSCRIPTEN_BINDINGS(wake_helper) { emscripten::function("wakeOnLan", &wakeOnLan); }

int main() { return 0; }
