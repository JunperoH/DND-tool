plugins {
    id("com.android.application")
    id("dev.flutter.flutter-gradle-plugin")
}

android {
    namespace = "com.junperoh.dnd5e"
    compileSdk = flutter.compileSdkVersion
    ndkVersion = "29.0.14206865"

    defaultConfig {
        applicationId = "com.junperoh.dnd5e"
        minSdk = 24
        targetSdk = flutter.targetSdkVersion
        versionCode = flutter.versionCode
        versionName = flutter.versionName
        ndk.abiFilters.addAll(listOf("arm64-v8a", "x86_64"))
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    sourceSets["main"].apply {
        assets.srcDir("../../.dart_tool/android-rules/assets")
        jniLibs.srcDir("../../.dart_tool/android-rules/jniLibs")
        res.srcDir("../../.dart_tool/android-rules/res")
    }

    packaging.jniLibs.useLegacyPackaging = true
    // The native rule worker is a PIE executable packaged beside libnode.so.
    packaging.jniLibs.keepDebugSymbols.add("**/libdnd_rules.so")

    val releaseSigning = signingConfigs.create("release") {
        storeFile = file(System.getenv("DND_ANDROID_KEYSTORE") ?: "../../.android-signing/debug.keystore")
        storePassword = "android"
        keyAlias = "androiddebugkey"
        keyPassword = "android"
    }
    buildTypes["release"].signingConfig = releaseSigning
}

flutter {
    source = "../.."
}
