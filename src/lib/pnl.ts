// Trade arithmetic for micro index futures. Pure functions, no I/O, fully tested.

export const INSTRUMENTS = {
  MES: { name: "Micro E-mini S&P 500", pointValue: 5, tickSize: 0.25 },
  MNQ: { name: "Micro E-mini Nasdaq-100", pointValue: 2, tickSize: 0.25 },
} as const;

export type Instrument = keyof typeof INSTRUMENTS;
export type Direction = "long" | "short";

export const MAX_EXITS = 3;

export interface TradeInput {
  instrument: Instrument;
  direction: Direction;
  contracts: number;
  entryPrice: number;
  stopPrice?: number | null;
  fees?: number | null; // total round-trip fees for the whole trade, in dollars
}

export interface ExitInput {
  price: number;
  contracts: number;
}

export interface TradeResult {
  status: "open" | "partial" | "closed";
  closedContracts: number;
  openContracts: number;
  avgExitPrice: number | null;
  points: number; // contract-weighted points captured on closed size
  grossPnl: number;
  netPnl: number;
  riskDollars: number | null; // initial risk on full size
  rMultiple: number | null; // gross P&L / initial risk
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export function validateTrade(trade: TradeInput, exits: ExitInput[]): string[] {
  const errors: string[] = [];
  if (!(trade.instrument in INSTRUMENTS)) errors.push("Unknown instrument.");
  if (!Number.isInteger(trade.contracts) || trade.contracts < 1)
    errors.push("Contracts must be a whole number of at least 1.");
  if (exits.length > MAX_EXITS) errors.push(`At most ${MAX_EXITS} exits per trade.`);
  const exited = exits.reduce((s, e) => s + e.contracts, 0);
  if (exited > trade.contracts) errors.push("Exits close more contracts than were entered.");
  for (const e of exits) {
    if (!Number.isInteger(e.contracts) || e.contracts < 1)
      errors.push("Each exit must close at least 1 whole contract.");
  }
  if (trade.stopPrice != null) {
    const wrongSide =
      trade.direction === "long" ? trade.stopPrice >= trade.entryPrice : trade.stopPrice <= trade.entryPrice;
    if (wrongSide) errors.push("Stop is on the wrong side of entry.");
  }
  const tick = INSTRUMENTS[trade.instrument]?.tickSize ?? 0.25;
  const offTick = (p: number) => Math.abs(p / tick - Math.round(p / tick)) > 1e-9;
  if (offTick(trade.entryPrice)) errors.push("Entry price is not on a 0.25 tick.");
  if (exits.some((e) => offTick(e.price))) errors.push("An exit price is not on a 0.25 tick.");
  return errors;
}

export function computeTrade(trade: TradeInput, exits: ExitInput[]): TradeResult {
  const { pointValue } = INSTRUMENTS[trade.instrument];
  const sign = trade.direction === "long" ? 1 : -1;

  const closedContracts = exits.reduce((s, e) => s + e.contracts, 0);
  const openContracts = trade.contracts - closedContracts;

  // Sum of (points per exit × contracts on that exit)
  const contractPoints = exits.reduce((s, e) => s + sign * (e.price - trade.entryPrice) * e.contracts, 0);
  const grossPnl = round2(contractPoints * pointValue);
  const netPnl = round2(grossPnl - (trade.fees ?? 0));

  const avgExitPrice =
    closedContracts > 0 ? exits.reduce((s, e) => s + e.price * e.contracts, 0) / closedContracts : null;
  const points = closedContracts > 0 ? contractPoints / closedContracts : 0;

  let riskDollars: number | null = null;
  let rMultiple: number | null = null;
  if (trade.stopPrice != null) {
    const riskPoints = Math.abs(trade.entryPrice - trade.stopPrice);
    if (riskPoints > 0) {
      riskDollars = round2(riskPoints * pointValue * trade.contracts);
      rMultiple = Math.round((grossPnl / riskDollars) * 100) / 100;
    }
  }

  return {
    status: closedContracts === 0 ? "open" : openContracts > 0 ? "partial" : "closed",
    closedContracts,
    openContracts,
    avgExitPrice,
    points: Math.round(points * 100) / 100,
    grossPnl,
    netPnl,
    riskDollars,
    rMultiple,
  };
}
