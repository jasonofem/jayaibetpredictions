import { renderToString } from "react-dom/server";
import { runBacktest } from "@/lib/engine/backtest";
import { Dashboard } from "@/components/Dashboard";
import { ConnectPanel } from "@/components/ConnectPanel";
import type { Board } from "@/lib/types";

const noop = () => {};

async function main() {
  const res = await fetch("http://127.0.0.1:3000/api/board?provider=sample");
  const board = (await res.json()) as Board;
  const bt = runBacktest(board.meta.date, 14);
  const dash = renderToString(<Dashboard board={board} backtest={bt} />);
  const panel = renderToString(
    <ConnectPanel open board={board} onClose={noop} onBoard={noop} onToast={noop} />,
  );
  console.log("sample board:", board.meta.source, board.meta.providerLabel, board.meta.fixtures);
  console.log("dashboard", dash.length, dash.includes("SAMPLE") ? "" : "", "panel", panel.length);
  for (const needle of ["Sample", "Sample payload", "Demo feed", "Live"]) {
    console.log(`  contains ${needle}:`, dash.includes(needle) || panel.includes(needle));
  }
}

main();
