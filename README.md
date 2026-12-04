# CSARCH2-CaseProject2

Youtube Video link: https://youtu.be/BD_gMGTzVoA

## Analysis of Results

### Decimal-to-binary64 conversion

The conversion results show how IEEE 754 binary64 represents a value using one sign bit, 11 exponent bits, and 52 fraction bits. In C04 and C05, `0` produces `0x0000000000000000`, while `-0` produces `0x8000000000000000`. The two values compare as equal, but their encodings differ in the sign bit.

C08 and C09 show the boundary between subnormal and normal numbers. The decimal input `2.225073858507201e-308` produces `0x000FFFFFFFFFFFFF`, the largest positive subnormal. The input `2.2250738585072014e-308` produces `0x0010000000000000`, the smallest positive normal. Moving from the first to the second changes the exponent field from zero to one and resets all 52 fraction bits to zero.

### Rounding methods

| Case | Input | Precision | Chopping | Toward +∞ | Toward −∞ | Nearest, ties to even |
|---|---|---|---|---|---|---|
| R03 | `12.25` | 3 decimal digits | `12.2` | `12.3` | `12.2` | `12.2` |
| R04 | `12.35` | 3 decimal digits | `12.3` | `12.4` | `12.3` | `12.4` |
| R05 | `-36.6265` | 4 decimal digits | `-36.62` | `-36.62` | `-36.63` | `-36.63` |
| R13 | `1.1011` | 4 binary bits | `1.101` | `1.110` | `1.101` | `1.110` |

R03 and R04 show why a discarded `5` can produce different rounding decisions. For `12.25`, the even final digit is `12.2`. For `12.35`, its `12.4`. R13 shows the same rule in binary. The choices are `1.101` and `1.110`, and the latter has an even final bit of `0`.

R05 shows how the sign affects directed rounding. Chopping `-36.6265` gives `-36.62`, which is closer to zero. Rounding toward positive infinity gives the same result because `-36.62` is the better choice. Rounding toward negative infinity gives `-36.63`, the smaller choice.

### Addition using guard, round, and sticky bits

In A01, the calculator adds `1.5 + 0.25` by aligning the binary operands as `1.10 + 0.01` (base-2). The sum is `1.11`(base-2), or `1.75`, with hexadecimal encoding `0x3FFC000000000000`. The guard, round, and sticky bits (GRS) are `000`, so the sum is exact at binary64 precision.

A16 shows what happens when the exact sum is halfway between two values. The hexadecimal operands are `3FF0000000000001` and `3CA0000000000000`. The second operand represents `2^-53`, exactly half the gap between the first operand and the next larger binary64 value. The trace gives GRS `100`. The last retained bit is `1`, ties-to-even increments the significand. The result is `0x3FF0000000000002`, displayed as `1.0000000000000004`.

### Multiplication using guard, round, and sticky bits

M01 uses the same operands as A01. Multiplying `1.5 × 0.25` gives `0.375`, or `0x3FD8000000000000`. In binary, multiplying `1.1` (base-2) by `2^-2` moves the binary point two places to the left, giving `0.011` (base-2). The product is representable, so GRS is `000`.

M14 and M16 show how ties-to-even behaves near zero. Both cases multiply a subnormal by `0.5` and produce GRS `100`, but their final results differ.

| Case | First operand in IEEE hex | Exact product | Rounded result in IEEE hex |
|---|---|---|---|
| M14 | `0000000000000001` | Half of the smallest positive subnormal | `0000000000000000` |
| M16 | `0000000000000003` | One and a half times the smallest positive subnormal | `0000000000000002` |

In M14, the exact product lies halfway between zero and the smallest positive subnormal. Zero has an even low bit, so the product rounds to zero. In M16, the exact product lies halfway between the encodings ending in `1` and `2`. The encoding ending in `2` has an even low bit, so the calculator rounds upward. Together, these cases show why the calculator checks both the discarded bits and the last retained bit when rounding a halfway result.