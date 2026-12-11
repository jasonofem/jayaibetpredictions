import { Dashboard } from "@/components/Dashboard";
import { getBoard } from "@/lib/engine/board";
import { runBacktest } from "@/lib/engine/backtest";

export const dynamic = "force-dynamic";

export default async function Page() {
  const board = await getBoard();
  const backtest = runBacktest(board.meta.date);
  return <Dashboard board={board} backtest={backtest} />;
}
