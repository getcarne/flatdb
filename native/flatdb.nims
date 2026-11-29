# flatdb native addon build config (applies when compiling flatdb.nim).
# Opts out of boogie's OS signal layer (see boogie/crashsafe.nim);
# only the exit hook stays installed.
--define:boogieNoCrashHandlers
