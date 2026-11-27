"""Run selected gateway unit/consumer checks; never build or launch the product."""
import hashlib
import argparse
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile

ROOT=Path(__file__).resolve().parent.parent
WORKSPACE=Path(os.environ.get('VIBELIGHT_WORKSPACE',ROOT.parent)).resolve()
OUT=WORKSPACE/'local-data/evidence/gateway-core-2026-11-15'
BUILD=WORKSPACE/'local-data/build/gateway-unit'
SSL=WORKSPACE/'local-data/dependencies/gateway-native-tests/root/usr/include'
DEB=WORKSPACE/'local-data/dependencies/gateway-native-tests/libssl-dev_3.5.7-1~deb13u3_arm64.deb'
DEB_SHA='ee3ce1214925d3905a8ad54ea1250b016438322f73a9719474fcd0ece6243a8e'
AV1=WORKSPACE/'local-data/dependencies/gateway-av1-tests'
AV1_INCLUDE=AV1/'root/usr/include'
AV1_LIB=AV1/'root/usr/lib/aarch64-linux-gnu'
AV1_DEB=AV1/'libdav1d-dev_1.5.1-1_arm64.deb'
AV1_DEB_SHA='039a0949918c104e8cd3c93dcc25578f39d474f14e9ff490599d8296aec1bb62'
AV1_RUNTIME=AV1/'libdav1d7_1.5.1-1_arm64.deb'
AV1_RUNTIME_SHA='bcb430fa4c5f05bc3fa4dd9f18b7b0498ec9701c23e83bf57a29996216c3a245'
COMMON=['gateway/src/session/StreamSettings.cpp','gateway/src/gateway/GatewayProtocol.cpp','gateway/src/webrtc/SamsungSdp.cpp']
CONFIG=['gateway/src/moonlight/MoonlightVideoProfile.cpp',
        'gateway/src/moonlight/control/MoonlightStreamConfiguration.cpp',
        'gateway/src/moonlight/control/SunshineLaunchQuery.cpp',
        'gateway/third_party/moonlight-common-c/src/Misc.c']
AUTH=['gateway/src/gateway/ClientAuthorization.cpp']
PRIVATE=['gateway/src/gateway/PrivateRuntimeFile.cpp']
CASES={
 'CorePolicies':AUTH,
 'SessionRecovery':COMMON,
 'TvPairing':AUTH+PRIVATE+['gateway/src/gateway/TvPairing.cpp'],
 'HostIdentity':PRIVATE+['gateway/src/gateway/HostIdentity.cpp'],
 'GatewayLifecycle':['gateway/src/gateway/GatewayLifecycle.cpp'],
 'GatewayProtocol':COMMON,
 'ConfigurationRejection':COMMON,
 'ConfigurationParity':COMMON+CONFIG,
 'MoonlightMediaBridge':['gateway/src/session/StreamSettings.cpp',
     'gateway/src/moonlight/MoonlightVideoProfile.cpp','gateway/src/moonlight/MoonlightMediaBridge.cpp',
     'gateway/src/media/HevcSpsParser.cpp','gateway/src/media/Av1SequenceHeader.cpp',
     'gateway/third_party/moonlight-common-c/src/Misc.c'],
 'Av1SequenceHeader':['gateway/src/media/Av1SequenceHeader.cpp'],
 'NetworkPriority':['gateway/src/platform/NetworkPriority.cpp'],
 'ControllerTuning':[],
 'HostMac':[],
 'SrtpProfiles':[],
 'LogRedaction':[],
 'UiPreferences':PRIVATE+['gateway/src/gateway/UiPreferences.cpp'],
 'TvLabels':PRIVATE+['gateway/src/gateway/TvLabels.cpp'],
 'ReleaseCheck':['gateway/src/gateway/ReleaseCheck.cpp'],
 'HostText':['gateway/src/gateway/HostText.cpp'],
 'HostViewModel':['gateway/src/gateway/HostText.cpp','gateway/src/gateway/HostViewModel.cpp'],
 'MoonlightInputBridgeV2':['gateway/src/moonlight/input/MoonlightInputBridgeV2.cpp'],
 'ProtocolBridgeProbe':COMMON+CONFIG,
}
JS=['batch-two.test.mjs','batch-one.test.mjs','library-catalog.test.mjs','release-update.test.mjs','session-lost.test.mjs','gateway-address.test.mjs','client.test.mjs','gameplay.test.mjs','transition-regressions.test.mjs',
    'native-websocket.test.mjs','pairing.test.mjs','platform.test.mjs',
    'core-regressions.test.mjs','native-contract.test.mjs','configuration-parity.test.mjs',
    'codec-controls-parity.test.mjs','stream-overlay.test.mjs','display-refresh.test.mjs','diagnostics-store.test.mjs',
    'diagnostics-sampler.test.mjs','connection-warnings.test.mjs','stream-startup.test.mjs','startup-progress.test.mjs',
    'menu-gamepad.test.mjs','system-info.test.mjs']

def sha(path):
 return hashlib.sha256(path.read_bytes()).hexdigest()

def command(args,log,cwd=ROOT,env=None):
 result=subprocess.run(args,cwd=cwd,env=env,capture_output=True,text=True,timeout=180)
 log.write_text(result.stdout+result.stderr)
 if result.returncode:
  print('FAIL: '+str(log.relative_to(WORKSPACE)),flush=True)
  raise SystemExit(result.returncode)
 return result.stdout

def probe_inputs():
 paths=[ROOT/path for path in CASES['ProtocolBridgeProbe']]+[ROOT/'gateway/tests/ProtocolBridgeProbe.cpp']
 paths+=list((ROOT/'gateway/src').rglob('*.h'))
 paths+=list((ROOT/'gateway/third_party/json').rglob('*.hpp'))
 paths+=list((ROOT/'gateway/third_party/moonlight-common-c').rglob('*.h'))
 return {str(path.relative_to(ROOT)):sha(path) for path in sorted(paths)}

def record_probe():
 stamp={'inputs':probe_inputs(),'binary_sha256':sha(BUILD/'ProtocolBridgeProbe')}
 (BUILD/'protocol-probe-inputs.json').write_text(json.dumps(stamp,indent=2)+'\n')

def main():
 parser=argparse.ArgumentParser(description=__doc__)
 parser.add_argument('--js-only',action='store_true',help='Reuse a verified, unchanged C++ probe; report only the JS checks executed')
 parser.add_argument('--native-only',action='store_true',help='Run only the native groups; report no JS results')
 parser.add_argument('--native-group',action='append',choices=[name for name in CASES if name!='ProtocolBridgeProbe'])
 parser.add_argument('--js-suite',action='append',choices=JS)
 parser.add_argument('--output',type=Path,help='Evidence directory inside this workspace')
 args=parser.parse_args()
 if args.js_only and args.native_only:
  parser.error('--js-only and --native-only are exclusive')
 global OUT
 if args.output:
  OUT=(WORKSPACE/args.output).resolve();OUT.relative_to(WORKSPACE)
 OUT.mkdir(parents=True,exist_ok=True);BUILD.mkdir(parents=True,exist_ok=True)
 if not SSL.is_dir() or not DEB.is_file() or sha(DEB)!=DEB_SHA:
  raise SystemExit('Verified test-only OpenSSL headers missing; no package installation or product build is performed')
 if not AV1_INCLUDE.is_dir() or not (AV1_LIB/'libdav1d.so.7').is_file() \
   or not AV1_DEB.is_file() or sha(AV1_DEB)!=AV1_DEB_SHA \
   or not AV1_RUNTIME.is_file() or sha(AV1_RUNTIME)!=AV1_RUNTIME_SHA:
  raise SystemExit('Verified test-only dav1d headers/library missing; no package installation or product build is performed')
 library=Path('/lib/aarch64-linux-gnu/libcrypto.so.3')
 if not library.is_file():raise SystemExit('Native unit-test crypto library unavailable')
 flags=['-std=c++20','-O1','-g','-pthread','-fsanitize=undefined','-fno-sanitize-recover=all','-fno-omit-frame-pointer','-ffunction-sections','-fdata-sections',
  '-I',str(ROOT/'gateway/src'),'-I',str(ROOT/'gateway/third_party/json/single_include'),
  '-I',str(ROOT/'gateway/third_party/moonlight-common-c/src'),
  '-I',str(ROOT/'gateway/third_party/moonlight-common-c/enet/include'),
  '-I',str(ROOT/'gateway/third_party/libdatachannel/include'),
  '-I',str(SSL),'-I',str(SSL/'aarch64-linux-gnu'),'-I',str(AV1_INCLUDE)]
 objects={}
 selected={name:dependencies for name,dependencies in CASES.items() if not args.native_group or name in args.native_group or name=='ProtocolBridgeProbe'}
 sources=sorted({s for values in selected.values() for s in values}|{'gateway/tests/'+name+('' if name=='ProtocolBridgeProbe' else 'Test')+'.cpp' for name in selected})
 for source in ([] if args.js_only else sources):
  target=BUILD/(Path(source).stem+'.o')
  compiler='gcc' if source.endswith('.c') else 'g++'
  options=['-std=c11','-D_GNU_SOURCE','-DUSE_OPENSSL',*flags[1:]] if source.endswith('.c') else flags
  command([compiler,*options,'-c',str(ROOT/source),'-o',str(target)],OUT/(Path(source).stem+'-compile.log'))
  objects[source]=target
 binaries={}
 for name,dependencies in ([] if args.js_only else selected.items()):
  test='gateway/tests/'+name+('' if name=='ProtocolBridgeProbe' else 'Test')+'.cpp';binary=BUILD/name
  command(['g++','-pthread','-Wl,--gc-sections','-fsanitize=undefined','-fno-sanitize-recover=all',*[str(objects[p]) for p in dependencies+[test]],'-L',str(AV1_LIB),'-Wl,-rpath,'+str(AV1_LIB),'-ldav1d',str(library),'-o',str(binary)],OUT/(name+'-link.log'))
  binaries[name]=binary
  if name!='ProtocolBridgeProbe':
   with tempfile.TemporaryDirectory(prefix=name+'-',dir=OUT) as temporary:
    command([str(binary)],OUT/(name+'-run.log'),cwd=temporary)
   print('PASS native/UBSan: '+name,flush=True)
 if args.js_only:
  stamp=json.loads((BUILD/'protocol-probe-inputs.json').read_text())
  if stamp['inputs']!=probe_inputs() or stamp['binary_sha256']!=sha(BUILD/'ProtocolBridgeProbe'):
   raise SystemExit('C++ probe changed; rebuild before running JS consumer checks')
  binaries['ProtocolBridgeProbe']=BUILD/'ProtocolBridgeProbe'
 else:
  # Compile the actual session caller against the changed launch API as well.
  command(['g++',*flags,'-c',str(ROOT/'gateway/src/moonlight/control/MoonlightSession.cpp'),'-o',str(BUILD/'MoonlightSession-caller.o')],OUT/'MoonlightSession-caller-compile.log')
  record_probe()
 env={**os.environ,'VIBELIGHT_PROTOCOL_PROBE':str(binaries['ProtocolBridgeProbe'])}
 counts={}
 for name in ([] if args.native_only else args.js_suite or JS):
  output=command(['node',str(ROOT/'client/gateway/tests'/name)],OUT/(name+'.log'),env=env)
  metrics={key:int(re.search(r'^# '+key+r' (\d+)$',output,re.M).group(1)) for key in ['tests','pass','fail']}
  if metrics['fail'] or metrics['tests']!=metrics['pass']:raise SystemExit('Incomplete JS results')
  counts[name]=metrics;print('PASS JS '+name+': '+str(metrics['tests']),flush=True)
 report={'status':'PASS_SELECTED_GATEWAY_JS_CHECKS' if args.js_only else 'PASS_SELECTED_GATEWAY_NATIVE_CHECKS' if args.native_only else 'PASS_SELECTED_GATEWAY_CORE_CHECKS',
  'native_ubsan_groups':0 if args.js_only else len(selected)-1,
  'native_groups':[] if args.js_only else [name for name in selected if name!='ProtocolBridgeProbe'],'js':counts,
  'js_tests':sum(v['tests'] for v in counts.values()),'native_probe':'actual C++ parser, Moonlight fields and shared launch/resume query builder; no service/host transport',
  'test_header_package':'libssl-dev 3.5.7-1~deb13u3','test_header_package_sha256':DEB_SHA,
  'test_dav1d_package':'libdav1d-dev 1.5.1-1','test_dav1d_package_sha256':AV1_DEB_SHA,
  'test_dav1d_runtime':'libdav1d7 1.5.1-1','test_dav1d_runtime_sha256':AV1_RUNTIME_SHA,
  'dav1d_library_sha256':sha(AV1_LIB/'libdav1d.so.7'),
  'native_crypto_sha256':sha(library),'probe_binary_sha256':sha(binaries['ProtocolBridgeProbe']),
  'probe_reused_by_input_hash':args.js_only,'windows_binary_built':False,'host_contacted':False,
  'tv_tested':False,'wgt_generated':False,'full_parity_approved':False}
 (OUT/('js-result.json' if args.js_only else 'native-result.json' if args.native_only else 'result.json')).write_text(json.dumps(report,indent=2)+'\n')
 print('PASS selected core: '+str(report['js_tests'])+' JS tests and '+str(report['native_ubsan_groups'])+' native groups. No Windows/Tizen product build.',flush=True)

if __name__=='__main__':main()
