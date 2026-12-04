/* Adds up a table, keeps the largest number, and shows the result.
   Made for trying the debugger: a function, an array, a struct, globals and locals. */
#include <stdio.h>

struct result {
    int sum;
    unsigned char largest;
    long square;
};

unsigned char table[5] = {3, 1, 4, 1, 5};
struct result answer;
int calls;

int add(int a, int b)
{
    int c;
    calls++;
    c = a + b;
    return c;
}

int main(void)
{
    int i;
    int total = 0;
    answer.largest = 0;
    for (i = 0; i < 5; i++) {
        total = add(total, table[i]);
        if (table[i] > answer.largest) answer.largest = table[i];
    }
    answer.sum = total;
    answer.square = (long)total * total;
    printf("SUM=%d MAX=%d\n", answer.sum, answer.largest);
    printf("SQUARE=%ld\n", answer.square);
    return 0;
}
