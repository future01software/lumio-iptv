package expo.modules.lumiophone

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.BufferedInputStream
import java.io.InputStream
import java.net.Inet4Address
import java.net.InetSocketAddress
import java.net.NetworkInterface
import java.net.ServerSocket
import java.net.Socket
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.ThreadPoolExecutor
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

/**
 * Typing on a phone (Android TV): a very small HTTP server for the home network. It only
 * carries requests to the app and answers back; what they mean, and who may ask, is decided
 * in src/tv/phone-server.ts. It runs only while the app shows the QR code.
 */
class LumioPhoneModule : Module() {
  private companion object {
    const val MAX_HEAD = 8_000
    const val MAX_BODY = 20_000
    const val READ_MS = 5_000
    /** The app answers at once; a request it never answers is dropped after this. */
    const val ANSWER_MS = 10_000L
  }

  private class Pending(val socket: Socket) {
    val answer = ArrayBlockingQueue<ByteArray>(1)
  }

  private var server: ServerSocket? = null
  private var pool: ThreadPoolExecutor? = null
  private val pending = ConcurrentHashMap<Int, Pending>()
  private val ids = AtomicInteger()

  override fun definition() = ModuleDefinition {
    Name("LumioPhone")
    Events("onRequest")

    /** Starts listening. Returns this device's address on the home network, or null. */
    AsyncFunction("start") { port: Int ->
      val address = lanAddress()
      if (address != null && server == null) listen(address, port)
      address
    }

    Function("reply") { id: Int, status: Int, headers: Map<String, String>, body: String ->
      val bytes = body.toByteArray(Charsets.UTF_8)
      val head = StringBuilder("HTTP/1.1 $status ${if (status == 200) "OK" else "Error"}\r\n")
      headers.forEach { (name, value) -> head.append("$name: $value\r\n") }
      head.append("Content-Length: ${bytes.size}\r\nConnection: close\r\n\r\n")
      pending[id]?.answer?.offer(head.toString().toByteArray(Charsets.UTF_8) + bytes)
      null
    }

    Function("stop") {
      stop()
      null
    }

    OnDestroy { stop() }
  }

  @Synchronized
  private fun stop() {
    try { server?.close() } catch (_: Exception) {}
    server = null
    pool?.shutdownNow()
    pool = null
    pending.values.forEach { try { it.socket.close() } catch (_: Exception) {} }
    pending.clear()
  }

  @Synchronized
  private fun listen(address: String, port: Int) {
    val socket = ServerSocket()
    socket.reuseAddress = true
    socket.bind(InetSocketAddress(address, port), 16)
    // A handful of phones at most; more connections than this are turned away.
    // Eight at once: a browser also opens connections it says nothing on for a while.
    val workers = ThreadPoolExecutor(8, 8, 30, TimeUnit.SECONDS, ArrayBlockingQueue(16))
    workers.allowCoreThreadTimeOut(true)
    server = socket
    pool = workers
    Thread({
      while (!socket.isClosed) {
        val client = try { socket.accept() } catch (_: Exception) { break }
        try { workers.execute { serve(client) } } catch (_: Exception) { client.close() }
      }
    }, "lumio-phone").apply { isDaemon = true }.start()
  }

  private fun serve(client: Socket) {
    val id = ids.incrementAndGet()
    try {
      // The home network only.
      if (!client.inetAddress.isSiteLocalAddress && !client.inetAddress.isLinkLocalAddress) return
      client.soTimeout = READ_MS
      val input = BufferedInputStream(client.getInputStream())
      val head = readHead(input)?.split("\r\n") ?: return
      val request = head[0].split(" ")
      if (request.size < 2) return
      val length = head.drop(1)
        .firstOrNull { it.startsWith("content-length:", ignoreCase = true) }
        ?.substringAfter(":")?.trim()?.toIntOrNull() ?: 0
      if (length < 0 || length > MAX_BODY) return
      val body = ByteArray(length)
      var got = 0
      while (got < length) {
        val n = input.read(body, got, length - got)
        if (n < 0) return
        got += n
      }
      val waiting = Pending(client)
      pending[id] = waiting
      sendEvent("onRequest", mapOf(
        "id" to id,
        "method" to request[0],
        "path" to request[1],
        "body" to String(body, Charsets.UTF_8),
      ))
      val answer = waiting.answer.poll(ANSWER_MS, TimeUnit.MILLISECONDS) ?: return
      client.getOutputStream().apply {
        write(answer)
        flush()
      }
    } catch (_: Exception) {
    } finally {
      pending.remove(id)
      try { client.close() } catch (_: Exception) {}
    }
  }

  /** The request line and headers, or null when there are too many or the phone left. */
  private fun readHead(input: InputStream): String? {
    val out = StringBuilder()
    while (out.length < MAX_HEAD) {
      val c = input.read()
      if (c < 0) return null
      out.append(c.toChar())
      if (c == '\n'.code && out.endsWith("\r\n\r\n")) return out.toString()
    }
    return null
  }

  private fun lanAddress(): String? = try {
    NetworkInterface.getNetworkInterfaces().toList()
      .filter { it.isUp && !it.isLoopback && !it.isPointToPoint }
      // The cable first, then Wi-Fi, then whatever else there is.
      .sortedBy { if (it.name.startsWith("eth")) 0 else if (it.name.startsWith("wlan")) 1 else 2 }
      .flatMap { it.inetAddresses.toList() }
      .firstOrNull { it is Inet4Address && it.isSiteLocalAddress }
      ?.hostAddress
  } catch (_: Exception) {
    null
  }
}
