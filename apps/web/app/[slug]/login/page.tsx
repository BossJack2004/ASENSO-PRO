/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { AuthFrame, BusinessAuthFrame } from "@/components/auth-frame";
import { LoginForm, type PublicBusiness } from "@/components/login-form";
import { Skeleton } from "@/components/ui";

/** app.asensopro.com/<business>/login: the staff login page of one business. */
export default function BusinessLoginPage() {
  const { slug } = useParams<{ slug: string }>();
  const [biz, setBiz] = useState<PublicBusiness | null | undefined>(undefined);

  useEffect(() => {
    fetch(`/api/proxy/public/business/${encodeURIComponent(slug)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((b: (PublicBusiness & { moved?: boolean }) | null) => {
        // An old link name: move to the current one so people save the right link.
        if (b?.moved) return window.location.replace(`/${b.slug}/login${window.location.search}`);
        setBiz(b);
      })
      .catch(() => setBiz(null));
  }, [slug]);

  if (biz === undefined) {
    return (
      <AuthFrame>
        <div className="space-y-4"><Skeleton className="h-9 w-48" /><Skeleton className="h-5 w-full" /><Skeleton className="h-12 w-full" /><Skeleton className="h-12 w-full" /></div>
      </AuthFrame>
    );
  }
  if (biz === null) {
    return (
      <AuthFrame>
        <h1 className="text-3xl font-bold tracking-tight text-navy">This login page does not exist</h1>
        <p className="mt-3 text-[15px] text-stone-600">Check the link in the email from your employer, or ask them for it. Business owners sign in on the main page.</p>
        <Link href="/login" className="mt-6 inline-flex min-h-12 items-center rounded-xl bg-navy px-5 font-semibold text-white">Go to the main login</Link>
      </AuthFrame>
    );
  }
  return (
    <BusinessAuthFrame name={biz.name} brand={biz.brand}>
      <Suspense>
        <LoginForm business={biz} />
      </Suspense>
    </BusinessAuthFrame>
  );
}
