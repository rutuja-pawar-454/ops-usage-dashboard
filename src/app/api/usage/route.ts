import { aggregateByDate, aggregateByService, cleanUsage, detectWorsening, filterUsage, isValidDate } from "@/lib/usage";

export async function GET(request: Request) {
  const params=new URL(request.url).searchParams;
  const service = params.get("service") ?? undefined;
  const from = params.get("from") ?? undefined;
  const to = params.get("to") ?? undefined;
  const q = params.get("q") ?? undefined;

  if ((from && !isValidDate(from)) || (to && !isValidDate(to))) {
    return Response.json(
      { error: "from and to must be valid YYYY-MM-DD dates" },
      { status: 400 },
    );
  }
  if (from && to && from > to) {
    return Response.json(
      { error: "from must be on or before to" },
      { status: 400 },
    );
  }

  const { rows, quality } = cleanUsage();
  const selected = filterUsage(rows, { service, from, to, q });
  return Response.json({
    records: selected,
    series: aggregateByDate(selected),
    serviceRollups: aggregateByService(selected),
    alerts: detectWorsening(rows),
    dataQuality: quality,
    filters: { service, from, to, q },
  });
}
