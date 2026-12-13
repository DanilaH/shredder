# Keep only JavaScript methods that are explicitly part of the one-way host bridge.
-keepclassmembers class com.danilah.shredder.MainActivity$Bridge {
    @android.webkit.JavascriptInterface <methods>;
}
