/* Writes HELLO G850! and 6 * 7 with printf, and waits for a key (z88dk, -clib=g850b). */
#include <stdio.h>
#include <conio.h>

int main(void)
{
    int answer = 6 * 7;
    printf("HELLO G850!\n");
    printf("6*7=%d\n", answer);
    printf("PRESS A KEY\n");
    getch();
    return 0;
}
