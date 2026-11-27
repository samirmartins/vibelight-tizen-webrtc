"""The link-time hook that puts AES-128-GCM first relies on facts of the pinned libdatachannel; check them without building.

A missing source cache is a skip, never a pass.
"""
import os
from pathlib import Path
import unittest

ROOT=Path(__file__).resolve().parent.parent
WORKSPACE=Path(os.environ.get('VIBELIGHT_WORKSPACE',ROOT.parent)).resolve()
RTC=WORKSPACE/'local-data/dependencies/windows-cache/windows-sources/libdatachannel/src/impl/dtlstransport.cpp'
PINNED='"SRTP_AEAD_AES_256_GCM:SRTP_AEAD_AES_128_GCM:SRTP_AES128_CM_SHA1_80"'

class SrtpHook(unittest.TestCase):
    def test_the_pinned_library_asks_openssl_for_the_list_the_hook_reorders(self):
        if not RTC.is_file():self.skipTest('Pinned libdatachannel sources are not available (python3 tools/windows/acquire_sources.py)')
        source=RTC.read_text()
        self.assertIn('SSL_set_tlsext_use_srtp(\n\t\t        mSsl, '+PINNED+')',source)
        header=(ROOT/'gateway/src/webrtc/SrtpProfiles.h').read_text()
        self.assertIn(PINNED,header)
    def test_the_gateway_links_with_the_wrap_and_builds_the_hook_into_the_executable(self):
        cmake=(ROOT/'gateway/CMakeLists.txt').read_text()
        self.assertIn('-Wl,--wrap=SSL_set_tlsext_use_srtp',cmake)
        executable=cmake.split('add_executable(vibelight_gateway')[1].split('target_include_directories(vibelight_gateway')[0]
        self.assertIn('src/platform/SrtpProfileHook.cpp',executable,'the hook must be part of the executable, not a static library')
        hook=(ROOT/'gateway/src/platform/SrtpProfileHook.cpp').read_text()
        self.assertIn('int __real_SSL_set_tlsext_use_srtp(SSL* ssl, const char* profiles);',hook)
        self.assertIn('__wrap_SSL_set_tlsext_use_srtp',hook)
if __name__=='__main__':unittest.main()
