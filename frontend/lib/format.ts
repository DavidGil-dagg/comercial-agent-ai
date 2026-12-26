const money = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatMoney(amount: number): string {
  return `$${money.format(amount)}`;
}

/** "2026-03-07" → "7 de marzo de 2026", sin desfase por zona horaria. */
export function formatDate(isoDate: string): string {
  return new Intl.DateTimeFormat("es", {
    dateStyle: "long",
    timeZone: "UTC",
  }).format(new Date(`${isoDate}T00:00:00Z`));
}
