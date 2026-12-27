import type { Metadata } from "next";
import Image from "next/image";
import { Link } from "@/components/ui/link";
import { Palette15 } from "@/components/home/palette-strip";
import { Button } from "@/components/ui/button";
import { getCatalog } from "@/lib/server/catalog";
import blank from "../../../../public/renders/blank.webp";
import exploded from "../../../../public/renders/exploded.webp";
import pickupArt from "../../../../public/renders/pickup.webp";

export const metadata: Metadata = { title: "How it works", description: "Choose a product, make it yours, pay a down payment, and pick it up.", alternates: { canonical: "/how-it-works" } };

export default async function Page() {
  const { payment, pickup, colors, products } = await getCatalog();
  const lo = Math.min(...products.map((p) => p.productionDays[0])), hi = Math.max(...products.map((p) => p.productionDays[1]));
  const steps = [
    { t: "Choose Your Product", d: "Name keychain, clicker or name clicker. Each one starts blank, so the only question is what you want to carry around.", art: <Image src={blank} alt="" sizes="40vw" className="w-[80%]" /> },
    { t: "Make It Yours", d: `Type a name and give every part its own color. The preview follows as you go, in 2D or 3D, and tells you right away if something can't be printed.`, art: <Palette15 colors={colors} className="w-[70%] max-w-xs gap-3" size={44} /> },
    { t: "Place Your Order", d: `Pay the ${payment.depositPercent}% down payment with GCash or Maya. Once it's confirmed we check your design and start printing. Most orders take ${lo} to ${hi} days.`, art: <Image src={exploded} alt="" sizes="40vw" className="max-h-[88%] w-auto" /> },
    { t: "Pick It Up", d: `We'll let you know when it's ready. Bring your order number and the remaining balance${pickup.locationName ? ` to ${pickup.locationName}` : ""}.`, art: <Image src={pickupArt} alt="" sizes="40vw" className="w-[76%]" /> },
  ];
  return (
    <div className="wrap py-14 lg:py-20">
      <h1 className="text-h1">How It Works</h1>
      <p className="mt-3 max-w-[52ch] text-lead text-muted">Four steps between an idea and something on your keys.</p>
      <ol className="mt-12 grid gap-14 lg:gap-20">
        {steps.map((s, i) => (
          <li key={s.t} className="grid items-center gap-x-16 gap-y-7 lg:grid-cols-2">
            <div className={`grid aspect-[16/10] grid-rows-[100%] place-items-center overflow-hidden rounded-lg bg-sky ${i % 2 ? "lg:order-2" : ""}`}>{s.art}</div>
            <div><h2 className="flex items-baseline gap-4 text-h2"><span className="tabular text-faint">{String(i + 1).padStart(2, "0")}</span>{s.t}</h2><p className="mt-3 max-w-[48ch] text-lead text-muted">{s.d}</p></div>
          </li>
        ))}
      </ol>
      <Button asChild size="lg" className="mt-16"><Link href="/customize">Start Customizing</Link></Button>
    </div>
  );
}
