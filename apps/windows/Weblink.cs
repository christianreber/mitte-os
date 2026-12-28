using System;
using System.Diagnostics;
using System.ComponentModel;

// Der kleine Empfänger behält die Paketidentität getrennt von der bestehenden
// Desktop-App. Die App prüft den Inhaltspfad vor jeder Navigation erneut.
static class Weblink {
    [STAThread]
    static int Main(string[] werte) {
        if (werte.Length != 1) return 1;
        string link = werte[0];
        const string ursprung = "https://mitte.de";
        Uri ziel;
        if (link.Length > 4096 || !link.StartsWith(ursprung + "/os/", StringComparison.Ordinal)
            || !Uri.TryCreate(link, UriKind.Absolute, out ziel) || !ziel.IsWellFormedOriginalString()
            || ziel.AbsoluteUri != link) return 1;
        try {
            Process.Start(new ProcessStartInfo("mitte://web" + ziel.PathAndQuery) { UseShellExecute = true });
            return 0;
        } catch (Win32Exception) {
            return 1;
        }
    }
}
