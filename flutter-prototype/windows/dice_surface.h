#pragma once

#include <windows.h>
#include "flutter_windows.h"

#ifdef __cplusplus
extern "C" {
#endif
void dice_surface_attach(HWND window, FlutterDesktopMessengerRef messenger);
void dice_surface_moved(void);
void dice_surface_close(void);
#ifdef __cplusplus
}
#endif
