"use client";

import type { Quote } from "@/lib/types";
import { formatDate, formatMoney } from "@/lib/format";

export function QuotePanel({
  quote,
  onClose,
}: {
  quote: Quote;
  onClose: () => void;
}) {
  return (
    <section className="panel" aria-labelledby="quote-title">
      <header className="panel-header">
        <h2 id="quote-title">Cotización</h2>
        <button type="button" className="button-quiet" onClick={onClose}>
          Cerrar
        </button>
      </header>

      <article className="quote">
        <dl className="quote-meta">
          <div>
            <dt>Número</dt>
            <dd>{quote.quote_id}</dd>
          </div>
          <div>
            <dt>Fecha</dt>
            <dd>{formatDate(quote.issued_on)}</dd>
          </div>
        </dl>

        <ul className="quote-lines">
          {quote.items.map((item) => (
            <li key={item.product_id}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={item.product_image} alt="" />
              <div>
                <h3>{item.product_name}</h3>
                <p>
                  {item.quantity} × {formatMoney(item.unit_price)}
                </p>
              </div>
              <p className="quote-subtotal">{formatMoney(item.subtotal)}</p>
            </li>
          ))}
        </ul>

        <p className="quote-total">
          <span>Total</span>
          <strong>{formatMoney(quote.total)}</strong>
        </p>
      </article>

      <button type="button" className="button" onClick={() => window.print()}>
        Imprimir o guardar en PDF
      </button>
    </section>
  );
}
