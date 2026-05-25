import ProductsClient from './ProductsClient';
import { products } from './data';

async function ProductsServer() {
  return <ProductsClient products={products} />;
}

export default ProductsServer;