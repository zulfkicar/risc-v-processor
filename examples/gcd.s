.text
.globl main
main:
    li a0, 48
    li a1, 18

# Repeated subtraction leaves the GCD in a0.
.Ltest:
    beq a0, a1, done
    blt a0, a1, .Lswap
    sub a0, a0, a1
    j .Ltest
.Lswap:
    sub a1, a1, a0
    j .Ltest

done:
    sw a0, 0(zero)
