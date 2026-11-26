#pragma once
#include "gateway/HostView.h"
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
struct HostUiOptions{HostView initial;std::wstring profileName;bool startSaved=false,startupLaunch=false;};
int runWindowsGatewayUi(HostOperation operation,const HostUiOptions& options);
}
