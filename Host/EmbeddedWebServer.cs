using System;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Threading;

namespace Nexa.Host
{
    /// <summary>
    /// Embedded multi-threaded static HTTP server over raw TcpListener.
    /// Serves the Nexa WebApp with ETag caching and hardened security headers.
    /// </summary>
    internal static class EmbeddedWebServer
    {
        private static TcpListener _tcpListener;
        private static volatile bool _isRunning;
        private static int _activePort = 5173;
        private static string _webAppUrl = "http://127.0.0.1:5173/";

        public static string WebAppUrl
        {
            get { return _webAppUrl; }
        }

        public static string ResolveWebAppPath()
        {
            string baseDir = AppDomain.CurrentDomain.BaseDirectory;
            string[] candidates = new string[]
            {
                Path.GetFullPath(Path.Combine(baseDir, @"..\..\WebApp")),
                Path.Combine(baseDir, "WebApp"),
                Path.GetFullPath(Path.Combine(baseDir, @"..\WebApp"))
            };

            foreach (string path in candidates)
            {
                if (Directory.Exists(path) && File.Exists(Path.Combine(path, "index.html")))
                {
                    return path;
                }
            }
            return null;
        }

        public static void Start(string rootDir)
        {
            int[] portsToTry = new int[] { 5173, 5174, 5175, 5176, 5177, 8080 };
            foreach (int p in portsToTry)
            {
                try
                {
                    TcpListener listener = new TcpListener(IPAddress.Loopback, p);
                    listener.Start();
                    _tcpListener = listener;
                    _activePort = p;
                    _webAppUrl = "http://127.0.0.1:" + _activePort.ToString() + "/";
                    _isRunning = true;
                    break;
                }
                catch
                {
                    // Port is busy, try next candidate
                }
            }

            if (!_isRunning || _tcpListener == null)
            {
                return;
            }

            Thread serverThread = new Thread(delegate()
            {
                while (_isRunning)
                {
                    try
                    {
                        TcpClient client = _tcpListener.AcceptTcpClient();
                        ThreadPool.QueueUserWorkItem(delegate(object stateObj)
                        {
                            HandleTcpClient((TcpClient)stateObj, rootDir);
                        }, client);
                    }
                    catch
                    {
                        if (!_isRunning) break;
                    }
                }
            });
            serverThread.IsBackground = true;
            serverThread.Start();
        }

        public static void Stop()
        {
            _isRunning = false;
            try
            {
                if (_tcpListener != null)
                {
                    _tcpListener.Stop();
                }
            }
            catch { }
        }

        private static void HandleTcpClient(TcpClient client, string rootDir)
        {
            using (client)
            {
                try
                {
                    client.ReceiveTimeout = 15000;
                    client.SendTimeout = 15000;
                    using (NetworkStream stream = client.GetStream())
                    {
                        byte[] buffer = new byte[8192];
                        int bytesRead = stream.Read(buffer, 0, buffer.Length);
                        if (bytesRead <= 0) return;

                        string requestText = Encoding.UTF8.GetString(buffer, 0, bytesRead);
                        string[] lines = requestText.Split(new string[] { "\r\n", "\n" }, StringSplitOptions.RemoveEmptyEntries);
                        if (lines.Length == 0) return;

                        string[] requestParts = lines[0].Split(' ');
                        if (requestParts.Length < 2) return;

                        string httpMethod = requestParts[0].ToUpperInvariant();
                        if (httpMethod != "GET" && httpMethod != "HEAD")
                        {
                            byte[] methodNotAllowed = Encoding.UTF8.GetBytes("405 Method Not Allowed");
                            WriteHttpResponse(stream, "405 Method Not Allowed", "text/plain; charset=utf-8", methodNotAllowed, null, false, null);
                            return;
                        }

                        string ifNoneMatch = null;
                        string rangeHeader = null;
                        for (int i = 1; i < lines.Length; i++)
                        {
                            if (lines[i].StartsWith("If-None-Match:", StringComparison.OrdinalIgnoreCase))
                            {
                                ifNoneMatch = lines[i].Substring(14).Trim();
                            }
                            else if (lines[i].StartsWith("Range:", StringComparison.OrdinalIgnoreCase))
                            {
                                rangeHeader = lines[i].Substring(6).Trim();
                            }
                        }

                        string rawUrl = requestParts[1];
                        int queryIdx = rawUrl.IndexOf('?');
                        if (queryIdx >= 0)
                        {
                            rawUrl = rawUrl.Substring(0, queryIdx);
                        }

                        string relativePath = Uri.UnescapeDataString(rawUrl.TrimStart('/'));
                        if (string.IsNullOrEmpty(relativePath) || relativePath == "/")
                        {
                            relativePath = "index.html";
                        }

                        string fullRoot = Path.GetFullPath(rootDir);
                        if (!fullRoot.EndsWith(Path.DirectorySeparatorChar.ToString()))
                        {
                            fullRoot += Path.DirectorySeparatorChar;
                        }
                        string filePath = Path.GetFullPath(Path.Combine(fullRoot, relativePath.Replace('/', Path.DirectorySeparatorChar)));

                        if (!filePath.StartsWith(fullRoot, StringComparison.OrdinalIgnoreCase) || !File.Exists(filePath))
                        {
                            byte[] notFoundBody = Encoding.UTF8.GetBytes("404 Not Found");
                            WriteHttpResponse(stream, "404 Not Found", "text/plain; charset=utf-8", notFoundBody, null, httpMethod == "HEAD", null);
                            return;
                        }

                        FileInfo fi = new FileInfo(filePath);
                        string etag = "\"" + fi.LastWriteTimeUtc.Ticks.ToString("x") + "-" + fi.Length.ToString("x") + "\"";
                        string ext = Path.GetExtension(filePath).ToLowerInvariant();
                        string contentType = GetMimeType(ext);

                        if (!string.IsNullOrEmpty(ifNoneMatch) && string.Equals(ifNoneMatch, etag, StringComparison.Ordinal))
                        {
                            WriteHttpResponse(stream, "304 Not Modified", contentType, new byte[0], etag, true, null);
                            return;
                        }

                        long fileLength = fi.Length;

                        // Support HTTP Range Requests (Essential for HTML5 Video / Audio streaming)
                        if (!string.IsNullOrEmpty(rangeHeader) && rangeHeader.StartsWith("bytes=", StringComparison.OrdinalIgnoreCase))
                        {
                            string byteRange = rangeHeader.Substring(6).Trim();
                            string[] parts = byteRange.Split('-');
                            long start = 0;
                            long end = fileLength - 1;

                            bool validRange = false;
                            if (parts.Length == 2)
                            {
                                if (string.IsNullOrEmpty(parts[0]) && !string.IsNullOrEmpty(parts[1]))
                                {
                                    // Suffix range: bytes=-500
                                    long suffix;
                                    if (long.TryParse(parts[1], out suffix) && suffix > 0)
                                    {
                                        start = Math.Max(0, fileLength - suffix);
                                        end = fileLength - 1;
                                        validRange = true;
                                    }
                                }
                                else if (!string.IsNullOrEmpty(parts[0]))
                                {
                                    long pStart;
                                    if (long.TryParse(parts[0], out pStart) && pStart >= 0 && pStart < fileLength)
                                    {
                                        start = pStart;
                                        if (!string.IsNullOrEmpty(parts[1]))
                                        {
                                            long pEnd;
                                            if (long.TryParse(parts[1], out pEnd) && pEnd >= start)
                                            {
                                                end = Math.Min(pEnd, fileLength - 1);
                                            }
                                        }
                                        validRange = true;
                                    }
                                }
                            }

                            if (validRange && start <= end)
                            {
                                long rangeLength = end - start + 1;
                                string contentRange = string.Format("bytes {0}-{1}/{2}", start, end, fileLength);

                                if (httpMethod == "HEAD")
                                {
                                    WriteHttpResponse(stream, "206 Partial Content", contentType, new byte[0], etag, true, contentRange, rangeLength);
                                }
                                else
                                {
                                    byte[] partialBody = new byte[rangeLength];
                                    using (FileStream fs = new FileStream(filePath, FileMode.Open, FileAccess.Read, FileShare.Read))
                                    {
                                        fs.Seek(start, SeekOrigin.Begin);
                                        int totalRead = 0;
                                        while (totalRead < rangeLength)
                                        {
                                            int toRead = (int)Math.Min((long)buffer.Length, rangeLength - totalRead);
                                            int read = fs.Read(buffer, 0, toRead);
                                            if (read <= 0) break;
                                            Array.Copy(buffer, 0, partialBody, totalRead, read);
                                            totalRead += read;
                                        }
                                    }
                                    WriteHttpResponse(stream, "206 Partial Content", contentType, partialBody, etag, false, contentRange, rangeLength);
                                }
                                return;
                            }
                            else
                            {
                                // 416 Range Not Satisfiable
                                string rangeErr = string.Format("bytes */{0}", fileLength);
                                WriteHttpResponse(stream, "416 Range Not Satisfiable", "text/plain; charset=utf-8", new byte[0], etag, true, rangeErr);
                                return;
                            }
                        }

                        byte[] bodyBytes = httpMethod == "HEAD" ? new byte[0] : File.ReadAllBytes(filePath);
                        WriteHttpResponse(stream, "200 OK", contentType, bodyBytes, etag, httpMethod == "HEAD", null);
                    }
                }
                catch { }
            }
        }

        private static void WriteHttpResponse(NetworkStream stream, string status, string contentType, byte[] body, string etag, bool headOnly, string contentRange, long? overrideContentLength = null)
        {
            StringBuilder headerBuilder = new StringBuilder();
            headerBuilder.Append("HTTP/1.1 ").Append(status).Append("\r\n");
            headerBuilder.Append("Content-Type: ").Append(contentType).Append("\r\n");
            long contentLength = overrideContentLength.HasValue ? overrideContentLength.Value : body.Length;
            headerBuilder.Append("Content-Length: ").Append(contentLength).Append("\r\n");
            headerBuilder.Append("Accept-Ranges: bytes\r\n");
            if (!string.IsNullOrEmpty(contentRange))
            {
                headerBuilder.Append("Content-Range: ").Append(contentRange).Append("\r\n");
            }
            headerBuilder.Append("Cache-Control: no-cache, must-revalidate\r\n");
            if (!string.IsNullOrEmpty(etag))
            {
                headerBuilder.Append("ETag: ").Append(etag).Append("\r\n");
            }
            headerBuilder.Append("X-Content-Type-Options: nosniff\r\n");
            headerBuilder.Append("X-Frame-Options: SAMEORIGIN\r\n");
            headerBuilder.Append("Referrer-Policy: strict-origin-when-cross-origin\r\n");
            headerBuilder.Append("Permissions-Policy: camera=(), geolocation=()\r\n");
            headerBuilder.Append("Access-Control-Allow-Origin: *\r\n");
            headerBuilder.Append("Connection: keep-alive\r\n\r\n");

            byte[] headerBytes = Encoding.ASCII.GetBytes(headerBuilder.ToString());
            stream.Write(headerBytes, 0, headerBytes.Length);
            if (!headOnly && body.Length > 0)
            {
                stream.Write(body, 0, body.Length);
            }
            stream.Flush();
        }

        private static string GetMimeType(string ext)
        {
            switch (ext)
            {
                case ".html": return "text/html; charset=utf-8";
                case ".css": return "text/css; charset=utf-8";
                case ".js":
                case ".mjs": return "application/javascript; charset=utf-8";
                case ".json": return "application/json; charset=utf-8";
                case ".svg": return "image/svg+xml";
                case ".png": return "image/png";
                case ".jpg":
                case ".jpeg": return "image/jpeg";
                case ".webp": return "image/webp";
                case ".gif": return "image/gif";
                case ".ico": return "image/x-icon";
                case ".mp4": return "video/mp4";
                case ".webm": return "video/webm";
                case ".mp3": return "audio/mpeg";
                case ".wav": return "audio/wav";
                case ".ogg": return "audio/ogg";
                case ".woff": return "font/woff";
                case ".woff2": return "font/woff2";
                default: return "application/octet-stream";
            }
        }
    }
}
