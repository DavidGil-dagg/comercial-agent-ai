"use client";

import type { Product } from "@/lib/types";
import { formatMoney } from "@/lib/format";

export function ProductPanel({
  products,
  busy,
  onRequestQuote,
  onClose,
}: {
  products: Product[];
  /** El agente está respondiendo: no se pueden enviar más peticiones. */
  busy: boolean;
  onRequestQuote: (product: Product) => void;
  onClose: () => void;
}) {
  return (
    <section className="panel" aria-labelledby="products-title">
      <header className="panel-header">
        <h2 id="products-title">
          {products.length === 1 ? "1 producto" : `${products.length} productos`}
        </h2>
        <button type="button" className="button-quiet" onClick={onClose}>
          Cerrar
        </button>
      </header>

      <ul className="product-list">
        {products.map((p) => (
          <li key={p.id} className="product">
            <div className="product-picture">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.image} alt="" />
              <p className="price-label">{formatMoney(p.price)}</p>
            </div>
            <h3>{p.name}</h3>
            <p className="product-stock">
              {p.type}, {p.stock} en stock
            </p>
            <dl className="specs">
              {Object.entries(p.characteristics).map(([key, value]) => (
                <div key={key}>
                  <dt>{key}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
            <button
              type="button"
              className="button"
              disabled={busy}
              onClick={() => onRequestQuote(p)}
            >
              Cotizar {p.name}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
