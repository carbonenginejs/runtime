# The schema-removal plan's standing gate for one snapshot (.agents plan "unified 5e-9", § 8). Run after the
# snapshot's build (snapshot.ps1). Writes into $Out, tagged $Tag: D1, D2, the registry probes, the corpus proof (events
# in 16 shards, scan in 4), the character proof and the round trip (4 shards). Needs tools-core on 5510. Reads only the
# snapshot's own npm/dist, so it takes no BUILD.lock. One node process at a time, each capped at 4 GB of heap, so a
# gate never presses the machine's memory.
#   powershell -File scripts/graph/gate.ps1 -Snapshot C:\cjs-snap\<name> -Tag <tag> -Out <dir>
param([string]$Snapshot, [string]$Tag, [string]$Out)
Set-Location $Snapshot
New-Item -ItemType Directory -Force $Out | Out-Null
if (-not $env:CARBON_ROOT) { throw 'Set CARBON_ROOT to the Carbon checkout; the dumps read its sources.' }
$env:CJS_DIST = 'npm/dist'
$heap = '--max-old-space-size=4096'
node $heap scripts/dump-class-info.js "$Out\D1-$Tag.json" *> "$Out\D1-$Tag.log"; "D1 exit $LASTEXITCODE"
node $heap scripts/dump-schema-answers.js "$Out\D2-$Tag.json" *> "$Out\D2-$Tag.log"; "D2 exit $LASTEXITCODE"
node $heap scripts/graph/graph-schema-probes.mjs "$Snapshot/npm/dist" "$Out\probes-$Tag.json" *> "$Out\probes-$Tag.log"; "probes exit $LASTEXITCODE"
Remove-Item Env:CJS_GRAPH_DIST -ErrorAction SilentlyContinue
# The events proof holds its traces per shard; sixteen shards keep each under the 4 GB heap (eight did not).
foreach ($run in @(@('events', 16), @('scan', 4)))
{
  $mode = $run[0]; $shards = $run[1]
  foreach ($i in 0..($shards - 1))
  {
    # Shard 5 of the events proof holds a file that needs more than 4 GB; it runs at 8 GB, alone, as every node here.
    $h = if ($mode -eq 'events' -and $i -eq 5) { '--max-old-space-size=8192' } else { $heap }
    node $h scripts/graph/graph-corpus-proof.mjs eve $i $shards "$Out\corpus-$mode-$Tag-$i.json" $mode 1 > "$Out\corpus-$mode-$Tag-$i.log" 2> "$Out\corpus-$mode-$Tag-$i.err"
    "corpus $mode $i/$shards exit $LASTEXITCODE $(Get-Date -Format s)"
  }
}
node $heap scripts/graph/graph-character-proof.mjs eve "$Out\char-$Tag.json" *> "$Out\char-$Tag.log"; "char exit $LASTEXITCODE"
foreach ($i in 0..3)
{
  node $heap scripts/graph/graph-round-trip.mjs "$Snapshot/npm/dist" eve $i 4 "$Out\rt-$Tag-$i.jsonl" > "$Out\rt-$Tag-$i.log" 2> "$Out\rt-$Tag-$i.err"
  "round trip $i exit $LASTEXITCODE $(Get-Date -Format s)"
}
