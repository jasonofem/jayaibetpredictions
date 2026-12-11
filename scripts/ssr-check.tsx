import { renderToString } from "react-dom/server";
import { buildDemoBoard } from "@/lib/engine/board";
import { runBacktest } from "@/lib/engine/backtest";
import { Matchday } from "@/components/Matchday";
import { SlipLab } from "@/components/SlipLab";
import { TrackRecord } from "@/components/TrackRecord";
import { ModelPage } from "@/components/ModelPage";
import { FixtureDetail } from "@/components/FixtureDetail";

const board = buildDemoBoard("2026-12-11");
const bt = runBacktest("2026-12-11", 14);
const noop = () => {};

const outs: [string, string][] = [];
outs.push(["Matchday", renderToString(<Matchday board={board} onSelect={noop} onQuickAdd={noop} added={new Set()} onOpenSlips={noop} onConnect={noop} />)]);
outs.push(["SlipLab", renderToString(<SlipLab pool={board.pool} initialSlips={board.slips} customLegs={[board.picks[0], board.picks[1]]} onClearCustom={noop} />)]);
outs.push(["TrackRecord", renderToString(<TrackRecord backtest={bt} />)]);
outs.push(["ModelPage", renderToString(<ModelPage board={board} backtest={bt} onConnect={noop} />)]);
outs.push(["FixtureDetail", renderToString(<FixtureDetail fixture={board.fixtures[0]} onClose={noop} onAdd={noop} added={new Set()} />)]);
for (const [name, html] of outs) console.log(name, html.length, "chars", html.includes("NaN") ? "!! NaN" : "", html.includes("undefined") ? "!! undefined" : "");
console.log("slips in board:", board.slips.length, board.slips.map((s) => `${s.target}->${s.achieved}(${s.legs.length})`).join(" "));
