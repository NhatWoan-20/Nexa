using System;
using System.Runtime.InteropServices;
using System.Windows.Forms;
using Nexa.Host;

namespace Nexa
{
    /// <summary>
    /// Application entry point for the Nexa Desktop Host.
    /// Coordinates embedded HTTP static server startup and the gradient WinForms launcher UI.
    /// </summary>
    internal static class Program
    {
        [STAThread]
        static void Main()
        {
            try
            {
                if (Environment.OSVersion.Version.Major >= 6)
                {
                    SetProcessDPIAware();
                }
            }
            catch { }

            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);

            string webAppPath = EmbeddedWebServer.ResolveWebAppPath();
            if (!string.IsNullOrEmpty(webAppPath))
            {
                EmbeddedWebServer.Start(webAppPath);
                HostLauncherForm.OpenWebExperience();
            }

            Application.Run(HostLauncherForm.Create());
        }

        [DllImport("user32.dll")]
        private static extern bool SetProcessDPIAware();
    }
}
