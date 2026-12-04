using System.Diagnostics;
using System.Text;
using G850Transfer;

namespace G850Transfer.Tests;

/// <summary>
/// Machine code made by z88dk's C compiler (zcc +g800 puts out an Intel HEX named .ihx): read by MachineImage, sent to
/// the monitor's R and run with G on the PC-G850V's ROM in the emulator (docs/tools/30_Z88DK.md). The C program is
/// the one below, built when the test runs. Skipped when zcc is not found (G850_ZCC, else zcc on PATH) or the emulator
/// is not. z88dk is not part of this repository (another licence) and nothing it puts out is kept here: what is
/// checked is what the C program does.
/// </summary>
internal static class Z88dk
{
    const string Source = """
        /* Puts 42 and 1+2+...+10 into result, then comes back. */
        unsigned char result[2];

        int main(void)
        {
            int i, s = 0;
            for (i = 1; i <= 10; i++) s += i;
            result[0] = 42;
            result[1] = s;
            return 0;
        }
        """;

    static string? FindZcc()
    {
        if (Environment.GetEnvironmentVariable("G850_ZCC") is { Length: > 0 } given) return File.Exists(given) ? given : null;
        string name = OperatingSystem.IsWindows() ? "zcc.exe" : "zcc";
        return (Environment.GetEnvironmentVariable("PATH") ?? "").Split(Path.PathSeparator, StringSplitOptions.RemoveEmptyEntries)
            .Select(d => Path.Combine(d, name)).FirstOrDefault(File.Exists);
    }

    /// <summary>Builds the C program with zcc (with its map, -m); the Intel HEX's path, or null when zcc is not there.</summary>
    static string? Build(string folder, Action<bool, string> check)
    {
        if (FindZcc() is not string zcc) return null;
        Directory.CreateDirectory(folder);
        File.WriteAllText(Path.Combine(folder, "sum.c"), Source);
        var start = new ProcessStartInfo(zcc) { WorkingDirectory = folder, RedirectStandardOutput = true, RedirectStandardError = true, UseShellExecute = false };
        foreach (var a in new[] { "+g800", "-create-app", "-clib=g850b", "-m", "-osum.ihx", "sum.c" }) start.ArgumentList.Add(a);
        // Its tools are beside it, its lib/config next to its bin (unless ZCCCFG says).
        string bin = Path.GetDirectoryName(Path.GetFullPath(zcc))!;
        start.Environment["PATH"] = bin + Path.PathSeparator + Environment.GetEnvironmentVariable("PATH");
        if (Environment.GetEnvironmentVariable("ZCCCFG") is not { Length: > 0 }) start.Environment["ZCCCFG"] = Path.GetFullPath(Path.Combine(bin, "..", "lib", "config"));
        using var process = Process.Start(start)!;
        var output = process.StandardOutput.ReadToEndAsync();
        string errors = process.StandardError.ReadToEnd();
        process.WaitForExit();
        string ihx = Path.Combine(folder, "sum.ihx");
        check(process.ExitCode == 0 && File.Exists(ihx), $"zcc failed ({process.ExitCode}): {output.Result}{errors}");
        return ihx;
    }

    /// <summary>The test; false when it was skipped.</summary>
    internal static bool Run(string temp, Action<bool, string> check)
    {
        string? core = Environment.GetEnvironmentVariable("G850_CORE") is { Length: > 0 } c ? c : EndToEnd.FindUp(Path.Combine("Emulator", "app", "g850core.dll"));
        string? romDir = Environment.GetEnvironmentVariable("G850_ROM_DIR") is { Length: > 0 } d ? d : EndToEnd.FindUp(Path.Combine("Emulator", "app", "rom"));
        string? rom = romDir is null ? null : new[] { "PC-G850V.ROM", "PC-G850VS.ROM" }.Select(f => Path.Combine(romDir, f)).FirstOrDefault(File.Exists);
        if (core is null || !File.Exists(core) || rom is null) { Console.WriteLine("z88dk test skipped: g850core.dll or the PC-G850V ROM was not found (G850_CORE, G850_ROM_DIR)"); return false; }
        if (Build(Path.Combine(temp, "z88dk"), check) is not string ihx) { Console.WriteLine("z88dk test skipped: zcc was not found (G850_ZCC, PATH)"); return false; }

        // Where result is: the map zcc wrote (-m) has a line "_result = $hhhh ; addr, ...". It lies in the program's
        // bytes (its zeros), so the Intel HEX covers it and nothing outside the machine-code area is written.
        var map = System.Text.RegularExpressions.Regex.Match(File.ReadAllText(Path.ChangeExtension(ihx, ".map")), @"^_result\s*=\s*\$([0-9A-Fa-f]{4})", System.Text.RegularExpressions.RegexOptions.Multiline);
        check(map.Success, "z88dk: _result is not in the map");
        int result = Convert.ToInt32(map.Groups[1].Value, 16);
        // The .ihx is an Intel HEX: from 0100h, no start record, so it runs at its first byte.
        check(!MachineImage.IsBin(ihx), ".ihx is read as Intel HEX");
        var image = MachineImage.FromFile(ihx, 0, []);
        check(image.Low == 0x100 && image.Blocks.Count == 1 && image.Start is null && image.RunCommand == "G100" && image.Warnings().Count == 0 && result > image.Low && result < image.High,
            $"z88dk image: {image.Low:X4}-{image.High:X4}, {image.Blocks.Count} blocks, start {image.Start}");

        Native.Load(core);
        using var m = new Machine(rom);
        int hz = m.CpuHz;
        m.Boot();
        var model = PocketModel.G850;
        var settings = model.Defaults;
        using var link = new EmulatorLink(m);
        bool Until(Func<bool> condition, double seconds)
        {
            ulong limit = m.Cycles + (ulong)(seconds * hz);
            while (m.Cycles < limit) { m.Run(hz / 50); link.Pump(); if (condition()) return true; }
            return false;
        }
        string Screen() => m.ScreenText().Replace("\n", " / ");

        // MON, USER, R and the Intel HEX, as the window's steps say; then G.
        m.Type("MON\n"); m.Settle();
        m.Type(image.UserCommand + "\n"); m.Settle();
        check(m.ScreenText().Contains($"FREE:0100-{image.UserEnd:X4}"), $"z88dk: USER: {Screen()}");
        m.Type("R\n"); m.Settle(0.3);
        Sender.SendAsync(link, Encoding.Latin1.GetBytes(image.MonitorHex(settings.LineEndString)), model.MonitorReadTail(settings), settings, null, CancellationToken.None).Wait();
        check(Until(() => m.ScreenText().Contains(image.InfoText), 120), $"z88dk: R did not show {image.InfoText} ({link.Pending} bytes not taken): {Screen()}");
        check(m.Read(image.Low, image.Size).SequenceEqual(image.Blocks[0].Data), "z88dk: R put other bytes");
        check(m.Read(result, 2).SequenceEqual(new byte[] { 0, 0 }), "z88dk: result is not 0 before the run");
        m.Settle();
        m.Type(image.RunCommand + "\n");
        check(Until(() => m.Read(result, 1)[0] == 42, 10), $"z88dk: {image.RunCommand} did not run: {Screen()}");
        check(m.Read(result + 1, 1)[0] == 55, $"z88dk: result[1] is {m.Read(result + 1, 1)[0]}, not 55");
        // Back in the monitor, which takes the next command.
        m.Settle();
        m.Type("USER\n"); m.Settle();
        check(m.ScreenText().Contains($"FREE:0100-{image.UserEnd:X4}"), $"z88dk: the monitor after G: {Screen()}");
        Console.WriteLine($"z88dk: {Path.GetFileName(ihx)} ({image.Size} bytes, {image.Low:X4}-{image.High:X4}) sent with R and run with {image.RunCommand} on {Path.GetFileName(rom)}");
        return true;
    }
}
