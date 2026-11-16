#include <winsock2.h>
#include <ws2tcpip.h>
#include <iphlpapi.h>
#include "gateway/WindowsGatewayUi.h"
#include "gateway/WindowsUiStyle.h"
#include "gateway/WindowsTray.h"
#include "gateway/LanSignaling.h"
#include "WindowsResources.h"
#include <nlohmann/json.hpp>
#include <algorithm>
#include <mutex>
#include <thread>
#include <optional>
#include <cstring>

namespace gateway {
namespace {
using winui::wide;
using namespace hostui;
constexpr UINT Completed=WM_APP+1,PairingExpired=1;
struct PcInfo{std::wstring name=L"Name unavailable",addresses=L"No active LAN address",primary=L"No LAN address";bool hasLanAddress=false,multipleAddresses=false;};
PcInfo localPcInfo(){
    PcInfo info;wchar_t name[256]{};DWORD count=256;
    if(GetComputerNameExW(ComputerNameDnsHostname,name,&count))info.name=name;
    ULONG size=15360;std::vector<unsigned char> buffer(size);ULONG result=ERROR_BUFFER_OVERFLOW;
    for(int attempt=0;attempt<3&&result==ERROR_BUFFER_OVERFLOW;++attempt){
        result=GetAdaptersAddresses(AF_UNSPEC,GAA_FLAG_SKIP_ANYCAST|GAA_FLAG_SKIP_MULTICAST|
            GAA_FLAG_SKIP_DNS_SERVER|GAA_FLAG_INCLUDE_GATEWAYS,nullptr,
            reinterpret_cast<IP_ADAPTER_ADDRESSES*>(buffer.data()),&size);
        if(result==ERROR_BUFFER_OVERFLOW){if(size>1024*1024)return info;buffer.resize(size);}
    }
    if(result!=NO_ERROR)return info;
    std::vector<std::pair<int,std::wstring>> values;
    for(auto* adapter=reinterpret_cast<IP_ADAPTER_ADDRESSES*>(buffer.data());adapter;adapter=adapter->Next){
        if(adapter->OperStatus!=IfOperStatusUp||adapter->IfType==IF_TYPE_SOFTWARE_LOOPBACK)continue;
        for(auto* address=adapter->FirstUnicastAddress;address;address=address->Next){
            if(!address->Address.lpSockaddr)continue;
            wchar_t value[INET6_ADDRSTRLEN]{};const auto family=address->Address.lpSockaddr->sa_family;
            if(family==AF_INET){
                const auto* ipv4=&reinterpret_cast<sockaddr_in*>(address->Address.lpSockaddr)->sin_addr;
                const auto ip=ntohl(ipv4->s_addr);
                if(!ip||(ip>>24)==127||(ip>>16)==0xa9fe)continue;
                if(InetNtopW(AF_INET,const_cast<IN_ADDR*>(ipv4),value,INET6_ADDRSTRLEN)&&localSignalingAddress(winui::utf8(value)))
                    values.emplace_back(adapter->FirstGatewayAddress?0:1,std::wstring(value));
            }else if(family==AF_INET6){
                const auto* ipv6=&reinterpret_cast<sockaddr_in6*>(address->Address.lpSockaddr)->sin6_addr;
                // ULA addresses need no zone identifier (which browser URLs reject).
                if((ipv6->s6_addr[0]&0xfe)==0xfc&&InetNtopW(AF_INET6,const_cast<IN6_ADDR*>(ipv6),value,INET6_ADDRSTRLEN))
                    values.emplace_back(2,L"["+std::wstring(value)+L"]");
            }
        }
    }
    std::sort(values.begin(),values.end());values.erase(std::unique(values.begin(),values.end(),
        [](const auto& a,const auto& b){return a.second==b.second;}),values.end());
    if(!values.empty()){info.hasLanAddress=true;info.primary=values.front().second;info.multipleAddresses=values.size()>1;info.addresses.clear();for(const auto& [rank,address]:values){
        if(!info.addresses.empty())info.addresses+=L"\r\n";info.addresses+=address;if(info.addresses.size()>600)break;}}
    return info;
}
struct Ui{
    HostOperation operation;HostView view;winui::Style style;PcInfo pc;WindowsTray tray;
    HWND window=nullptr;bool built=false,busy=false,closing=false;int page=Overview;
    std::thread worker;std::mutex mutex;std::optional<HostView> completed;
    HostAction active=HostAction::List;std::string displayedHost;std::vector<std::string> shownDevices;
    std::vector<RECT> panels;
    ULONGLONG enrollmentDeadline=0;
    bool startupDirty=false,backgroundStart=false;
    std::wstring profileProperty;
    const UINT taskbarCreated=RegisterWindowMessageW(L"TaskbarCreated");
    HWND node(int id)const{return GetDlgItem(window,id);}
    void label(int id,const std::wstring& value){SetWindowTextW(node(id),value.c_str());}
    void place(int id,int x,int y,int w,int h,bool visible=true){style.place(node(id),x,y,w,h,visible);}
    void card(int x,int y,int w,int h){panels.push_back({style.px(x),style.px(y),style.px(x+w),style.px(y+h)});}
    void build(){
        const auto s=[&](int id,const wchar_t* text,winui::Style::Font font=winui::Style::Body,bool panel=false){
            style.add(window,L"STATIC",text,SS_LEFT|SS_NOPREFIX,id,font,panel);};
        const auto b=[&](int id,const wchar_t* text,bool primary=false){
            HWND button=style.add(window,L"BUTTON",text,WS_TABSTOP|BS_OWNERDRAW,id);
            if(primary)SetPropW(button,L"VibeLightPrimary",reinterpret_cast<HANDLE>(1));};
        b(Overview,L"Overview");b(TvAccess,L"TV access");b(Settings,L"Settings");
        s(Brand,L"VibeLight",winui::Style::Brand);s(BrandNote,L"WebRTC - PC gateway",winui::Style::Small);
        s(SideNote,L"Local network\r\nNo account required",winui::Style::Small);
        for(int id:{Brand,BrandNote,SideNote})SetPropW(node(id),L"VibeLightSidebar",reinterpret_cast<HANDLE>(1));
        s(Title,L"",winui::Style::Heading);s(Subtitle,L"",winui::Style::Small);
        s(PcLabel,L"THIS PC",winui::Style::Small,true);s(PcName,pc.name.c_str(),winui::Style::Body,true);
        s(AddressLabel,L"PC ADDRESS",winui::Style::Small,true);
        style.add(window,L"EDIT",pc.primary.c_str(),ES_READONLY|ES_AUTOHSCROLL,Addresses,winui::Style::Heading);
        s(AddressPort,L"",winui::Style::Small,true);b(OtherAddresses,L"Other IPs");
        b(Copy,L"Copy");
        b(Start,L"Start gateway",true);b(Stop,L"Stop gateway");
        b(Exit,L"Exit");b(FinishSetup,L"Finish setup",true);
        s(SunshineTitle,L"Sunshine",winui::Style::Body,true);s(SunshineHost,L"localhost",winui::Style::Small,true);
        s(SunshineState,L"Not checked",winui::Style::Small,true);
        b(TestSunshine,L"Check Sunshine");b(PairSunshine,L"Pair with Sunshine");b(PairStatus,L"Check pairing");
        s(Pin,L"",winui::Style::Body,true);
        s(TvTitle,L"TV access",winui::Style::Body,true);
        s(TvHint,L"Only TVs you approve can connect.",winui::Style::Small,true);
        s(TvCount,L"",winui::Style::Small,true);
        b(OpenTv,L"Pair a TV (15 min)",true);b(CloseTv,L"Close TV pairing");b(List,L"Refresh TVs");b(Revoke,L"Revoke selected TV");
        b(ManageTvs,L"Manage TVs");
        s(PairState,L"",winui::Style::Small);
        s(Steps,L"1   Open VibeLight on your TV. Select this PC or enter its address.\r\n\r\n"
            L"2   Compare the certificate on both screens and confirm on the TV.\r\n\r\n"
            L"3   The authorization window opens here automatically.",winui::Style::Body);
        s(CertificateLabel,L"PC certificate - SHA-256",winui::Style::Small);
        s(Certificate,L"",winui::Style::Small);
        s(DevicesLabel,L"Authorized TVs",winui::Style::Small);
        style.add(window,L"LISTBOX",L"",WS_TABSTOP|WS_BORDER|LBS_NOTIFY|WS_VSCROLL,Devices);
        s(SettingsTitle,L"Sunshine",winui::Style::Body,true);s(HostLabel,L"Host address",winui::Style::Small,true);
        style.add(window,L"EDIT",L"localhost",WS_TABSTOP|WS_BORDER|ES_AUTOHSCROLL,Host);SendMessageW(node(Host),EM_SETLIMITTEXT,253,0);
        b(SaveHost,L"Save address",true);
        s(StartupTitle,L"Windows startup",winui::Style::Body,true);
        style.add(window,L"BUTTON",L"Start with Windows",WS_TABSTOP|BS_AUTOCHECKBOX,StartWithWindows,winui::Style::Body,true);
        style.add(window,L"BUTTON",L"Start minimized to tray",WS_TABSTOP|BS_AUTOCHECKBOX,StartMinimized,winui::Style::Body,true);
        s(StartupHint,L"Closing the window keeps the gateway in the tray. Use Exit to close it.",winui::Style::Small,true);
        s(FirstUseHint,L"First-time setup always opens in a visible window.",winui::Style::Small,true);
        b(SaveStartup,L"Save startup",true);
        s(SettingsHint,L"Use localhost when Sunshine runs on this PC.",winui::Style::Small,true);
        s(RecoveryTitle,L"Private setup recovery",winui::Style::Body,true);
        s(RecoveryHint,L"Recover an interrupted first-time setup.\r\nExisting identities and TV access are preserved.",winui::Style::Small,true);
        b(RecoverSetup,L"Recover setup");
        s(Status,L"",winui::Style::Small);built=true;render();
    }
    void layout(){
        if(!built)return;RECT bounds{};GetClientRect(window,&bounds);
        const int w=MulDiv(bounds.right,96,static_cast<int>(winui::windowDpi(window)));
        const int h=MulDiv(bounds.bottom,96,static_cast<int>(winui::windowDpi(window)));
        for(HWND child=GetWindow(window,GW_CHILD);child;child=GetWindow(child,GW_HWNDNEXT))ShowWindow(child,SW_HIDE);
        panels.clear();const int x=210,cw=std::max(620,w-x-28),right=x+cw;
        place(Brand,22,30,150,34);place(BrandNote,23,69,150,22);
        place(Overview,14,125,154,40);place(TvAccess,14,175,154,40);place(Settings,14,225,154,40);
        place(SideNote,22,h-66,155,50);place(Title,x,26,cw-180,40);place(Subtitle,x,72,cw,28);
        place(Exit,22,h-116,136,34);
        place(Status,x,h-78,cw,60);
        if(page==Overview){
            place(Start,right-155,29,155,37,!view.running);place(Stop,right-155,29,155,37,view.running);
            card(x,114,cw,102);pcLayout(x,114,cw);
            card(x,234,cw,160);place(SunshineTitle,x+20,249,230,25);place(SunshineHost,x+20,278,260,22);
            place(SunshineState,right-225,252,205,23);place(Pin,x+20,307,cw-40,24);
            place(TestSunshine,x+20,345,158,34);place(PairSunshine,x+190,345,180,34);place(PairStatus,x+382,345,146,34);
            card(x,412,cw,132);place(TvTitle,x+20,429,230,24);place(TvCount,right-190,431,170,22);
            place(TvHint,x+20,459,cw-40,22);place(OpenTv,x+20,495,182,34);place(ManageTvs,x+214,495,145,34);
            place(FinishSetup,x+371,495,174,34,!view.setupComplete);
        }else if(page==TvAccess){
            place(OpenTv,x,108,210,35);place(CloseTv,x+224,108,200,35);place(PairState,x+436,115,cw-436,30);
            place(Steps,x,163,cw,108);card(x,283,cw,102);pcLayout(x,283,cw);
            place(CertificateLabel,x,397,cw,22);place(Certificate,x,424,cw,44);
            place(DevicesLabel,x,478,cw,22);place(Devices,x,505,cw-218,65);
            place(Revoke,right-200,505,200,31);place(List,right-200,544,200,31);
        }else{
            card(x,111,cw,218);place(StartupTitle,x+20,126,cw-40,26);
            place(StartWithWindows,x+20,164,cw-40,29);place(StartMinimized,x+20,202,cw-40,29);
            place(FirstUseHint,x+20,241,cw-40,24);place(StartupHint,x+20,281,cw-228,39);place(SaveStartup,right-190,279,170,34);
            card(x,346,cw,135);place(SettingsTitle,x+20,361,cw-40,26);place(HostLabel,x+20,394,cw-40,18);
            place(Host,x+20,423,cw-224,34);place(SaveHost,right-185,423,165,34);
            card(x,498,cw,79);place(RecoveryTitle,x+20,510,cw-240,23);place(RecoveryHint,x+20,539,cw-240,32);
            place(RecoverSetup,right-210,520,190,34);
        }
        InvalidateRect(window,nullptr,TRUE);
    }
    void pcLayout(int x,int y,int cw){
        place(PcLabel,x+20,y+15,170,18);place(PcName,x+20,y+43,170,44);
        place(AddressLabel,x+210,y+15,cw-310,18);place(Addresses,x+210,y+38,cw-304,36);
        place(Copy,x+cw-76,y+39,56,31);place(AddressPort,x+210,y+80,170,18);
        place(OtherAddresses,x+cw-145,y+76,125,24,pc.multipleAddresses);
    }
    void render(){
        if(!built)return;
        const auto now=GetTickCount64();
        view.pairingRemainingMs=enrollmentDeadline>now?enrollmentDeadline-now:0;
        if(!view.host.empty()&&view.host!=displayedHost){displayedHost=view.host;label(Host,wide(view.host));}
        label(Status,wide(busy?"Working...":view.startupWarning.empty()?view.status:view.startupWarning));label(Pin,wide(view.pin.empty()?"":"Sunshine PIN: "+view.pin));
        if(!startupDirty){
            SendMessageW(node(StartWithWindows),BM_SETCHECK,view.startWithWindows?BST_CHECKED:BST_UNCHECKED,0);
            SendMessageW(node(StartMinimized),BM_SETCHECK,view.startMinimized?BST_CHECKED:BST_UNCHECKED,0);
        }
        label(Certificate,view.fingerprint.empty()?L"Start the gateway to create this PC's private identity.":winui::certificate(view.fingerprint));
        label(AddressPort,L"Gateway port: "+std::to_wstring(view.gatewayPort));
        label(SunshineHost,wide(view.host.empty()?"localhost":view.host));
        label(SunshineState,wide(view.sunshineState.empty()?"Not checked":view.sunshineState));
        label(TvCount,wide(std::to_string(view.devices.size())+(view.devices.size()==1?" TV paired":" TVs paired")));
        if(view.devices!=shownDevices){
            std::string selected;const auto index=SendMessageW(node(Devices),LB_GETCURSEL,0,0);
            if(index!=LB_ERR&&static_cast<std::size_t>(index)<shownDevices.size())selected=shownDevices[index];
            SendMessageW(node(Devices),LB_RESETCONTENT,0,0);shownDevices=view.devices;int restore=0;
            for(std::size_t i=0;i<view.devices.size();++i){
                const auto value=wide("TV "+view.devices[i].substr(0,8));
                SendMessageW(node(Devices),LB_ADDSTRING,0,reinterpret_cast<LPARAM>(value.c_str()));
                if(view.devices[i]==selected)restore=static_cast<int>(i);
            }
            if(!view.devices.empty())SendMessageW(node(Devices),LB_SETCURSEL,restore,0);
        }
        label(Title,page==TvAccess?L"TV access":page==Settings?L"Settings":!view.running?L"Start your gateway":L"Connect your TV");
        label(Subtitle,page==TvAccess?L"Approve access once. Your TV remembers this PC.":
            page==Settings?L"Sunshine connection and private setup.":L"Connect Sunshine, then approve your TV.");
        label(PairState,view.pairingRemainingMs?L"Pairing is open":L"Pairing is closed");
        for(int id:{Overview,TvAccess,Settings}){
            if(id==page)SetPropW(node(id),L"VibeLightSelected",reinterpret_cast<HANDLE>(1));
            else RemovePropW(node(id),L"VibeLightSelected");
        }
        for(int id:{Start,Stop,OpenTv,CloseTv,List,Revoke,SaveHost,PairSunshine,TestSunshine,PairStatus,Host,Devices,RecoverSetup}){
            bool enabled=!busy&&((id==Start||id==RecoverSetup)?!view.running:view.running);
            if(id==Revoke&&view.devices.empty())enabled=false;
            if(id==CloseTv&&!view.pairingRemainingMs)enabled=false;EnableWindow(node(id),enabled);
        }
        KillTimer(window,PairingExpired);
        for(int id:{StartWithWindows,StartMinimized,SaveStartup})EnableWindow(node(id),!busy&&view.startupEditable);
        EnableWindow(node(FinishSetup),!busy&&view.startupEditable&&view.running);
        tray.update(view.running);
        if(tray.available())SetPropW(window,L"VibeLightTrayAvailable",reinterpret_cast<HANDLE>(1));else RemovePropW(window,L"VibeLightTrayAvailable");
        if(view.setupComplete)SetPropW(window,L"VibeLightSetupComplete",reinterpret_cast<HANDLE>(1));else RemovePropW(window,L"VibeLightSetupComplete");
        EnableWindow(node(Copy),pc.hasLanAddress);
        if(view.pairingRemainingMs)SetTimer(window,PairingExpired,static_cast<UINT>(std::min<std::uint64_t>(view.pairingRemainingMs,900000)),nullptr);
        layout();
    }
    void select(int next){page=next;render();}
    void copy(){
        if(!OpenClipboard(window)){label(Status,L"Clipboard unavailable. Select and copy the address instead.");return;}
        const auto target=pc.primary+(view.gatewayPort==8000?L"":L":"+std::to_wstring(view.gatewayPort));
        const auto bytes=(target.size()+1)*sizeof(wchar_t);
        HGLOBAL memory=GlobalAlloc(GMEM_MOVEABLE,bytes);
        if(memory){void* data=GlobalLock(memory);if(data){memcpy(data,target.c_str(),bytes);GlobalUnlock(memory);
            if(EmptyClipboard()&&SetClipboardData(CF_UNICODETEXT,memory))memory=nullptr;}
            if(memory)GlobalFree(memory);}
        CloseClipboard();
    }
    void run(HostAction action,std::string argument={}){
        if(!busy&&(action==HostAction::Start||action==HostAction::List)){
            pc=localPcInfo();label(PcName,pc.name);label(Addresses,pc.primary);
        }
        if(busy)return;busy=true;active=action;render();const auto previous=view;const auto previousDeadline=enrollmentDeadline;
        worker=std::thread([this,action,argument=std::move(argument),previous,previousDeadline]{
            HostView result;
            try{result=operation(action,argument);}
            catch(...){result=previous;result.pin.clear();const auto now=GetTickCount64();result.pairingRemainingMs=previousDeadline>now?previousDeadline-now:0;
                result.status=action==HostAction::SaveStartup||action==HostAction::FinishSetup?
                    "Windows options were not saved. Check permissions and use a shorter application path.":
                    action==HostAction::StartSaved?"Saved setup could not start. Check the private setup, then press Start gateway.":
                    "Operation failed. Private files were preserved. Check the gateway setup.";}
            {const std::lock_guard lock(mutex);completed=std::move(result);}PostMessageW(window,Completed,0,0);
        });
    }
    void finish(){
        if(worker.joinable())worker.join();
        {const std::lock_guard lock(mutex);if(completed){view=std::move(*completed);completed.reset();}}
        enrollmentDeadline=view.pairingRemainingMs?GetTickCount64()+view.pairingRemainingMs:0;
        busy=false;
        if(active==HostAction::SaveStartup&&view.startWithWindows==(SendMessageW(node(StartWithWindows),BM_GETCHECK,0,0)==BST_CHECKED)&&
            view.startMinimized==(SendMessageW(node(StartMinimized),BM_GETCHECK,0,0)==BST_CHECKED))startupDirty=false;
        if(closing){if(view.running&&active==HostAction::Stop){closing=false;render();}
            else if(view.running)run(HostAction::Stop);else DestroyWindow(window);}
        else{
            render();
            if(active==HostAction::StartSaved){
                if(backgroundStart&&view.running&&view.startupWarning.empty()&&tray.available())ShowWindow(window,SW_HIDE);
                else restore();backgroundStart=false;
            }else if(active==HostAction::FinishSetup&&view.setupComplete&&view.startMinimized&&tray.available())ShowWindow(window,SW_HIDE);
        }
    }
    void restore(){backgroundStart=false;ShowWindow(window,SW_RESTORE);SetForegroundWindow(window);SetFocus(node(page));}
    void hide(){if(tray.available())ShowWindow(window,SW_HIDE);else ShowWindow(window,SW_MINIMIZE);}
    void requestExit(){
        if(closing)return;restore();
        if(view.running&&MessageBoxW(window,L"Disconnect active streams and exit VibeLight? Games stay open on the PC.",
            L"Exit VibeLight",MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2|MB_TOPMOST)!=IDYES)return;
        closing=true;if(!busy){if(view.running)run(HostAction::Stop);else DestroyWindow(window);}
    }
};
LRESULT CALLBACK procedure(HWND window,UINT message,WPARAM wParam,LPARAM lParam){
    auto* ui=reinterpret_cast<Ui*>(GetWindowLongPtrW(window,GWLP_USERDATA));
    if(message==WM_NCCREATE){ui=static_cast<Ui*>(reinterpret_cast<CREATESTRUCTW*>(lParam)->lpCreateParams);
        ui->window=window;SetWindowLongPtrW(window,GWLP_USERDATA,reinterpret_cast<LONG_PTR>(ui));}
    if(!ui)return DefWindowProcW(window,message,wParam,lParam);
    if(message==ShowWindowRequest){ui->restore();return 0;}
    if(message==ui->taskbarCreated&&ui->built){
        ui->tray.shellRestarted();ui->render();if(!ui->tray.available()&&!IsWindowVisible(window))ui->restore();return 0;
    }
    if(message==WindowsTray::Callback){
        const auto event=LOWORD(lParam);
        if(event==WM_LBUTTONDBLCLK||event==NIN_SELECT||event==NIN_KEYSELECT)ui->restore();
        else if(event==WM_CONTEXTMENU||event==WM_RBUTTONUP)ui->tray.menu(ui->view.running,ui->busy);
        return 0;
    }
    LRESULT result;if(ui->style.message(message,wParam,lParam,result))return result;
    if(message==WM_ERASEBKGND)return 1;
    if(message==WM_PAINT){
        PAINTSTRUCT paint{};HDC dc=BeginPaint(window,&paint);RECT bounds{};GetClientRect(window,&bounds);
        FillRect(dc,&bounds,ui->style.background());bounds.right=ui->style.px(180);FillRect(dc,&bounds,ui->style.sidebar());
        for(const auto& panel:ui->panels)ui->style.panel(dc,panel);EndPaint(window,&paint);return 0;
    }
    if(message==WM_SIZE){
        if(wParam==SIZE_MINIMIZED&&ui->built&&ui->tray.available())ShowWindow(window,SW_HIDE);
        else ui->layout();return 0;
    }
    if(message==WM_GETMINMAXINFO){auto* sizes=reinterpret_cast<MINMAXINFO*>(lParam);
        sizes->ptMinTrackSize={ui->style.px(900),ui->style.px(710)};return 0;}
    if(message==WM_DPICHANGED){
        ui->style.setDpi(HIWORD(wParam));ui->style.fonts(window);const auto* rect=reinterpret_cast<RECT*>(lParam);
        SetWindowPos(window,nullptr,rect->left,rect->top,rect->right-rect->left,rect->bottom-rect->top,SWP_NOACTIVATE|SWP_NOZORDER);
        ui->layout();return 0;
    }
    if(message==WM_TIMER&&wParam==PairingExpired){
        KillTimer(window,PairingExpired);ui->view.pairingRemainingMs=0;ui->render();return 0;
    }
    if(message==Completed){ui->finish();return 0;}
    if(message==WM_CLOSE){
        if(ui->tray.available())ui->hide();else ui->requestExit();return 0;
    }
    if(message==WM_QUERYENDSESSION)return TRUE;
    if(message==WM_ENDSESSION&&wParam){ui->closing=true;if(!ui->busy){if(ui->view.running)ui->run(HostAction::Stop);else DestroyWindow(window);}return 0;}
    if(message==WM_DESTROY){ui->tray.remove();RemovePropW(window,ui->profileProperty.c_str());KillTimer(window,PairingExpired);PostQuitMessage(0);return 0;}
    if(message==WM_COMMAND&&!ui->closing){
        const auto id=LOWORD(wParam);
        if(id==Exit){ui->requestExit();return 0;}
        if(id==Restore){ui->restore();return 0;}
        if(id==StartWithWindows||id==StartMinimized){ui->startupDirty=true;return 0;}
        if(id==SaveStartup&&!ui->busy){
            ui->run(HostAction::SaveStartup,nlohmann::json{{"startWithWindows",SendMessageW(ui->node(StartWithWindows),BM_GETCHECK,0,0)==BST_CHECKED},
                {"startMinimized",SendMessageW(ui->node(StartMinimized),BM_GETCHECK,0,0)==BST_CHECKED}}.dump());return 0;}
        if(id==FinishSetup&&!ui->busy){ui->run(HostAction::FinishSetup);return 0;}
        if(id==Overview||id==TvAccess||id==Settings||id==ManageTvs){ui->restore();ui->select(id==ManageTvs?TvAccess:id);return 0;}
        if(id==Copy){ui->copy();return 0;}
        if(ui->busy)return 0;
        if(id==Stop)ui->restore();
        if(id==Stop&&MessageBoxW(window,L"Disconnect active streams? Games stay open on the PC.",L"Stop gateway",
            MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2)!=IDYES)return 0;
        if(id==RecoverSetup&&MessageBoxW(window,L"Recover an interrupted first-time setup? Incomplete files are preserved. Existing identities and pairings are never reset.",
            L"Recover setup",MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2)!=IDYES)return 0;
        if(id==Revoke){
            const auto index=SendMessageW(ui->node(Devices),LB_GETCURSEL,0,0);
            if(index==LB_ERR||static_cast<std::size_t>(index)>=ui->view.devices.size())return 0;
            if(MessageBoxW(window,L"Remove this TV's access and disconnect its active stream? Other TVs keep their access.",
                L"Revoke TV",MB_YESNO|MB_ICONWARNING|MB_DEFBUTTON2)==IDYES)ui->run(HostAction::Revoke,ui->view.devices[index]);
            return 0;
        }
        switch(id){
        case Start:ui->run(HostAction::Start);break;case Stop:ui->run(HostAction::Stop);break;
        case OtherAddresses:MessageBoxW(window,(L"Enter a local IPv4, ULA IPv6 or LAN hostname. Use [IPv6]:port for a custom port.\r\nGateway port: "+std::to_wstring(ui->view.gatewayPort)+L"\r\n\r\n"+ui->pc.addresses).c_str(),L"VibeLight - LAN addresses",MB_OK|MB_ICONINFORMATION);break;
        case OpenTv:ui->restore();ui->page=TvAccess;ui->run(HostAction::OpenTv);break;case CloseTv:ui->run(HostAction::CloseTv);break;
        case List:ui->run(HostAction::List);break;case SaveHost:ui->run(HostAction::SaveHost,winui::text(ui->node(Host)));break;
        case PairSunshine:ui->run(HostAction::PairSunshine);break;case TestSunshine:ui->run(HostAction::TestSunshine);break;
        case PairStatus:ui->run(HostAction::PairStatus);break;case RecoverSetup:ui->run(HostAction::RecoverSetup);break;
        default:break;}return 0;
    }
    return DefWindowProcW(window,message,wParam,lParam);
}
}
int runWindowsGatewayUi(HostOperation operation,const HostUiOptions& options){
    winui::enableDpiAwareness();Ui ui;ui.operation=std::move(operation);ui.pc=localPcInfo();ui.view=options.initial;
    ui.profileProperty=L"VibeLightProfile."+options.profileName;
    const auto instance=GetModuleHandleW(nullptr);WNDCLASSW wc{};wc.lpfnWndProc=procedure;wc.hInstance=instance;
    wc.lpszClassName=L"VibeLightGatewayManager";wc.hCursor=LoadCursorW(nullptr,MAKEINTRESOURCEW(32512));
    wc.hIcon=LoadIconW(instance,MAKEINTRESOURCEW(VIBELIGHT_ICON_ID));
    if(!RegisterClassW(&wc)&&GetLastError()!=ERROR_CLASS_ALREADY_EXISTS)return 1;
    const auto window=CreateWindowExW(WS_EX_CONTROLPARENT,wc.lpszClassName,L"VibeLight WebRTC - Gateway",
        WS_OVERLAPPEDWINDOW|WS_CLIPCHILDREN,CW_USEDEFAULT,CW_USEDEFAULT,1000,740,nullptr,nullptr,instance,&ui);
    if(!window)return 1;
    const winui::WindowScope cleanup{window};
    SetPropW(window,ui.profileProperty.c_str(),reinterpret_cast<HANDLE>(1));
    if(GetConsoleWindow())SetPropW(window,L"VibeLightHasConsole",reinterpret_cast<HANDLE>(1));
    winui::darkTitleBar(window);
    ui.style.setDpi(winui::windowDpi(window));
    RECT work{};SystemParametersInfoW(SPI_GETWORKAREA,0,&work,0);
    const int width=work.right>work.left?std::min(ui.style.px(1000),static_cast<int>(work.right-work.left)):ui.style.px(1000);
    const int height=work.bottom>work.top?std::min(ui.style.px(740),static_cast<int>(work.bottom-work.top)):ui.style.px(740);
    SetWindowPos(window,nullptr,0,0,width,height,SWP_NOMOVE|SWP_NOACTIVATE|SWP_NOZORDER);
    ui.tray.add(window);ui.build();
    if(options.startSaved){
        // A manual launch opens the window even when an older profile saved tray ON.
        ui.backgroundStart=options.startupLaunch&&ui.view.startMinimized&&ui.tray.available()&&ui.view.startupWarning.empty();
        if(!ui.backgroundStart)ui.restore();ui.run(HostAction::StartSaved);
    }else{ui.restore();SetFocus(ui.node(Start));}
    MSG message{};int read;
    while((read=GetMessageW(&message,nullptr,0,0))>0)
        if(!IsDialogMessageW(window,&message)){TranslateMessage(&message);DispatchMessageW(&message);}
    if(ui.worker.joinable())ui.worker.join();if(IsWindow(window))DestroyWindow(window);return read<0?1:0;
}
}
