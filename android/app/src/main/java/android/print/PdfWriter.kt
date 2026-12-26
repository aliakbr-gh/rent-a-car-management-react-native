// In this package because the framework's print callbacks can only be subclassed from here.
package android.print

import android.os.CancellationSignal
import android.os.ParcelFileDescriptor
import java.io.File

object PdfWriter {
  fun write(
    adapter: PrintDocumentAdapter,
    attributes: PrintAttributes,
    file: File,
    done: (error: String?) -> Unit,
  ) {
    adapter.onStart()
    adapter.onLayout(
      null,
      attributes,
      CancellationSignal(),
      object : PrintDocumentAdapter.LayoutResultCallback() {
        override fun onLayoutFinished(info: PrintDocumentInfo, changed: Boolean) =
          writePages(adapter, file, done)

        override fun onLayoutFailed(error: CharSequence?) = done(error?.toString() ?: "layout")
      },
      null,
    )
  }

  private fun writePages(
    adapter: PrintDocumentAdapter,
    file: File,
    done: (error: String?) -> Unit,
  ) {
    val output =
      ParcelFileDescriptor.open(
        file,
        ParcelFileDescriptor.MODE_READ_WRITE or
          ParcelFileDescriptor.MODE_CREATE or
          ParcelFileDescriptor.MODE_TRUNCATE,
      )
    val finish = { error: String? ->
      output.close()
      adapter.onFinish()
      done(error)
    }
    adapter.onWrite(
      arrayOf(PageRange.ALL_PAGES),
      output,
      CancellationSignal(),
      object : PrintDocumentAdapter.WriteResultCallback() {
        override fun onWriteFinished(pages: Array<out PageRange>?) = finish(null)

        override fun onWriteFailed(error: CharSequence?) = finish(error?.toString() ?: "write")
      },
    )
  }
}
