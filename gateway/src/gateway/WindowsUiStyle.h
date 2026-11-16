#pragma once
#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#include <windows.h>
#include <string>
#include <string_view>

namespace gateway::winui {
std::wstring wide(std::string_view value);
std::string utf8(std::wstring_view value);
std::string text(HWND window);
std::wstring certificate(std::string_view fingerprint);
void enableDpiAwareness();
void darkTitleBar(HWND window);
unsigned windowDpi(HWND window);
void showApproval(HWND window, HWND decline);
struct WindowScope {
    HWND window;
    ~WindowScope(){if(IsWindow(window))DestroyWindow(window);}
};

// Shared, event-driven native drawing. No browser, render loop or media hooks.
class Style {
public:
    enum Font { Body, Small, Heading, Brand, Code, FontCount };
    Style();
    ~Style();
    Style(const Style&)=delete;
    Style& operator=(const Style&)=delete;
    void setDpi(unsigned dpi);
    int px(int value) const;
    HWND add(HWND parent, const wchar_t* type, const wchar_t* label, DWORD flags,
             int id=0, Font font=Body, bool panel=false);
    void place(HWND window, int x, int y, int width, int height, bool visible=true);
    void fonts(HWND parent);
    void panel(HDC dc, const RECT& bounds);
    bool message(UINT message, WPARAM wParam, LPARAM lParam, LRESULT& result);
    HBRUSH background() const { return background_; }
    HBRUSH sidebar() const { return sidebar_; }
private:
    unsigned dpi_=96;
    HFONT fonts_[FontCount]{};
    HBRUSH background_,sidebar_,panel_,field_,button_,active_,primary_;
    HPEN border_,accent_;
};
}
