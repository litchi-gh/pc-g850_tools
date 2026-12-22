using G850Assembler;

namespace G850RomDump;

/// <summary>
/// The machine code that runs on the pocket computer. Each run (G100) asks for the page with the ROM's A=xx prompt
/// (and on the 8 KiB models for the address with HL=xxxx), copies that part of the ROM to RAM, writes a tag in front
/// of it, and moves on to the next part. The monitor's W command then sends the tag and the copy as Intel HEX.
/// </summary>
public static class HelperProgram
{
    public const int Origin = 0x0100;
    /// <summary>The first byte of the tag.</summary>
    public const byte TagMark = 0x52;
    /// <summary>The fourth byte of the tag is page ^ high byte of the address ^ this.</summary>
    public const byte TagCheck = 0x5a;

    public static string Source(PocketModel model)
    {
        string ask = model.SmallRam ? """
                    LD HL,(SRC)
                    CALL HLOUT          ; shows HL=xxxx; the typed value comes back in HL
                    LD A,H
                    AND 0F0H            ; C000h, D000h, E000h or F000h
                    OR 0C0H
                    LD (SRC+1),A

            """ : "";
        return $"""
            ; RomDump helper for {model.Name}
            ; Copies part of a ROM page (C000h-FFFFh) to RAM so that the monitor can send it with W.
            PORT    EQU 0{model.BankPort:X2}H       ; ROM page port
            KEEP    EQU 0{model.KeepBits:X2}H       ; bits of the old port value kept
            BMASK   EQU 0{model.BankMask:X2}H       ; bits of the page number
            BUF     EQU 0{model.Buffer:X4}H
            SIZE    EQU 0{model.ChunkSize:X4}H
            TAG     EQU BUF-4
            AOUT    EQU 0BD09H          ; shows A=xx; the typed value comes back in A
            HLOUT   EQU 0BD0FH
                    ORG 0{Origin:X4}H
            START:  LD A,(BANK)
                    CALL AOUT
                    LD (BANK),A
            {ask}        LD HL,TAG           ; tag: 52h, page, high byte of the address, check
                    LD (HL),0{TagMark:X2}H
                    INC HL
                    LD A,(BANK)
                    LD (HL),A
                    INC HL
                    LD A,(SRC+1)
                    LD (HL),A
                    INC HL
                    LD B,A
                    LD A,(BANK)
                    XOR B
                    XOR 0{TagCheck:X2}H
                    LD (HL),A
                    LD A,(BANK)
                    AND BMASK           ; only the page bits of the port
                    LD B,A
                    DI
                    IN A,(PORT)
                    PUSH AF
                    AND KEEP
                    OR B
                    OUT (PORT),A
                    LD HL,(SRC)
                    LD DE,BUF
                    LD BC,SIZE
                    LDIR
                    POP AF
                    OUT (PORT),A
                    EI
                    LD A,(SRC+1)        ; next part, and after F000h the next page
                    ADD A,0{model.ChunkSize >> 8:X2}H
                    JR NC,SAME
                    LD HL,BANK
                    INC (HL)
                    LD A,0C0H
            SAME:   LD (SRC+1),A
                    RET
            BANK:   DB 0
            SRC:    DW 0C000H

            """.Replace("\r\n", "\n");
    }

    public static AssemblyResult Assemble(PocketModel model) => new Assembler().AssembleText(Source(model), null, "romdump.asm");

    /// <summary>The helper as Intel HEX, for the monitor's R command.</summary>
    public static string IntelHex(PocketModel model) => G850RomDump.IntelHex.Format(Assemble(model).Blocks(), 16);

    /// <summary>The most pages one run of the automatic helper may list.</summary>
    public const int MaxAutoPages = 128;

    /// <summary>
    /// The automatic helper. One run (G100) sends every page in the list, part by part with the tag in front, as Intel
    /// HEX in the same form as the monitor's W of the manual helper (so the records say TAG and BUF as their addresses),
    /// and then the 64 bytes at 0000h when asked, with no more typing. It does not copy: with interrupts off it shows
    /// the page at C000h and sends from there with the ROM's own SIO routines, which live in page 0 at 8000h-BFFFh and
    /// so stay in view. The entries are the ones the monitor's W calls (BCE8h open, BFAFh one character, BCEBh close)
    /// and are the same on the PC-G850V and the PC-E220. BREAK stops it.
    /// </summary>
    public static string AutoSource(PocketModel model, IReadOnlyList<int> pages)
    {
        if (pages.Count > MaxAutoPages) throw new ArgumentException($"一度に送れるのは {MaxAutoPages} 頁までです", nameof(pages));
        if (pages.Any(p => p < 0 || p >= model.MaxPages)) throw new ArgumentException($"{model.Name} の頁は 00〜{model.MaxPages - 1:X2} です", nameof(pages));
        string list = string.Join(",", pages.Select(p => $"0{p:X2}H").Append("0FFH"));
        return $"""
            ; RomDump automatic helper for {model.Name}
            ; Sends the listed ROM pages (and the RAM at 0000h-003Fh) as Intel HEX, like the monitor's W.
            PORT    EQU 0{model.BankPort:X2}H        ; ROM page port
            KEEP    EQU 0{model.KeepBits:X2}H        ; bits of the old port value kept
            BMASK   EQU 0{model.BankMask:X2}H        ; bits of the page number
            BUF     EQU 0{model.Buffer:X4}H        ; the addresses written in the records
            SIZE    EQU 0{model.ChunkSize:X4}H
            TAG     EQU BUF-4
            SIOOPEN EQU 0BCE8H          ; the same calls as the monitor's W
            SIOCLOS EQU 0BCEBH
            SIOPUTB EQU 0BFAFH          ; sends A, keeps BC, DE and HL; carry = BREAK
                    ORG 0{Origin:X4}H
            ; Checks itself first: when R stopped half way, the rest is not what was sent. SUMV is the sum of the
            ; bytes from BODY to the end, given by the PC when it assembles (a second pass).
            START:  CALL SIOOPEN
                    LD HL,BODY
                    LD BC,ENDP-BODY
                    LD DE,0
            CSUM:   LD A,E
                    ADD A,(HL)
                    LD E,A
                    JR NC,CSUM1
                    INC D
            CSUM1:  INC HL
                    DEC BC
                    LD A,B
                    OR C
                    JR NZ,CSUM
                    LD HL,SUMV
                    OR A
                    SBC HL,DE
                    JR Z,BODY
                    LD HL,NGMSG         ; tell the PC and stop
            NG1:    LD A,(HL)
                    OR A
                    JR Z,NG2
                    CALL SIOPUTB
                    JR C,NG2
                    INC HL
                    JR NG1
            NG2:    CALL SIOCLOS
                    RET
            NGMSG:  DB "{NgLine}",0DH,0AH,1AH,0

            BODY:   LD (SAVESP),SP
                    IN A,(PORT)
                    LD (ORIG),A
                    LD HL,IDMSG         ; first a line with the list: #ROMDUMP 13 14 15
                    CALL PSTR
                    LD HL,LIST
            IDL:    LD A,(HL)
                    CP 0FFH
                    JR Z,IDE
                    LD A,' '
                    CALL PUT
                    LD A,(HL)
                    CALL HEX
                    INC HL
                    JR IDL
            IDE:    CALL CRLF
                    LD HL,LIST
            NEXTP:  LD A,(HL)           ; next page in the list, FFh = end
                    CP 0FFH
                    JR Z,BASE
                    INC HL
                    LD (LISTP),HL
                    LD (PAGE),A
                    LD HL,0C000H
                    LD (SRC),HL
            PART:   LD HL,TAGB         ; tag: 52h, page, high byte of the address, check
                    LD (HL),0{TagMark:X2}H
                    INC HL
                    LD A,(PAGE)
                    LD (HL),A
                    INC HL
                    LD A,(SRC+1)
                    LD (HL),A
                    INC HL
                    LD B,A
                    LD A,(PAGE)
                    XOR B
                    XOR 0{TagCheck:X2}H
                    LD (HL),A
                    LD HL,TAG
                    LD (RADR),HL
                    LD HL,TAGB
                    LD DE,4
                    CALL SEND
                    LD A,(PAGE)         ; show the page at C000h and send from there
                    AND BMASK           ; only the page bits of the port
                    LD B,A
                    LD A,(ORIG)
                    AND KEEP
                    OR B
                    DI
                    OUT (PORT),A
                    LD HL,BUF
                    LD (RADR),HL
                    LD HL,(SRC)
                    LD DE,SIZE
                    CALL SEND
                    CALL BACK
                    CALL ENDREC
                    LD A,(SRC+1)        ; next part of the page
                    ADD A,0{model.ChunkSize >> 8:X2}H
                    LD (SRC+1),A
                    JR NC,PART
                    LD HL,(LISTP)
                    JR NEXTP
            BASE:   LD A,1              ; always the base (kept so that the bytes stay those tried on the machine)
                    OR A
                    JR Z,DONE
                    LD HL,0             ; the RAM at 0000h-003Fh (g800's base.txt)
                    LD (RADR),HL
                    LD DE,40H
                    CALL SEND
                    CALL ENDREC
            DONE:   LD A,1AH            ; end of file
                    CALL PUT
            STOP:   CALL BACK
                    CALL SIOCLOS
                    RET
            BACK:   LD A,(ORIG)         ; the page the monitor had, interrupts on
                    OUT (PORT),A
                    EI
                    RET

            ; Sends DE bytes from HL as data records of up to 16 bytes, with the addresses from RADR.
            SEND:   LD A,D
                    OR E
                    RET Z
                    LD B,16
                    LD A,D
                    OR A
                    JR NZ,FULL
                    LD A,E
                    CP 16
                    JR NC,FULL
                    LD B,A
            FULL:   LD A,E
                    SUB B
                    LD E,A
                    JR NC,NOBOR
                    DEC D
            NOBOR:  LD A,':'
                    CALL PUT
                    LD C,0              ; checksum
                    LD A,B
                    CALL HEXS
                    LD A,(RADR+1)
                    CALL HEXS
                    LD A,(RADR)
                    CALL HEXS
                    LD A,(RADR)         ; next record address (SIOPUTB leaves A = 0)
                    ADD A,B
                    LD (RADR),A
                    JR NC,NOCAR
                    LD A,(RADR+1)
                    INC A
                    LD (RADR+1),A
            NOCAR:  XOR A
                    CALL HEXS
            DATA:   LD A,(HL)
                    CALL HEXS
                    INC HL
                    DJNZ DATA
                    XOR A
                    SUB C
                    CALL HEX
                    CALL CRLF
                    JR SEND
            ENDREC: LD HL,EOFREC        ; :00000001FF
                    CALL PSTR
                    JR CRLF
            PSTR:   LD A,(HL)           ; sends the string at HL up to 00h
                    OR A
                    RET Z
                    CALL PUT
                    INC HL
                    JR PSTR
            CRLF:   LD A,0DH
                    CALL PUT
                    LD A,0AH
            PUT:    CALL SIOPUTB
                    RET NC
                    LD SP,(SAVESP)      ; BREAK: back to the monitor
                    JP STOP
            HEXS:   PUSH AF             ; A as two hex digits, added to the checksum in C
                    ADD A,C
                    LD C,A
                    POP AF
            HEX:    PUSH AF
                    RRCA
                    RRCA
                    RRCA
                    RRCA
                    CALL NIB
                    POP AF
            NIB:    AND 0FH
                    ADD A,90H
                    DAA
                    ADC A,40H
                    DAA
                    JR PUT

            EOFREC: DB ":00000001FF",0
            IDMSG:  DB "{AutoIdPrefix}",0
            LIST:   DB {list}
            ENDP:                       ; the check covers BODY up to here; the work below changes while it runs
            SAVESP: DW 0
            LISTP:  DW 0
            RADR:   DW 0
            ORIG:   DB 0
            PAGE:   DB 0
            SRC:    DW 0C000H
            TAGB:   DS 4

            """.Replace("\r\n", "\n");
    }

    /// <summary>The first line the automatic helper sends: this, then its list of pages in hex ("#ROMDUMP 13 14 15").</summary>
    public const string AutoIdPrefix = "#ROMDUMP";
    /// <summary>The line the automatic helper sends instead when it finds itself broken (R did not load all of it).</summary>
    public const string NgLine = "#ROMDUMP NG";

    /// <summary>Assembles the automatic helper twice: the second time with the sum of its checked part (SUMV).</summary>
    public static AssemblyResult AssembleAuto(PocketModel model, IReadOnlyList<int> pages)
    {
        string source = AutoSource(model, pages);
        AssemblyResult Pass(long sum) => new Assembler().AssembleText(source, new AssemblerOptions { Origin = Origin, Defines = new Dictionary<string, long> { ["SUMV"] = sum } }, "romdump_auto.asm");
        var first = Pass(0);
        int body = (int)first.Symbols["BODY"] - Origin, end = (int)first.Symbols["ENDP"] - Origin;
        return Pass(first.Binary.AsSpan(body, end - body).ToArray().Sum(b => b) & 0xffff);
    }

    /// <summary>Reads the first line of the automatic helper: the pages it is about to send, or null when it is not that line.</summary>
    public static List<int>? ReadIdLine(string line)
    {
        var text = line.Trim();
        if (!text.StartsWith(AutoIdPrefix, StringComparison.Ordinal) || text == NgLine) return null;
        var pages = new List<int>();
        foreach (var item in text[AutoIdPrefix.Length..].Split(' ', StringSplitOptions.RemoveEmptyEntries))
        {
            if (!int.TryParse(item, System.Globalization.NumberStyles.HexNumber, null, out int page)) return null;
            pages.Add(page);
        }
        return pages;
    }

    public static string AutoIntelHex(PocketModel model, IReadOnlyList<int> pages) =>
        G850RomDump.IntelHex.Format(AssembleAuto(model, pages).Blocks(), 16);

    /// <summary>
    /// The bytes as lines for typing with the monitor's S command, 16 to a line like the D command, with the sum D shows
    /// in brackets (the last line's sum counts only the bytes of the helper).
    /// </summary>
    public static string TypingList(PocketModel model) => TypingList(Assemble(model).Binary);

    public static string TypingList(byte[] binary)
    {
        var lines = new List<string>();
        for (int i = 0; i < binary.Length; i += 16)
        {
            var row = binary.Skip(i).Take(16).ToArray();
            int sum = row.Sum(b => b) & 0xff;
            string bytes = string.Join(" ", row.Take(8).Select(b => b.ToString("X2"))) + (row.Length > 8 ? "  " + string.Join(" ", row.Skip(8).Select(b => b.ToString("X2"))) : "");
            lines.Add($"{Origin + i:X4}: {bytes,-48}  ({sum:X2})");
        }
        return string.Join(Environment.NewLine, lines);
    }

    /// <summary>The tag the helper writes for this page and address.</summary>
    public static byte[] MakeTag(int page, int sourceHigh) => [TagMark, (byte)page, (byte)sourceHigh, (byte)(page ^ sourceHigh ^ TagCheck)];

    /// <summary>Reads a tag; false when the bytes are not one.</summary>
    public static bool ReadTag(ReadOnlySpan<byte> tag, out int page, out int sourceHigh)
    {
        page = tag[1]; sourceHigh = tag[2];
        return tag[0] == TagMark && tag[3] == (byte)(page ^ sourceHigh ^ TagCheck);
    }
}
