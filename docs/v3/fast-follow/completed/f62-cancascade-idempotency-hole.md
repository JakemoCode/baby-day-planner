# §F62: cold-start cascade could re-fire forever

Moot: **PR #303** replaced the cold-start predicate; `canCascade` now
compares the same computed times the rule writes, so an unplaceable seed
converges.
