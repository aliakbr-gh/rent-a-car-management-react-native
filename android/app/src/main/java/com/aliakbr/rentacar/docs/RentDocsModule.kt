package com.aliakbr.rentacar.docs

import android.annotation.SuppressLint
import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.Context
import android.content.Intent
import android.os.Handler
import android.os.Looper
import android.print.PdfWriter
import android.print.PrintAttributes
import android.print.PrintManager
import android.view.View
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.core.content.FileProvider
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import java.io.File
import kotlin.math.ceil

class RentDocsModule(private val context: ReactApplicationContext) :
  NativeRentDocsSpec(context) {

  private val main = Handler(Looper.getMainLooper())
  // Off-screen pages have no window to keep them alive, and a collected page never finishes.
  private val working = mutableSetOf<WebView>()
  // The print dialog reads the page for as long as it is open, and does not say when it is done.
  private var printing: WebView? = null

  override fun getName() = NAME

  private fun folder() = File(context.cacheDir, "share").apply { mkdirs() }

  /** `File.name` drops any folders, so a name can never point outside the shared folder. */
  private fun target(fileName: String) = File(folder(), File(fileName).name)

  override fun createPdf(
    html: String,
    fileName: String,
    widthMm: Double,
    heightMm: Double,
    promise: Promise,
  ) {
    onMain(promise) {
      render(context, html, widthMm, promise) { view, contentMm ->
        val file = target(fileName)
        val page = attributes(widthMm, if (heightMm > 0) heightMm else contentMm)
        PdfWriter.write(view.createPrintDocumentAdapter(file.name), page, file) { error ->
          // False when time ran out first, and the promise is already settled.
          if (release(view)) {
            view.destroy()
            if (error == null) promise.resolve(file.path) else promise.reject("PDF", error)
          }
        }
      }
    }
  }

  override fun print(
    html: String,
    jobName: String,
    widthMm: Double,
    heightMm: Double,
    promise: Promise,
  ) {
    onMain(promise) {
      val activity = context.currentActivity ?: throw IllegalStateException("No activity")
      render(activity, html, widthMm, promise) { view, contentMm ->
        release(view)
        printing = view
        val manager = activity.getSystemService(Context.PRINT_SERVICE) as PrintManager
        manager.print(
          jobName,
          view.createPrintDocumentAdapter(jobName),
          attributes(widthMm, if (heightMm > 0) heightMm else contentMm),
        )
        promise.resolve(null)
      }
    }
  }

  override fun writeShared(fileName: String, text: String, promise: Promise) {
    try {
      val file = target(fileName)
      file.writeText(text)
      promise.resolve(file.path)
    } catch (error: Exception) {
      promise.reject("WRITE", error)
    }
  }

  override fun shareFile(path: String, mimeType: String, whatsappNumber: String, promise: Promise) {
    onMain(promise) {
      val activity = context.currentActivity ?: throw IllegalStateException("No activity")
      val uri = FileProvider.getUriForFile(context, "${context.packageName}.docs", File(path))
      val send =
        Intent(Intent.ACTION_SEND).apply {
          type = mimeType
          putExtra(Intent.EXTRA_STREAM, uri)
          clipData = ClipData.newRawUri("", uri)
          addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
      if (whatsappNumber.isEmpty()) {
        activity.startActivity(Intent.createChooser(send, null))
        promise.resolve(true)
      } else {
        send.putExtra("jid", "$whatsappNumber@s.whatsapp.net")
        val opened =
          listOf("com.whatsapp", "com.whatsapp.w4b").any { app ->
            try {
              activity.startActivity(Intent(send).setPackage(app))
              true
            } catch (_: ActivityNotFoundException) {
              false
            }
          }
        promise.resolve(opened)
      }
    }
  }

  private fun onMain(promise: Promise, work: () -> Unit) {
    main.post {
      try {
        work()
      } catch (error: Exception) {
        promise.reject("DOCS", error)
      }
    }
  }

  private fun release(view: WebView) = working.remove(view)

  private fun fail(view: WebView, promise: Promise, reason: String) {
    if (release(view)) {
      view.destroy()
      promise.reject("RENDER", reason)
    }
  }

  private fun attributes(widthMm: Double, heightMm: Double) =
    PrintAttributes.Builder()
      .setMediaSize(PrintAttributes.MediaSize("page", "page", mils(widthMm), mils(heightMm)))
      .setResolution(PrintAttributes.Resolution("pdf", "pdf", 300, 300))
      .setMinMargins(PrintAttributes.Margins.NO_MARGINS)
      .build()

  private fun mils(mm: Double) = ceil(mm / 25.4 * 1000).toInt()

  /** Loads the page off screen, waits for its fonts, and reports how tall it is on paper. */
  @SuppressLint("SetJavaScriptEnabled")
  private fun render(
    from: Context,
    html: String,
    widthMm: Double,
    promise: Promise,
    ready: (WebView, contentMm: Double) -> Unit,
  ) {
    val view = WebView(from)
    working.add(view)
    main.postDelayed({ fail(view, promise, "timeout") }, TIMEOUT_MS)
    // Scripts are needed only to measure; all text in the page is escaped before it gets here.
    view.settings.javaScriptEnabled = true
    view.settings.blockNetworkLoads = true
    val width = (widthMm / 25.4 * 96 * from.resources.displayMetrics.density).toInt()
    view.measure(
      View.MeasureSpec.makeMeasureSpec(width, View.MeasureSpec.EXACTLY),
      View.MeasureSpec.makeMeasureSpec(width, View.MeasureSpec.EXACTLY),
    )
    view.layout(0, 0, width, width)
    var started = false
    view.webViewClient =
      object : WebViewClient() {
        override fun onPageFinished(loaded: WebView, url: String?) {
          if (!started) {
            started = true
            measure(loaded, 0, ready)
          }
        }

        override fun onRenderProcessGone(gone: WebView, detail: RenderProcessGoneDetail): Boolean {
          fail(gone, promise, "renderer gone")
          // True keeps Android from ending the whole app.
          return true
        }
      }
    view.loadDataWithBaseURL("file:///android_asset/", html, "text/html", "utf-8", null)
  }

  private fun measure(view: WebView, attempt: Int, ready: (WebView, Double) -> Unit) {
    if (view !in working) return
    val script =
      "document.fonts.status==='loaded'?document.body.getBoundingClientRect().height:0"
    view.evaluateJavascript(script) { result ->
      val height = result.toDoubleOrNull() ?: 0.0
      // After two seconds print with whatever font is there rather than never.
      if (height > 0 || attempt >= 40) {
        ready(view, maxOf(height, 96.0) / 96 * 25.4 + 1)
      } else {
        main.postDelayed({ measure(view, attempt + 1, ready) }, 50)
      }
    }
  }

  companion object {
    const val NAME = "RentDocs"
    private const val TIMEOUT_MS = 30_000L
  }
}
