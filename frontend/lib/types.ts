export interface Product {
  id: number;
  name: string;
  price: number;
  stock: number;
  type: string;
  image: string;
  characteristics: Record<string, string>;
}

export interface QuoteItem {
  product_id: number;
  product_name: string;
  product_image: string;
  quantity: number;
  unit_price: number;
  subtotal: number;
}

export interface Quote {
  quote_id: string;
  /** Fecha ISO (YYYY-MM-DD). */
  issued_on: string;
  items: QuoteItem[];
  total: number;
}
