import { Dashboard } from "@/components/Dashboard";
import { buildBoard } from "@/lib/engine/board";
import { runBacktest } from "@/lib/engine/backtest";

export const dynamic = "force-dynamic";

export default async function Page() {
  const board = buildBoard();
  const backtest = runBacktest(board.meta.date);
  return <Dashboard board={board} backtest={backtest} />;
}
