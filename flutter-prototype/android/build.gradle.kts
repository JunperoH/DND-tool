allprojects {
    repositories {
        google()
        mavenCentral()
    }
}

val androidBuild = rootProject.layout.projectDirectory.dir("../build")
rootProject.layout.buildDirectory.set(androidBuild)
subprojects {
    layout.buildDirectory.set(androidBuild.dir(name))
}

tasks.register<Delete>("clean") {
    delete(androidBuild)
}
