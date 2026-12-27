import type { Metadata } from "next";
import Image from "next/image";
import { Link } from "@/components/ui/link";
import { Button } from "@/components/ui/button";
import render from "../../../../public/renders/gallery-3.webp";

export const metadata: Metadata = { title: "About", description: "Y Technologies makes personalized 3D-printed keychains and clickers.", alternates: { canonical: "/about" } };
export default function Page() {
  return (
    <div className="wrap grid items-center gap-x-16 gap-y-10 py-14 lg:grid-cols-[1.1fr_1fr] lg:py-20">
      <div className="max-w-[60ch]">
        <h1 className="text-h1">Small things, made for one person.</h1>
        <p className="mt-6 text-lead text-muted">Y Technologies makes customized 3D-printed keychains and clickers. Your name, your colors, printed once, for you.</p>
        <p className="mt-4 leading-relaxed text-muted">We print each color as its own part and fit them together by hand. It takes longer than stamping out a thousand copies, and it&apos;s the reason a one-off piece can have clean edges and any combination you like.</p>
        <p className="mt-4 leading-relaxed text-muted">The studio on this site is built on the measurements of the real parts. If a name is too long for the printer or a letter can&apos;t be made, it tells you while you&apos;re typing, not after you&apos;ve paid.</p>
        <div className="mt-8 flex flex-wrap gap-3"><Button asChild size="lg"><Link href="/customize">Start Customizing</Link></Button><Button asChild size="lg" variant="outline"><Link href="/shop">Explore Products</Link></Button></div>
      </div>
      <div className="grid aspect-square place-items-center rounded-lg bg-[#fbe59a]"><Image src={render} alt="Three single-key clickers in green, wood and yellow" sizes="(min-width: 1024px) 42vw, 90vw" className="w-[82%]" /></div>
    </div>
  );
}
