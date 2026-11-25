"""The link-time hook on libjuice's udp_sendto relies on facts of the pinned library; check them without building.

A missing source cache is a skip, never a pass.
"""
import os
from pathlib import Path
import re
import unittest

ROOT=Path(__file__).resolve().parent.parent
WORKSPACE=Path(os.environ.get('VIBELIGHT_WORKSPACE',ROOT.parent)).resolve()
JUICE=WORKSPACE/'local-data/dependencies/windows-cache/windows-sources/libdatachannel/deps/libjuice/src'

class SendHook(unittest.TestCase):
    def source(self,name):
        if not JUICE.is_dir():self.skipTest('Pinned libjuice sources are not available (python3 tools/windows/acquire_sources.py)')
        return (JUICE/name).read_text()
    def test_the_hooked_function_has_the_signature_the_hook_declares(self):
        header=self.source('udp.h')
        self.assertRegex(header,r'int\s+udp_sendto\(socket_t sock, const char \*data, size_t size, const addr_record_t \*dst\);')
        hook=(ROOT/'gateway/src/platform/WindowsUdpSendHook.cpp').read_text()
        self.assertIn('int __real_udp_sendto(std::uintptr_t socket, const char* data, std::size_t size, const void* destination);',hook)
    def test_the_destination_record_starts_with_the_socket_address(self):
        record=re.search(r'typedef struct addr_record \{(.*?)\} addr_record_t;',self.source('addr.h'),re.S).group(1)
        self.assertTrue(record.strip().startswith('struct sockaddr_storage addr;'),record)
    def test_the_function_is_external_and_called_from_other_files_so_the_wrap_sees_every_call(self):
        self.assertNotRegex(self.source('udp.c'),r'static\s+(inline\s+)?int\s+udp_sendto\(')
        callers=[name for name in ('conn_poll.c','conn_thread.c','conn_mux.c') if 'udp_sendto(' in self.source(name)]
        self.assertGreaterEqual(len(callers),1)
        for name in callers:self.assertNotIn('int udp_sendto(',self.source(name))
    def test_the_socket_handle_is_the_winsock_one(self):
        self.assertRegex(self.source('socket.h') if (JUICE/'socket.h').exists() else self.source('udp.h'),r'typedef\s+(SOCKET|uintptr_t|UINT_PTR)\s+socket_t;')
    def test_the_gateway_links_with_the_wrap_and_builds_the_hook(self):
        cmake=(ROOT/'gateway/CMakeLists.txt').read_text()
        self.assertIn('-Wl,--wrap=udp_sendto',cmake)
        executable=cmake.split('add_executable(vibelight_gateway')[1].split('target_include_directories(vibelight_gateway')[0]
        self.assertIn('src/platform/WindowsUdpSendHook.cpp',executable,'the hook must be part of the executable, not a static library')
        self.assertIn('src/platform/WindowsNetworkPriority.cpp',cmake)
        self.assertIn('NetworkPriority',cmake.split('foreach')[1] if 'foreach' in cmake else cmake)
if __name__=='__main__':unittest.main()
