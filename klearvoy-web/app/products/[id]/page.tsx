import { getProductBySlug, getProducts } from '@/lib/sanity-fetch';
import ProductDetailClient from './ProductDetailClient';
import { notFound } from 'next/navigation';
import 'server-only';

async function ProductDetailServer({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [product, allProducts] = await Promise.all([
    getProductBySlug(id),
    getProducts()
  ]);
  
  if (!product) {
    notFound();
  }

  const relatedProducts = allProducts
    .filter(p => p._id !== product._id && p.category === product.category)
    .slice(0, 3);

  return <ProductDetailClient product={product} relatedProducts={relatedProducts} />;
}

export default ProductDetailServer;
