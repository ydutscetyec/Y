import { Link } from "@/components/ui/link";
import { Logo } from "@/components/ui/logo";
import { brand } from "@/lib/brand";
import type { Catalog } from "@/lib/catalog/types";

const a = "text-white/75 underline-offset-4 transition-colors duration-150 hover:text-white hover:underline";

export function Footer({ catalog }: { catalog: Catalog }) {
  const { site, pickup, products } = catalog;
  const social = [["Facebook", site.facebookUrl], ["Instagram", site.instagramUrl], ["TikTok", site.tiktokUrl]].filter(([, url]) => url);
  return (
    <footer className="on-dark bg-deep text-white">
      <div className="wrap grid gap-x-8 gap-y-12 pb-10 pt-16 sm:grid-cols-2 lg:grid-cols-[1.7fr_1fr_1fr_1.2fr]">
        <div>
          <Logo dark height={36} />
          <p className="mt-5 max-w-[38ch] text-white/75">{brand.message}</p>
        </div>
        <div>
          <h2 className="mb-4 text-base text-white">Shop</h2>
          <ul className="grid gap-2.5">
            {products.slice(0, 6).map((p) => <li key={p.slug}><Link className={a} href={`/product/${p.slug}`}>{p.name}</Link></li>)}
            {products.length > 6 && <li><Link className={a} href="/shop">All products</Link></li>}
            <li><Link className={a} href="/customize">Design your own</Link></li>
          </ul>
        </div>
        <div>
          <h2 className="mb-4 text-base text-white">Help</h2>
          <ul className="grid gap-2.5">
            <li><Link className={a} href="/how-it-works">How it works</Link></li>
            <li><Link className={a} href="/orders">Track an order</Link></li>
            <li><Link className={a} href="/terms">Terms and conditions</Link></li>
            <li><Link className={a} href="/privacy">Privacy policy</Link></li>
          </ul>
        </div>
        <div>
          <h2 className="mb-4 text-base text-white">Contact</h2>
          <ul className="grid gap-2.5 text-white/75">
            {site.supportEmail && <li><a className={a} href={`mailto:${site.supportEmail}`}>{site.supportEmail}</a></li>}
            {site.supportPhone && <li><a className={a} href={`tel:${site.supportPhone.replace(/\s/g, "")}`}>{site.supportPhone}</a></li>}
            {pickup.locationName && <li>Pickup at {pickup.locationName}</li>}
            {social.map(([name, url]) => <li key={name}><a className={a} href={url} target="_blank" rel="noreferrer">{name}</a></li>)}
            {!site.supportEmail && !site.supportPhone && social.length === 0 && <li>Contact details are coming soon.</li>}
          </ul>
        </div>
      </div>
      <div className="wrap border-t border-white/15 py-6 text-sm text-white/65">© {new Date().getFullYear()} {brand.name}. {brand.slogan}</div>
    </footer>
  );
}
