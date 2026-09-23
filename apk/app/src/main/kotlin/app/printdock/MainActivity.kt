package app.printdock

import android.app.Activity
import android.app.AlertDialog
import android.content.DialogInterface
import android.os.Bundle
import android.util.Log
import android.webkit.JsPromptResult
import android.webkit.JsResult
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.widget.EditText
import androidx.webkit.WebResourceErrorCompat
import androidx.webkit.WebViewClientCompat
import java.io.IOException

/**
 * WebView wrapper around the bundled PWA (Vite dist in assets/).
 *
 * Serves the PWA assets directly from `shouldInterceptRequest` for the app
 * origin (https://app/...), so the app runs 100% offline from inside the APK —
 * no PC server, no network fetch for the app itself. The printer is reached
 * directly over the LAN (http://<ip>:80 + ws://<ip>:9999); the user's own
 * address is stored in the app's Settings (per-device localStorage), not here.
 */
class MainActivity : Activity() {

    @Suppress("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val web = WebView(this)
        val s = web.settings
        s.setJavaScriptEnabled(true)
        s.setDomStorageEnabled(true)            // per-device localStorage lives here
        s.setCacheMode(WebSettings.LOAD_DEFAULT)
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW)
        s.setAllowFileAccess(false)
        s.setAllowContentAccess(false)
        s.setSupportZoom(false)
        s.setMediaPlaybackRequiresUserGesture(false)

        val appCtx: android.content.Context = this
        web.webViewClient = object : WebViewClientCompat() {
            override fun shouldInterceptRequest(
                view: WebView,
                request: WebResourceRequest
            ): WebResourceResponse? {
                val u = request.url.toString()
                val isApp = u.startsWith("http://app/") || u.startsWith("https://app/")
                if (!isApp) return null

                val path = u.substringAfter("app/").ifBlank { "index.html" }
                return try {
                    val stream = appCtx.assets.open(path)
                    WebResourceResponse(mimeOf(path), "utf-8", stream)
                } catch (e: IOException) {
                    Log.e("PrintDock", "missing asset $path", e)
                    null
                }
            }

            override fun shouldOverrideUrlLoading(
                view: WebView,
                request: WebResourceRequest
            ): Boolean {
                val u = request.url.toString()
                return u.startsWith("http://app/") || u.startsWith("https://app/")
            }

            override fun onReceivedError(
                view: WebView,
                request: WebResourceRequest,
                error: WebResourceErrorCompat
            ) {
                Log.e("PrintDock", "web error ${request.url} ${error.getDescription()}")
            }
        }

        // Without a WebChromeClient, Android silently auto-rejects JS dialogs:
        // confirm() returns false, prompt() returns null, alert() shows nothing.
        // The app's "Erase … from the SD?" confirm() would therefore always
        // take the cancel branch and delete nothing. Wire them to real dialogs.
        web.setWebChromeClient(object : WebChromeClient() {
            override fun onJsConfirm(
                view: WebView, url: String, message: String, result: JsResult
            ): Boolean {
                AlertDialog.Builder(this@MainActivity)
                    .setMessage(message)
                    .setPositiveButton(android.R.string.ok) { _, _ ->
                        result.confirm()
                    }
                    .setNegativeButton(android.R.string.cancel) { _, _ ->
                        result.cancel()
                    }
                    .setCancelable(false)
                    .show()
                return true
            }

            override fun onJsAlert(
                view: WebView, url: String, message: String, result: JsResult
            ): Boolean {
                AlertDialog.Builder(this@MainActivity)
                    .setMessage(message)
                    .setPositiveButton(android.R.string.ok) { _, _ ->
                        result.confirm()
                    }
                    .setCancelable(false)
                    .show()
                return true
            }

            override fun onJsPrompt(
                view: WebView, url: String, message: String, defaultValue: String, result: JsPromptResult
            ): Boolean {
                val input = EditText(this@MainActivity)
                input.setText(defaultValue ?: "")
                val pad = (24 * resources.displayMetrics.density).toInt()
                input.setPadding(pad, pad / 2, pad, pad / 2)
                AlertDialog.Builder(this@MainActivity)
                    .setTitle(message)
                    .setView(input)
                    .setPositiveButton(android.R.string.ok) { _, _ ->
                        result.confirm(input.text.toString())
                    }
                    .setNegativeButton(android.R.string.cancel) { _, _ ->
                        result.cancel()
                    }
                    .setCancelable(false)
                    .show()
                return true
            }
        })

        web.loadUrl("https://app/index.html")
        setContentView(web)
    }

    private fun mimeOf(name: String): String = when {
        name.endsWith(".html") -> "text/html"
        name.endsWith(".js") || name.endsWith(".mjs") -> "text/javascript"
        name.endsWith(".css") -> "text/css"
        name.endsWith(".json") -> "application/json"
        name.endsWith(".png") -> "image/png"
        name.endsWith(".svg") -> "image/svg+xml"
        name.endsWith(".jpg") || name.endsWith(".jpeg") -> "image/jpeg"
        name.endsWith(".ico") -> "image/x-icon"
        name.endsWith(".woff2") -> "font/woff2"
        name.endsWith(".woff") -> "font/woff"
        else -> "application/octet-stream"
    }
}
