# §F90: the forecast bedtime could land inside a logged nap

Shipped. The sleep cascade now reads every logged nap before it places a
forecast bedtime, and counts bedtime from the latest logged nap's end
(ENGINE_SPEC R3.1). Before, it stopped at the first forecast nap that
crossed the threshold, or resumed from the earlier of two naps logged out
of slot order, so bedtime could start while a logged nap was running.
