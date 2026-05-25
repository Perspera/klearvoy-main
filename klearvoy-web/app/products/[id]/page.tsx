import ProductDetailClient from './ProductDetailClient';
import { products } from '../data';
import { notFound } from 'next/navigation';

async function ProductDetailServer({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const product = products.find(p => p.id === id);
  
  if (!product) {
    notFound();
  }

  const relatedProducts = products
    .filter(p => p.id !== product.id && p.category === product.category)
    .slice(0, 3);

  return <ProductDetailClient product={product} relatedProducts={relatedProducts} />;
}

export default ProductDetailServer;