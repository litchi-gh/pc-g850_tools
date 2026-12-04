namespace G850RomDump.Gui;

internal static class Program
{
    [STAThread]
    private static int Main(string[] args)
    {
        ApplicationConfiguration.Initialize();
        // For checking the look and for the guide's pictures: G850RomDump.exe --shot out.png [step ...] draws the
        // window to a picture and ends. A step is a file to read in, "connected" (as if a port were open),
        // "sent:13,14,15" (as if the automatic helper had been sent), or "feed:file:N" (the first N characters of a
        // file as if they came from the port). Errors go to the standard error and end with 1.
        if (args.Length >= 2 && args[0] == "--shot")
        {
            try
            {
                using var form = new MainForm { StartPosition = FormStartPosition.Manual, Location = new(-3000, -3000), ShowInTaskbar = false };
                form.Show();
                foreach (var step in args[2..])
                {
                    if (step == "connected") form.TestConnected();
                    else if (step.StartsWith("sent:", StringComparison.Ordinal))
                        form.TestSent([.. step[5..].Split(',', StringSplitOptions.RemoveEmptyEntries).Select(s => Convert.ToInt32(s, 16))]);
                    else if (step.StartsWith("feed:", StringComparison.Ordinal))
                    {
                        int colon = step.LastIndexOf(':');
                        var text = File.ReadAllText(step[5..colon], System.Text.Encoding.Latin1);
                        form.TestFeed(text[..Math.Min(text.Length, int.Parse(step[(colon + 1)..], System.Globalization.CultureInfo.InvariantCulture))]);
                    }
                    else form.TestImport([step]);
                    Application.DoEvents();
                }
                Application.DoEvents();
                using var bitmap = new Bitmap(form.Width, form.Height);
                form.DrawToBitmap(bitmap, new Rectangle(Point.Empty, form.Size));
                bitmap.Save(args[1], System.Drawing.Imaging.ImageFormat.Png);
                Console.WriteLine(form.TestLog());
                return 0;
            }
            catch (Exception e)
            {
                Console.Error.WriteLine(e);
                return 1;
            }
        }
        // The last net: an error the window did not expect is shown, and the program goes on (what was received is saved).
        Application.SetUnhandledExceptionMode(UnhandledExceptionMode.CatchException);
        Application.ThreadException += (_, e) => MessageBox.Show($"思わぬ誤りが起きました。受け取ったものは保存先に残っています。\n\n{e.Exception.Message}", "G850RomDump", MessageBoxButtons.OK, MessageBoxIcon.Error);
        Application.Run(new MainForm());
        return 0;
    }
}
