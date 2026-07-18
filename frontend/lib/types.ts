export interface Product {
  id: number;
  name: string;
  price: number;
  stock: number;
  type: string;
  image: string;
  characteristics: Record<string, string>;
}

export interface Quote {
  quote_id: string;
  product_id: number;
  product_name: string;
  product_image: string;
  quantity: number;
  unit_price: number;
  total: number;
}
