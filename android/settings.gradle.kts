// Central settings for the Swar-Sadhika Native Android wrapper.
// Keep plugin and dependency repositories centralized and explicit.

pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}

rootProject.name = "SwarSadhikaNative"
include(":app")
