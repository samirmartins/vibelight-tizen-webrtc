#include "gateway/WindowsUiStyle.h"
#include <algorithm>
#include <stdexcept>

namespace gateway::winui {
namespace {
constexpr COLORREF Background=RGB(16,27,42),Sidebar=RGB(12,22,34),Panel=RGB(23,39,57),
    Field=RGB(14,28,44),Text=RGB(231,237,245),Muted=RGB(178,193,210),Border=RGB(52,75,97),
    Accent=RGB(43,198,213),Button=RGB(33,55,76),Active=RGB(18,57,75),Primary=RGB(8,125,144);
constexpr auto FontProperty=L"VibeLightFont",PanelProperty=L"VibeLightPanel";
}
std::wstring wide(std::string_view value){
    if(value.empty())return {};
    const int count=MultiByteToWideChar(CP_UTF8,MB_ERR_INVALID_CHARS,value.data(),static_cast<int>(value.size()),nullptr,0);
    if(!count)return L"Invalid text";
    std::wstring result(count,0);
    MultiByteToWideChar(CP_UTF8,MB_ERR_INVALID_CHARS,value.data(),static_cast<int>(value.size()),result.data(),count);
    return result;
}
std::string text(HWND window){
    const int count=GetWindowTextLengthW(window);std::wstring value(count+1,0);
    GetWindowTextW(window,value.data(),count+1);value.resize(count);
    return utf8(value);
}
std::string utf8(std::wstring_view value){
    if(value.empty())return {};
    const int count=static_cast<int>(value.size());
    const int bytes=WideCharToMultiByte(CP_UTF8,WC_ERR_INVALID_CHARS,value.data(),count,nullptr,0,nullptr,nullptr);
    if(!bytes)throw std::invalid_argument("Invalid Windows text");
    std::string result(bytes,0);WideCharToMultiByte(CP_UTF8,WC_ERR_INVALID_CHARS,value.data(),count,result.data(),bytes,nullptr,nullptr);
    return result;
}
std::wstring certificate(std::string_view fingerprint){
    std::wstring result;
    for(std::size_t i=0;i<fingerprint.size();++i){
        if(i&&i%8==0)result+=i==32?L"\r\n":L" ";result+=static_cast<wchar_t>(fingerprint[i]);
    }
    return result;
}
void enableDpiAwareness(){
    using SetAwareness=BOOL(WINAPI*)(HANDLE);
    const auto set=reinterpret_cast<SetAwareness>(GetProcAddress(GetModuleHandleW(L"user32.dll"),"SetProcessDpiAwarenessContext"));
    if(set)set(reinterpret_cast<HANDLE>(static_cast<INT_PTR>(-4)));else SetProcessDPIAware();
}
unsigned windowDpi(HWND window){
    using GetDpi=UINT(WINAPI*)(HWND);
    const auto get=reinterpret_cast<GetDpi>(GetProcAddress(GetModuleHandleW(L"user32.dll"),"GetDpiForWindow"));
    if(get){const auto dpi=get(window);if(dpi)return dpi;}
    HDC dc=GetDC(window);const auto dpi=dc?GetDeviceCaps(dc,LOGPIXELSX):96;if(dc)ReleaseDC(window,dc);
    return dpi>0?static_cast<unsigned>(dpi):96;
}
void darkTitleBar(HWND window){
    // Load optional Windows chrome support only from the system directory.
    const HMODULE library=LoadLibraryExW(L"dwmapi.dll",nullptr,LOAD_LIBRARY_SEARCH_SYSTEM32);
    if(!library)return;
    using SetAttribute=HRESULT(WINAPI*)(HWND,DWORD,LPCVOID,DWORD);
    const auto set=reinterpret_cast<SetAttribute>(GetProcAddress(library,"DwmSetWindowAttribute"));
    BOOL dark=TRUE;if(set&&FAILED(set(window,20,&dark,sizeof(dark))))set(window,19,&dark,sizeof(dark));
    FreeLibrary(library);
}
void showApproval(HWND window,HWND decline){
    // A separate top-level window remains visible even when the manager is minimized.
    ShowWindow(window,SW_RESTORE);
    SetWindowPos(window,HWND_TOPMOST,0,0,0,0,SWP_NOMOVE|SWP_NOSIZE|SWP_SHOWWINDOW);
    if(!SetForegroundWindow(window)){
        FLASHWINFO flash{sizeof(flash),window,FLASHW_TRAY,3,0};FlashWindowEx(&flash);
    }
    SetFocus(decline);
}
Style::Style():background_(CreateSolidBrush(Background)),sidebar_(CreateSolidBrush(Sidebar)),
    panel_(CreateSolidBrush(Panel)),field_(CreateSolidBrush(Field)),button_(CreateSolidBrush(Button)),
    active_(CreateSolidBrush(Active)),primary_(CreateSolidBrush(Primary)),
    border_(CreatePen(PS_SOLID,1,Border)),accent_(CreatePen(PS_SOLID,1,Accent)){setDpi(96);}
Style::~Style(){
    for(auto font:fonts_)if(font)DeleteObject(font);
    for(auto brush:{background_,sidebar_,panel_,field_,button_,active_,primary_})DeleteObject(brush);
    DeleteObject(border_);DeleteObject(accent_);
}
void Style::setDpi(unsigned dpi){
    if(dpi==dpi_&&fonts_[Body])return;
    dpi_=dpi?dpi:96;
    const int heights[]={15,12,25,24,30};
    for(int i=0;i<FontCount;++i){if(fonts_[i])DeleteObject(fonts_[i]);
        fonts_[i]=CreateFontW(-px(heights[i]),0,0,0,i==Heading||i==Brand?FW_MEDIUM:FW_NORMAL,
            FALSE,FALSE,FALSE,DEFAULT_CHARSET,OUT_DEFAULT_PRECIS,CLIP_DEFAULT_PRECIS,CLEARTYPE_QUALITY,
            DEFAULT_PITCH,i==Code?L"Consolas":L"Segoe UI");}
}
int Style::px(int value)const{return MulDiv(value,static_cast<int>(dpi_),96);}
HWND Style::add(HWND parent,const wchar_t* type,const wchar_t* label,DWORD flags,int id,Font font,bool panel){
    HWND control=CreateWindowW(type,label,WS_CHILD|WS_VISIBLE|flags,0,0,1,1,parent,
        reinterpret_cast<HMENU>(static_cast<INT_PTR>(id)),GetModuleHandleW(nullptr),nullptr);
    if(!control)throw std::runtime_error("Unable to create a native gateway control");
    SetPropW(control,FontProperty,reinterpret_cast<HANDLE>(static_cast<INT_PTR>(font)));
    if(panel)SetPropW(control,PanelProperty,reinterpret_cast<HANDLE>(1));
    SendMessageW(control,WM_SETFONT,reinterpret_cast<WPARAM>(fonts_[font]),FALSE);return control;
}
void Style::place(HWND control,int x,int y,int width,int height,bool visible){
    if(!control)return;ShowWindow(control,visible?SW_SHOWNA:SW_HIDE);
    if(visible)SetWindowPos(control,nullptr,px(x),px(y),px(std::max(1,width)),px(std::max(1,height)),SWP_NOACTIVATE|SWP_NOZORDER);
}
void Style::fonts(HWND parent){
    for(HWND node=GetWindow(parent,GW_CHILD);node;node=GetWindow(node,GW_HWNDNEXT)){
        const auto font=static_cast<int>(reinterpret_cast<INT_PTR>(GetPropW(node,FontProperty)));
        SendMessageW(node,WM_SETFONT,reinterpret_cast<WPARAM>(fonts_[font>=0&&font<FontCount?font:Body]),TRUE);
    }
}
void Style::panel(HDC dc,const RECT& bounds){
    const auto oldBrush=SelectObject(dc,panel_),oldPen=SelectObject(dc,border_);
    RoundRect(dc,bounds.left,bounds.top,bounds.right,bounds.bottom,px(6),px(6));SelectObject(dc,oldBrush);SelectObject(dc,oldPen);
}
bool Style::message(UINT message,WPARAM wParam,LPARAM lParam,LRESULT& result){
    if(message==WM_CTLCOLORSTATIC||message==WM_CTLCOLOREDIT||message==WM_CTLCOLORLISTBOX||message==WM_CTLCOLORBTN){
        const auto dc=reinterpret_cast<HDC>(wParam);const auto node=reinterpret_cast<HWND>(lParam);
        const bool field=message==WM_CTLCOLOREDIT||message==WM_CTLCOLORLISTBOX;
        const bool side=GetPropW(node,L"VibeLightSidebar")!=nullptr;
        SetTextColor(dc,IsWindowEnabled(node)?Text:Muted);SetBkMode(dc,OPAQUE);
        SetBkColor(dc,field?Field:side?Sidebar:GetPropW(node,PanelProperty)?Panel:Background);
        result=reinterpret_cast<LRESULT>(field?field_:side?sidebar_:GetPropW(node,PanelProperty)?panel_:background_);return true;
    }
    if(message!=WM_DRAWITEM)return false;
    const auto* item=reinterpret_cast<DRAWITEMSTRUCT*>(lParam);
    if(!item||item->CtlType!=ODT_BUTTON)return false;
    const bool selected=GetPropW(item->hwndItem,L"VibeLightSelected"),primary=GetPropW(item->hwndItem,L"VibeLightPrimary");
    const bool pressed=(item->itemState&ODS_SELECTED)!=0,enabled=(item->itemState&ODS_DISABLED)==0;
    const auto brush=selected||pressed?active_:primary?primary_:button_;
    FillRect(item->hDC,&item->rcItem,brush);
    auto oldPen=SelectObject(item->hDC,selected||primary?accent_:border_);
    auto oldBrush=SelectObject(item->hDC,GetStockObject(NULL_BRUSH));
    RoundRect(item->hDC,item->rcItem.left,item->rcItem.top,item->rcItem.right,item->rcItem.bottom,px(5),px(5));
    SelectObject(item->hDC,oldPen);SelectObject(item->hDC,oldBrush);
    wchar_t label[256]{};GetWindowTextW(item->hwndItem,label,256);
    SetBkMode(item->hDC,TRANSPARENT);SetTextColor(item->hDC,enabled?Text:Muted);
    const auto oldFont=SelectObject(item->hDC,fonts_[Body]);RECT bounds=item->rcItem;
    DrawTextW(item->hDC,label,-1,&bounds,DT_CENTER|DT_VCENTER|DT_SINGLELINE|DT_NOPREFIX);
    if(item->itemState&ODS_FOCUS){InflateRect(&bounds,-px(3),-px(3));DrawFocusRect(item->hDC,&bounds);}
    SelectObject(item->hDC,oldFont);result=TRUE;return true;
}
}
