/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

/**
 * Shrinks a photo in the browser before upload: longest side 800 px, JPEG.
 * A 4 MB phone photo becomes roughly 80 to 150 KB, which loads fast on a
 * tablet over mobile data and stays under the API's 2 MB limit.
 */
export async function resizeImage(file: File, maxSide = 800, quality = 0.85): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("could not process the photo"))), "image/jpeg", quality));
}

export async function uploadProductImage(productId: string, file: File): Promise<string> {
  const blob = await resizeImage(file);
  const res = await fetch(`/api/proxy/products/${productId}/images`, { method: "POST", headers: { "content-type": "image/jpeg" }, body: blob });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error?.message ?? "upload failed");
  return data.id as string;
}

export const imageUrl = (productId: string, imageId: string) => `/api/proxy/products/${productId}/images/${imageId}`;
