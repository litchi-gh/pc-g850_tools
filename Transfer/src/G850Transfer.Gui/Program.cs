// The --shot entry follows pc-g850_tools/RomDump/src/G850RomDump.Gui/Program.cs (2026-12-03).
using System.Globalization;

namespace G850Transfer.Gui;

internal static class Program
{
    [STAThread]
    private static int Main(string[] args)
    {
        ApplicationConfiguration.Initialize();
        // For checking the look: G850Transfer.exe --shot out.png [step ...] draws the window to a picture and ends.
        // Nothing is opened. Steps, in order:
        //   model:PC-E220          the model (as in the list)
        //   op:send-basic | send-mc | recv-basic | recv-mc | send-src
        //   file:PATH  addr:0100   the file to send (and the address of a BIN)
        //   range:0100-01FF        the range for W
        //   baud:4800  data:7  flow:0|1|2  defaults
        //   port:COM3              the port shown in the list (for the guide's pictures: not the PC's own ports)
        //   connected              as if a port were open
        //   sent                   as if the send button had been pressed (nothing goes out)
        //   receive                as if the receive button had been pressed
        //   feed:PATH              the bytes of a file as if they came from the port
        // Set G850TRANSFER_HOME to keep the settings out of the user's. Errors go to the standard error and end with 1.
        if (args.Length >= 2 && args[0] == "--shot")
        {
            try
            {
                using var form = new MainForm(shot: true) { StartPosition = FormStartPosition.Manual, Location = new(-3000, -3000), ShowInTaskbar = false };
                form.Show();
                Application.DoEvents();
                foreach (var step in args[2..])
                {
                    int colon = step.IndexOf(':');
                    string key = colon < 0 ? step : step[..colon], value = colon < 0 ? "" : step[(colon + 1)..];
                    switch (key)
                    {
                        case "model": form.TestModel(value); break;
                        case "op": form.TestOperation(value); break;
                        case "file": form.TestFile(value); break;
                        case "addr": form.TestAddress(value); break;
                        case "reading": form.TestReading(int.Parse(value, CultureInfo.InvariantCulture)); break;
                        case "range": form.TestRange(value); break;
                        case "baud": form.TestBaud(int.Parse(value, CultureInfo.InvariantCulture)); break;
                        case "data": form.TestDataBits(int.Parse(value, CultureInfo.InvariantCulture)); break;
                        case "flow": form.TestFlow(int.Parse(value, CultureInfo.InvariantCulture)); break;
                        case "defaults": form.TestDefaults(); break;
                        case "port": form.TestPort(value); break;
                        case "connected": form.TestConnected(); break;
                        case "sent": form.TestSend().GetAwaiter().GetResult(); break;
                        case "receive": form.TestReceive(); break;
                        case "feed": form.TestFeed(File.ReadAllBytes(value)); break;
                        default: throw new ArgumentException("unknown step " + step);
                    }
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
        // The last net: an error the window did not expect is shown, and the program goes on.
        Application.SetUnhandledExceptionMode(UnhandledExceptionMode.CatchException);
        Application.ThreadException += (_, e) => MessageBox.Show($"思わぬ誤りが起きました。\n\n{e.Exception.Message}", "G850Transfer", MessageBoxButtons.OK, MessageBoxIcon.Error);
        Application.Run(new MainForm());
        return 0;
    }
}
