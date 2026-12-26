import org.gradle.api.tasks.Sync

plugins {
    id("com.android.application")
}

val repositoryRoot = rootProject.projectDir.parentFile
val generatedSwarAssets = layout.buildDirectory.dir("generated/swar-sadhika-assets/main")

val syncSwarSadhikaWebApp by tasks.registering(Sync::class) {
    from(repositoryRoot) {
        include("index.html")
        include("manifest.webmanifest")
        include("sw.js")
        include("progress.json")
        include("assets/**")
        include("modules/**")
        include("sanskrit-display-studio.html")
        include("vocal-singing-test-part2.html")
    }
    into(generatedSwarAssets)
}

android {
    namespace = "com.swarsadhika.ai"
    compileSdk = 37

    defaultConfig {
        applicationId = "com.swarsadhika.ai"
        minSdk = 23
        targetSdk = 36
        versionCode = 2
        versionName = "0.9.0-android"
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    sourceSets.getByName("main").assets.srcDir(generatedSwarAssets)
}

tasks.named("preBuild").configure {
    dependsOn(syncSwarSadhikaWebApp)
}

dependencies {
    implementation("androidx.webkit:webkit:1.15.0")
}
