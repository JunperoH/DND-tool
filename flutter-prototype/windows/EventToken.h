#pragma once

// WinRT event token ABI required by WebView2.h when building with MinGW.
typedef struct EventRegistrationToken {
  INT64 value;
} EventRegistrationToken;
