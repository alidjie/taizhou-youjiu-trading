"use client";

import { useEffect } from "react";

type ViewedProduct = {
  id: string;
  slug: string;
  name: string;
  model_code?: string | null;
  category: string;
  image?: string | null;
  hero_image?: string | null;
};

const HISTORY_KEY = "youjiu-product-history-v1";
const HISTORY_LIMIT = 6;

export default function ProductViewTracker({ product }: { product: ViewedProduct }) {
  useEffect(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem(HISTORY_KEY) || "[]");
      const previous = Array.isArray(saved) ? saved.filter(item => item && item.id !== product.id) : [];
      const next = [product, ...previous].slice(0, HISTORY_LIMIT);
      window.localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
    } catch {
      // Browsing history is optional; product detail must remain usable if storage is unavailable.
    }
  }, [product]);

  return null;
}
