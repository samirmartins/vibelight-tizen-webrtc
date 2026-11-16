#include "gateway/WindowsTvApproval.h"
#include "gateway/WindowsUiStyle.h"
#include "WindowsResources.h"
#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#include <windows.h>
#include <openssl/pem.h>
#include <openssl/x509.h>
#include <memory>
#include <stdexcept>

namespace gateway {
namespace {
struct Prompt {
    std::function<bool()> valid;
    std::atomic<bool>* stop;
    bool approved = false;
    winui::Style style;
    HWND window=nullptr;
    void layout(){
        if(!window)return;RECT rect{};GetClientRect(window,&rect);
        const int width=MulDiv(rect.right,96,static_cast<int>(winui::windowDpi(window)));
        const int height=MulDiv(rect.bottom,96,static_cast<int>(winui::windowDpi(window)));
        const auto place=[&](int id,int x,int y,int w,int h){style.place(GetDlgItem(window,id),x,y,w,h);};
        place(1000,24,22,width-48,38);place(1001,46,145,width-92,46);
        place(1002,46,257,width-92,58);place(1003,24,65,width-48,30);
        place(1004,46,120,width-92,22);place(1005,46,200,width-92,32);
        place(1006,46,234,width-92,22);place(1007,46,329,width-92,44);
        place(IDCANCEL,width-322,height-58,120,36);place(IDOK,width-190,height-58,166,36);
        InvalidateRect(window,nullptr,TRUE);
    }
};
LRESULT CALLBACK promptProcedure(HWND window, UINT message, WPARAM wParam, LPARAM lParam) {
    auto* prompt = reinterpret_cast<Prompt*>(GetWindowLongPtrW(window, GWLP_USERDATA));
    if (message == WM_NCCREATE) {
        prompt = static_cast<Prompt*>(reinterpret_cast<CREATESTRUCTW*>(lParam)->lpCreateParams);
        prompt->window=window;
        SetWindowLongPtrW(window, GWLP_USERDATA, reinterpret_cast<LONG_PTR>(prompt));
    }
    if(prompt){LRESULT result;if(prompt->style.message(message,wParam,lParam,result))return result;}
    if(message==WM_ERASEBKGND)return 1;
    if(message==WM_PAINT&&prompt){
        PAINTSTRUCT paint{};HDC dc=BeginPaint(window,&paint);RECT rect{};GetClientRect(window,&rect);
        FillRect(dc,&rect,prompt->style.background());
        const RECT panel={prompt->style.px(24),prompt->style.px(104),rect.right-prompt->style.px(24),prompt->style.px(392)};
        prompt->style.panel(dc,panel);EndPaint(window,&paint);return 0;
    }
    if(message==WM_SIZE&&prompt){prompt->layout();return 0;}
    if(message==WM_DPICHANGED&&prompt){
        prompt->style.setDpi(HIWORD(wParam));prompt->style.fonts(window);
        const auto* rect=reinterpret_cast<RECT*>(lParam);
        SetWindowPos(window,nullptr,rect->left,rect->top,rect->right-rect->left,rect->bottom-rect->top,SWP_NOACTIVATE|SWP_NOZORDER);
        prompt->layout();return 0;
    }
    if (message == WM_TIMER && prompt && (prompt->stop->load() || !prompt->valid())) {
        DestroyWindow(window); return 0;
    }
    if (message == WM_COMMAND && prompt && (LOWORD(wParam) == IDOK || LOWORD(wParam) == IDCANCEL)) {
        prompt->approved = LOWORD(wParam) == IDOK && !prompt->stop->load() && prompt->valid();
        DestroyWindow(window); return 0;
    }
    if (message == WM_DESTROY) { KillTimer(window,1);PostQuitMessage(0); return 0; }
    return DefWindowProcW(window, message, wParam, lParam);
}
bool ask(std::string_view fingerprint, std::string_view code, Prompt& prompt, const std::function<void()>& ready) {
    const auto instance = GetModuleHandleW(nullptr);
    constexpr auto className = L"VibeLightTvApproval";
    WNDCLASSW wc{};
    wc.lpfnWndProc = promptProcedure; wc.hInstance = instance; wc.lpszClassName = className;
    wc.hIcon=LoadIconW(instance,MAKEINTRESOURCEW(VIBELIGHT_ICON_ID));
    wc.hCursor = LoadCursorW(nullptr, MAKEINTRESOURCEW(32512));
    if (!RegisterClassW(&wc) && GetLastError() != ERROR_CLASS_ALREADY_EXISTS) return false;
    const auto window = CreateWindowExW(WS_EX_DLGMODALFRAME|WS_EX_TOPMOST|WS_EX_APPWINDOW|WS_EX_CONTROLPARENT, className,
        L"VibeLight WebRTC - Authorize TV", WS_OVERLAPPED | WS_CAPTION | WS_SYSMENU,
        CW_USEDEFAULT, CW_USEDEFAULT, 700, 520, nullptr, nullptr, instance, &prompt);
    if (!window) return false;
    const winui::WindowScope cleanup{window};
    winui::darkTitleBar(window);
    prompt.style.setDpi(winui::windowDpi(window));
    SetWindowPos(window,nullptr,0,0,prompt.style.px(700),prompt.style.px(520),SWP_NOMOVE|SWP_NOACTIVATE|SWP_NOZORDER);
    const auto label=[&](int id,const wchar_t* text,winui::Style::Font font,bool panel=false){
        prompt.style.add(window,L"STATIC",text,SS_LEFT|SS_NOPREFIX,id,font,panel);};
    label(1000,L"Authorize this TV?",winui::Style::Heading);
    label(1003,L"Check the request before granting access.",winui::Style::Body);
    label(1004,L"REQUEST CODE",winui::Style::Small,true);
    label(1001,winui::wide(code).c_str(),winui::Style::Code,true);
    label(1005,L"The same code must be visible on your TV.",winui::Style::Body,true);
    label(1006,L"PC certificate - SHA-256",winui::Style::Small,true);
    label(1002,winui::certificate(fingerprint).c_str(),winui::Style::Small,true);
    label(1007,L"Approve only a TV you are pairing right now.",winui::Style::Body,true);
    const auto cancel=prompt.style.add(window,L"BUTTON",L"Decline",WS_TABSTOP|BS_OWNERDRAW,IDCANCEL);
    const auto allow=prompt.style.add(window,L"BUTTON",L"Authorize TV",WS_TABSTOP|BS_OWNERDRAW,IDOK);
    SetPropW(allow,L"VibeLightPrimary",reinterpret_cast<HANDLE>(1));prompt.layout();
    if (!SetTimer(window, 1, 250, nullptr)) { DestroyWindow(window); return false; }
    try {
        if (prompt.stop->load() || !prompt.valid()) { DestroyWindow(window); return false; }
        ready(); // Announce the request before the local window can accept a click.
    } catch (...) { DestroyWindow(window); return false; }
    winui::showApproval(window,cancel);
    MSG message{};
    while (GetMessageW(&message, nullptr, 0, 0) > 0) {
        if(message.message==WM_KEYDOWN&&message.wParam==VK_RETURN){
            SendMessageW(window,WM_COMMAND,GetFocus()==allow?IDOK:IDCANCEL,0);continue;
        }
        if (!IsDialogMessageW(window, &message)) { TranslateMessage(&message); DispatchMessageW(&message); }
    }
    if (IsWindow(window)) DestroyWindow(window);
    return prompt.approved;
}
}
WindowsTvApproval::WindowsTvApproval(const std::filesystem::path& certificate) {
    if (std::filesystem::file_size(certificate) > 65536) throw std::runtime_error("Invalid enrollment certificate");
    const std::unique_ptr<BIO, decltype(&BIO_free)> input(BIO_new_file(certificate.string().c_str(), "rb"), BIO_free);
    const std::unique_ptr<X509, decltype(&X509_free)> cert(input ? PEM_read_bio_X509(input.get(), nullptr, nullptr, nullptr) : nullptr, X509_free);
    unsigned char digest[EVP_MAX_MD_SIZE]{}; unsigned size = 0;
    if (!cert || !X509_digest(cert.get(), EVP_sha256(), digest, &size) || size != 32)
        throw std::runtime_error("Unable to identify the enrollment certificate");
    constexpr char hex[] = "0123456789abcdef";
    for (unsigned i = 0; i < size; ++i) { fingerprint_ += hex[digest[i] >> 4]; fingerprint_ += hex[digest[i] & 15]; }
}
WindowsTvApproval::~WindowsTvApproval() {
    shutdown();
}
void WindowsTvApproval::shutdown() {
    const std::lock_guard lock(mutex_);
    stop_.store(true);
    if (thread_.joinable()) thread_.join();
}
bool WindowsTvApproval::show(std::string code, std::function<bool()> valid,
                             std::function<void()> ready, std::function<void(bool)> result) {
    const std::lock_guard lock(mutex_);
    if (!finished_.load() || stop_.load()) return false;
    if (thread_.joinable()) thread_.join();
    finished_.store(false);
    thread_ = std::thread([this, code = std::move(code), valid = std::move(valid),
                           ready = std::move(ready), result = std::move(result)] {
        try {
            Prompt prompt{valid, &stop_};
            const bool approved = ask(fingerprint_, code, prompt, ready);
            result(approved && !stop_.load() && valid());
        } catch (...) { try { result(false); } catch (...) {} }
        finished_.store(true);
    });
    return true;
}
}
