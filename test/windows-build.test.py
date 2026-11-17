"""Build configuration consumers. Never compile/link or create a product binary."""
import json, os, re, shutil, subprocess, tempfile, unittest
from pathlib import Path

ROOT=Path(__file__).resolve().parent.parent
CMAKE=os.environ.get('VIBELIGHT_TEST_CMAKE',shutil.which('cmake') or '')
NINJA=os.environ.get('VIBELIGHT_TEST_NINJA',shutil.which('ninja') or '')

class WindowsBuild(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory(prefix='vibelight build contract ')
        self.addCleanup(self.temp.cleanup);self.base=Path(self.temp.name)

    def write(self,path,text,executable=False):
        path.parent.mkdir(parents=True,exist_ok=True);path.write_text(text)
        if executable:path.chmod(0o755)
        return path

    def configure(self,generator='Ninja',host=True,testing=False):
        self.assertTrue(CMAKE and NINJA,'Set VIBELIGHT_TEST_CMAKE and VIBELIGHT_TEST_NINJA')
        marker=self.base/'compiler-invocations'
        compiler=self.write(self.base/'fixture-windres',
            '#!/bin/sh\nif [ "$1" = "--version" ]; then echo "Sentinel compiler 14.2.0"; exit 0; fi\n'
            'printf "%s\\n" "$*" >> "'+str(marker)+'"\nexit 97\n',True)
        toolchain=self.base/'toolchain.cmake'
        lines=['set(CMAKE_SYSTEM_NAME Windows)','set(CMAKE_SYSTEM_PROCESSOR x86_64)',
               'set(CMAKE_SIZEOF_VOID_P 8)','set(CMAKE_RC_COMPILER "'+compiler.as_posix()+'")']
        for lang in ['C','CXX']:
            lines += [f'set(CMAKE_{lang}_COMPILER "{compiler.as_posix()}")',
                f'set(CMAKE_{lang}_COMPILER_ID GNU)',f'set(CMAKE_{lang}_COMPILER_VERSION 14.2.0)',
                f'set(CMAKE_{lang}_COMPILER_ID_RUN TRUE)',f'set(CMAKE_{lang}_COMPILER_FORCED TRUE)',
                f'set(CMAKE_{lang}_COMPILER_WORKS TRUE)',f'set(CMAKE_{lang}_SIZEOF_DATA_PTR 8)']
        lines += ['set(CMAKE_CXX_STANDARD_COMPUTED_DEFAULT 17)','set(CMAKE_CXX_EXTENSIONS_COMPUTED_DEFAULT ON)',
                  'set(CMAKE_CXX_COMPILE_FEATURES cxx_std_98 cxx_std_11 cxx_std_14 cxx_std_17 cxx_std_20)']
        self.write(toolchain,'\n'.join(lines)+'\n')
        prefix=self.base/'dependencies'
        for name in ['crypto','ssl','dav1d','curl','rtc','pugixml']:
            self.write(prefix/('lib'+name+'.a'),'configuration fixture, not a library\n')
        self.write(prefix/'include/openssl/ssl.h','/* configure fixture */\n')
        self.write(prefix/'include/openssl/opensslv.h','#define OPENSSL_VERSION_NUMBER 0x30000000L\n#define OPENSSL_VERSION_STR "3.0.0"\n')
        self.write(prefix/'include/dav1d/dav1d.h','/* configure fixture */\n')
        for package,target,lib in [('CURL','CURL::libcurl','curl'),('LibDataChannel','LibDataChannel::LibDataChannel','rtc'),('pugixml','pugixml::pugixml','pugixml')]:
            self.write(prefix/f'{package}/{package}Config.cmake',
                f'add_library({target} UNKNOWN IMPORTED)\nset_target_properties({target} PROPERTIES IMPORTED_LOCATION "{(prefix/ ("lib"+lib+".a")).as_posix()}")\n')
        cache=[f'set(OPENSSL_INCLUDE_DIR "{(prefix/"include").as_posix()}" CACHE PATH "")',
            f'set(OPENSSL_CRYPTO_LIBRARY "{(prefix/"libcrypto.a").as_posix()}" CACHE FILEPATH "")',
            f'set(OPENSSL_SSL_LIBRARY "{(prefix/"libssl.a").as_posix()}" CACHE FILEPATH "")',
            f'set(LIB_EAY "{(prefix/"libcrypto.a").as_posix()}" CACHE FILEPATH "")',
            f'set(SSL_EAY "{(prefix/"libssl.a").as_posix()}" CACHE FILEPATH "")',
            f'set(DAV1D_INCLUDE_DIR "{(prefix/"include").as_posix()}" CACHE PATH "")',
            f'set(DAV1D_LIBRARY "{(prefix/"libdav1d.a").as_posix()}" CACHE FILEPATH "")',
            'set(CMAKE_HAVE_LIBC_PTHREAD TRUE CACHE INTERNAL "fixture")']
        for package in ['CURL','LibDataChannel','pugixml']:
            cache.append(f'set({package}_DIR "{(prefix/package).as_posix()}" CACHE PATH "")')
        for name in ['FCNTL','IOCTL','POLL','GETADDRINFO','GETNAMEINFO','GETHOSTBYNAME_R','GETHOSTBYADDR_R','INET_PTON','INET_NTOP','MSGHDR_FLAGS']:
            cache.append(f'set(HAS_{name} FALSE CACHE INTERNAL "fixture")')
        for name in ['SOCKLEN_T','QOS_FLOWID','PQOS_FLOWID']:
            cache += [f'set(HAVE_HAS_{name} TRUE CACHE INTERNAL "fixture")',f'set(HAS_{name} 4 CACHE INTERNAL "fixture")']
        for name in ['HAVE_CLOCK_GETTIME','HAVE_CLOCK_MONOTONIC','HAVE_CLOCK_MONOTONIC_RAW']:
            cache.append(f'set({name} FALSE CACHE INTERNAL "fixture")')
        preload=self.write(self.base/'cache.cmake','\n'.join(cache)+'\n')
        build=self.base/'build';self.write(build/'.cmake/api/v1/query/codemodel-v2','')
        result=subprocess.run([CMAKE,'-S',str(ROOT),'-B',str(build),'-G',generator,
            '-DCMAKE_MAKE_PROGRAM='+NINJA,'-DCMAKE_TOOLCHAIN_FILE='+str(toolchain),'-C',str(preload),
            '-DCMAKE_BUILD_TYPE=Release','-DBUILD_TESTING='+('ON' if testing else 'OFF'),'-DOPENSSL_USE_STATIC_LIBS=ON',
            '-DVIBELIGHT_BUILD_WINDOWS_HOST='+('ON' if host else 'OFF')],capture_output=True,text=True,timeout=45)
        self.assertEqual(result.returncode,0,result.stdout+result.stderr)
        self.assertFalse(marker.exists(),'configure may only query sentinel versions: '+(marker.read_text() if marker.exists() else ''))
        reply=build/'.cmake/api/v1/reply'
        index=json.loads(next(reply.glob('codemodel-v2-*.json')).read_text())
        configurations=[]
        for config in index['configurations']:
            targets={item['name']:json.loads((reply/item['jsonFile']).read_text()) for item in config['targets']}
            configurations.append((config['name'],targets))
        self.assertFalse(list(build.rglob('*.exe')),'no product may be generated')
        return configurations

    def test_real_windows_graph_requires_cpp20_and_static_internal_libraries(self):
        configs=self.configure()
        for _,targets in configs:
            self.assertEqual(targets['moonlight-common-c']['type'],'STATIC_LIBRARY')
            target=targets['vibelight_gateway'];self.assertEqual(target['type'],'EXECUTABLE')
            self.assertEqual(target['artifacts'][0]['path'],'bin/vibelight_gateway.exe')
            for name in ['vg_core','vg_media','vg_input','vg_host_control','vg_webrtc','vibelight_gateway']:
                groups=[g for g in targets[name]['compileGroups'] if g['language']=='CXX']
                self.assertTrue(groups,name)
                self.assertTrue(all(g['languageStandard']['standard']=='20' for g in groups),name)

    def test_multi_configuration_runtime_paths_match_the_windows_script(self):
        configs=self.configure('Ninja Multi-Config')
        for configuration,targets in configs:
            self.assertEqual(targets['vibelight_gateway']['artifacts'][0]['path'],f'bin/{configuration}/vibelight_gateway.exe')

    def test_host_off_does_not_create_the_product_target(self):
        for _,targets in self.configure(host=False):
            self.assertNotIn('vibelight_gateway',targets)

    def test_windows_testing_graph_configures_without_missing_sources(self):
        for _, targets in self.configure(testing=True):
            for name in ['GatewayServicesTest', 'ConfigurationParityTest',
                         'MoonlightMediaBridgeTest', 'ForwardingBackpressureTest', 'WebRtcMediaSenderTest', 'VideoRetransmissionTest', 'ProtocolBridgeProbe']:
                self.assertIn(name, targets)
                self.assertEqual(targets[name]['type'], 'EXECUTABLE')

    def bash(self,*args,fail=False):
        project=self.base/'project with spaces'
        script=project/'packaging/windows/build-linux.sh';script.parent.mkdir(parents=True)
        shutil.copyfile(ROOT/'packaging/windows/build-linux.sh',script)
        vcpkg=self.base/'vcpkg with spaces';self.write(vcpkg/'scripts/buildsystems/vcpkg.cmake','')
        tools=self.base/'bin';calls=self.base/'cmake-calls.jsonl'
        self.write(tools/'cmake','#!/usr/bin/python3\nimport sys,json\nwith open('+repr(str(calls))+',"a") as f:f.write(json.dumps(sys.argv[1:])+"\\n")\nsys.exit('+('9' if fail else '0')+')\n',True)
        for name in ['ninja','x86_64-w64-mingw32-g++','x86_64-w64-mingw32-gcc','x86_64-w64-mingw32-windres']:
            self.write(tools/name,'#!/bin/sh\nexit 0\n',True)
        env={**os.environ,'VCPKG_ROOT':str(vcpkg),'PATH':str(tools)+os.pathsep+os.environ['PATH']}
        result=subprocess.run(['bash',str(script),*args],env=env,capture_output=True,text=True,timeout=10)
        entries=[json.loads(line) for line in calls.read_text().splitlines()] if calls.exists() else []
        self.assertFalse(list(project.rglob('*.exe')))
        return result,entries,project

    def test_bash_configure_only_uses_root_manifest_and_windows_target(self):
        result,calls,project=self.bash('--configure-only');self.assertEqual(result.returncode,0,result.stdout+result.stderr)
        self.assertEqual(len(calls),1);args=calls[0]
        self.assertEqual(args[args.index('-S')+1],str(project))
        self.assertIn('-DVCPKG_MANIFEST_DIR='+str(project/'gateway'),args)
        self.assertIn('-DVIBELIGHT_BUILD_WINDOWS_HOST=ON',args);self.assertIn('-DBUILD_TESTING=OFF',args)
        self.assertFalse((project/'artifacts').exists());self.assertNotIn('--build',args)

    def test_bash_rejects_unknown_arguments_before_invoking_cmake(self):
        result,calls,_=self.bash('--not-an-option');self.assertNotEqual(result.returncode,0);self.assertEqual(calls,[])

    def test_bash_configuration_failure_does_not_attempt_a_build(self):
        result,calls,_=self.bash('--configure-only',fail=True);self.assertEqual(result.returncode,9);self.assertEqual(len(calls),1)

    def test_bash_default_invocation_reaches_configuration_without_argument_errors(self):
        result,calls,_=self.bash(fail=True);self.assertEqual(result.returncode,9);self.assertEqual(len(calls),1)

    def test_msvc_script_declares_the_same_configuration_contract(self):
        # No PowerShell interpreter here: this is a static contract check only.
        text=(ROOT/'packaging/windows/build.ps1').read_text()
        self.assertRegex(text,r'param\(\[switch\]\$ConfigureOnly\)')
        self.assertRegex(text,r'cmake -S \$root -B \$build')
        self.assertIn('-DVCPKG_MANIFEST_DIR=',text);self.assertIn('-DVIBELIGHT_BUILD_WINDOWS_HOST=ON',text)
        self.assertIn('-DBUILD_TESTING=OFF',text);self.assertIn('bin\\Release',text)
        self.assertIn('*.dll',text)

if __name__=='__main__':unittest.main()
