using System;
using System.Diagnostics;
using System.ComponentModel;

// The small receiver keeps the package identity separate from the existing
// desktop app. The app checks the content path again before every navigation.
static class Weblink {
    [STAThread]
    static int Main(string[] args) {
        if (args.Length != 1) return 1;
        string link = args[0];
        const string origin = "https://mitte.de";
        Uri target;
        if (link.Length > 4096 || !link.StartsWith(origin + "/os/", StringComparison.Ordinal)
            || !Uri.TryCreate(link, UriKind.Absolute, out target) || !target.IsWellFormedOriginalString()
            || target.AbsoluteUri != link) return 1;
        try {
            Process.Start(new ProcessStartInfo("mitte://web" + target.PathAndQuery) { UseShellExecute = true });
            return 0;
        } catch (Win32Exception) {
            return 1;
        }
    }
}
