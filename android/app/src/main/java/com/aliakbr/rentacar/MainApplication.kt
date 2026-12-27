package com.aliakbr.rentacar

import android.app.Application
import android.graphics.Typeface
import com.aliakbr.rentacar.docs.RentDocsPackage
import com.facebook.react.PackageList
import com.facebook.react.ReactApplication
import com.facebook.react.ReactHost
import com.facebook.react.ReactNativeApplicationEntryPoint.loadReactNative
import com.facebook.react.common.assets.ReactFontManager
import com.facebook.react.defaults.DefaultReactHost.getDefaultReactHost

class MainApplication : Application(), ReactApplication {

  override val reactHost: ReactHost by lazy {
    getDefaultReactHost(
      context = applicationContext,
      packageList =
        PackageList(this).packages.apply {
          add(RentDocsPackage())
        },
    )
  }

  override fun onCreate() {
    super.onCreate()
    loadReactNative(this)
    // Registered by hand so that Android draws the bold itself: Nastaliq fonts often have no bold file.
    ReactFontManager.getInstance()
      .addCustomFont("UrduNastaliq", Typeface.createFromAsset(assets, "fonts/UrduNastaliq.ttf"))
  }
}
