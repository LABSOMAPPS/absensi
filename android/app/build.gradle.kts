plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// ====== ALAMAT APLIKASI WEB (GitHub Pages) — GANTI SESUAI ALAMAT ANDA ======
val alamatWeb = "https://labsomapps.github.io/absensi/"

android {
    namespace = "net.labsoma.absensi"
    compileSdk = 34

    defaultConfig {
        applicationId = "net.labsoma.absensi"
        minSdk = 24
        targetSdk = 34
        versionCode = 1
        versionName = "1.0"
        buildConfigField("String", "WEB_URL", "\"$alamatWeb\"")
    }

    // Tanda tangan rilis (opsional): diisi lewat variabel lingkungan / GitHub Secrets
    val ks = System.getenv("KEYSTORE_FILE")
    signingConfigs {
        if (ks != null && file(ks).exists()) {
            create("rilis") {
                storeFile = file(ks)
                storePassword = System.getenv("KEYSTORE_PASSWORD")
                keyAlias = System.getenv("KEY_ALIAS")
                keyPassword = System.getenv("KEY_PASSWORD")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            signingConfigs.findByName("rilis")?.let { signingConfig = it }
        }
    }
    buildFeatures { buildConfig = true }
    lint {
        abortOnError = false
        checkReleaseBuilds = false
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.activity:activity-ktx:1.9.1")
    implementation("androidx.core:core-splashscreen:1.0.1")
}
