// The port settings (Latin1, DTR on, RTS on when the handshake does not drive it) follow
// pc-g850_tools/RomDump/src/G850RomDump.Gui/MainForm.cs (2026-12-03).
using System.IO.Ports;
using System.Text;

namespace G850Transfer.Gui;

/// <summary>A COM port (a USB serial cable on the 11-pin SIO) as the other end of the transfer.</summary>
internal sealed class SerialPortLink : ISioLink
{
    private readonly SerialPort port;

    public SerialPortLink(string name, SioSettings s)
    {
        port = new SerialPort(name, s.Baud, s.Parity switch { G850Transfer.Parity.Even => System.IO.Ports.Parity.Even, G850Transfer.Parity.Odd => System.IO.Ports.Parity.Odd, _ => System.IO.Ports.Parity.None },
            s.DataBits, s.StopBits == 2 ? StopBits.Two : StopBits.One)
        {
            Encoding = Encoding.Latin1,
            Handshake = s.Flow switch { FlowControl.RtsCts => Handshake.RequestToSend, FlowControl.XonXoff => Handshake.XOnXOff, _ => Handshake.None },
            DtrEnable = true,
            ReadTimeout = 500,
            // The pocket computer takes a line only while it waits (R, Load): a write that waits longer than this
            // on CTS means it is not waiting.
            WriteTimeout = 15000,
        };
        if (port.Handshake != Handshake.RequestToSend) port.RtsEnable = true;
        port.DataReceived += (_, _) =>
        {
            byte[] data;
            try
            {
                int n = port.BytesToRead;
                if (n <= 0) return;
                data = new byte[n];
                n = port.Read(data, 0, n);
                if (n < data.Length) data = data[..n];
            }
            catch (Exception e) when (e is IOException or InvalidOperationException or TimeoutException) { return; }
            if (data.Length != 0) Received?.Invoke(data);
        };
        port.Open();
        Name = name;
    }

    public string Name { get; }
    public bool Paced => true;
    public event Action<byte[]>? Received;

    public Task WriteAsync(byte[] data, CancellationToken cancel) => Task.Run(() => port.Write(data, 0, data.Length), cancel);

    public void Dispose()
    {
        // A removed USB adapter makes Close and Dispose throw (IOException, UnauthorizedAccessException and others).
        try { port.Close(); } catch (Exception) { }
        try { port.Dispose(); } catch (Exception) { }
    }
}
