#include "gateway/WindowsTray.h"
#include "gateway/WindowsGatewayUi.h"
#include "WindowsResources.h"
#include <cwchar>

namespace gateway {
bool WindowsTray::add(HWND window){
    if(present_)return true;
    data_={};data_.cbSize=sizeof(data_);data_.hWnd=window;data_.uID=1;
    data_.uFlags=NIF_MESSAGE|NIF_ICON|NIF_TIP;data_.uCallbackMessage=Callback;
    data_.hIcon=LoadIconW(GetModuleHandleW(nullptr),MAKEINTRESOURCEW(VIBELIGHT_ICON_ID));
    if(!data_.hIcon)return false;
    std::wcsncpy(data_.szTip,running_?L"VibeLight WebRTC - running":L"VibeLight WebRTC - stopped",127);
    present_=Shell_NotifyIconW(NIM_ADD,&data_)!=FALSE;
    if(present_){data_.uVersion=NOTIFYICON_VERSION_4;Shell_NotifyIconW(NIM_SETVERSION,&data_);}
    return present_;
}
void WindowsTray::update(bool running){
    if(running_==running)return;running_=running;
    if(present_){data_.uFlags=NIF_TIP;
        std::wcsncpy(data_.szTip,running?L"VibeLight WebRTC - running":L"VibeLight WebRTC - stopped",127);
        if(!Shell_NotifyIconW(NIM_MODIFY,&data_))present_=false;}
}
void WindowsTray::remove(){if(present_){Shell_NotifyIconW(NIM_DELETE,&data_);present_=false;}}
void WindowsTray::menu(bool running,bool busy){
    if(!present_)return;
    HMENU menu=CreatePopupMenu();if(!menu)return;
    AppendMenuW(menu,MF_STRING,hostui::Restore,L"Open VibeLight");
    AppendMenuW(menu,MF_STRING|(busy?MF_GRAYED:0),running?hostui::Stop:hostui::Start,running?L"Stop gateway":L"Start gateway");
    AppendMenuW(menu,MF_STRING|(!running||busy?MF_GRAYED:0),hostui::OpenTv,L"Pair a TV");
    AppendMenuW(menu,MF_STRING,hostui::Settings,L"Settings");AppendMenuW(menu,MF_SEPARATOR,0,nullptr);
    AppendMenuW(menu,MF_STRING,hostui::Exit,L"Exit");
    POINT position{};GetCursorPos(&position);SetForegroundWindow(data_.hWnd);
    const auto command=TrackPopupMenu(menu,TPM_RETURNCMD|TPM_RIGHTBUTTON,position.x,position.y,0,data_.hWnd,nullptr);
    DestroyMenu(menu);PostMessageW(data_.hWnd,WM_NULL,0,0);
    if(command)PostMessageW(data_.hWnd,WM_COMMAND,command,0);
    else Shell_NotifyIconW(NIM_SETFOCUS,&data_);
}
}
