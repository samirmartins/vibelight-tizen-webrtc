#pragma once
#include <functional>
#include <cstdint>
#include <string>
#include <vector>
namespace gateway {
namespace hostui {
enum Control {Start=101,Stop,OpenTv,CloseTv,List,Revoke,Host,SaveHost,PairSunshine,TestSunshine,PairStatus,Devices,Status,Certificate,Pin,RecoverSetup,
    StartWithWindows,StartMinimized,SaveStartup,FinishSetup,Exit,Restore};
inline constexpr unsigned ShowWindowRequest=0x8003;
enum ViewControl {Overview=201,TvAccess,Settings,Title,Subtitle,Brand,BrandNote,SideNote,PcLabel,PcName,AddressLabel,Addresses,Copy,
    SunshineTitle,SunshineHost,SunshineState,TvTitle,TvHint,TvCount,PairState,Steps,CertificateLabel,DevicesLabel,
    SettingsTitle,HostLabel,SettingsHint,RecoveryTitle,RecoveryHint,ManageTvs,StartupTitle,StartupHint,FirstUseHint,AddressPort,OtherAddresses};
}
enum class HostAction{Start,Stop,OpenTv,CloseTv,List,Revoke,SaveHost,PairSunshine,TestSunshine,PairStatus,RecoverSetup,SaveStartup,FinishSetup,StartSaved};
struct HostView{
    std::uint16_t gatewayPort=8000;
    bool running=false,startWithWindows=true,startMinimized=false,setupComplete=false,startupEditable=true;
    std::string status,fingerprint,pin,host,sunshineState,startupWarning;
    std::vector<std::string> devices;std::uint64_t pairingRemainingMs=0;
};
struct HostUiOptions{HostView initial;std::wstring profileName;bool startSaved=false,startupLaunch=false;};
using HostOperation=std::function<HostView(HostAction,const std::string&)>;
int runWindowsGatewayUi(HostOperation operation,const HostUiOptions& options);
}
