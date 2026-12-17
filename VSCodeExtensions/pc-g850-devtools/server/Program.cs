// Copied from pc-e500_tools/VSCodeExtensions/pc-e500-devtools/server/Program.cs (2026-12-01) and made over for
// the PC-G850 series: Z80 registers, no CE-140F or internal RAM, the machine-code area of the monitor's USER.
using System.Collections.Concurrent;
using System.Diagnostics;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using G850Disassembler;

namespace G850DebugServer;

/// <summary>
/// g850dbg: runs a PC-G850 for the VS Code extension. One JSON object per line:
/// requests on stdin ({"id","cmd","args"}), responses ({"id","ok","body"|"error"})
/// and events ({"event","body"}) on stdout. The machine runs on the main thread,
/// in real time while "running", and every request is handled between slices.
/// VS Code 拡張のための PC-G850 実行サーバー。stdin/stdout に 1 行 1 JSON。
/// </summary>
internal static class Program
{
    static readonly BlockingCollection<JsonObject?> requests = new();
    static readonly object writeLock = new();
    static readonly Stream stdout = Console.OpenStandardOutput();
    static Machine? machine;
    // Running state.
    static bool running;
    static bool resume;
    static int depth = -1;
    static double speed = 1;
    static readonly Stopwatch clock = new();
    static ulong clockCycles;
    // Breakpoints of the client, and the address a "call" returns to.
    static uint[] breakpoints = [];
    static int? returnAddress;
    // The CPU as it was before a "call": put back once the routine returns, so the
    // ROM goes on waiting at its prompt as if nothing had happened.
    static (Dictionary<string, uint> Registers, bool Halt)? beforeCall;
    // Screen updates go out at most 60 times a second, and only when something changed.
    static byte[] lastPixels = [];
    static uint lastSymbols;
    static readonly Stopwatch frameClock = Stopwatch.StartNew();
    static bool framesOn = true;
    // The afterimage the frames carry the shades for: "none" (the dots only), "smooth" (the share of
    // time lit) or "real" (the share of the LCD's scans lit at). The panel draws the afterimage.
    static string lcdMode = "none";
    static byte[] lastShades = [];
    // S before a CALL that is stepped over, and a "call" not yet gone on from.
    static uint? stepS;
    static uint stepNext;
    static bool called;

    static int Main(string[] args)
    {
        Console.InputEncoding = new UTF8Encoding(false);
        string? core = null;
        for (int i = 0; i < args.Length; i++)
        {
            if (args[i] == "--core" && i + 1 < args.Length) core = args[++i];
            else if (args[i] == "--lang" && i + 1 < args.Length) Lang.English = args[++i] != "ja";
        }
        try
        {
            Native.Load(core ?? Path.Combine(AppContext.BaseDirectory, "g850core.dll"));
        }
        catch (Exception e)
        {
            Send(new JsonObject { ["event"] = "fatal", ["body"] = new JsonObject { ["message"] = e.Message } });
            return 2;
        }
        var reader = new Thread(() =>
        {
            using var input = new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false));
            string? line;
            while ((line = input.ReadLine()) != null)
            {
                if (line.Trim().Length == 0) continue;
                try { requests.Add(JsonNode.Parse(line) as JsonObject); }
                catch (JsonException e) { Send(new JsonObject { ["event"] = "output", ["body"] = new JsonObject { ["text"] = "bad request: " + e.Message } }); }
            }
            requests.Add(null);
        }) { IsBackground = true };
        reader.Start();
        Send(new JsonObject { ["event"] = "ready", ["body"] = new JsonObject { ["version"] = 1 } });

        while (true)
        {
            // Handle what has come in; wait for more only while the machine is still.
            while (requests.TryTake(out var request, running ? 0 : 50))
            {
                if (request is null) { machine?.Dispose(); return 0; }
                Handle(request);
            }
            if (running && machine is not null) Slice(machine);
        }
    }

    // ---- Running ----

    /// <summary>Runs one slice of real time (or as fast as it goes), then sends the screen.</summary>
    static void Slice(Machine m)
    {
        int budget;
        if (speed <= 0) budget = m.CpuHz / 30;
        else
        {
            double due = clock.Elapsed.TotalSeconds * m.CpuHz * speed - clockCycles;
            // Far behind (a pause in the debugger, a slow PC): give up on catching up.
            if (due > m.CpuHz / 5.0) { clockCycles = (ulong)(clock.Elapsed.TotalSeconds * m.CpuHz * speed) - (ulong)(m.CpuHz / 60); due = m.CpuHz / 60.0; }
            if (due < 2000) { Thread.Sleep(2); return; }
            budget = (int)Math.Min(due, m.CpuHz / 20.0);
        }
        var (reason, ran) = RunNoting(m, budget, resume);
        // Still inside the call stepped over: an interrupt taken with it has returned, or its return address was only taken off and put back.
        // (Inside is asked once a run: it keeps count of the calls inside.)
        bool inside = reason == StopReason.Depth && Inside(m);
        while (inside && ran < budget)
        {
            // Breakpoints count here too: the next instruction has not been looked at yet.
            var (why2, more) = RunNoting(m, budget - ran, false);
            reason = why2; ran += more;
            inside = reason == StopReason.Depth && Inside(m);
        }
        if (inside) reason = StopReason.None;
        resume = false;
        clockCycles += (ulong)ran;
        if (reason != StopReason.None)
        {
            string why = reason switch
            {
                StopReason.Depth => StepReason(m),
                StopReason.Read => "read",
                _ => (int)m.Register("PC") == returnAddress ? "return" : "breakpoint"
            };
            Stop(m, why);
            return;
        }
        SendFrame(m, false);
    }

    // A step that came to where a "call" returns is its return (the CPU goes back to where it was).
    static string StepReason(Machine m) => returnAddress is int r && (int)m.Register("PC") == r ? "return" : "step";

    // Where a run in a step over began, the instruction there, and whether the call's frame was already gone (taken off with its return address).
    static uint runPc, runSp;
    static byte[] runOp = [];
    static bool runGone;

    /// <summary>Runs, noting first where it begins, for <see cref="Inside"/>.</summary>
    static (StopReason Reason, int Ran) RunNoting(Machine m, int cycles, bool resume)
    {
        // A run begun with the call's frame gone that ended (out of time) inside a call it made goes on as the same
        // run: noting it again from inside that call would take the call's return for the routine's.
        if (stepS is not null && !(runGone && depth >= 0 && m.Frames().Count >= depth))
        {
            runPc = m.Register("PC"); runSp = m.Register("SP");
            runOp = m.Read((int)runPc, 2);
            runGone = depth >= 0 && m.Frames().Count < depth;
        }
        return m.Run(cycles, resume, depth);
    }

    /// <summary>
    /// Whether the call being stepped over has not returned yet: S is below what it was before
    /// the call, or its return address was only taken off (to skip data after the CALL) and the
    /// routine has not gone back yet. With the frame there, a stop is a return when what RET took
    /// off is still under S and is where P is. With the frame gone (its return address taken off),
    /// a run is one instruction, or a call in the routine that came back: a RET, RET cc, RETI or
    /// RETN that took 2 bytes off, or a JP (HL), JP (IX) or JP (IY), is the return.
    /// </summary>
    static bool Inside(Machine m)
    {
        if (stepS is not uint before) return false;
        uint s = m.Register("SP"), p = m.Register("PC");
        if (s < before) return true;
        if (p == stepNext) return false;
        if (!runGone)
        {
            var b = m.Read((int)(s - 2) & 0xffff, 2);
            return (b[0] | b[1] << 8) != p;
        }
        byte op = runOp[0], op2 = runOp.Length > 1 ? runOp[1] : (byte)0;
        bool call = op == 0xcd || (op & 0xc7) is 0xc4 or 0xc7;
        // An interrupt taken before the instruction, or a call in the routine that came back.
        if (s == runSp && (p == runPc || (call && p == ((runPc + ((op & 0xc7) == 0xc7 ? 1u : 3u)) & 0xffff)))) return true;
        // A call in the routine whose callee took its return address off (to read data after the CALL): its going
        // back, with S where it was at the CALL, is still to come.
        if (call && s == runSp) { inner.Push(runSp); return true; }
        bool ret = op == 0xc9 || (op & 0xc7) == 0xc0 || (op == 0xed && op2 is 0x4d or 0x45);
        if ((ret && s == ((runSp + 2) & 0xffff)) || op == 0xe9 || (op is 0xdd or 0xfd && op2 == 0xe9))
        {
            if (inner.Count > 0 && s == inner.Peek()) { inner.Pop(); return true; }
            return false;
        }
        return true;
    }

    // S at each call inside the routine stepped over whose callee took its return address off.
    static readonly Stack<uint> inner = new();

    /// <summary>Stops a machine that runs, and says so: no request leaves it standing in silence.</summary>
    static void Halt(Machine m) { if (running) Stop(m, "pause"); }

    static void Start(Machine m, int stopDepth = -1)
    {
        // From where a "call" has put the CPU, a breakpoint on the first instruction counts.
        running = true; resume = !called; called = false; depth = stopDepth; stepS = null;
        clock.Restart(); clockCycles = 0;
        Send(new JsonObject { ["event"] = "continued" });
    }

    static void Stop(Machine m, string reason)
    {
        running = false; depth = -1; stepS = null; called = false;
        var body = new JsonObject { ["reason"] = reason, ["pc"] = (int)m.Register("PC") };
        if (reason == "return") body["registers"] = Returned(m);
        if (reason == "read") body["address"] = Native.g850_debug_read_hit(m.Handle);
        SendFrame(m, true);
        Send(new JsonObject { ["event"] = "stopped", ["body"] = body });
    }

    // The routine of a "call" came back: its registers as it left them are the
    // result, and the CPU goes back to where it was before the call.
    static JsonObject Returned(Machine m)
    {
        var result = Registers(m);
        returnAddress = null;
        ApplyBreakpoints(m);
        if (beforeCall is { } saved)
        {
            foreach (var (name, value) in saved.Registers) m.SetRegister(name, value);
            Native.g850_debug_halt(m.Handle, saved.Halt ? 1 : 0);
            beforeCall = null;
        }
        return result;
    }

    static void ForgetCall(Machine m)
    {
        returnAddress = null; beforeCall = null;
        ApplyBreakpoints(m);
    }

    static void ApplyBreakpoints(Machine m)
    {
        var list = returnAddress is int r ? [.. breakpoints, (uint)r] : breakpoints;
        Native.g850_debug_breakpoints(m.Handle, list.Length == 0 ? null : list, list.Length);
    }

    static void SendFrame(Machine m, bool force)
    {
        if (!framesOn) return;
        if (!force && frameClock.ElapsedMilliseconds < 16) return;
        var pixels = m.Pixels();
        var symbols = m.SymbolBits();
        // The shades are how long each dot was lit since the last frame, so they come only while it
        // runs. At rest no frame follows to move them on: the glass shows what is in it, and the
        // panel fades its afterimage to that. What the core counted meanwhile is thrown away.
        byte[] shades = [];
        if (running && lcdMode != "none") shades = m.Shades(lcdMode == "real");
        else ResetShades(m);
        if (!force && pixels.AsSpan().SequenceEqual(lastPixels) && symbols == lastSymbols && shades.AsSpan().SequenceEqual(lastShades)) return;
        lastPixels = pixels; lastSymbols = symbols; lastShades = shades; frameClock.Restart();
        var body = Screen(m, pixels, false);
        // 144 x rows bytes, 0 (off) to 255 (lit all the time), row by row.
        if (shades.Length > 0) body["shades"] = Convert.ToBase64String(shades, 0, 144 * m.Rows);
        Send(new JsonObject { ["event"] = "frame", ["body"] = body });
    }

    // The afterimages this core can give the shades for.
    static JsonArray LcdModes() => new([.. new[] { "none", Native.HasDuty ? "smooth" : null, Native.HasScan ? "real" : null }.OfType<string>().Select(x => (JsonNode)x)]);

    static JsonObject SetLcd(Machine? m, string mode)
    {
        if (!LcdModes().Any(x => x!.GetValue<string>() == mode))
            throw new ArgumentException(Lang.L($"この g850core.dll では液晶の残像 {mode} を使えません。", $"This g850core.dll cannot give the LCD afterimage {mode}."));
        lcdMode = mode;
        lastShades = [];
        // What the core counted before is thrown away: the shades start from now.
        if (m is not null) ResetShades(m);
        return new JsonObject { ["mode"] = lcdMode, ["modes"] = LcdModes() };
    }

    static void ResetShades(Machine m)
    {
        if (lcdMode != "none") m.Shades(lcdMode == "real");
    }

    static JsonObject Screen(Machine m, byte[] pixels, bool text)
    {
        // 144 x rows dots (48, or 32 on the char-cell glasses), eight to a byte, row by row (bit 7 is the leftmost dot).
        int count = 144 * m.Rows;
        var packed = new byte[count / 8];
        for (int i = 0; i < count; i++) if (pixels[i] != 0) packed[i >> 3] |= (byte)(0x80 >> (i & 7));
        var body = new JsonObject
        {
            ["pixels"] = Convert.ToBase64String(packed),
            ["width"] = 144,
            ["height"] = m.Rows,
            ["symbols"] = new JsonArray([.. m.Symbols().Select(x => (JsonNode)x)])
        };
        if (text) body["text"] = m.ScreenText(pixels);
        return body;
    }

    // Runs unpaced (as fast as it goes) for at most `cycles`, until the keys are all typed
    // and `settle` cycles after that have gone by; a breakpoint or a return stops it.
    static (string Reason, ulong Ran) RunFast(Machine m, long cycles, int settle, bool untilTyped)
    {
        ulong start = m.Cycles;
        bool first = true;
        long settleLeft = settle;
        while ((long)(m.Cycles - start) < cycles)
        {
            int slice = (int)Math.Min(m.CpuHz / 10, cycles - (long)(m.Cycles - start));
            bool typing = m.Typing;
            if (untilTyped && !typing) slice = (int)Math.Min(slice, settleLeft);
            if (slice <= 0) return ("idle", m.Cycles - start);
            var (reason, ran) = m.Run(slice, first, -1);
            first = false;
            if (untilTyped && !typing) settleLeft -= ran;
            if (reason == StopReason.Breakpoint) return ((int)m.Register("PC") == returnAddress ? "return" : "breakpoint", m.Cycles - start);
            if (reason == StopReason.Read) return ("read", m.Cycles - start);
        }
        return ("timeout", m.Cycles - start);
    }

    // ---- Requests ----

    static void Handle(JsonObject request)
    {
        var id = request["id"]?.DeepClone();
        string cmd = request["cmd"]?.GetValue<string>() ?? "";
        var args = request["args"] as JsonObject ?? [];
        try
        {
            var body = Execute(cmd, args);
            Send(new JsonObject { ["id"] = id, ["ok"] = true, ["body"] = body });
        }
        catch (Exception e)
        {
            Send(new JsonObject { ["id"] = id, ["ok"] = false, ["error"] = e.Message });
        }
    }

    static Machine M => machine ?? throw new InvalidOperationException(Lang.L("ROM が読み込まれていません（open が先です）。", "No ROM is loaded (open comes first)."));

    static int Int(JsonObject args, string name, int? fallback = null)
    {
        var node = args[name];
        if (node is null) return fallback ?? throw new ArgumentException(Lang.L($"{name} がありません。", $"{name} is missing."));
        if (node.GetValueKind() == JsonValueKind.String)
        {
            string s = node.GetValue<string>().Trim();
            if (s.StartsWith("&H", StringComparison.OrdinalIgnoreCase)) return Convert.ToInt32(s[2..], 16);
            if (s.StartsWith("0x", StringComparison.OrdinalIgnoreCase)) return Convert.ToInt32(s[2..], 16);
            if (s.StartsWith('$')) return Convert.ToInt32(s[1..], 16);
            return int.Parse(s);
        }
        return (int)node.GetValue<double>();
    }

    static string Str(JsonObject args, string name, string? fallback = null) =>
        args[name]?.GetValue<string>() ?? fallback ?? throw new ArgumentException(Lang.L($"{name} がありません。", $"{name} is missing."));

    static bool Bool(JsonObject args, string name, bool fallback) => args[name]?.GetValue<bool>() ?? fallback;

    static JsonNode? Execute(string cmd, JsonObject args)
    {
        switch (cmd)
        {
            case "open":
            {
                if (machine is not null) Halt(machine);
                returnAddress = null; beforeCall = null; breakpoints = [];
                machine?.Dispose(); machine = null;
                var m = new Machine(Str(args, "rom"));
                machine = m;
                lastPixels = []; lastSymbols = 0; lastShades = [];
                ResetShades(m);
                return Info(m);
            }
            case "info": return Info(M);
            case "reset":
            {
                // A machine that runs goes on running, from the start.
                ForgetCall(M); depth = -1; stepS = null; called = false;
                M.ReleaseKeys();
                if (Bool(args, "clear", false)) M.ClearRam();
                Native.g850_reset(M.Handle);
                Native.g850_debug_clear_frames(M.Handle);
                clock.Restart(); clockCycles = 0;
                SendFrame(M, true);
                return null;
            }
            case "boot": return Boot(M, args);
            case "frames.on": framesOn = Bool(args, "on", true); return null;
            case "lcd": return SetLcd(machine, Str(args, "mode"));
            case "continue":
            {
                if (args["speed"] is not null) speed = args["speed"]!.GetValue<double>();
                if (!running) Start(M);
                return null;
            }
            case "speed": speed = args["speed"]!.GetValue<double>(); clock.Restart(); clockCycles = 0; return null;
            case "pause":
                if (running) Stop(M, "pause");
                return null;
            case "step":
            {
                running = false; called = false;
                M.Step();
                Stop(M, StepReason(M));
                return null;
            }
            case "stepOver":
            {
                running = false; called = false;
                int before = M.Frames().Count;
                uint at = M.Register("PC");
                byte op = M.Read((int)at, 1)[0];
                // CALL nn, CALL cc,nn and RST n.
                bool call = op == 0xcd || (op & 0xc7) is 0xc4 or 0xc7;
                uint next = (at + ((op & 0xc7) == 0xc7 ? 1u : 3u)) & 0xffff;
                uint s = M.Register("SP");
                M.Step();
                // A call (or an interrupt taken on the way) added a frame: run until it returns.
                if (M.Frames().Count > before) { Start(M, before + 1); resume = false; if (call) { stepS = s; stepNext = next; inner.Clear(); runGone = false; } return null; }
                Stop(M, StepReason(M));
                return null;
            }
            case "stepOut":
            {
                int n = M.Frames().Count;
                if (n == 0) { M.Step(); Stop(M, StepReason(M)); return null; }
                Start(M, n);
                return null;
            }
            case "breakpoints":
            {
                breakpoints = (args["addresses"] as JsonArray ?? []).Select(x => (uint)(x!.GetValue<double>()) & 0xffff).Distinct().ToArray();
                ApplyBreakpoints(M);
                return null;
            }
            case "watchReads":
            {
                // Stop as soon as an instruction reads one of these bytes (a BASIC line being run).
                var list = (args["addresses"] as JsonArray ?? []).Select(x => (uint)(x!.GetValue<double>()) & 0xffff).Distinct().ToArray();
                Native.g850_debug_watch_reads(M.Handle, list.Length == 0 ? null : list, list.Length, Int(args, "after", -1));
                return null;
            }
            case "registers": return Registers(M);
            case "setRegister":
                M.SetRegister(Str(args, "name"), (uint)Int(args, "value"));
                return Registers(M);
            case "read":
                return new JsonObject { ["data"] = Convert.ToBase64String(M.Read(Int(args, "address"), Int(args, "length"))) };
            case "write":
            {
                var data = Convert.FromBase64String(Str(args, "data"));
                if (!M.Write(Int(args, "address"), data)) throw new InvalidOperationException(Lang.L($"{Int(args, "address"):X4}h から {data.Length} バイトは RAM（0000h〜7FFFh）ではないため書き込めません。", $"{data.Length} bytes from {Int(args, "address"):X4}h are not all RAM (0000h-7FFFh) and cannot be written."));
                SendFrame(M, true);
                return null;
            }
            case "callstack":
                return new JsonArray([.. M.Frames().Select(f => (JsonNode)new JsonObject { ["site"] = f.Site, ["target"] = f.Target, ["sp"] = f.Sp, ["interrupt"] = f.Interrupt })]);
            case "key":
                M.Key(Str(args, "name"), Bool(args, "down", true));
                return null;
            case "tap": M.Tap(Str(args, "name")); return null;
            case "type": return new JsonObject { ["skipped"] = M.Type(Str(args, "text")) };
            case "releaseKeys": M.ReleaseKeys(); return null;
            case "screen": return Screen(M, M.Pixels(), true);
            case "audio":
            {
                // ブザーの音（48 kHz、モノラル、16 ビット）を、前に取り出してからの分だけ返す。核は 1 秒分までためる。
                var buf = new short[48000];
                int n = Native.g850_audio(M.Handle, buf, buf.Length);
                var bytes = new byte[n * 2];
                Buffer.BlockCopy(buf, 0, bytes, 0, n * 2);
                return new JsonObject { ["samples"] = n, ["data"] = Convert.ToBase64String(bytes) };
            }
            case "disassemble": return Disassemble(M, Int(args, "address"), Int(args, "count", 16), Int(args, "before", 0));
            case "state.save": return new JsonObject { ["data"] = Convert.ToBase64String(M.SaveState()) };
            case "state.load":
                Halt(M); ForgetCall(M);
                M.LoadState(Convert.FromBase64String(Str(args, "data")));
                SendFrame(M, true);
                return null;
            case "state.loadFile": Halt(M); ForgetCall(M); LoadStateFile(M, Str(args, "path")); SendFrame(M, true); return Info(M);
            case "area":
                return M.MachineCodeArea() is { } area ? new JsonObject { ["start"] = area.Start, ["size"] = area.Size } : null;
            case "reserve": return Reserve(M, Int(args, "size"));
            case "call":
            {
                // As BASIC's CALL does: the routine returns with RET to an address it never runs
                // (0066h, the NMI's, which the machine has no use for).
                Halt(M);
                int entry = Int(args, "entry") & 0xffff;
                const int back = 0x0066;
                var saved = Machine.RegisterIds.Keys.ToDictionary(name => name, name => M.Register(name));
                bool halted = (Native.g850_debug_status(M.Handle) & 2) != 0;
                if (Native.g850_debug_call(M.Handle, entry, back) == 0) throw new InvalidOperationException(Lang.L("呼び出せません（電源 OFF）。", "Cannot call (the power is off)."));
                beforeCall ??= (saved, halted);
                // Registers given for the call (A, HL, ...) are set after the jump.
                if (args["registers"] is JsonObject given)
                    foreach (var (name, value) in given) if (name.ToUpperInvariant() is not ("PC" or "SP")) M.SetRegister(name, (uint)Int(given, name));
                returnAddress = back; called = true;
                ApplyBreakpoints(M);
                return new JsonObject { ["returnAddress"] = back };
            }
            case "run":
            {
                // Unpaced: until keys are typed (+settle), a breakpoint, a return, or the cycles run out.
                Halt(M);
                called = false;
                var (reason, ran) = RunFast(M, (long)(args["cycles"]?.GetValue<double>() ?? M.CpuHz * 10.0), Int(args, "settle", 0), Bool(args, "untilTyped", false));
                var result = new JsonObject { ["reason"] = reason, ["cycles"] = ran, ["pc"] = (int)M.Register("PC") };
                if (reason == "return") result["registers"] = Returned(M);
                if (reason == "read") result["address"] = Native.g850_debug_read_hit(M.Handle);
                SendFrame(M, true);
                return result;
            }
            case "mode":
            {
                var (busy, run, pro) = M.Mode();
                return new JsonObject { ["busy"] = busy, ["run"] = run, ["pro"] = pro };
            }
            case "status": return new JsonObject { ["running"] = running, ["cycles"] = M.Cycles };
            default: throw new ArgumentException(Lang.L($"不明なコマンド: {cmd}", $"Unknown command: {cmd}"));
        }
    }

    static JsonObject Info(Machine m) => new()
    {
        ["family"] = m.Family, ["romKB"] = m.Rom.Length / 1024, ["pages"] = Native.g850_rom_banks(m.Handle), ["cpuHz"] = m.CpuHz,
        ["width"] = 144, ["height"] = m.Rows, ["basicKey"] = m.BasicKey, ["lcdModes"] = LcdModes()
    };

    static JsonObject Registers(Machine m)
    {
        var o = new JsonObject();
        foreach (var name in Machine.RegisterIds.Keys) o[name] = m.Register(name);
        foreach (var name in Machine.ReadOnlyIds.Keys) o[name] = m.Register(name);
        int status = Native.g850_debug_status(m.Handle);
        o["off"] = (status & 1) != 0; o["halt"] = (status & 2) != 0;
        o["cycles"] = m.Cycles;
        return o;
    }

    // From a cold start (RAM cleared) to BASIC's RUN mode prompt, as a person would: the ROM
    // asks "MEMORY CLEAR O.K.?" (answered Y), then the BASIC key brings RUN.
    static JsonObject Boot(Machine m, JsonObject args)
    {
        Halt(m); ForgetCall(m);
        m.ReleaseKeys();
        m.ClearRam();
        Native.g850_reset(m.Handle);
        Native.g850_debug_clear_frames(m.Handle);
        RunFast(m, m.CpuHz * 2, 0, false);
        var log = new StringBuilder();
        for (int attempt = 0; attempt < 10; attempt++)
        {
            var (busy, run, _) = m.Mode();
            string text = m.ScreenText();
            log.AppendLine($"[{attempt}] {text.Replace("\n", " / ")}");
            if (run && !busy && text.Contains('>')) break;
            if (text.Contains("MEMORY CLEAR", StringComparison.Ordinal)) m.Type("Y");
            else if (run && !busy) m.Tap("CLS");
            else m.Tap(m.BasicKey);
            RunFast(m, m.CpuHz * 4, m.CpuHz / 2, true);
        }
        SendFrame(m, true);
        var mode = m.Mode();
        var result = new JsonObject { ["run"] = mode.Run, ["pro"] = mode.Pro, ["screen"] = m.ScreenText(), ["log"] = log.ToString() };
        if (!mode.Run) throw new InvalidOperationException(Lang.L("BASIC の RUN モードになりませんでした。画面: ", "BASIC's RUN mode was not reached. Screen: ") + m.ScreenText().Replace("\n", " / "));
        return result;
    }

    // Sizes the machine-code area with the monitor's USER (0100h up to 0100h+size-1; size 0 gives it
    // back), then the BASIC key back to BASIC. The ROM moves the files and the program up.
    static JsonObject Reserve(Machine m, int size)
    {
        Halt(m);
        var (busy, run, pro) = m.Mode();
        if (busy) throw new InvalidOperationException(Lang.L("BASIC のプログラムの実行中です。", "A BASIC program is running."));
        if (!run && !pro) throw new InvalidOperationException(Lang.L("機械語の領域の確保は BASIC の RUN か PRO モードで行います。", "The machine-code area is reserved in BASIC's RUN or PRO mode."));
        if (size < 0 || 0x100 + size > 0x7700) throw new ArgumentException(Lang.L("大きすぎます。", "Too large."));
        m.Tap("CLS");
        m.Type($"MON\nUSER{0x100 + size - 1:X4}\n");
        RunFast(m, m.CpuHz * 5, m.CpuHz / 2, true);
        string said = m.ScreenText();
        m.Tap(m.BasicKey);
        RunFast(m, m.CpuHz * 3, m.CpuHz / 2, true);
        if (m.MachineCodeArea() is not { } area || area.Size != size) throw new InvalidOperationException(Lang.L($"機械語の領域を {size:X}h バイト確保できませんでした。モニタの画面: ", $"Could not reserve {size:X}h bytes for machine code. The monitor showed: ") + said.Replace("\n", " / "));
        SendFrame(m, true);
        return new JsonObject { ["start"] = area.Start, ["size"] = area.Size, ["screen"] = m.ScreenText() };
    }

    // The PC-G850 emulator's state file (*.g850state): JSON with the core's snapshot (RAM included) in Data.
    static void LoadStateFile(Machine m, string path)
    {
        var json = JsonNode.Parse(File.ReadAllText(path)) as JsonObject ?? throw new InvalidDataException(Lang.L("状態ファイルの形式が違います。", "Not a state file."));
        var data = Convert.FromBase64String(json["Data"]?.GetValue<string>() ?? throw new InvalidDataException(Lang.L("状態ファイルに Data がありません。", "The state file has no Data.")));
        m.LoadState(data);
    }

    // Instructions from `address`, with `before` of them ahead of it. Going back means
    // guessing where an instruction starts: decode from further back and keep the
    // run that lands exactly on `address`.
    static JsonArray Disassemble(Machine m, int address, int count, int before)
    {
        address &= 0xffff;
        count = Math.Clamp(count, 1, 2000);
        var result = new List<DecodedLine>();
        if (before > 0)
        {
            // Of the starts that decode into a run ending exactly at `address`, the one giving the most lines.
            List<DecodedLine> best = [];
            for (int back = Math.Min(address, before * 4); back > 0; back--)
            {
                var aligned = Decode(m, address - back, back + 4).TakeWhile(l => l.Address < address).ToList();
                int end = aligned.Count == 0 ? -1 : aligned[^1].Address + aligned[^1].Bytes.Length;
                if (end == address && aligned.Count > best.Count) best = aligned;
                if (best.Count >= before) break;
            }
            result.AddRange(best.TakeLast(before));
        }
        int length = Math.Min(count * 4 + 4, 0x10000 - address);
        result.AddRange(Decode(m, address, length).Take(count));
        return new JsonArray([.. result.Select(l => (JsonNode)new JsonObject
        {
            ["address"] = l.Address,
            ["bytes"] = Convert.ToHexString(l.Bytes),
            ["text"] = (l.Mnemonic + " " + string.Join(",", l.Operands)).Trim(),
            ["target"] = l.BranchTarget
        })]);
    }

    static List<DecodedLine> Decode(Machine m, int address, int length)
    {
        if (length <= 0) return [];
        var bytes = m.Read(address, length);
        var image = InputImage.Read(bytes, InputFormat.Raw, address);
        var lines = new Disassembler().Disassemble(image, new DisassemblerOptions { GenerateLabels = false }).Lines;
        // The last line may be cut off by the end of what was read.
        return lines.Count > 1 ? lines.Take(lines.Count - 1).ToList() : [.. lines];
    }

    static void Send(JsonObject message)
    {
        var bytes = Encoding.UTF8.GetBytes(message.ToJsonString() + "\n");
        lock (writeLock) { stdout.Write(bytes); stdout.Flush(); }
    }
}
