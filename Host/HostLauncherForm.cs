using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Windows.Forms;

namespace Nexa.Host
{
    /// <summary>
    /// Nexa WinForms host status dashboard & Chromium/Edge --app window launcher.
    /// </summary>
    internal static class HostLauncherForm
    {
        public static Form Create()
        {
            Form form = new Form();
            form.Text = "Nexa — Mạng xã hội Đa nền tảng";
            form.Size = new Size(490, 285);
            form.MinimumSize = new Size(490, 285);
            form.FormBorderStyle = FormBorderStyle.FixedSingle;
            form.MaximizeBox = false;
            form.StartPosition = FormStartPosition.CenterScreen;
            form.BackColor = Color.FromArgb(15, 23, 42);
            form.ForeColor = Color.White;

            try
            {
                // Load icon from file (all sizes) for best taskbar display
                string icoPath = Path.Combine(Path.GetDirectoryName(System.Reflection.Assembly.GetExecutingAssembly().Location), "nexa.ico");
                if (File.Exists(icoPath))
                {
                    form.Icon = new Icon(icoPath);
                }
                else
                {
                    // Extract icon from embedded assembly resource
                    form.Icon = Icon.ExtractAssociatedIcon(System.Reflection.Assembly.GetExecutingAssembly().Location);
                }
            }
            catch
            {
                // Fallback to dynamically created icon
                try { form.Icon = CreateNexaWindowIcon(); } catch { }
            }

            Panel headerPanel = new Panel();
            headerPanel.Dock = DockStyle.Top;
            headerPanel.Height = 98;
            headerPanel.Paint += delegate(object sender, PaintEventArgs e)
            {
                e.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
                Rectangle rect = headerPanel.ClientRectangle;
                if (rect.Width <= 0 || rect.Height <= 0) return;
                using (LinearGradientBrush brush = new LinearGradientBrush(
                    rect,
                    Color.FromArgb(82, 59, 224),
                    Color.FromArgb(217, 78, 122),
                    LinearGradientMode.Horizontal))
                {
                    ColorBlend blend = new ColorBlend(5);
                    blend.Colors = new Color[]
                    {
                        Color.FromArgb(82, 59, 224),   // Eastern Blue
                        Color.FromArgb(157, 78, 221),   // Teal
                        Color.FromArgb(201, 78, 172),   // Aqua
                        Color.FromArgb(217, 78, 122),  // Mint
                        Color.FromArgb(255, 122, 102)   // Water Leaf
                    };
                    blend.Positions = new float[] { 0f, 0.25f, 0.5f, 0.75f, 1f };
                    brush.InterpolationColors = blend;
                    e.Graphics.FillRectangle(brush, rect);
                }

                DrawNexaLogoFromFile(e.Graphics, 22f, 21f, 54f);

                using (Font titleFont = new Font("Segoe UI", 17F, FontStyle.Bold))
                using (Font subFont = new Font("Segoe UI", 9.5F, FontStyle.Regular))
                using (SolidBrush whiteBrush = new SolidBrush(Color.White))
                using (SolidBrush softWhite = new SolidBrush(Color.FromArgb(235, 255, 255, 255)))
                {
                    e.Graphics.DrawString("Nexa", titleFont, whiteBrush, new PointF(86f, 18f));
                    e.Graphics.DrawString("Chia sẻ khoảnh khắc · Lướt Reels · Trò chuyện trực tuyến", subFont, softWhite, new PointF(88f, 54f));
                }
            };

            Label statusLabel = new Label();
            statusLabel.Text = "● Máy chủ Nexa đang chạy tại: " + EmbeddedWebServer.WebAppUrl + "\r\n● Backend Engine: MySQL 8.4 LTS + Redis 8.10 Cache (Port 5179)";
            statusLabel.Font = new Font("Segoe UI", 9.5F, FontStyle.Regular);
            statusLabel.ForeColor = Color.FromArgb(203, 213, 225);
            statusLabel.AutoSize = true;
            statusLabel.Location = new Point(24, 118);

            Button openAppBtn = new Button();
            openAppBtn.Text = "🚀 Mở ứng dụng Nexa";
            openAppBtn.Font = new Font("Segoe UI", 10F, FontStyle.Bold);
            openAppBtn.BackColor = Color.FromArgb(82, 59, 224);
            openAppBtn.ForeColor = Color.White;
            openAppBtn.FlatStyle = FlatStyle.Flat;
            openAppBtn.Size = new Size(215, 42);
            openAppBtn.Location = new Point(24, 180);
            openAppBtn.Cursor = Cursors.Hand;
            openAppBtn.FlatAppearance.BorderSize = 0;
            openAppBtn.Click += delegate { OpenWebExperience(); };

            Button stopBtn = new Button();
            stopBtn.Text = "Tắt ứng dụng";
            stopBtn.Font = new Font("Segoe UI", 9.5F, FontStyle.Regular);
            stopBtn.BackColor = Color.FromArgb(30, 41, 59);
            stopBtn.ForeColor = Color.FromArgb(248, 250, 252);
            stopBtn.FlatStyle = FlatStyle.Flat;
            stopBtn.Size = new Size(190, 42);
            stopBtn.Location = new Point(252, 180);
            stopBtn.Cursor = Cursors.Hand;
            stopBtn.FlatAppearance.BorderColor = Color.FromArgb(71, 85, 105);
            stopBtn.Click += delegate { form.Close(); };

            form.FormClosing += delegate
            {
                EmbeddedWebServer.Stop();
            };

            form.Controls.Add(headerPanel);
            form.Controls.Add(statusLabel);
            form.Controls.Add(openAppBtn);
            form.Controls.Add(stopBtn);
            return form;
        }

        private static void DrawNexaLogoFromFile(Graphics g, float x, float y, float size)
        {
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.InterpolationMode = InterpolationMode.HighQualityBicubic;
            g.PixelOffsetMode = PixelOffsetMode.HighQuality;
            g.CompositingQuality = CompositingQuality.HighQuality;

            try
            {
                // Try to load high-quality logo first, fallback to original
                string exeDir = Path.GetDirectoryName(System.Reflection.Assembly.GetExecutingAssembly().Location);
                string[] logoPaths = new string[]
                {
                    Path.Combine(exeDir, "logo-hq.png"),                        // bin/Debug/logo-hq.png (512x512)
                    Path.Combine(exeDir, "WebApp", "logo-hq.png"),              // bin/Debug/WebApp/logo-hq.png
                    Path.Combine(exeDir, "..", "..", "logo-hq.png"),            // Project root (512x512)
                    Path.Combine(exeDir, "..", "..", "WebApp", "logo-hq.png"),  // Project WebApp (512x512)
                    Path.Combine(exeDir, "logo.png"),                           // bin/Debug/logo.png (fallback)
                    Path.Combine(exeDir, "WebApp", "logo.png"),                 // bin/Debug/WebApp/logo.png
                    Path.Combine(exeDir, "..", "..", "logo.png"),               // Project root (fallback)
                    Path.Combine(exeDir, "..", "..", "WebApp", "logo.png")      // Project WebApp (fallback)
                };

                Image logoImage = null;
                foreach (string logoPath in logoPaths)
                {
                    try
                    {
                        string fullPath = Path.GetFullPath(logoPath);
                        if (File.Exists(fullPath))
                        {
                            logoImage = Image.FromFile(fullPath);
                            break;
                        }
                    }
                    catch { }
                }

                if (logoImage != null)
                {
                    // Draw logo with maximum quality settings
                    g.DrawImage(logoImage, new RectangleF(x, y, size, size));
                    logoImage.Dispose();
                }
                else
                {
                    // Fallback to drawing badge if logo file not found
                    DrawNexaBadge(g, x, y, size);
                }
            }
            catch
            {
                // Fallback to drawing badge on any error
                DrawNexaBadge(g, x, y, size);
            }
        }

        private static void DrawNexaBadge(Graphics g, float x, float y, float size)
        {
            g.SmoothingMode = SmoothingMode.AntiAlias;
            RectangleF bounds = new RectangleF(x, y, size, size);
            float radius = size * 0.26f;

            // Background với gradient Eastern Blue → Water Leaf
            using (GraphicsPath path = CreateRoundedRect(bounds, radius))
            {
                using (LinearGradientBrush bgBrush = new LinearGradientBrush(
                    bounds,
                    Color.FromArgb(82, 59, 224),   // Eastern Blue
                    Color.FromArgb(217, 78, 122),  // Mint
                    LinearGradientMode.ForwardDiagonal))
                {
                    ColorBlend blend = new ColorBlend(5);
                    blend.Colors = new Color[]
                    {
                        Color.FromArgb(82, 59, 224),   // Eastern Blue
                        Color.FromArgb(157, 78, 221),   // Teal
                        Color.FromArgb(201, 78, 172),   // Aqua
                        Color.FromArgb(217, 78, 122),  // Mint
                        Color.FromArgb(255, 122, 102)   // Water Leaf
                    };
                    blend.Positions = new float[] { 0f, 0.25f, 0.5f, 0.75f, 1f };
                    bgBrush.InterpolationColors = blend;
                    g.FillPath(bgBrush, path);
                }
                using (Pen borderPen = new Pen(Color.FromArgb(110, 255, 255, 255), 1.4f))
                {
                    g.DrawPath(borderPen, path);
                }
            }

            // Vẽ biểu tượng vô cực (∞) thay vì chữ "N"
            float centerX = x + size * 0.5f;
            float centerY = y + size * 0.5f;
            float loopRadius = size * 0.14f;
            float loopOffset = size * 0.18f;

            using (GraphicsPath infinityPath = new GraphicsPath())
            {
                // Vòng bên trái
                RectangleF leftLoop = new RectangleF(
                    centerX - loopOffset - loopRadius,
                    centerY - loopRadius,
                    loopRadius * 2f,
                    loopRadius * 2f
                );
                infinityPath.AddEllipse(leftLoop);

                // Vòng bên phải
                RectangleF rightLoop = new RectangleF(
                    centerX + loopOffset - loopRadius,
                    centerY - loopRadius,
                    loopRadius * 2f,
                    loopRadius * 2f
                );
                infinityPath.AddEllipse(rightLoop);

                // Vẽ với stroke trắng
                using (Pen infinityPen = new Pen(Color.White, Math.Max(2.5f, size * 0.09f)))
                {
                    infinityPen.StartCap = LineCap.Round;
                    infinityPen.EndCap = LineCap.Round;
                    g.DrawPath(infinityPen, infinityPath);
                }
            }
        }

        private static GraphicsPath CreateRoundedRect(RectangleF rect, float radius)
        {
            GraphicsPath path = new GraphicsPath();
            float d = radius * 2f;
            path.AddArc(rect.X, rect.Y, d, d, 180, 90);
            path.AddArc(rect.Right - d, rect.Y, d, d, 270, 90);
            path.AddArc(rect.Right - d, rect.Bottom - d, d, d, 0, 90);
            path.AddArc(rect.X, rect.Bottom - d, d, d, 90, 90);
            path.CloseFigure();
            return path;
        }

        private static Icon CreateNexaWindowIcon()
        {
            using (Bitmap bmp = new Bitmap(32, 32))
            {
                using (Graphics g = Graphics.FromImage(bmp))
                {
                    g.Clear(Color.Transparent);
                    DrawNexaBadge(g, 1f, 1f, 30f);
                }
                return Icon.FromHandle(bmp.GetHicon());
            }
        }

        public static void OpenWebExperience()
        {
            string webAppUrl = EmbeddedWebServer.WebAppUrl;
            try
            {
                string[] browserCandidates = new string[]
                {
                    Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), @"Microsoft\Edge\Application\msedge.exe"),
                    Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), @"Microsoft\Edge\Application\msedge.exe"),
                    Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), @"Google\Chrome\Application\chrome.exe"),
                    Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), @"Google\Chrome\Application\chrome.exe")
                };

                foreach (string browserExe in browserCandidates)
                {
                    if (File.Exists(browserExe))
                    {
                        ProcessStartInfo psi = new ProcessStartInfo();
                        psi.FileName = browserExe;
                        psi.Arguments = "--app=" + webAppUrl + " --window-size=1400,900";
                        psi.UseShellExecute = true;
                        Process.Start(psi);
                        return;
                    }
                }
            }
            catch { }

            try
            {
                ProcessStartInfo fallback = new ProcessStartInfo();
                fallback.FileName = webAppUrl;
                fallback.UseShellExecute = true;
                Process.Start(fallback);
            }
            catch { }
        }
    }
}
