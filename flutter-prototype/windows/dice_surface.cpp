#define WIN32_LEAN_AND_MEAN
#include "dice_surface.h"

#include <dcomp.h>
#include <wrl/client.h>
#include <WebView2.h>

#include <cstdio>
#include <functional>
#include <string>
#include <utility>

// WebView2.h uses MSVC UUID metadata. Supply the same interface IIDs for MinGW.
__CRT_UUID_DECL(ICoreWebView2Environment3, 0x80a22ae3, 0xbe7c, 0x4ce2, 0xaf, 0xe1, 0x5a, 0x50, 0x05, 0x6c, 0xde, 0xeb)
__CRT_UUID_DECL(ICoreWebView2Controller, 0x4d00c0d1, 0x9434, 0x4eb6, 0x80, 0x78, 0x86, 0x97, 0xa5, 0x60, 0x33, 0x4f)
__CRT_UUID_DECL(ICoreWebView2Controller2, 0xc979903e, 0xd4ca, 0x4228, 0x92, 0xeb, 0x47, 0xee, 0x3f, 0xa9, 0x6e, 0xab)
__CRT_UUID_DECL(ICoreWebView2_3, 0xa0d6df20, 0x3b92, 0x416d, 0xaa, 0x0c, 0x43, 0x7a, 0x9c, 0x72, 0x78, 0x57)
__CRT_UUID_DECL(ICoreWebView2CreateCoreWebView2CompositionControllerCompletedHandler,
    0x02fab84b, 0x1428, 0x4fb7, 0xad, 0x45, 0x1b, 0x2e, 0x64, 0x73, 0x61, 0x84)
__CRT_UUID_DECL(ICoreWebView2NavigationStartingEventHandler,
    0x9adbe429, 0xf36d, 0x432b, 0x9d, 0xdc, 0xf8, 0x88, 0x1f, 0xbd, 0x76, 0xe3)
__CRT_UUID_DECL(ICoreWebView2WebMessageReceivedEventHandler,
    0x57213f19, 0x00e6, 0x49fa, 0x8e, 0x07, 0x89, 0x8e, 0xa0, 0x1e, 0xcb, 0xd2)
__CRT_UUID_DECL(ICoreWebView2ProcessFailedEventHandler,
    0x79e0aea4, 0x990b, 0x42d9, 0xaa, 0x1d, 0x0f, 0xcc, 0x2e, 0x5b, 0xc7, 0xf1)
__CRT_UUID_DECL(ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler,
    0x4e8a3389, 0xc9d8, 0x4bd2, 0xb6, 0xb5, 0x12, 0x4f, 0xee, 0x6c, 0xc1, 0x4d)

using Microsoft::WRL::ComPtr;

namespace {
constexpr char channel[] = "dnd.prototype.dice";
constexpr wchar_t page[] = L"https://dnd-dice.local/index.html";
HWND window;
FlutterDesktopMessengerRef messenger;
ComPtr<IDCompositionDevice> device;
ComPtr<IDCompositionTarget> target;
ComPtr<IDCompositionVisual> visual;
ComPtr<ICoreWebView2CompositionController> composition;
ComPtr<ICoreWebView2Controller> controller;
ComPtr<ICoreWebView2> web;
bool starting = false;
bool ready = false;
bool unavailable = false;

template <class Interface, class... Args>
class Handler final : public Interface {
 public:
  explicit Handler(std::function<HRESULT(Args...)> callback) : callback_(std::move(callback)) {}
  HRESULT STDMETHODCALLTYPE QueryInterface(REFIID iid, void** value) override {
    if (!value) return E_POINTER;
    *value = nullptr;
    if (iid != __uuidof(IUnknown) && iid != __uuidof(Interface)) return E_NOINTERFACE;
    *value = static_cast<Interface*>(this);
    AddRef();
    return S_OK;
  }
  ULONG STDMETHODCALLTYPE AddRef() override { return InterlockedIncrement(&references_); }
  ULONG STDMETHODCALLTYPE Release() override {
    const auto remaining = InterlockedDecrement(&references_);
    if (!remaining) delete this;
    return remaining;
  }
  HRESULT STDMETHODCALLTYPE Invoke(Args... args) override { return callback_(args...); }

 private:
  LONG references_ = 1;
  std::function<HRESULT(Args...)> callback_;
};

template <class Interface, class... Args, class Callback>
ComPtr<Interface> handler(Callback callback) {
  ComPtr<Interface> instance;
  instance.Attach(new Handler<Interface, Args...>(std::move(callback)));
  return instance;
}

void send(const std::string& message) {
  if (messenger) FlutterDesktopMessengerSend(
      messenger, channel, reinterpret_cast<const uint8_t*>(message.data()), message.size());
}

HRESULT failed() {
  if (!messenger) return S_OK;
  unavailable = true;
  ready = false;
  if (controller) controller->put_IsVisible(FALSE);
  send("unavailable");
  return S_OK;
}

HRESULT createView(HRESULT status, ICoreWebView2CompositionController* created) {
  if (!messenger) return S_OK;
  if (FAILED(status) || !created) return failed();
  composition = created;
  if (FAILED(created->QueryInterface(IID_PPV_ARGS(&controller))) ||
      FAILED(controller->get_CoreWebView2(&web))) return failed();

  ComPtr<ICoreWebView2Controller2> transparent;
  ComPtr<ICoreWebView2_3> local;
  wchar_t directory[32768];
  DWORD length = GetCurrentDirectoryW(ARRAYSIZE(directory), directory);
  if (!length || length >= ARRAYSIZE(directory) ||
      FAILED(controller.As(&transparent)) || FAILED(web.As(&local)) ||
      FAILED(transparent->put_DefaultBackgroundColor({0, 0, 0, 0})) ||
      FAILED(local->SetVirtualHostNameToFolderMapping(L"dnd-dice.local",
          (std::wstring(directory) + L"\\dice").c_str(), COREWEBVIEW2_HOST_RESOURCE_ACCESS_KIND_DENY)) ||
      FAILED(composition->put_RootVisualTarget(visual.Get()))) return failed();

  ComPtr<ICoreWebView2Settings> settings;
  if (SUCCEEDED(web->get_Settings(&settings))) {
    settings->put_AreDefaultContextMenusEnabled(FALSE);
    settings->put_AreDevToolsEnabled(FALSE);
    settings->put_IsStatusBarEnabled(FALSE);
  }
  EventRegistrationToken token;
  auto navigation = handler<ICoreWebView2NavigationStartingEventHandler, ICoreWebView2*,
      ICoreWebView2NavigationStartingEventArgs*>([](auto*, auto* args) {
    LPWSTR uri = nullptr;
    if (SUCCEEDED(args->get_Uri(&uri))) args->put_Cancel(!uri || wcscmp(uri, page) != 0);
    CoTaskMemFree(uri);
    return S_OK;
  });
  auto messages = handler<ICoreWebView2WebMessageReceivedEventHandler, ICoreWebView2*,
      ICoreWebView2WebMessageReceivedEventArgs*>([](auto*, auto* args) {
    if (!messenger) return S_OK;
    LPWSTR message = nullptr;
    if (SUCCEEDED(args->TryGetWebMessageAsString(&message)) && message) {
      const std::wstring value(message);
      if (value == L"ready") ready = true;
      if (value == L"unavailable") failed();
      else if (value == L"ready" || value.rfind(L"done:", 0) == 0 || value.rfind(L"error:", 0) == 0)
        send(std::string(value.begin(), value.end()));
    }
    CoTaskMemFree(message);
    return S_OK;
  });
  auto process = handler<ICoreWebView2ProcessFailedEventHandler, ICoreWebView2*,
      ICoreWebView2ProcessFailedEventArgs*>([](auto*, auto*) { return failed(); });
  if (FAILED(web->add_NavigationStarting(navigation.Get(), &token)) ||
      FAILED(web->add_WebMessageReceived(messages.Get(), &token)) ||
      FAILED(web->add_ProcessFailed(process.Get(), &token))) return failed();
  controller->put_Bounds({0, 0, 64, 64});
  // The HTML stays transparent until a roll arrives.
  controller->put_IsVisible(TRUE);
  device->Commit();
  if (FAILED(web->Navigate(page))) return failed();
  return S_OK;
}

void warm() {
  starting = true;
  using Loader = HRESULT (STDAPICALLTYPE*)(PCWSTR, PCWSTR, ICoreWebView2EnvironmentOptions*,
      ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler*);
  const HMODULE loader = LoadLibraryExW(L"WebView2Loader.dll", nullptr, LOAD_LIBRARY_SEARCH_APPLICATION_DIR);
  const auto create = loader ? reinterpret_cast<Loader>(GetProcAddress(loader,
      "CreateCoreWebView2EnvironmentWithOptions")) : nullptr;
  wchar_t path[32768];
  const DWORD length = GetTempPathW(ARRAYSIZE(path), path);
  if (!create || !length || length >= ARRAYSIZE(path) ||
      FAILED(DCompositionCreateDevice(nullptr, IID_PPV_ARGS(&device))) ||
      FAILED(device->CreateTargetForHwnd(window, TRUE, &target)) ||
      FAILED(device->CreateVisual(&visual)) || FAILED(target->SetRoot(visual.Get()))) {
    failed();
    return;
  }
  auto environment = handler<ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler,
      HRESULT, ICoreWebView2Environment*>([](HRESULT status, ICoreWebView2Environment* base) {
    if (!messenger) return S_OK;
    ComPtr<ICoreWebView2Environment3> env;
    if (FAILED(status) || !base || FAILED(base->QueryInterface(IID_PPV_ARGS(&env)))) return failed();
    auto onView = handler<ICoreWebView2CreateCoreWebView2CompositionControllerCompletedHandler,
        HRESULT, ICoreWebView2CompositionController*>(createView);
    if (FAILED(env->CreateCoreWebView2CompositionController(window, onView.Get()))) return failed();
    return S_OK;
  });
  if (FAILED(create(nullptr, (std::wstring(path) + L"dnd-dice").c_str(), nullptr, environment.Get())))
    failed();
}

bool handle(const std::string& message) {
  if (message == "warm") {
    if (!starting) warm();
    return !unavailable;
  }
  if (message == "hide") {
    if (ready) {
      controller->put_IsVisible(FALSE);
      web->ExecuteScript(L"window.dndHide()", nullptr);
    }
    return true;
  }
  if (!ready || message.rfind("roll\n", 0) != 0) return false;
  int x, y, width, height, length = 0;
  if (std::sscanf(message.c_str() + 5, "%d,%d,%d,%d%n", &x, &y, &width, &height, &length) != 4 ||
      width <= 0 || height <= 0 || message[5 + length] != '\n') return false;
  const std::string args = message.substr(6 + length);
  const std::wstring script = L"window.dndRoll(" + std::wstring(args.begin(), args.end()) + L")";
  if (FAILED(controller->put_Bounds({x, y, x + width, y + height})) ||
      FAILED(visual->SetOffsetX(static_cast<float>(x))) ||
      FAILED(visual->SetOffsetY(static_cast<float>(y))) ||
      FAILED(controller->put_IsVisible(TRUE)) || FAILED(device->Commit())) return false;
  return SUCCEEDED(web->ExecuteScript(script.c_str(), nullptr));
}
}

void dice_surface_attach(HWND host, FlutterDesktopMessengerRef flutter) {
  window = host;
  messenger = flutter;
  FlutterDesktopMessengerSetCallback(messenger, channel,
      [](FlutterDesktopMessengerRef sender, const FlutterDesktopMessage* request, void*) {
    const bool success = request->message && handle(std::string(
        reinterpret_cast<const char*>(request->message), request->message_size));
    FlutterDesktopMessengerSendResponse(sender, request->response_handle,
        success ? reinterpret_cast<const uint8_t*>("ok") : nullptr, success ? 2 : 0);
  }, nullptr);
}

void dice_surface_moved(void) {
  if (controller) controller->NotifyParentWindowPositionChanged();
}

void dice_surface_close(void) {
  if (messenger) FlutterDesktopMessengerSetCallback(messenger, channel, nullptr, nullptr);
  messenger = nullptr;
  ready = false;
  if (composition) composition->put_RootVisualTarget(nullptr);
  if (target) target->SetRoot(nullptr);
  if (device) device->Commit();
  if (controller) controller->Close();
  web.Reset();
  controller.Reset();
  composition.Reset();
  target.Reset();
  visual.Reset();
  device.Reset();
}
