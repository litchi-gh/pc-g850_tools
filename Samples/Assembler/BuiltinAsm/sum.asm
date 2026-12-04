; syntax: builtin
; SUM: ADD 1+2+...+N (N AT NUM) AND PUT IT AT SUM (16 BITS).
; NO LINE NUMBERS: THEY ARE GIVEN 10, 20 ... WHEN THE LINES GO INTO TEXT.
        ORG     0100H
START:  LD      A,(NUM)
        LD      B,A
        LD      HL,0
        LD      D,0
        OR      A
        JR      Z,DONE
LOOP:   LD      E,B
        ADD     HL,DE
        DJNZ    LOOP
DONE:   LD      (SUM),HL
        RET
NUM:    DB      10
SUM:    DW      0
        END
