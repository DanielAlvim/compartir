// Compartir for Windows: the app in a window of its own (Microsoft WebView2), same server and data as the Android app.
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

static class Program {
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int cmd);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();

    [STAThread] static void Main() {
        bool first;
        using (new Mutex(true, "Compartir.App", out first)) {
            if (!first) {
                foreach (var p in Process.GetProcessesByName(Process.GetCurrentProcess().ProcessName))
                    if (p.MainWindowHandle != IntPtr.Zero) { if (IsIconic(p.MainWindowHandle)) ShowWindow(p.MainWindowHandle, 9); SetForegroundWindow(p.MainWindowHandle); }
                return;
            }
            SetProcessDPIAware();
            Application.EnableVisualStyles();
            Application.Run(new Window());
        }
    }
}

class Window : Form {
    static readonly Uri Home = new Uri(Config.Url);
    readonly WebView2 web = new WebView2 { Dock = DockStyle.Fill };
    // Covers the host's own "waking up" page until the page shown is really Compartir
    readonly Label cover = new Label { Dock = DockStyle.Fill, TextAlign = ContentAlignment.MiddleCenter, Font = new Font("Segoe UI", 16f), ForeColor = Color.FromArgb(0x00, 0x6F, 0x6E), BackColor = Color.FromArgb(0xFF, 0xFB, 0xFB), Text = "A ligar ao Compartir…" };
    readonly System.Windows.Forms.Timer slow = new System.Windows.Forms.Timer { Interval = 6000 };
    int waits;

    public Window() {
        Text = "Compartir";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        BackColor = Color.FromArgb(0xFF, 0xFB, 0xFB);
        MinimumSize = new Size(420, 600);
        var area = Screen.PrimaryScreen.WorkingArea;
        Size = new Size(Math.Min(1280, area.Width), Math.Min(860, area.Height));
        StartPosition = FormStartPosition.CenterScreen;
        Controls.Add(web);
        Controls.Add(cover);
        cover.BringToFront();
        // After 6 s explain the wait; after 3 min show whatever is there, so that a fault never stays hidden
        slow.Tick += (s, a) => { if (++waits == 1) cover.Text = "A ligar ao Compartir…\n\nO servidor estava a descansar.\nPode demorar cerca de um minuto."; else if (waits >= 30) Uncover(); };
        FormClosed += (s, a) => slow.Dispose();
        Load += Start;
    }

    // The alarm has to sound and be on time without a click and with the window minimised
    static readonly CoreWebView2EnvironmentOptions Options = new CoreWebView2EnvironmentOptions("--autoplay-policy=no-user-gesture-required --disable-background-timer-throttling --disable-renderer-backgrounding --disable-features=IntensiveWakeUpThrottling,CalculateNativeWinOcclusion");

    async void Start(object sender, EventArgs e) {
        try {
            string data = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Compartir", "WebView");
            await web.EnsureCoreWebView2Async(await CoreWebView2Environment.CreateAsync(null, data, Options));
        } catch (Exception ex) {
            MessageBox.Show("Não foi possível abrir a janela do Compartir.\nInstala o “Microsoft Edge WebView2 Runtime” e tenta de novo.\n\n" + ex.Message, "Compartir", MessageBoxButtons.OK, MessageBoxIcon.Error);
            Close(); return;
        }
        var core = web.CoreWebView2;
        core.Settings.AreDevToolsEnabled = false;
        core.Settings.IsStatusBarEnabled = false;
        // Everything that is not Compartir opens outside, in the usual browser
        core.NavigationStarting += (s, a) => { if (!IsOwn(a.Uri)) { a.Cancel = true; OpenOutside(a.Uri); } };
        core.NewWindowRequested += (s, a) => { if (!IsOwn(a.Uri)) { a.Handled = true; OpenOutside(a.Uri); } };
        core.ContainsFullScreenElementChanged += (s, a) => {
            FormBorderStyle = core.ContainsFullScreenElement ? FormBorderStyle.None : FormBorderStyle.Sizable;
            WindowState = core.ContainsFullScreenElement ? FormWindowState.Maximized : FormWindowState.Normal;
        };
        // Add-on "alarm" rings: bring the window to the front (only messages of Compartir itself, never of an embedded video)
        core.WebMessageReceived += (s, a) => {
            string m; try { m = a.TryGetWebMessageAsString(); } catch (ArgumentException) { return; }
            if (m != "alarm" || !IsOwn(a.Source)) return;
            if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
            TopMost = true; Activate(); TopMost = false;
        };
        core.DOMContentLoaded += async (s, a) => {
            try { if (await core.ExecuteScriptAsync("document.title.indexOf('Compartir') === 0") == "true") Uncover(); } catch (Exception) { Uncover(); }
        };
        core.NavigationCompleted += (s, a) => {
            if (a.IsSuccess || a.WebErrorStatus == CoreWebView2WebErrorStatus.OperationCanceled || a.HttpStatusCode != 0) return;
            if (MessageBox.Show("Sem ligação ao Compartir. Verifica a internet.", "Compartir", MessageBoxButtons.RetryCancel, MessageBoxIcon.Warning) == DialogResult.Retry) core.Navigate(Home.AbsoluteUri); else Uncover();
        };
        slow.Start();
        core.Navigate(Home.AbsoluteUri);
    }

    void Uncover() { slow.Stop(); cover.Visible = false; }

    static bool IsOwn(string uri) {
        Uri u;
        if (!Uri.TryCreate(uri, UriKind.Absolute, out u)) return false;
        if (u.Scheme == "about" || u.Scheme == "blob" || u.Scheme == "data") return true;
        return u.Scheme == Home.Scheme && u.Host == Home.Host && u.Port == Home.Port;
    }
    static void OpenOutside(string uri) {
        Uri u;
        if (!Uri.TryCreate(uri, UriKind.Absolute, out u)) return;
        if (u.Scheme != "https" && u.Scheme != "http" && u.Scheme != "mailto" && u.Scheme != "tel") return;
        try { Process.Start(new ProcessStartInfo(u.AbsoluteUri) { UseShellExecute = true }); } catch (Exception) { }
    }
}
