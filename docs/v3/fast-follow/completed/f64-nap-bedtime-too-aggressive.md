# §F64: nap to bedtime substitution fired too early

Shipped in **PR #251**: a nap that would end past the threshold is
dropped and bedtime starts no earlier than `earliestBedtime` (ADR-0002).
