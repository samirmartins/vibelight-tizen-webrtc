"""Build the real protocol test probe with system OpenSSL; never build/run the gateway."""
from pathlib import Path
import os,subprocess,json,hashlib
import run_gateway_checks as checks
ROOT=checks.ROOT
WORKSPACE=Path(os.environ.get('VIBELIGHT_WORKSPACE',ROOT.parent)).resolve()
def main():
    build=WORKSPACE/'local-data/build/native-protocol-probe';build.mkdir(parents=True,exist_ok=True)
    includes=[ROOT/'gateway/src',ROOT/'gateway/third_party/json/single_include',ROOT/'gateway/third_party/moonlight-common-c/src',ROOT/'gateway/third_party/moonlight-common-c/enet/include',ROOT/'gateway/third_party/libdatachannel/include']
    common=['-O1','-g','-pthread','-fsanitize=undefined','-fno-sanitize-recover=all','-fno-omit-frame-pointer','-ffunction-sections','-fdata-sections',*['-I'+str(p) for p in includes]]
    sources=checks.CASES['ProtocolBridgeProbe']+['gateway/tests/ProtocolBridgeProbe.cpp'];objects=[]
    for source in sources:
        target=build/(Path(source).stem+'.o');is_c=source.endswith('.c')
        options=['gcc','-std=c11','-D_GNU_SOURCE','-DUSE_OPENSSL'] if is_c else ['g++','-std=c++20']
        subprocess.run([*options,*common,'-c',str(ROOT/source),'-o',str(target)],check=True);objects.append(str(target))
    binary=build/'ProtocolBridgeProbe'
    subprocess.run(['g++','-pthread','-Wl,--gc-sections','-fsanitize=undefined','-fno-sanitize-recover=all',*objects,'-lcrypto','-o',str(binary)],check=True)
    (build/'inputs.json').write_text(json.dumps({'inputs':checks.probe_inputs(),'binary_sha256':hashlib.sha256(binary.read_bytes()).hexdigest()},indent=2)+'\n')
    print(binary)
if __name__=='__main__':main()
