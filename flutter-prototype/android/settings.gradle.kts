pluginManagement {
    val properties = java.util.Properties()
    file("local.properties").inputStream().use(properties::load)
    val flutterSdk = checkNotNull(properties.getProperty("flutter.sdk"))
    includeBuild("$flutterSdk/packages/flutter_tools/gradle")
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}

plugins {
    id("dev.flutter.flutter-plugin-loader") version "1.0.0"
    id("com.android.application") version "8.13.2" apply false
}

include(":app")
