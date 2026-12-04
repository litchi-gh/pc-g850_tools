/*
 * pc-g850-c.h: PC-G850 の本体内蔵の C の関数と定数を宣言したヘッダーです。
 * VS Code の C/C++ 拡張の IntelliSense が NULL や printf を「定義されていない」と言わないためのもので、
 * 本体には送りません（本体の C は #include なしでこれらを使えます）。
 * 関数の名前は ROM の関数名の表、引数の形は docs/manual/07_C_LANGUAGE.md によります。
 * beep と hdcopy は引数の意味を確かめていません。
 *
 * The functions and constants of the PC-G850's built-in C, for the IntelliSense of the C/C++ extension only:
 * it does not go to the machine. Made by the PC-G850 extension's "Set Up IntelliSense for the Built-in C".
 */
#ifndef PC_G850_BUILTIN_C_H
#define PC_G850_BUILTIN_C_H

/* 初めから定義されているもの */
#define NULL 0
#define EOF (-1)
typedef int FILE;

/* ストリーム: キーボード、画面、プリンタ、11 ピンのシリアル（半二重、全二重） */
extern FILE *stdin, *stdout, *stdprn, *stdaux, *stdaux1;

/* 標準入出力 */
int getc(FILE *stream);
int getchar(void);
int fgetc(FILE *stream);
char *gets(char *s);
char *fgets(char *s, int n, FILE *stream);
int scanf(const char *format, ...);
int fscanf(FILE *stream, const char *format, ...);
int sscanf(const char *s, const char *format, ...);
int putc(int c, FILE *stream);
int putchar(int c);
int fputc(int c, FILE *stream);
int puts(const char *s);
int fputs(const char *s, FILE *stream);
int printf(const char *format, ...);
int fprintf(FILE *stream, const char *format, ...);
int sprintf(char *s, const char *format, ...);
int fflush(FILE *stream);
void clearerr(FILE *stream);

/* 文字の判定と変換 */
int isalnum(int c);
int isalpha(int c);
int iscntrl(int c);
int isdigit(int c);
int isgraph(int c);
int islower(int c);
int isprint(int c);
int ispunct(int c);
int isspace(int c);
int isupper(int c);
int isxdigit(int c);
int tolower(int c);
int toupper(int c);

/* 文字列とメモリ */
char *strcat(char *s1, const char *s2);
char *strchr(const char *s, int c);
int strcmp(const char *s1, const char *s2);
char *strcpy(char *s1, const char *s2);
int strlen(const char *s);
void *calloc(unsigned n, unsigned size);
void *malloc(unsigned size);
void free(void *ptr);

/* 数学（角度の単位は angle で決める） */
int abs(int x);
double sin(double x);
double cos(double x);
double tan(double x);
double asin(double x);
double acos(double x);
double atan(double x);
double sinh(double x);
double cosh(double x);
double tanh(double x);
double asinh(double x);
double acosh(double x);
double atanh(double x);
double exp(double x);
double log(double x);
double log10(double x);
double pow(double x, double y);
double sqrt(double x);

/* ハードウェア */
int miniget(void);
void miniput(char byte);
FILE *fopen(const char *path, const char *type);
int fclose(FILE *stream);
int feof(FILE *stream);
unsigned long flof(FILE *stream);
int pioget(void);
void pioput(char byte);
void pioset(char byte);
unsigned char inport(unsigned char port);
void outport(unsigned char port, unsigned char byte);
unsigned char peek(unsigned adr);
void poke(unsigned adr, unsigned char byte);
unsigned call(unsigned adr, void *arg_HL);

/* グラフィック（左上が (0, 0)、144 × 48 ドット） */
int pset(int x, int y, int reverse);
int preset(int x, int y);
int point(int x, int y);
int line(int x, int y, int x2, int y2, int reverse, unsigned short mask, int rectangle);
int circle(int x, int y, int r, double start, double end, double ratio, int reverse, unsigned short fill);
int paint(int x, int y, unsigned short kind);
int gcursor(int x, int y);
void gprint(const char *image);

/* その他 */
void abort(void);
void exit(int status);
void angle(unsigned n);
void breakpt(void);
void clrscr(void);
void gotoxy(unsigned x, unsigned y);
int getch(void);
int kbhit(void);
/* 引数 3 つでコンパイルできる（意味は確かめていない） */
void beep(int a, int b, int c);
/* 正しい引数は分かっていない */
void hdcopy();

#endif
