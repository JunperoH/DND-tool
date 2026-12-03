#define WIN32_LEAN_AND_MEAN

#include <windows.h>
#include <commdlg.h>
#include <dwmapi.h>
#include <limits.h>
#include <objbase.h>
#include <shellapi.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <wchar.h>

#include "flutter_windows.h"
#include "dice_surface.h"

static const wchar_t window_class[] = L"DndV4FlutterPrototype";
enum { app_icon_id = 1, app_title_id = 101 };
enum { close_ready_message = WM_APP + 1 };
static FlutterDesktopViewControllerRef controller;
static HWND content;
static unsigned int file_dialog_depth;
static UINT deferred_close_message;
static bool ending;

static char* utf8(const wchar_t* text) {
  int bytes = WideCharToMultiByte(CP_UTF8, 0, text, -1, NULL, 0, NULL, NULL);
  if (bytes <= 0) return NULL;
  char* result = malloc((size_t)bytes);
  if (result != NULL) {
    WideCharToMultiByte(CP_UTF8, 0, text, -1, result, bytes, NULL, NULL);
  }
  return result;
}

static void open_dialog(FlutterDesktopMessengerRef messenger,
                        const FlutterDesktopMessage* request, void* window) {
  const uint8_t* command = request->message;
  size_t length = request->message_size;
  wchar_t path[32768] = {0};
  bool english = length >= 3 && memcmp(command, "en\n", 3) == 0;
  if (english) {
    command += 3;
    length -= 3;
  }
  bool open = length == 4 && memcmp(command, "open", 4) == 0;
  bool save = length >= 5 && length <= INT_MAX && memcmp(command, "save\n", 5) == 0;
  bool portrait = length == 8 && memcmp(command, "portrait", 8) == 0;

  if (save && length > 5) {
    MultiByteToWideChar(CP_UTF8, MB_ERR_INVALID_CHARS, (const char*)command + 5,
                        (int)length - 5, path, 255);
  }
  const wchar_t* filter = english ? L"D&D character save (*.json)\0*.json\0\0"
                                  : L"D&D 角色存档 (*.json)\0*.json\0\0";
  const wchar_t* dialog_title = save ? (english ? L"Export character save" : L"导出角色存档")
                                     : (english ? L"Open character save" : L"打开角色存档");
  if (portrait) {
    filter = english ? L"Portrait image (*.png;*.jpg;*.jpeg;*.webp)\0*.png;*.jpg;*.jpeg;*.webp\0\0"
                     : L"头像图片 (*.png;*.jpg;*.jpeg;*.webp)\0*.png;*.jpg;*.jpeg;*.webp\0\0";
    dialog_title = english ? L"Choose character portrait" : L"选择角色头像";
  }
  OPENFILENAMEW options = {
    .lStructSize = sizeof(OPENFILENAMEW),
    .hwndOwner = window,
    .lpstrFilter = filter,
    .lpstrFile = path,
    .nMaxFile = sizeof(path) / sizeof(path[0]),
    .lpstrDefExt = portrait ? NULL : L"json",
    .lpstrTitle = dialog_title,
    .Flags = OFN_EXPLORER | OFN_NOCHANGEDIR | OFN_PATHMUSTEXIST |
             (save ? OFN_OVERWRITEPROMPT : OFN_FILEMUSTEXIST),
  };
  ++file_dialog_depth;
  BOOL accepted = save ? GetSaveFileNameW(&options) :
      (open || portrait) && GetOpenFileNameW(&options);
  DWORD error = (open || save || portrait) && !accepted ? CommDlgExtendedError() : 0;
  char* result = accepted ? utf8(path) : NULL;
  char error_message[48];
  if (error != 0) snprintf(error_message, sizeof(error_message), ":dialog-error:%lu", (unsigned long)error);
  const char* response = error != 0 ? error_message : result;
  FlutterDesktopMessengerSendResponse(messenger, request->response_handle,
      (const uint8_t*)response, response != NULL ? strlen(response) : 0);
  free(result);
  if (--file_dialog_depth == 0 && deferred_close_message != 0) {
    UINT message = deferred_close_message;
    deferred_close_message = 0;
    PostMessageW(window, message, 0, 0);
  }
}

static void resize_content(HWND window) {
  RECT bounds;
  if (content != NULL && GetClientRect(window, &bounds)) {
    MoveWindow(content, 0, 0, bounds.right, bounds.bottom, TRUE);
  }
}

static void close_reply(const uint8_t* reply, size_t size, void* window) {
  (void)reply;
  (void)size;
  PostMessageW(window, close_ready_message, 0, 0);
}

static LRESULT CALLBACK window_proc(HWND window, UINT message, WPARAM wparam, LPARAM lparam) {
  // A file dialog can dispatch WM_CLOSE inside its own message loop. The
  // messenger and Flutter controller must remain alive until its reply is sent.
  if (message == WM_CLOSE) {
    if (ending) return 0;
    if (file_dialog_depth > 0) {
      deferred_close_message = WM_CLOSE;
      return 0;
    }
    ending = true;
    // Flutter finishes the import/export (including work after the dialog)
    // and closes its worker before the native message loop shuts down.
    static const uint8_t request[] = "close";
    if (controller == NULL || !FlutterDesktopMessengerSendWithReply(
            FlutterDesktopEngineGetMessenger(FlutterDesktopViewControllerGetEngine(controller)),
            "dnd.prototype.lifecycle", request, sizeof(request) - 1, close_reply, window)) {
      PostMessageW(window, close_ready_message, 0, 0);
    }
    return 0;
  }
  if (message == close_ready_message && ending) {
    if (file_dialog_depth > 0) deferred_close_message = close_ready_message;
    else PostQuitMessage(0);
    return 0;
  }
  LRESULT result;
  if (controller != NULL && FlutterDesktopViewControllerHandleTopLevelWindowProc(
          controller, window, message, wparam, lparam, &result)) return result;

  switch (message) {
    case WM_SIZE:
      resize_content(window);
      return 0;
    case WM_MOVE:
      dice_surface_moved();
      return 0;
    case WM_SETFOCUS:
      if (content != NULL) SetFocus(content);
      return 0;
    case WM_GETMINMAXINFO: {
      MINMAXINFO* info = (MINMAXINFO*)lparam;
      UINT dpi = GetDpiForWindow(window);
      info->ptMinTrackSize.x = MulDiv(550, dpi ? (int)dpi : 96, 96);
      info->ptMinTrackSize.y = MulDiv(460, dpi ? (int)dpi : 96, 96);
      return 0;
    }
    case WM_DPICHANGED: {
      const RECT* bounds = (const RECT*)lparam;
      SetWindowPos(window, NULL, bounds->left, bounds->top, bounds->right - bounds->left,
          bounds->bottom - bounds->top, SWP_NOACTIVATE | SWP_NOZORDER);
      return 0;
    }
    case WM_FONTCHANGE:
      if (controller != NULL) FlutterDesktopEngineReloadSystemFonts(FlutterDesktopViewControllerGetEngine(controller));
      break;
    case WM_DESTROY:
      PostQuitMessage(0);
      return 0;
  }
  return DefWindowProcW(window, message, wparam, lparam);
}

static void show_window(void* window) {
  ShowWindow(window, SW_SHOWNORMAL);
  UpdateWindow(window);
}

int WINAPI wWinMain(HINSTANCE instance, HINSTANCE previous, PWSTR command_line, int show) {
  (void)previous;
  (void)command_line;
  (void)show;
  SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
  wchar_t title[128] = L"DND面团助手";
  LoadStringW(instance, app_title_id, title, ARRAYSIZE(title));
  HRESULT com = CoInitializeEx(NULL, COINIT_APARTMENTTHREADED);
  int argc = 0;
  wchar_t** argv = CommandLineToArgvW(GetCommandLineW(), &argc);
  const char** dart_args = calloc((size_t)argc, sizeof(char*));
  if (argv == NULL || dart_args == NULL) return 1;
  for (int i = 1; i < argc; i++) dart_args[i - 1] = utf8(argv[i]);

  FlutterDesktopEngineProperties properties = {
    .assets_path = L"data/flutter_assets",
    .icu_data_path = L"data/icudtl.dat",
    .aot_library_path = L"data/app.so",
    .dart_entrypoint_argc = argc - 1,
    .dart_entrypoint_argv = dart_args,
  };
  FlutterDesktopEngineRef engine = FlutterDesktopEngineCreate(&properties);
  for (int i = 1; i < argc; i++) free((void*)dart_args[i - 1]);
  free(dart_args);
  LocalFree(argv);

  int exit_code = 1;
  if (engine == NULL) goto failed;
  WNDCLASSEXW window_definition = {
    .cbSize = sizeof(WNDCLASSEXW),
    .lpfnWndProc = window_proc, .hInstance = instance, .lpszClassName = window_class,
    .hCursor = LoadCursorW(NULL, IDC_ARROW), .hbrBackground = GetStockObject(BLACK_BRUSH),
    .hIcon = LoadImageW(instance, MAKEINTRESOURCEW(app_icon_id), IMAGE_ICON,
        GetSystemMetrics(SM_CXICON), GetSystemMetrics(SM_CYICON), LR_SHARED),
    .hIconSm = LoadImageW(instance, MAKEINTRESOURCEW(app_icon_id), IMAGE_ICON,
        GetSystemMetrics(SM_CXSMICON), GetSystemMetrics(SM_CYSMICON), LR_SHARED),
  };
  if (RegisterClassExW(&window_definition) == 0) {
    FlutterDesktopEngineDestroy(engine);
    goto failed;
  }
  RECT work_area;
  if (!SystemParametersInfoW(SPI_GETWORKAREA, 0, &work_area, 0)) {
    work_area = (RECT){0, 0, 1360, 850};
  }
  int width = min(1280, work_area.right - work_area.left);
  int height = min(830, work_area.bottom - work_area.top);
  HWND window = CreateWindowExW(0, window_class, title, WS_OVERLAPPEDWINDOW | WS_CLIPCHILDREN,
      work_area.left + (work_area.right - work_area.left - width) / 2,
      work_area.top + (work_area.bottom - work_area.top - height) / 2,
      width, height, NULL, NULL, instance, NULL);
  if (window == NULL) {
    FlutterDesktopEngineDestroy(engine);
    goto failed;
  }
  BOOL dark = TRUE;
  DwmSetWindowAttribute(window, 20, &dark, sizeof(dark));
  RECT client;
  GetClientRect(window, &client);
  controller = FlutterDesktopViewControllerCreate(client.right, client.bottom, engine);
  if (controller == NULL) goto failed;

  content = FlutterDesktopViewGetHWND(FlutterDesktopViewControllerGetView(controller));
  SetParent(content, window);
  resize_content(window);
  FlutterDesktopMessengerSetCallback(FlutterDesktopEngineGetMessenger(engine),
      "dnd.prototype.files", open_dialog, window);
  dice_surface_attach(window, FlutterDesktopEngineGetMessenger(engine));
  FlutterDesktopEngineSetNextFrameCallback(engine, show_window, window);
  FlutterDesktopViewControllerForceRedraw(controller);

  MSG message;
  BOOL received;
  while ((received = GetMessageW(&message, NULL, 0, 0)) > 0) {
    TranslateMessage(&message);
    DispatchMessageW(&message);
  }
  exit_code = received == 0 ? (int)message.wParam : 1;
  ending = true;
  FlutterDesktopViewControllerRef closing = controller;
  controller = NULL;
  content = NULL;
  dice_surface_close();
  FlutterDesktopViewControllerDestroy(closing);
  if (IsWindow(window)) DestroyWindow(window);
  if (SUCCEEDED(com)) CoUninitialize();
  return exit_code;

failed:
  MessageBoxW(NULL, L"Flutter 运行环境未能启动。请重新运行便携版。", title, MB_ICONERROR);
  if (SUCCEEDED(com)) CoUninitialize();
  return exit_code;
}
