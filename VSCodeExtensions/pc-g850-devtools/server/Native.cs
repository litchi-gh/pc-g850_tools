// Copied from pc-e500_tools/VSCodeExtensions/pc-e500-devtools/server/Native.cs (2026-12-01) and made over for g850core.dll.
using System.Reflection;
using System.Runtime.InteropServices;

namespace G850DebugServer;

/// <summary>
/// The PC-G850 emulator core (g850core.dll of the PC-G850 emulator, GPL-2.0-or-later).
/// It is not part of this program: it is loaded at run time from the emulator's folder.
/// エミュレータのコア g850core.dll（別配布、GPL）を実行時に読み込んで呼ぶ。
/// </summary>
internal static class Native
{
    const string Dll = "g850core";
    static IntPtr library;

    /// <summary>Loads the core from <paramref name="path"/> and checks it has the debugger API.</summary>
    internal static void Load(string path)
    {
        if (!File.Exists(path)) throw new FileNotFoundException(Lang.L($"g850core.dll が見つかりません: {path}", $"g850core.dll was not found: {path}"));
        library = NativeLibrary.Load(path);
        NativeLibrary.SetDllImportResolver(Assembly.GetExecutingAssembly(), (name, _, _) => name == Dll ? library : IntPtr.Zero);
        foreach (var export in new[] { "g850_debug_run", "g850_debug_step", "g850_debug_frames", "g850_debug_call", "g850_debug_halt", "g850_debug_watch_reads", "g850_debug_status", "g850_set_reg" })
            if (!NativeLibrary.TryGetExport(library, export, out _))
                throw new InvalidOperationException(Lang.L($"この g850core.dll にはデバッグ用の関数 {export} がありません。新しいエミュレータの g850core.dll を指定してください: {path}", $"This g850core.dll lacks the debugger function {export}. Give the g850core.dll of a newer emulator: {path}"));
        HasDuty = NativeLibrary.TryGetExport(library, "g850_pixels_duty", out _);
        HasScan = NativeLibrary.TryGetExport(library, "g850_pixels_scan", out _);
    }

    /// <summary>The core gives the share of time each dot was lit (g850_pixels_duty).</summary>
    internal static bool HasDuty { get; private set; }
    /// <summary>The core gives the share of the LCD's scans each dot was lit at (g850_pixels_scan; the emulator 0.2.0 and later).</summary>
    internal static bool HasScan { get; private set; }

    [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)] internal static extern IntPtr g850_create(byte[] rom, int size, int kind);
    [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)] internal static extern void g850_destroy(IntPtr m);
    [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)] internal static extern void g850_reset(IntPtr m);
    [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)] internal static extern uint g850_clock(IntPtr m);
    [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)] internal static extern ulong g850_cycles(IntPtr m);
    [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)] internal static extern int g850_rom_banks(IntPtr m);
    [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)] internal static extern void g850_key(IntPtr m, int code, int down);
    [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)] internal static extern void g850_release_keys(IntPtr m);
    [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)] internal static extern int g850_lcd_height(IntPtr m);
    [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)] internal static extern void g850_pixels(IntPtr m, [Out] byte[] pixels);
    // Both give 0-255 a dot for the time since the call before, and start counting again.
    [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)] internal static extern void g850_pixels_duty(IntPtr m, [Out] byte[] shades);
    [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)] internal static extern void g850_pixels_scan(IntPtr m, [Out] byte[] shades);
    [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)] internal static extern uint g850_symbols(IntPtr m);
    [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)] internal static extern int g850_symbol_count();
    [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)] internal static extern IntPtr g850_symbol_name(int i);
    [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)] internal static extern int g850_audio(IntPtr m, [Out] short[] data, int count);
    [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)] internal static extern uint g850_reg(IntPtr m, int id);
    [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)] internal static extern void g850_set_reg(IntPtr m, int id, uint value);
    [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)] internal static extern int g850_dump(IntPtr m, int address, [Out] byte[] data, int length);
    [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)] internal static extern int g850_write(IntPtr m, int address, byte[] data, int length);
    [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)] internal static extern int g850_memory(IntPtr m, byte[] data, int size, int write);
    [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)] internal static extern int g850_state_size(IntPtr m);
    [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)] internal static extern int g850_save(IntPtr m, [Out] byte[] data, int size);
    [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)] internal static extern int g850_load(IntPtr m, byte[] data, int size);
    [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)] internal static extern void g850_debug_breakpoints(IntPtr m, uint[]? list, int count);
    [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)] internal static extern int g850_debug_run(IntPtr m, int cycles, int flags, int depth);
    [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)] internal static extern int g850_debug_step(IntPtr m);
    [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)] internal static extern int g850_debug_frames(IntPtr m, [Out] uint[]? output, int max);
    [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)] internal static extern void g850_debug_clear_frames(IntPtr m);
    [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)] internal static extern int g850_debug_call(IntPtr m, int entry, int returnAddress);
    [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)] internal static extern void g850_debug_halt(IntPtr m, int on);
    [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)] internal static extern void g850_debug_watch_reads(IntPtr m, uint[]? list, int count, int after);
    [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)] internal static extern int g850_debug_read_hit(IntPtr m);
    [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)] internal static extern int g850_debug_status(IntPtr m);
}
