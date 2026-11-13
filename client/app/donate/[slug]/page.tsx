"use client";

import { Chip } from "@heroui/react";
import { useState, useEffect } from "react";
import Link from "next/link";
import Script from "next/script";

import { Image } from "@/components/ui/Image";
import getThumbUrl from "@/src/helpers/getThumbUrl";
import NotFound from "@/components/NotFound";
import { IParams } from "@/src/models/params";
import { IProject } from "@/src/models/project";
import getData from "@/src/helpers/getData";

// Donations are taken by HRAT: its checkout is embedded per project (project.hratSlug)
const HRAT_CHECKOUT_URL =
  process.env.NEXT_PUBLIC_HRAT_CHECKOUT_URL || "https://instepanavan.hrat.am";

export default function DonatePage({ params }: IParams) {
  const [project, setProject] = useState<IProject | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadData() {
      const resolvedParams = await params;

      const { data }: { data: IProject[] } = await getData({
        type: "projects",
        populate: {
          image: {
            fields: ["url", "alternativeText", "name"],
          },
        },
        filters: {
          slug: resolvedParams.slug,
        },
      });

      setProject(data[0] || null);
      setLoading(false);
    }

    loadData();
  }, [params]);

  if (loading) {
    return (
      <section className="flex flex-col px-4 max-w-5xl mx-auto py-16">
        <div className="text-center">Բեռնում...</div>
      </section>
    );
  }

  if (!project) {
    return <NotFound />;
  }

  if (project.isArchived) {
    return (
      <section className="flex flex-col px-4">
        <Chip
          className="w-full mb-4 max-w-full text-lg p-4 rounded-small shadow-lg shadow-primary/40"
          color="accent"
          variant="primary"
        >
          Այս նախագիծը արխիվում է և այլևս չի ընդունում աջակցություններ։
        </Chip>
        <div className="container mt-8 text-center">
          <h1 className="text-4xl font-bold mb-4">Արխիվացված նախագիծ</h1>
          <p className="text-xl mb-8">
            Այս նախագիծն այլևս չի ընդունում աջակցություններ։ Խնդրում ենք ստուգել
            մեր այլ ակտիվ նախագծերը։
          </p>
        </div>
      </section>
    );
  }

  return (
    <section className="flex flex-col px-4 max-w-5xl mx-auto">
      {/* Back to project */}
      <div className="pt-6 pb-2">
        <Link
          className="inline-flex items-center gap-1 text-sm text-default-500 hover:text-default-800 transition-colors"
          href={`/project/${project.slug}`}
        >
          ← {project.name}
        </Link>
      </div>

      {/* Hero Banner */}
      <div className="relative w-full h-64 md:h-40 mb-8 rounded-xl overflow-hidden">
        <Image
          alt={project.name}
          className="w-full h-full object-cover"
          radius="none"
          src={getThumbUrl(project.image, 800)}
          width="100%"
        />
        <div className="absolute inset-0 z-10 bg-linear-to-t from-black via-black/70 to-transparent flex flex-col justify-end p-6">
          <h1 className="text-3xl md:text-4xl font-bold text-white mb-3">
            {project.name}
          </h1>
          <p className="text-white text-base leading-relaxed max-w-3xl">
            {project.description}
          </p>
        </div>
      </div>

      {project.hratSlug ? (
        <HratCheckout slug={project.hratSlug} title={project.name} />
      ) : (
        <div className="w-full mb-12 bg-cream-100 border border-cream-200 text-ink-body p-6 rounded-lg text-center">
          Այս նախագծի համար առցանց աջակցությունը դեռ հասանելի չէ։
        </div>
      )}
    </section>
  );
}

// HRAT's embed snippet; embed.js grows the frame to the checkout's height.
// Paying with a new card opens the bank's page in a popup window.
function HratCheckout({ slug, title }: { slug: string; title: string }) {
  return (
    <div className="hrat-checkout w-full max-w-2xl mx-auto mb-12">
      <iframe
        src={`${HRAT_CHECKOUT_URL}/hy/${encodeURIComponent(slug)}?theme=light&embed=1`}
        style={{ width: "100%", height: 640, border: 0 }}
        title={title}
      />
      <Script src="https://hrat.am/embed.js" strategy="afterInteractive" />
    </div>
  );
}
