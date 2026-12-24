# §F73: A forecast moved far ahead left itself behind

Shipped in "Bottles: fix the past" (BOTTLE_SPEC §4). A forecast bottle set for later now
stores the time it had (`movedFrom`), and the forecast there gives way
however far it moved. Before, at 2:00 PM moving the 4:05 PM bottle to
7:25 PM left a 4:10 PM that counted as given.
